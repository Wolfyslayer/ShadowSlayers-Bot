import assert from 'node:assert/strict';
import test from 'node:test';
import { createDisabledModules, guildModulePatchSchema } from '../packages/shared/src/guild-modules.ts';

test('guild module patches accept only known booleans and defaults are isolated', () => {
  const first = createDisabledModules();
  first.roles = true;
  assert.equal(createDisabledModules().roles, false);
  assert.deepEqual(guildModulePatchSchema.parse({ roles: true }), { roles: true });
  for (const input of [{ roles: 'false' }, { unknown: true }, [], null]) {
    assert.equal(guildModulePatchSchema.safeParse(input).success, false);
  }
});
