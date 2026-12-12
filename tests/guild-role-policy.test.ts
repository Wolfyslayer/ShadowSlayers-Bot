import assert from 'node:assert/strict';
import test from 'node:test';
import { allowsGuildRolePolicy, guildRolePolicySchema } from '../packages/permissions/src/discord-guild-access.ts';

test('role policies are scoped to one guild and do not match a role from another guild', () => {
  const role = '123456789012345678';
  const actor = { id: 'guild-a', name: 'A', owner: false, permissions: '32', roleIds: [role] };
  const rolePolicy = guildRolePolicySchema.parse({ 'settings.manage': [role] });
  assert.equal(allowsGuildRolePolicy({ guildId: 'guild-a', rolePolicy }, actor, 'settings.manage'), true);
  assert.equal(allowsGuildRolePolicy({ guildId: 'guild-b', rolePolicy }, actor, 'settings.manage'), false);
  assert.equal(allowsGuildRolePolicy({ guildId: 'guild-a', rolePolicy }, { ...actor, roleIds: [] }, 'settings.manage'), false);
  assert.equal(allowsGuildRolePolicy({ guildId: 'guild-a', rolePolicy }, { ...actor, roleIds: [], owner: true }, 'settings.manage'), true);
  assert.equal(guildRolePolicySchema.safeParse({ 'unknown.capability': [role] }).success, false);
  assert.equal(guildRolePolicySchema.safeParse({ 'settings.manage': ['Administrator'] }).success, false);
});
