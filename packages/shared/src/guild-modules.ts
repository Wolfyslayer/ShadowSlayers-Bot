import { z } from 'zod';
import type { GuildModulesConfig } from './types.ts';

const moduleSchema = z.strictObject({
  discovery: z.boolean(), multilingual: z.boolean(), onboarding: z.boolean(),
  roles: z.boolean(), moderation: z.boolean(), automod: z.boolean(),
  logging: z.boolean(), progression: z.boolean(), recruitment: z.boolean(),
  tickets: z.boolean(), community: z.boolean(), clan: z.boolean(), scheduler: z.boolean(),
} satisfies Record<keyof GuildModulesConfig, z.ZodBoolean>);

export const guildModulePatchSchema = moduleSchema.partial();

export function createDisabledModules(): GuildModulesConfig {
  return {
    discovery: false, multilingual: false, onboarding: false, roles: false,
    moderation: false, automod: false, logging: false, progression: false,
    recruitment: false, tickets: false, community: false, clan: false, scheduler: false,
  };
}
