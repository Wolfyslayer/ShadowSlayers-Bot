import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyGuild } from '../packages/database/src/empty-guild.ts';
import { prepareLocalGuildRestore } from '../packages/database/src/local-restore.ts';
import { loggingSettingsSchema, requiresRetentionConfirmation } from '../packages/shared/src/logging-retention.ts';

test('local restore accepts one matching guild and creates an empty operational state', () => {
  const id = '123456789012345678';
  const guild = createEmptyGuild(id, 'Restore exercise');
  guild.modules.community = true;
  const source = { ...guild, logs: [{ content: 'Private fixture' }], customCommands: [{ name: 'live-command' }] };
  const backup = { exportedAt: '2026-01-01T00:00:00.000Z', schemaVersion: guild.schemaVersion, guilds: { [id]: source } };
  const restored = prepareLocalGuildRestore(backup, id);
  assert.equal(restored.adminAuth, null);
  assert.equal(restored.guilds[id].modules.community, true);
  assert.deepEqual(restored.guilds[id].logs, []);
  assert.equal(restored.guilds[id].customCommands, undefined);
  const foreign = '223456789012345678';
  assert.throws(() => prepareLocalGuildRestore(backup, foreign));
  assert.throws(() => prepareLocalGuildRestore({ ...backup, guilds: { [id]: source, [foreign]: source } }, id));
  assert.throws(() => prepareLocalGuildRestore({ ...backup, schemaVersion: 999 }, id));
});

test('shortening retention requires confirmation of the current value and integer bounds', () => {
  assert.equal(loggingSettingsSchema.safeParse({ retentionDays: 7.5 }).success, false);
  assert.equal(loggingSettingsSchema.safeParse({ retentionDays: 0 }).success, false);
  assert.equal(requiresRetentionConfirmation(30, { retentionDays: 14 }), true);
  assert.equal(requiresRetentionConfirmation(30, { retentionDays: 14, confirmedFromRetentionDays: 60 }), true);
  assert.equal(requiresRetentionConfirmation(30, { retentionDays: 14, confirmedFromRetentionDays: 30 }), false);
  assert.equal(requiresRetentionConfirmation(30, { retentionDays: 60 }), false);
});
