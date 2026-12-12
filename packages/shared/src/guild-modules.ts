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
  commandRoots?: readonly string[];
  dependencies: readonly ModuleId[];
}

export const GUILD_MODULES: Readonly<Record<ModuleId, ModuleManifest>> = {
  discovery: { navigation: ['discovery', 'channels'], commandCategories: [], commandRoots: ['legacy-setup','permissions'], dependencies: [] },
  multilingual: { navigation: ['languages'], commandCategories: [], dependencies: [] },
  onboarding: { navigation: [], commandCategories: [], commandRoots: ['rules','onboarding'], dependencies: [] },
  roles: { navigation: ['roles'], commandCategories: ['Roles'], dependencies: [] },
  moderation: { navigation: ['moderation'], commandCategories: ['Moderation'], dependencies: [] },
  automod: { navigation: ['automod'], commandCategories: ['AutoMod'], dependencies: [] },
  logging: { navigation: ['logging'], commandCategories: [], dependencies: [] },
  progression: { navigation: ['statistics'], commandCategories: [], dependencies: [] },
  recruitment: { navigation: ['recruitment'], commandCategories: ['Recruitment'], dependencies: [] },
  tickets: { navigation: ['tickets', 'support'], commandCategories: ['Support'], dependencies: [] },
  community: { navigation: ['community', 'reusable-automations'], commandCategories: ['Community'], commandRoots: ['custom-response'], dependencies: [] },
  clan: { navigation: ['clan'], commandCategories: ['Clan'], dependencies: [] },
  scheduler: { navigation: [], commandCategories: [], dependencies: ['community'] },
};

const moduleEntries = Object.entries(GUILD_MODULES) as [ModuleId, ModuleManifest][];

interface ModuleRuntimeRequirements {
  intents: readonly string[];
  botPermissions: readonly string[];
  handlers: readonly string[];
  settingsFields: readonly (keyof import('./types.ts').GuildState)[];
}

const MODULE_RUNTIME: Record<ModuleId, ModuleRuntimeRequirements> = {
  discovery: { intents: ['Guilds'], botPermissions: [], handlers: ['guild.rescan'], settingsFields: ['discovery'] },
  multilingual: { intents: ['Guilds'], botPermissions: ['ManageChannels'], handlers: ['language.createChannels'], settingsFields: ['languages', 'translations'] },
  onboarding: { intents: ['GuildMessageReactions', 'GuildMembers'], botPermissions: ['ManageRoles', 'SendMessages', 'AddReactions', 'ReadMessageHistory'], handlers: ['rules.publish', 'MessageReactionAdd', 'MessageReactionRemove', 'onboarding:active_player'], settingsFields: ['onboarding'] },
  roles: { intents: ['GuildMembers'], botPermissions: ['ManageRoles', 'SendMessages'], handlers: ['rolePanel.publish', 'rolepanel:*'], settingsFields: ['rolePanels'] },
  moderation: { intents: ['GuildMembers'], botPermissions: ['BanMembers', 'KickMembers', 'ModerateMembers', 'ManageChannels', 'ManageMessages', 'ManageRoles'], handlers: ['moderation.execute'], settingsFields: [] },
  automod: { intents: ['GuildMessages', 'MessageContent'], botPermissions: ['ManageMessages'], handlers: ['MessageCreate'], settingsFields: ['automod'] },
  logging: { intents: [], botPermissions: [], handlers: ['audit storage and retention'], settingsFields: ['logging'] },
  progression: { intents: ['GuildMessages', 'MessageContent'], botPermissions: [], handlers: ['MessageCreate'], settingsFields: ['progression'] },
  recruitment: { intents: [], botPermissions: [], handlers: [], settingsFields: ['recruitmentForms'] },
  tickets: { intents: [], botPermissions: [], handlers: [], settingsFields: [] },
  community: { intents: ['GuildMessages', 'MessageContent'], botPermissions: ['SendMessages'], handlers: ['MessageCreate', 'community scheduled tasks'], settingsFields: ['customResponses', 'automationRules'] },
  clan: { intents: ['Guilds', 'GuildMembers'], botPermissions: ['ManageRoles', 'ManageChannels'], handlers: ['guild.setup', 'setup:*', 'member.applyRoleChanges'], settingsFields: ['games', 'gamingClasses'] },
  scheduler: { intents: [], botPermissions: [], handlers: ['community scheduled tasks'], settingsFields: [] },
};

export function getGuildModuleManifest(id: ModuleId) {
  return {
    ...GUILD_MODULES[id],
    ...MODULE_RUNTIME[id],
    enabledSchema: moduleSchema.shape[id],
    migrations: [] as readonly string[],
  };
}

export function moduleForNavigation(tab: string): ModuleId | undefined {
  return moduleEntries.find(([, manifest]) => manifest.navigation.includes(tab))?.[0];
}

export function moduleForCommand(name: string, category: string): ModuleId | undefined {
  const root = name.split(' ')[0];
  return moduleEntries.find(([, manifest]) => manifest.commandRoots?.includes(root))?.[0] ??
    moduleEntries.find(([, manifest]) => manifest.commandCategories.includes(category))?.[0];
}

export function createDisabledModules(): GuildModulesConfig {
  return {
    discovery: false, multilingual: false, onboarding: false, roles: false,
    moderation: false, automod: false, logging: false, progression: false,
    recruitment: false, tickets: false, community: false, clan: false, scheduler: false,
  };
}

export interface BuiltInCommandOption {
  root: string;
  requiredModules: ModuleId[];
  subcommands: string[];
}

export interface GuildFeaturePatch {
  modules?: Partial<GuildModulesConfig>;
  confirmedDependents?: ModuleId[];
  command?: { root: string; enabled: boolean };
  rolePolicy?: import('./types.ts').GuildState['rolePolicy'];
}

export function planGuildModuleChange(current: GuildModulesConfig, patch: Partial<GuildModulesConfig>) {
  const modules = { ...current, ...patch };
  const enabledDependents: ModuleId[] = [];
  const missing: ModuleId[] = [];
  for (const [id, manifest] of moduleEntries) {
    for (const dependency of manifest.dependencies) {
      if (!modules[dependency] && patch[id] === true) missing.push(dependency);
      if (current[id] && current[dependency] && !modules[dependency]) {
        enabledDependents.push(id);
        modules[id] = false;
      }
    }
  }
  return { modules, enabledDependents, missing };
}
