import assert from 'node:assert/strict';
import test from 'node:test';
import { automationMatches, automationRuleSchema, insertAutomationRun, type AutomationRun } from '../packages/shared/src/guild-automation.ts';

const channelId = '123456789012345678';
const rule = automationRuleSchema.parse({
  name: 'Help', enabled: true,
  trigger: { type: 'message_equals', channelId, text: 'help' },
  action: { type: 'send_message', channelId, text: 'Ask a moderator' },
});

test('automations reject bot and webhook feedback, expired events and foreign channels', () => {
  const event = { type: 'message_equals', source: 'human', key: 'event', occurredAt: 200_000, channelId, text: ' Help ' } as const;
  assert.equal(automationMatches(rule, event, 200_001), true);
  assert.equal(automationMatches(rule, { ...event, source: 'bot' }, 200_001), false);
  assert.equal(automationMatches(rule, { ...event, source: 'webhook' }, 200_001), false);
  assert.equal(automationMatches(rule, { ...event, channelId: 'other' }, 200_001), false);
  assert.equal(automationMatches(rule, event, 320_001), false);
  assert.equal(automationRuleSchema.safeParse({ ...rule, action: { type: 'script', code: 'example' } }).success, false);
});

test('automation history guards duplicate events and rule and guild rate budgets', () => {
  const run: AutomationRun = { id: 'event', ruleId: 'rule', ruleName: 'Help', status: 'started', startedAt: 200_000 };
  assert.equal(insertAutomationRun([run], { ...run, startedAt: 300_000 }), null);
  assert.equal(insertAutomationRun([run], { ...run, id: 'next', startedAt: 200_001 }), null);
  assert.equal(insertAutomationRun([run], { ...run, id: 'next', startedAt: 260_001 })?.length, 2);
  const recent = Array.from({ length: 6 }, (_, index) => ({ ...run, id: String(index), ruleId: String(index) }));
  assert.equal(insertAutomationRun(recent, { ...run, startedAt: 200_001 }), null);
});
