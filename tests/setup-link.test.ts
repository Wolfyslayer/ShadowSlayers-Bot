import assert from 'node:assert/strict';
import test from 'node:test';
import { createSetupLink, readSetupTicket } from '../packages/shared/src/setup-link.ts';

test('setup link preserves the hosted dashboard path and passes the ticket exclusively in the fragment', () => {
  const ticket = 'ticket.payload_signature';
  const link = new URL(createSetupLink('https://dashboard.example/bot/dashboard/', ticket));

  assert.equal(link.pathname, '/bot/dashboard/');
  assert.equal(link.search, '');
  assert.equal(readSetupTicket(link.hash), ticket);
  assert.equal(readSetupTicket(''), null);
});

test('setup link rejects insecure or decorated dashboard base URLs', () => {
  for (const url of [
    'http://dashboard.example/',
    'https://user:pass@dashboard.example/',
    'https://dashboard.example/?mode=setup',
    'https://dashboard.example/#setup',
  ]) {
    assert.throws(() => createSetupLink(url, 'ticket'), /Invalid dashboard URL/);
  }
});
