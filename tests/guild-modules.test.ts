import assert from 'node:assert/strict';
import test from 'node:test';
import { createDisabledModules, getGuildModuleManifest, guildModulePatchSchema, planGuildModuleChange } from '../packages/shared/src/guild-modules.ts';

test('guild module patches accept only known booleans and defaults are isolated', () => {
  const first = createDisabledModules();
  first.roles = true;
  assert.equal(createDisabledModules().roles, false);
  assert.deepEqual(guildModulePatchSchema.parse({ roles: true }), { roles: true });
  for (const input of [{ roles: 'false' }, { unknown: true }, [], null]) {
    assert.equal(guildModulePatchSchema.safeParse(input).success, false);
  }
});

test('every configured module has a manifest and strict enablement schema', () => {
  const modules = createDisabledModules();
  for (const id of Object.keys(modules) as (keyof typeof modules)[]) {
    const manifest = getGuildModuleManifest(id);
    assert.equal(manifest.enabledSchema.safeParse(false).success, true);
    assert.equal(manifest.enabledSchema.safeParse('false').success, false);
    assert.ok(manifest.dependencies.every((dependency) => dependency !== id && dependency in modules));
    assert.ok(Array.isArray(manifest.handlers));
    assert.ok(Array.isArray(manifest.migrations));
  }
});

test('scheduler requires community and disabling a dependency identifies the exact cascade', () => {
  const empty = createDisabledModules();
  assert.deepEqual(planGuildModuleChange(empty, { scheduler: true }).missing, ['community']);
  const enabled = planGuildModuleChange(empty, { community: true, scheduler: true });
  assert.deepEqual(enabled.missing, []);
  assert.equal(enabled.modules.scheduler, true);
  const disable = planGuildModuleChange(enabled.modules, { community: false });
  assert.deepEqual(disable.enabledDependents, ['scheduler']);
  assert.equal(disable.modules.scheduler, false);
  assert.equal(enabled.modules.scheduler, true);
  assert.deepEqual(planGuildModuleChange(enabled.modules, { roles: true }).enabledDependents, []);
});
