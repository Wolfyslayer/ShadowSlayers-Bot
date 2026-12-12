import { createHash } from 'node:crypto';
import { ChannelType, type Guild } from 'discord.js';
import type { DatabaseAdapter } from '../../../../packages/database/src/adapter.ts';
import { automationMatches, automationRuleSchema, type AutomationEvent } from '../../../../packages/shared/src/guild-automation.ts';
import type { GuildState } from '../../../../packages/shared/src/types.ts';

export async function runGuildAutomations(db: DatabaseAdapter, guild: Guild, state: GuildState, event: AutomationEvent) {
  if (state.guildId !== guild.id || !state.modules.community || !db.reserveAutomationRun || !db.finishAutomationRun) return;
  for (const rule of state.automationRules ?? []) {
    const definition = automationRuleSchema.safeParse({
      name: rule.name, enabled: rule.enabled, trigger: rule.trigger, action: rule.action,
    });
    if (!definition.success || !automationMatches(definition.data, event)) continue;
    const id = createHash('sha256').update(JSON.stringify([guild.id, rule.id, event.type, event.key])).digest('hex');
    if (!await db.reserveAutomationRun(guild.id, rule.id, rule.revision, id)) continue;

    let status: 'sent' | 'failed' = 'failed';
    try {
      const channel = await guild.channels.fetch(definition.data.action.channelId);
      if (channel?.type === ChannelType.GuildText || channel?.type === ChannelType.GuildAnnouncement) {
        await channel.send({ content: definition.data.action.text, allowedMentions: { parse: [] } });
        status = 'sent';
      }
    } finally {
      await db.finishAutomationRun(guild.id, id, status);
    }
  }
}
