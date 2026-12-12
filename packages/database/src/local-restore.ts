import { z } from 'zod';
import { createEmptyGuild, CURRENT_SCHEMA_VERSION } from './empty-guild.ts';
import { guildModulePatchSchema } from '../../shared/src/guild-modules.ts';
import { serverTemplateSchema } from '../../shared/src/server-template.ts';
import { portableTemplateSchema, templateLibraryLimit } from '../../shared/src/template-library.ts';

const guildConfig = z.object({
  guildId: z.string(),
  guildName: z.string().min(1).max(100),
  schemaVersion: z.number().int().min(1).max(CURRENT_SCHEMA_VERSION),
  modules: guildModulePatchSchema,
  serverTemplateDraft: z.strictObject({ revision: z.uuid(), template: serverTemplateSchema }).optional(),
  templateLibrary: z.array(portableTemplateSchema.safeExtend({ id: z.uuid() })).max(templateLibraryLimit).optional(),
});

const backupEnvelope = z.strictObject({
  exportedAt: z.iso.datetime(),
  schemaVersion: z.number().int().min(1).max(CURRENT_SCHEMA_VERSION),
  guilds: z.record(z.string(), guildConfig),
});

/** Rehearse a configuration-only restore into an empty local guild. */
export function prepareLocalGuildRestore(input: unknown, guildId: string) {
  const snapshot = backupEnvelope.parse(input);
  const keys = Object.keys(snapshot.guilds);
  const source = snapshot.guilds[guildId];
  if (keys.length !== 1 || keys[0] !== guildId || source?.guildId !== guildId ||
      source.schemaVersion !== snapshot.schemaVersion || !/^\d{17,20}$/.test(guildId)) {
    throw new Error('Provide a single-guild backup for the specified Discord server.');
  }
  const guild = createEmptyGuild(guildId, source.guildName);
  guild.modules = { ...guild.modules, ...source.modules };
  guild.serverTemplateDraft = source.serverTemplateDraft;
  guild.templateLibrary = source.templateLibrary;
  return { schemaVersion: CURRENT_SCHEMA_VERSION, adminAuth: null, guilds: { [guildId]: guild } };
}
