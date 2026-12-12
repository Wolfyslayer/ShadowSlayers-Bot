import assert from 'node:assert/strict';
import test from 'node:test';
import { allowsCustomCommand, customCommandName, customCommandSchema, renderCustomCommand } from '../packages/shared/src/custom-command.ts';

const guildRole = '123456789012345678';
const channelId = '223456789012345678';
const valid = {
  description: 'Say hello',
  visibility: 'private',
  response: { type: 'text', content: 'Hello {{user}} @everyone' },
  access: { permissions: ['ManageMessages'], roleIds: [guildRole], channelIds: [channelId] },
};

test('custom command renderer uses only bounded variables and suppresses all mentions', () => {
  const command = customCommandSchema.parse(valid);
  const response = renderCustomCommand(command, { user: '<@fake>', server: 'Guild', channel: 'general' });
  assert.ok('content' in response);
  assert.match(response.content!, /\\<\\@fake\\>/);
  assert.deepEqual(response.allowedMentions.parse, []);
  assert.equal(customCommandName.safeParse('Unsafe name').success, false);
  assert.equal(customCommandSchema.safeParse({ ...valid, response: { type: 'text', content: '{{token}}' } }).success, false);
  assert.equal(customCommandSchema.safeParse({ ...valid, link: { label: 'Open', url: 'https://user:pass@example.org' } }).success, false);
  assert.equal(customCommandSchema.safeParse({ ...valid, action: { type: 'script', roleId: guildRole } }).success, false);
});

test('custom command access requires matching channel, role and permissions together', () => {
  const command = customCommandSchema.parse(valid);
  assert.equal(allowsCustomCommand(command, channelId, new Set([guildRole]), () => true), true);
  assert.equal(allowsCustomCommand(command, 'other', new Set([guildRole]), () => true), false);
  assert.equal(allowsCustomCommand(command, channelId, new Set(), () => true), false);
  assert.equal(allowsCustomCommand(command, channelId, new Set([guildRole]), () => false), false);
});

test('publication receipts are scoped to the exact user, guild, command and unexpired draft', async () => {
  const { issueCommandPreview, verifyCommandPreview } = await import('../packages/shared/src/custom-command-publication.ts');
  const scope = { guildId: 'guild', userId: 'user', name: 'hello', revision: 'draft' };
  const secret = 'fixture-preview-key';
  const now = 1760000000000;
  const receipt = issueCommandPreview(scope, secret, now);
  assert.equal(verifyCommandPreview(receipt, scope, secret, now), true);
  for (const key of Object.keys(scope) as (keyof typeof scope)[]) {
    assert.equal(verifyCommandPreview(receipt, { ...scope, [key]: 'other' }, secret, now), false);
  }
  assert.equal(verifyCommandPreview(receipt, scope, secret, now + 300_000), false);
});

test('Discord registration publishes saved versions only and reserves built-in names', async () => {
  const { publishedCustomCommandDefinitions } = await import('../apps/bot/src/services/custom-commands.ts');
  const definition = customCommandSchema.parse(valid);
  const draft = { revision: 'draft', definition: { ...definition, description: 'Unpublished edit' } };
  const published = { revision: 'published', definition };
  assert.deepEqual(publishedCustomCommandDefinitions([
    { name: 'hello', draft, published },
    { name: 'help', draft, published },
    { name: 'work-in-progress', draft },
  ], new Set(['help'])).map(({ name, description }) => [name, description]), [['hello', 'Say hello']]);
});

test('custom role actions reject managed and privileged roles and the everyone role', async () => {
  const { isSafeCustomRole } = await import('../apps/bot/src/services/custom-commands.ts');
  const { PermissionFlagsBits } = await import('discord.js');
  assert.equal(isSafeCustomRole(PermissionFlagsBits.ViewChannel, false, false), true);
  assert.equal(isSafeCustomRole(PermissionFlagsBits.Administrator, false, false), false);
  assert.equal(isSafeCustomRole(PermissionFlagsBits.ManageRoles, false, false), false);
  assert.equal(isSafeCustomRole(0n, true, false), false);
  assert.equal(isSafeCustomRole(0n, false, true), false);
  assert.equal(customCommandSchema.safeParse({
    ...valid, response: { type: 'text', content: '[Click here](http://example.org)' },
  }).success, false);
});
