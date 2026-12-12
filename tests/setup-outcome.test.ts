import assert from 'node:assert/strict';
import test from 'node:test';
import { setupOutcome } from '../src/lib/setup-outcome.ts';

test('setup feedback requires a verified live report and identifies partial execution', () => {
  const success = { appliedCount: 2, failedCount: 0, skippedConflicts: 0 };
  assert.equal(setupOutcome({ executionMode: 'standby', report: success }), 'unverified');
  assert.equal(setupOutcome({ executionMode: 'live_discord' }), 'unverified');
  assert.equal(setupOutcome({ executionMode: 'live_discord', report: success }), 'verified');
  assert.equal(setupOutcome({ executionMode: 'live_discord', report: { ...success, failedCount: 1 } }), 'partial');
  assert.equal(setupOutcome({ executionMode: 'live_discord', report: { ...success, skippedConflicts: 1 } }), 'partial');
});
