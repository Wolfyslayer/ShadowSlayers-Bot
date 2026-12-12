import { createHash } from 'node:crypto';
import { ChannelType, OverwriteType, PermissionsBitField, type Guild } from 'discord.js';
import { templateChannelOverwrites, type ServerTemplateDraft, type ServerTemplatePreview, type ServerTemplateResult, type TemplateChannelAssignment, type TemplatePlanEntry } from '../../../../packages/shared/src/server-template.ts';

const channelTypes = { category: ChannelType.GuildCategory, text: ChannelType.GuildText, voice: ChannelType.GuildVoice } as const;
const permissions = (values: ConstructorParameters<typeof PermissionsBitField>[0]) => new PermissionsBitField(values).bitfield;
type DraftChannel = ServerTemplateDraft['template']['channels'][number];

export interface TemplateInventory {
  guildId: string;
  roles: { id: string; name: string; managed: boolean; permissions: bigint }[];
  channels: {
    id: string; name: string; type: number; parentId: string | null; topic: string;
    overwrites: { id: string; type: number; allow: bigint; deny: bigint }[];
  }[];
}

function expectedOverwrites(template: ServerTemplateDraft['template'], channel: DraftChannel, guildId: string, ids: ReadonlyMap<string, string>) {
  return templateChannelOverwrites(template, channel).map(rule => ({
    id: rule.role === '@everyone' ? guildId : ids.get(rule.role),
    type: OverwriteType.Role,
    allow: permissions(rule.allow),
    deny: permissions(rule.deny),
  }));
}

export function previewServerTemplate(draft: ServerTemplateDraft, inventory: TemplateInventory, assignments: TemplateChannelAssignment[] = []): ServerTemplatePreview {
  const { template } = draft;
  const entries: TemplatePlanEntry[] = [];
  const roleIds = new Map<string, string>();
  const channelIds = new Map<string, string>();
  const normalized = (name: string) => name.toLowerCase();
  const hasDuplicate = (name: string, resources: readonly { name: string }[]) =>
    resources.filter(resource => normalized(resource.name) === normalized(name)).length > 1;

  for (const role of template.roles) {
    const matches = inventory.roles.filter(item => normalized(item.name) === normalized(role.name));
    const existing = matches[0];
    const keep = matches.length === 1 && existing.name === role.name && !existing.managed &&
      existing.id !== inventory.guildId && existing.permissions === permissions(role.permissions);
    const action = hasDuplicate(role.name, template.roles) ? 'conflict' : keep ? 'keep' : existing ? 'conflict' : 'create';
    if (action === 'keep') roleIds.set(role.key, existing.id);
    entries.push({ key: role.key, kind: 'role', name: role.name, action, ...(action === 'keep' ? { id: existing.id } : {}) });
  }

  const sortedChannels = [
    ...template.channels.filter(channel => channel.kind === 'category'),
    ...template.channels.filter(channel => channel.kind !== 'category'),
  ];
  for (const channel of sortedChannels) {
    const matches = inventory.channels.filter(item => normalized(item.name) === normalized(channel.name));
    const existing = matches[0];
    const parentId = channel.parent ? channelIds.get(channel.parent) : null;
    const overwrites = expectedOverwrites(template, channel, inventory.guildId, roleIds);
    const keep = matches.length === 1 && existing.name === channel.name && existing.type === channelTypes[channel.kind] &&
      existing.parentId === parentId && existing.topic === (channel.topic ?? '') &&
      existing.overwrites.length === overwrites.length &&
      overwrites.every(rule => existing.overwrites.some(item =>
        item.id === rule.id && item.type === rule.type && item.allow === rule.allow && item.deny === rule.deny));
    const unsupportedName = channel.kind === 'text' && !/^[\p{L}\p{N}_-]+$/u.test(channel.name) ||
      channel.kind === 'text' && channel.name !== normalized(channel.name);
    const action = unsupportedName || hasDuplicate(channel.name, template.channels)
      ? 'conflict' : keep ? 'keep' : existing ? 'conflict' : 'create';
    if (action === 'keep') channelIds.set(channel.key, existing.id);
    entries.push({ key: channel.key, kind: channel.kind, name: channel.name, action, ...(action === 'keep' ? { id: existing.id } : {}) });
  }

  const fingerprint = createHash('sha256').update(JSON.stringify([inventory.guildId, draft.revision, entries, assignments])).digest('hex');
  return { revision: draft.revision, fingerprint, entries, assignments };
}

export async function readTemplateInventory(guild: Guild): Promise<TemplateInventory> {
  const [roles, channels] = await Promise.all([guild.roles.fetch(), guild.channels.fetch()]);
  return {
    guildId: guild.id,
    roles: [...roles.values()].map(role => ({
      id: role.id, name: role.name, managed: role.managed, permissions: role.permissions.bitfield,
    })),
    channels: [...channels.values()].flatMap(channel => channel ? [{
      id: channel.id, name: channel.name, type: channel.type, parentId: channel.parentId,
      topic: ('topic' in channel && channel.topic) || '',
      overwrites: [...channel.permissionOverwrites.cache.values()].map(rule => ({
        id: rule.id, type: rule.type, allow: rule.allow.bitfield, deny: rule.deny.bitfield,
      })),
    }] : []),
  };
}

export async function applyServerTemplate(guild: Guild, draft: ServerTemplateDraft, fingerprint: string, assignments: TemplateChannelAssignment[] = [], deadline = Infinity): Promise<ServerTemplateResult> {
  const preview = previewServerTemplate(draft, await readTemplateInventory(guild), assignments);
  if (preview.fingerprint !== fingerprint) return { status: 'stale', entries: [] };
  if (preview.entries.some(entry => entry.action === 'conflict')) return { status: 'conflict', entries: [] };
  const roles = new Map<string, string>();
  const channels = new Map<string, string>();
  const entries: ServerTemplateResult['entries'] = [];
  let failed = false;

  for (const entry of preview.entries) {
    const ids = entry.kind === 'role' ? roles : channels;
    if (entry.id) {
      ids.set(entry.key, entry.id);
      entries.push({ key: entry.key, kind: entry.kind, status: 'kept', id: entry.id });
      continue;
    }
    if (failed || Date.now() >= deadline) {
      failed = true;
      entries.push({ key: entry.key, kind: entry.kind, status: 'skipped' });
      continue;
    }
    try {
      let id: string;
      if (entry.kind === 'role') {
        const role = draft.template.roles.find(item => item.key === entry.key)!;
        id = (await guild.roles.create({
          name: role.name, permissions: role.permissions, reason: 'Approved server template',
        })).id;
      } else {
        const channel = draft.template.channels.find(item => item.key === entry.key)!;
        const parent = channel.parent ? channels.get(channel.parent) : undefined;
        const overwrites = expectedOverwrites(draft.template, channel, guild.id, roles);
        if ((channel.parent && !parent) || overwrites.some(rule => !rule.id)) throw new Error('Unresolved resource.');
        id = (await guild.channels.create({
          name: channel.name, type: channelTypes[channel.kind], parent,
          topic: channel.topic, permissionOverwrites: overwrites.map(rule => ({ ...rule, id: rule.id! })),
          reason: 'Approved server template',
        })).id;
      }
      ids.set(entry.key, id);
      entries.push({ key: entry.key, kind: entry.kind, status: 'created', id });
    } catch {
      failed = true;
      entries.push({ key: entry.key, kind: entry.kind, status: 'failed' });
    }
  }
  return { status: failed ? 'partial' : 'complete', entries };
}
