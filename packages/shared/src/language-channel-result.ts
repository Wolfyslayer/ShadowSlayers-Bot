import type { BotControlResultMap } from './bot-control.ts';

export function hasCompleteLanguageChannels(
  result: BotControlResultMap['language.createChannels'],
  expectedKeys: readonly string[],
): boolean {
  const isDiscordId = (id: unknown): id is string => typeof id === 'string' && /^\d{17,20}$/.test(id);
  if (!result.ok || !isDiscordId(result.categoryId) ||
      !Array.isArray(result.created) || result.created.length !== expectedKeys.length) return false;
  const keys = new Set(result.created.map((channel) => channel.key));
  const ids = new Set(result.created.map((channel) => channel.channelId));
  return keys.size === expectedKeys.length && ids.size === expectedKeys.length &&
    expectedKeys.every((key) => keys.has(key)) && [...ids].every(isDiscordId);
}
