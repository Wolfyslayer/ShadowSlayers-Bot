import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { verifyDashboardSession } from '../packages/shared/src/dashboard-session.ts';

test('dashboard sessions require a finite expiry and an authorized selected guild', () => {
  const secret = 'fixture-session-signing-key';
  const now = 1760000000000;
  const guildId = '123456789012345678';
  const valid = { provider: 'discord_oauth', userId: '223456789012345678', username: 'test',
    authorizedGuildIds: [guildId], guildId, expiresAt: new Date(now + 1000).toISOString() };
  const signed = (payload: unknown) => {
    const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `${data}.${createHmac('sha256', secret).update(data).digest('base64url')}`;
  };
  assert.deepEqual(verifyDashboardSession(signed(valid), secret, now), valid);
  for (const patch of [
    { expiresAt: 'invalid' }, { expiresAt: new Date(now).toISOString() },
    { authorizedGuildIds: ['../foreign'] }, { guildId: '323456789012345678' },
  ]) assert.equal(verifyDashboardSession(signed({ ...valid, ...patch }), secret, now), null);
  assert.equal(verifyDashboardSession(signed(valid), 'another-key', now), null);
});
