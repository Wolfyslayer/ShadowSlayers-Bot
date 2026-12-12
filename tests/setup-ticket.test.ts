import assert from 'node:assert/strict';
import test from 'node:test';
import { canRedeemSetupTicket, issueSetupTicket, verifySetupTicket } from '../packages/shared/src/setup-ticket.ts';

test('setup tickets are guild and user bound, unique, signed and short lived', () => {
  const guildId = '123456789012345678';
  const userId = '223456789012345678';
  const secret = 'fixture-secret-for-ticket-tests-only';
  const now = 1760000000000;
  const token = issueSetupTicket(guildId, userId, secret, now);
  assert.notEqual(token, issueSetupTicket(guildId, userId, secret, now));
  assert.equal(verifySetupTicket(token, secret, now)?.guildId, guildId);
  assert.equal(verifySetupTicket(token, secret, now)?.userId, userId);
  assert.equal(verifySetupTicket(token, secret, now + 300_000), null);
  assert.equal(verifySetupTicket(token, secret + 'wrong', now), null);
  assert.equal(verifySetupTicket('x' + token, secret, now), null);
  const ticket = verifySetupTicket(token, secret, now);
  assert.ok(ticket);
  assert.equal(canRedeemSetupTicket(ticket, userId, [guildId], now), true);
  assert.equal(canRedeemSetupTicket(ticket, guildId, [guildId], now), false);
  assert.equal(canRedeemSetupTicket(ticket, userId, [userId], now), false);
  assert.equal(canRedeemSetupTicket(ticket, userId, [], now), false);
});
