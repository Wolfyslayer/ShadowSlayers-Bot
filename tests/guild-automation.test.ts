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

test('Discord adapter sends only after a guild-scoped claim and suppresses mentions', async () => {
  const { runGuildAutomations } = await import('../apps/bot/src/services/guild-automation.ts');
  const { createEmptyGuild } = await import('../packages/database/src/empty-guild.ts');
  const { ChannelType } = await import('discord.js');
  const state = createEmptyGuild('guild-a', 'Guild A');
  state.modules.community = true;
  state.automationRules = [{ ...rule, id: 'help-rule', revision: 'version' }];
  const payloads: unknown[] = [];
  let claimed = false;
  const outcomes: string[] = [];
  const db = {
    reserveAutomationRun: async (guildId: string) => {
      assert.equal(guildId, 'guild-a');
      if (claimed) return false;
      claimed = true;
      return true;
    },
    finishAutomationRun: async (_guild: string, _key: string, status: string) => { outcomes.push(status); },
  } as unknown as import('../packages/database/src/adapter.ts').DatabaseAdapter;
  const guild = { id: 'guild-a', channels: { fetch: async (id: string) => {
    assert.equal(id, channelId);
    return { type: ChannelType.GuildText, send: async (payload: unknown) => { payloads.push(payload); } };
  } } } as unknown as import('discord.js').Guild;
  const event = { type: 'message_equals', source: 'human', occurredAt: Date.now(), key: 'event', channelId, text: 'help' } as const;

  await runGuildAutomations(db, guild, { ...state, guildId: 'other' }, event);
  assert.equal(claimed, false);
  await runGuildAutomations(db, guild, state, event);
  await runGuildAutomations(db, guild, state, event);
  assert.deepEqual(payloads, [{ content: 'Ask a moderator', allowedMentions: { parse: [] } }]);
  assert.deepEqual(outcomes, ['sent']);
});
