import assert from 'node:assert/strict';
import test from 'node:test';
import { isBotAvailableForGuild, isVerifiedPublication, type BotControlCommand } from '../packages/shared/src/bot-control.ts';
import {
  signBotControlCommand,
  signBotControlResult,
  verifyBotControlCommand,
  verifyBotControlResult,
} from '../packages/shared/src/bot-control-signature.ts';

test('Discord publication requires an identified message as well as a success result', () => {
  assert.equal(isVerifiedPublication({ ok: true, messageId: '123456789012345678' }), true);
  assert.equal(isVerifiedPublication({ ok: true }), false);
  assert.equal(isVerifiedPublication({ ok: true, messageId: 'unknown' }), false);
  assert.equal(isVerifiedPublication({ ok: false, messageId: '123456789012345678' }), false);
});

test('Discord dispatch rejects offline, stale, standby and other-guild runtimes', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const live = { connected: true, mode: 'live_gateway', guildIds: ['a'], updatedAt: new Date(now).toISOString() } as const;
  assert.equal(isBotAvailableForGuild({ ...live, guildIds: ['a'] }, 'a', now), true);
  assert.equal(isBotAvailableForGuild({ ...live, guildIds: ['b'] }, 'a', now), false);
  assert.equal(isBotAvailableForGuild({ ...live, guildIds: ['a'], connected: false }, 'a', now), false);
  assert.equal(isBotAvailableForGuild({ ...live, guildIds: ['a'], mode: 'standby_no_token' }, 'a', now), false);
  assert.equal(isBotAvailableForGuild({ ...live, guildIds: ['a'] }, 'a', now + 30_001), false);
});

test('bot-control signatures authenticate immutable command fields and reject payload changes', () => {
  const command: BotControlCommand<'moderation.execute'> = {
    id: 'command-signature-001',
    guildId: 'guild-signature-1',
    operation: 'moderation.execute',
    payload: {
      action: 'timeout',
      targetUserId: '123456789012345678',
      reason: 'initial reason',
      durationMinutes: 10,
      channelName: 'general',
    },
    actorUserId: '987654321098765432',
    actorUsername: 'moderator',
    signature: '',
    status: 'queued',
    createdAt: '2026-01-01T00:00:00.000Z',
    expiresAt: '2026-01-01T00:01:00.000Z',
  };
  const secret = 'a sufficiently long bot-control secret for testing';
  command.signature = signBotControlCommand(command, secret);
  assert.equal(verifyBotControlCommand(command, secret), true);
  assert.equal(verifyBotControlCommand({
    ...command,
    status: 'processing',
    workerId: 'worker',
    claimedAt: '2026-01-01T00:00:01.000Z',
  }, secret), true);

  const changed = {
    ...command,
    payload: { ...command.payload, reason: 'altered reason' },
  };
  assert.equal(verifyBotControlCommand(changed, secret), false);
  assert.equal(verifyBotControlCommand(command, 'different secret'), false);

  const completed = {
    ...command,
    result: { ok: true },
    resultSignature: signBotControlResult(command, { ok: true }, secret),
  };
  assert.equal(verifyBotControlResult(completed, secret), true);
  assert.equal(verifyBotControlResult({ ...completed, result: { ok: false } }, secret), false);
});
