import { z } from 'zod';
import type { GuildModulesConfig } from './types.ts';

const moduleSchema = z.strictObject({
  discovery: z.boolean(), multilingual: z.boolean(), onboarding: z.boolean(),
  roles: z.boolean(), moderation: z.boolean(), automod: z.boolean(),
  logging: z.boolean(), progression: z.boolean(), recruitment: z.boolean(),
  tickets: z.boolean(), community: z.boolean(), clan: z.boolean(), scheduler: z.boolean(),
} satisfies Record<keyof GuildModulesConfig, z.ZodBoolean>);

export const guildModulePatchSchema = moduleSchema.partial();

type ModuleId = keyof GuildModulesConfig;
interface ModuleManifest {
  navigation: readonly string[];
  commandCategories: readonly string[];
  dependencies: readonly ModuleId[];
}

export const GUILD_MODULES: Readonly<Record<ModuleId, ModuleManifest>> = {
  discovery: { navigation: ['discovery', 'channels'], commandCategories: [], dependencies: [] },
  multilingual: { navigation: ['languages'], commandCategories: [], dependencies: [] },
  onboarding: { navigation: [], commandCategories: [], dependencies: [] },
  roles: { navigation: ['roles'], commandCategories: ['Roles'], dependencies: [] },
  moderation: { navigation: ['moderation'], commandCategories: ['Moderation'], dependencies: [] },
  automod: { navigation: ['automod'], commandCategories: ['AutoMod'], dependencies: [] },
  logging: { navigation: ['logging'], commandCategories: [], dependencies: [] },
  progression: { navigation: ['statistics'], commandCategories: [], dependencies: [] },
  recruitment: { navigation: ['recruitment'], commandCategories: ['Recruitment'], dependencies: [] },
  tickets: { navigation: ['tickets', 'support'], commandCategories: ['Support'], dependencies: [] },
  community: { navigation: ['community'], commandCategories: ['Community'], dependencies: [] },
  clan: { navigation: ['clan'], commandCategories: ['Clan'], dependencies: [] },
  scheduler: { navigation: [], commandCategories: [], dependencies: [] },
};

const moduleEntries = Object.entries(GUILD_MODULES) as [ModuleId, ModuleManifest][];

export function moduleForNavigation(tab: string): ModuleId | undefined {
  return moduleEntries.find(([, manifest]) => manifest.navigation.includes(tab))?.[0];
}

export function moduleForCommandCategory(category: string): ModuleId | undefined {
  return moduleEntries.find(([, manifest]) => manifest.commandCategories.includes(category))?.[0];
}

export function createDisabledModules(): GuildModulesConfig {
  return {
    discovery: false, multilingual: false, onboarding: false, roles: false,
    moderation: false, automod: false, logging: false, progression: false,
    recruitment: false, tickets: false, community: false, clan: false, scheduler: false,
  };
}
