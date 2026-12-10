import assert from 'node:assert/strict';
import test from 'node:test';
import { hasCompleteLanguageChannels } from '../packages/shared/src/language-channel-result.ts';

test('language publishing requires IDs for the category and every distinct intended channel', () => {
  const first = { key: 'chat', name: 'chat', channelId: '123456789012345671' };
  const second = { key: 'info', name: 'info', channelId: '123456789012345672' };
  const result = { ok: true, categoryId: '123456789012345673', created: [first, second] };
  const keys = ['chat', 'info'];
  assert.equal(hasCompleteLanguageChannels(result, keys), true);
  assert.equal(hasCompleteLanguageChannels({ ...result, ok: false }, keys), false);
  assert.equal(hasCompleteLanguageChannels({ ...result, categoryId: null }, keys), false);
  assert.equal(hasCompleteLanguageChannels({ ...result, created: [first] }, keys), false);
  assert.equal(hasCompleteLanguageChannels({ ...result, created: [first, { ...second, channelId: null }] }, keys), false);
  assert.equal(hasCompleteLanguageChannels({ ...result, created: [first, { ...second, channelId: first.channelId }] }, keys), false);
});
