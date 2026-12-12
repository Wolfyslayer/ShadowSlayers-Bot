import assert from 'node:assert/strict';
import test from 'node:test';
import { exportLibraryTemplate, portableTemplateSchema, starterTemplates } from '../packages/shared/src/template-library.ts';

test('portable templates reject guild snapshots, credentials and Discord IDs in structured fields', () => {
  const starter = starterTemplates[0];
  assert.equal(portableTemplateSchema.safeParse({ ...starter, guildId: '123456789012345678' }).success, false);
  assert.equal(portableTemplateSchema.safeParse({
    ...starter, template: { ...starter.template, members: [], token: 'fixture' },
  }).success, false);
  assert.equal(portableTemplateSchema.safeParse({
    ...starter, template: { ...starter.template, targets: { welcome: '123456789012345678' } },
  }).success, false);
  assert.deepEqual(exportLibraryTemplate({ ...starter, ...{ id: 'library-id' } }), starter);
});

test('starters are optional portable structures with no live-role or channel assignments', () => {
  assert.equal(starterTemplates.length, 4);
  for (const starter of starterTemplates) {
    assert.equal(portableTemplateSchema.safeParse(starter).success, true);
    assert.deepEqual(starter.template.roles, []);
    assert.equal(starter.template.targets, undefined);
  }
});
