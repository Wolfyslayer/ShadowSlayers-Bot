import assert from 'node:assert/strict';
import test from 'node:test';
import { ChannelType, PermissionsBitField, type Guild } from 'discord.js';
import { applyServerTemplate, previewServerTemplate, type TemplateInventory } from '../apps/bot/src/services/server-template.ts';
import type { ServerTemplateDraft } from '../packages/shared/src/server-template.ts';

const draft: ServerTemplateDraft = {
  revision: 'template-revision',
  template: {
    version: 1,
    roles: [{ key: 'reader', name: 'Reader', permissions: ['ViewChannel'] }],
    channels: [
      { key: 'rules', kind: 'text', name: 'rules', parent: 'info', topic: 'Rules', overwrites: [] },
      { key: 'info', kind: 'category', name: 'Info', overwrites: [] },
    ],
  },
};

test('template planner orders dependencies and reconciles exact matches on retry', () => {
  const inventory: TemplateInventory = { guildId: 'guild', channels: [], roles: [] };
  const initial = previewServerTemplate(draft, inventory);
  assert.deepEqual(initial.entries.map(({ key, action }) => [key, action]), [
    ['reader', 'create'], ['info', 'create'], ['rules', 'create'],
  ]);
  inventory.roles.push({ id: 'r', name: 'Reader', managed: false, permissions: PermissionsBitField.Flags.ViewChannel });
  inventory.channels.push(
    { id: 'c', name: 'Info', type: ChannelType.GuildCategory, parentId: null, topic: '', overwrites: [] },
    { id: 't', name: 'rules', type: ChannelType.GuildText, parentId: 'c', topic: 'Rules', overwrites: [] },
  );
  const complete = previewServerTemplate(draft, inventory);
  assert.deepEqual(complete.entries.map(entry => entry.action), ['keep', 'keep', 'keep']);
  assert.notEqual(complete.fingerprint, initial.fingerprint);
  assert.notEqual(complete.fingerprint, previewServerTemplate(draft, { ...inventory, guildId: 'other' }).fingerprint);

  inventory.channels[1].topic = 'Existing description';
  assert.equal(previewServerTemplate(draft, inventory).entries[2].action, 'conflict');
  inventory.roles[0].managed = true;
  assert.equal(previewServerTemplate(draft, inventory).entries[0].action, 'conflict');
});

test('template application rejects stale reviews and a fresh retry keeps a successfully created role', async () => {
  const roles = new Map<string, { id: string; name: string; managed: boolean; permissions: PermissionsBitField }>();
  const writes: string[] = [];
  const guild = {
    id: 'guild',
    roles: {
      fetch: async () => roles,
      create: async () => {
        writes.push('role');
        const role = { id: 'r', name: 'Reader', managed: false, permissions: new PermissionsBitField(['ViewChannel']) };
        roles.set(role.id, role);
        return role;
      },
    },
    channels: {
      fetch: async () => new Map(),
      create: async () => { writes.push('channel'); throw new Error('Discord rejected the write'); },
    },
  } as unknown as Guild;
  const firstPreview = previewServerTemplate(draft, { guildId: 'guild', channels: [], roles: [] });
  assert.equal((await applyServerTemplate(guild, draft, 'stale')).status, 'stale');
  assert.deepEqual(writes, []);
  const first = await applyServerTemplate(guild, draft, firstPreview.fingerprint);
  assert.equal(first.status, 'partial');
  assert.deepEqual(first.entries.map(entry => entry.status), ['created', 'failed', 'skipped']);
  assert.equal((await applyServerTemplate(guild, draft, firstPreview.fingerprint)).status, 'stale');
  const next = previewServerTemplate(draft, {
    guildId: 'guild', channels: [],
    roles: [{ id: 'r', name: 'Reader', managed: false, permissions: PermissionsBitField.Flags.ViewChannel }],
  });
  const retry = await applyServerTemplate(guild, draft, next.fingerprint);
  assert.deepEqual(retry.entries.map(entry => entry.status), ['kept', 'failed', 'skipped']);
  assert.deepEqual(writes, ['role', 'channel', 'channel']);
});
