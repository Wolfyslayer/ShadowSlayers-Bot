import { z } from 'zod';

const snowflake = z.string().regex(/^\d{17,20}$/);
export const automationLimit = 8;
export const automationRuleSchema = z.strictObject({
  name: z.string().trim().min(1).max(64),
  enabled: z.boolean(),
  trigger: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('member_join') }),
    z.strictObject({ type: z.literal('message_equals'), channelId: snowflake, text: z.string().trim().min(1).max(100) }),
  ]),
  action: z.strictObject({ type: z.literal('send_message'), channelId: snowflake, text: z.string().trim().min(1).max(1000) }),
});
export type AutomationRule = z.infer<typeof automationRuleSchema>;
export interface SavedAutomation extends AutomationRule {
  id: string;
  revision: string;
}

export type AutomationEvent = {
  source: 'human' | 'bot' | 'webhook';
  key: string;
  occurredAt: number;
} & ({ type: 'member_join' } | { type: 'message_equals'; channelId: string; text: string });

export interface AutomationRun {
  id: string;
  ruleId: string;
  ruleName: string;
  startedAt: number;
  status: 'started' | 'sent' | 'failed';
}

export function automationMatches(rule: AutomationRule, event: AutomationEvent, now = Date.now()): boolean {
  if (!rule.enabled || event.source !== 'human' || !Number.isFinite(event.occurredAt) ||
      Math.abs(now - event.occurredAt) > 120_000) return false;
  const { trigger } = rule;
  if (trigger.type === 'member_join') return event.type === 'member_join';
  return event.type === 'message_equals' && trigger.channelId === event.channelId &&
    trigger.text.toLowerCase() === event.text.trim().toLowerCase();
}

export function insertAutomationRun(runs: readonly AutomationRun[], run: AutomationRun): AutomationRun[] | null {
  const recent = runs.filter(previous => previous.startedAt > run.startedAt - 60_000);
  if (runs.some(previous => previous.id === run.id) || recent.length >= 6 ||
      recent.some(previous => previous.ruleId === run.ruleId)) return null;
  return [run, ...runs].slice(0, 40);
}
