import assert from 'node:assert/strict';
import test from 'node:test';
import { commandsForModules } from '../apps/bot/src/commands/registry.ts';
import { createEmptyGuild } from '../packages/database/src/empty-guild.ts';

test('command listings show general commands and only enabled feature commands', () => {
  const modules = createEmptyGuild('test-guild', 'Test').modules;
  assert.ok(commandsForModules(modules).some((command) => command.name === 'help'));
  assert.ok(!commandsForModules(modules).some((command) => command.name === 'timeout'));
  assert.ok(commandsForModules({ ...modules, moderation: true }).some((command) => command.name === 'timeout'));
  assert.ok(!commandsForModules({ ...modules, moderation: true }).some((command) => command.name === 'setup'));
});
