import assert from 'node:assert/strict';
import test from 'node:test';
import { serverTemplateSchema, templateChannelAssignments, templateChannelOverwrites } from '../packages/shared/src/server-template.ts';

test('server templates accept an empty canvas and explicitly referenced categories and roles', () => {
  const empty = { version: 1, roles: [], channels: [] };
  assert.deepEqual(serverTemplateSchema.parse(empty), empty);
  assert.equal(serverTemplateSchema.safeParse({
    version: 1,
    roles: [{ key: 'reader', name: 'Reader', permissions: [] }],
    channels: [
      { key: 'info', name: 'Info', kind: 'category', overwrites: [] },
      { key: 'rules', name: 'rules', kind: 'text', parent: 'info', topic: 'Server rules', overwrites: [
        { role: 'reader', allow: ['ViewChannel'], deny: ['SendMessages'] },
      ] },
    ],
  }).success, true);
});

test('server templates reject privileged permissions and unsafe or unresolved references', () => {
  const template = {
    version: 1,
    roles: [{ key: 'reader', name: 'Reader', permissions: ['Administrator'] }],
    channels: [{
      key: 'voice', name: 'Voice', kind: 'voice', parent: 'voice', topic: 'Invalid',
      overwrites: [{ role: 'unknown', allow: ['Connect'], deny: ['Connect'] }],
    }],
  };
  const result = serverTemplateSchema.safeParse(template);
  assert.equal(result.success, false);
  assert.deepEqual((result.error?.issues ?? []).map(issue => issue.path.join('.')), [
    'roles.0.permissions.0',
  ]);
  const references = serverTemplateSchema.safeParse({ ...template, roles: [] });
  assert.deepEqual((references.error?.issues ?? []).map(issue => issue.path.join('.')), [
    'channels.0.parent', 'channels.0.topic', 'channels.0.overwrites.0.role', 'channels.0.overwrites.0',
  ]);
});

test('module channel assignments require enabled modules and text channels in the draft', () => {
  const template = serverTemplateSchema.parse({
    version: 1, roles: [],
    channels: [{ key: 'help', kind: 'text', name: 'help', overwrites: [] }],
    targets: { tickets: 'help' },
  });
  assert.throws(() => templateChannelAssignments(template, { tickets: false }, {}), /Enable the selected module/);
  assert.deepEqual(templateChannelAssignments(template, { tickets: true }, { tickets: 'existing-id' }), [
    { purpose: 'tickets', key: 'help', previousId: 'existing-id' },
  ]);
  assert.equal(serverTemplateSchema.safeParse({ ...template, targets: { tickets: 'foreign-channel' } }).success, false);
  assert.equal(serverTemplateSchema.safeParse({
    ...template, channels: [{ ...template.channels[0], kind: 'voice' }],
  }).success, false);
});

test('a child channel inherits restrictions unless it explicitly replaces a permission', () => {
  const template = serverTemplateSchema.parse({
    version: 1, roles: [],
    channels: [
      {
        key: 'secret', name: 'Secret', kind: 'category',
        overwrites: [{ role: '@everyone', allow: [], deny: ['ViewChannel', 'SendMessages'] }],
      },
      {
        key: 'updates', name: 'updates', kind: 'text', parent: 'secret',
        overwrites: [{ role: '@everyone', allow: ['SendMessages'], deny: [] }],
      },
    ],
  });
  assert.deepEqual(templateChannelOverwrites(template, template.channels[1]), [
    { role: '@everyone', allow: ['SendMessages'], deny: ['ViewChannel'] },
  ]);
});
