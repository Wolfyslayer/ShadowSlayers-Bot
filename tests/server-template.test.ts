import assert from 'node:assert/strict';
import test from 'node:test';
import { serverTemplateSchema } from '../packages/shared/src/server-template.ts';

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
