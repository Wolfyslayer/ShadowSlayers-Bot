import assert from 'node:assert/strict';
import test from 'node:test';
import { executeMemberRoleChanges } from '../apps/bot/src/services/member-role-changes.ts';

test('role updates report completed steps and stop at the first Discord failure', async () => {
  const calls: string[] = [];
  const result = await executeMemberRoleChanges([
    { action: 'grant', roleName: 'new', reason: 'replace' },
    { action: 'remove', roleName: 'old', reason: 'replace' },
    { action: 'remove', roleName: 'other', reason: 'replace' },
  ], async ({ roleName }) => {
    calls.push(roleName);
    return roleName === 'old' ? { ok: false, error: 'denied' } : { ok: true };
  });
  assert.deepEqual(result, { ok: false, error: 'denied', appliedCount: 1 });
  assert.deepEqual(calls, ['new', 'old']);
});
