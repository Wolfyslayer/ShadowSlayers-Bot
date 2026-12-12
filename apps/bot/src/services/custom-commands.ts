import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, PermissionFlagsBits,
  type ChatInputCommandInteraction, type Guild, type GuildMember, type Role,
} from 'discord.js';
import type { DatabaseAdapter } from '../../../../packages/database/src/adapter.ts';
import { templatePermission } from '../../../../packages/shared/src/server-template.ts';
import {
  allowsCustomCommand, customCommandLimit, customCommandName, customCommandSchema, renderCustomCommand,
  type CustomCommandRecord,
} from '../../../../packages/shared/src/custom-command.ts';

const safeRolePermissions = templatePermission.options.reduce((mask, name) => mask | PermissionFlagsBits[name], 0n);

export function isSafeCustomRole(permissions: bigint, managed: boolean, everyone: boolean) {
  return !managed && !everyone && (permissions & ~safeRolePermissions) === 0n;
}

export function publishedCustomCommandDefinitions(records: readonly CustomCommandRecord[], reserved: ReadonlySet<string>) {
  const definitions = [];
  const names = new Set(reserved);
  for (const record of records.slice(0, customCommandLimit)) {
    if (!record.published || names.has(record.name) || !customCommandName.safeParse(record.name).success) continue;
    const command = customCommandSchema.safeParse(record.published.definition);
    if (!command.success) continue;
    names.add(record.name);
    const required = command.data.access.permissions.reduce((mask, name) => mask | PermissionFlagsBits[name], 0n) |
      (command.data.action ? PermissionFlagsBits.ManageRoles : 0n);
    definitions.push({ name: record.name, description: command.data.description,
      default_member_permissions: required ? required.toString() : null });
  }
  return definitions;
}

function canManageRole(guild: Guild, member: GuildMember, role: Role) {
  return member.permissions.has(PermissionFlagsBits.ManageRoles) &&
    (guild.ownerId === member.id || member.roles.highest.comparePositionTo(role) > 0) &&
    member.permissions.has(role.permissions.bitfield);
}

export async function executeCustomCommand(interaction: ChatInputCommandInteraction, guild: Guild, db: DatabaseAdapter) {
  const savedGuild = await db.getGuild(guild.id);
  const published = savedGuild?.customCommands?.find(command => command.name === interaction.commandName)?.published;
  const parsed = customCommandSchema.safeParse(published?.definition);
  const swedish = interaction.locale === 'sv-SE';
  const unavailable = swedish ? 'Kommandot är inte tillgängligt här.' : 'This command is not available here.';
  if (!published || !parsed.success || interaction.guildId !== guild.id || !interaction.memberPermissions || !interaction.member) {
    await interaction.reply({ content: unavailable, flags: MessageFlags.Ephemeral });
    return;
  }
  const command = parsed.data;
  const roles = interaction.member.roles;
  const roleIds = new Set(Array.isArray(roles) ? roles : roles.cache.keys());
  roleIds.add(guild.id);
  const hasPermission = (name: keyof typeof PermissionFlagsBits) => interaction.memberPermissions?.has(PermissionFlagsBits[name]) === true;
  if (!allowsCustomCommand(command, interaction.channelId, roleIds, hasPermission) ||
      (command.action && !hasPermission('ManageRoles'))) {
    await interaction.reply({ content: unavailable, flags: MessageFlags.Ephemeral });
    return;
  }

  await interaction.deferReply({ flags: command.visibility === 'private' ? MessageFlags.Ephemeral : undefined });
  if (command.action) {
    const action = command.action;
    const [actor, bot, guildRoles, currentGuild] = await Promise.all([
      guild.members.fetch({ user: interaction.user.id, force: true }),
      guild.members.fetchMe({ force: true }),
      guild.roles.fetch(),
      db.getGuild(guild.id),
    ]);
    const role = guildRoles.get(action.roleId);
    const current = currentGuild?.customCommands?.find(item => item.name === interaction.commandName)?.published;
    const channel = await guild.channels.fetch(interaction.channelId);
    if (!role || current?.revision !== published.revision ||
        !allowsCustomCommand(command, interaction.channelId, new Set(actor.roles.cache.keys()),
          name => channel?.permissionsFor(actor).has(PermissionFlagsBits[name]) === true) ||
        !isSafeCustomRole(role.permissions.bitfield, role.managed, role.id === guild.id) ||
        !canManageRole(guild, actor, role) || !canManageRole(guild, bot, role)) {
      await interaction.editReply({ content: unavailable, allowedMentions: { parse: [] } });
      return;
    }
    const audit = async (outcome: 'started' | 'succeeded' | 'failed') => db.appendAuditLog(guild.id, {
      id: `custom-${interaction.id}-${outcome}`, guildId: guild.id, category: 'role_change',
      actorId: actor.id, actorName: actor.user.username, targetId: role.id, targetName: role.name,
      summary: 'Custom command role action.',
      details: { command: interaction.commandName, revision: published.revision, action: action.type, outcome },
      createdAt: new Date().toISOString(),
    });
    await audit('started');
    const reason = `Custom command /${interaction.commandName} invoked by ${actor.id}`;
    try {
      if (action.type === 'grant_role') await actor.roles.add(role, reason);
      else await actor.roles.remove(role, reason);
    } catch (error) {
      await audit('failed');
      throw error;
    }
    await audit('succeeded');
  }

  const response = renderCustomCommand(command, {
    user: interaction.user.displayName, server: guild.name,
    channel: interaction.channel && 'name' in interaction.channel ? interaction.channel.name ?? '' : '',
  });
  const button = command.link && new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(command.link.label).setURL(command.link.url);
  await interaction.editReply({
    ...response,
    ...(button ? { components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button)] } : {}),
  });
}
