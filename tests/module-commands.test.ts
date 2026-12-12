import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDiscordSlashCommandsJson, commandsForModules } from '../apps/bot/src/commands/registry.ts';
import { createEmptyGuild } from '../packages/database/src/empty-guild.ts';

test('command listings show general commands and only enabled feature commands', () => {
  const modules = createEmptyGuild('test-guild', 'Test').modules;
  assert.ok(commandsForModules(modules).some((command) => command.name === 'help'));
  assert.ok(!commandsForModules(modules).some((command) => command.name === 'timeout'));
  assert.ok(commandsForModules({ ...modules, moderation: true }).some((command) => command.name === 'timeout'));
  assert.ok(!commandsForModules({ ...modules, moderation: true }).some((command) => command.name === 'legacy-setup'));
  assert.ok(commandsForModules(modules).some((command) => command.name === 'setup'));
  const cleanPayload = buildDiscordSlashCommandsJson(commandsForModules(modules));
  const moderationPayload = buildDiscordSlashCommandsJson(commandsForModules({ ...modules, moderation: true }));
  assert.ok(!cleanPayload.some((command) => command.name === 'timeout'));
  assert.ok(moderationPayload.some((command) => command.name === 'timeout'));
});

test('guild command choices hide an entire command root and preserve setup', () => {
  const modules = { ...createEmptyGuild('test-guild', 'Test').modules, roles: true, discovery: true };
  const enabled = commandsForModules(modules);
  assert.ok(enabled.some(command => command.name.startsWith('roles ')));
  assert.ok(!enabled.some(command => command.name === 'legacy-setup'));
  assert.ok(commandsForModules({ ...modules, clan: true }).some(command => command.name === 'legacy-setup'));
  const disabled = commandsForModules(modules, ['roles', 'help', 'setup']);
  assert.ok(disabled.some(command => command.name === 'setup'));
  assert.ok(!disabled.some(command => ['roles', 'help'].includes(command.name.split(' ')[0])));
  assert.ok(!buildDiscordSlashCommandsJson(disabled).some(command => command.name === 'roles'));
  assert.ok(commandsForModules(modules).some(command => command.name === 'help'));
});
