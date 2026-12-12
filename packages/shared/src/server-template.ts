import { z } from 'zod';

const templateKey = z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/);
const resourceName = z.string().trim().min(1).max(100);

export const templatePermission = z.enum([
  'ViewChannel', 'SendMessages', 'ReadMessageHistory', 'AddReactions',
  'AttachFiles', 'EmbedLinks', 'Connect', 'Speak',
]);

const permissionList = z.array(templatePermission).max(templatePermission.options.length);
const overwrite = z.strictObject({
  role: z.union([z.literal('@everyone'), templateKey]),
  allow: permissionList,
  deny: permissionList,
});

const channel = z.strictObject({
  key: templateKey,
  name: resourceName,
  kind: z.enum(['category', 'text', 'voice']),
  parent: templateKey.optional(),
  topic: z.string().max(1024).optional(),
  overwrites: z.array(overwrite).max(51),
});

export const serverTemplateSchema = z.strictObject({
  version: z.literal(1),
  roles: z.array(z.strictObject({
    key: templateKey,
    name: resourceName,
    permissions: permissionList,
  })).max(50),
  channels: z.array(channel).max(100),
}).superRefine(({ roles, channels }, context) => {
  const roleKeys = new Set(roles.map(role => role.key));
  const channelsByKey = new Map(channels.map(channel => [channel.key, channel]));
  if (roleKeys.size !== roles.length) {
    context.addIssue({ code: 'custom', path: ['roles'], message: 'Role keys must be unique.' });
  }
  if (channelsByKey.size !== channels.length) {
    context.addIssue({ code: 'custom', path: ['channels'], message: 'Channel keys must be unique.' });
  }
  for (const [index, channel] of channels.entries()) {
    if (channel.parent && (channel.kind === 'category' || channelsByKey.get(channel.parent)?.kind !== 'category')) {
      context.addIssue({ code: 'custom', path: ['channels', index, 'parent'], message: 'Select a category from this template.' });
    }
    if (channel.topic !== undefined && channel.kind !== 'text') {
      context.addIssue({ code: 'custom', path: ['channels', index, 'topic'], message: 'Only text channels can have a topic.' });
    }
    const targets = new Set<string>();
    for (const [overwriteIndex, overwrite] of channel.overwrites.entries()) {
      const path = ['channels', index, 'overwrites', overwriteIndex];
      if (targets.has(overwrite.role) || (overwrite.role !== '@everyone' && !roleKeys.has(overwrite.role))) {
        context.addIssue({ code: 'custom', path: [...path, 'role'], message: 'Select a unique role from this template or @everyone.' });
      }
      targets.add(overwrite.role);
      if (overwrite.allow.some(permission => overwrite.deny.includes(permission))) {
        context.addIssue({ code: 'custom', path, message: 'A permission cannot be allowed and denied on the same overwrite.' });
      }
    }
  }
});

export type ServerTemplate = z.infer<typeof serverTemplateSchema>;

export const saveServerTemplateSchema = z.strictObject({
  expectedRevision: z.uuid().nullable(),
  template: serverTemplateSchema,
}).refine(({ template }) => new TextEncoder().encode(JSON.stringify(template)).length <= 64 * 1024, {
  path: ['template'],
  message: 'Template exceeds the 64 KiB draft size limit.',
});

export interface ServerTemplateDraft {
  revision: string;
  template: ServerTemplate;
}

export type TemplatePlanEntry = {
  key: string;
  kind: 'role' | ServerTemplate['channels'][number]['kind'];
  name: string;
  action: 'create' | 'keep' | 'conflict';
  id?: string;
};

export interface ServerTemplatePreview {
  revision: string;
  fingerprint: string;
  entries: TemplatePlanEntry[];
}

export interface ServerTemplateResult {
  status: 'complete' | 'partial' | 'stale' | 'conflict';
  entries: { key: string; kind: TemplatePlanEntry['kind']; status: 'created' | 'kept' | 'failed' | 'skipped'; id?: string }[];
}
