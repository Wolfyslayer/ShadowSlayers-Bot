import { z } from 'zod';

export const customCommandName = z.string().regex(/^[a-z][a-z0-9_-]{0,31}$/);
export const customCommandLimit = 20;
const snowflake = z.string().regex(/^\d{17,20}$/);
const variables = new Set(['user', 'server', 'channel']);
const text = (max: number) => z.string().trim().min(1).max(max).refine(value =>
  [...value.matchAll(/\{\{([^{}]*)\}\}/g)].every(([, name]) => variables.has(name)) &&
  !/[{}]/.test(value.replace(/\{\{(?:user|server|channel)\}\}/g, '')),
'Use only the variables {{user}}, {{server}} and {{channel}}.')
  .refine(value => !/\b[a-z][a-z0-9+.-]*:\/\/|\]\(/i.test(value), 'Use the dedicated HTTPS link field.');

const link = z.strictObject({
  label: z.string().trim().min(1).max(80),
  url: z.string().max(512).refine(value => {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password;
    } catch {
      return false;
    }
  }, 'Use an HTTPS URL without credentials.'),
});

export const customCommandPermission = z.enum(['ManageGuild', 'ManageMessages', 'ManageRoles']);
export const customCommandSchema = z.strictObject({
  description: z.string().trim().min(1).max(100),
  visibility: z.enum(['private', 'public']),
  response: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('text'), content: text(1200) }),
    z.strictObject({ type: z.literal('embed'), title: text(140), content: text(1800) }),
  ]),
  link: link.optional(),
  access: z.strictObject({
    permissions: z.array(customCommandPermission).max(3),
    roleIds: z.array(snowflake).max(10),
    channelIds: z.array(snowflake).max(10),
  }),
  action: z.strictObject({ type: z.enum(['grant_role', 'revoke_role']), roleId: snowflake }).optional(),
});

export type CustomCommand = z.infer<typeof customCommandSchema>;

export interface CustomCommandRecord {
  name: string;
  draft: { revision: string; definition: CustomCommand };
  published?: { revision: string; definition: CustomCommand };
}

export interface CustomCommandContext {
  user: string;
  server: string;
  channel: string;
}

export function renderCustomCommand(command: CustomCommand, context: CustomCommandContext) {
  const render = (value: string, limit: number) => value.replace(/\{\{(user|server|channel)\}\}/g, (_, key: keyof CustomCommandContext) =>
    context[key].replace(/[\\`*_~|@<>\[\]#]/g, character => `\\${character}`),
  ).slice(0, limit);
  const { response } = command;
  return {
    ...(response.type === 'text' ? { content: render(response.content, 2000) } : {
      embeds: [{ title: render(response.title, 256), description: render(response.content, 4096) }],
    }),
    allowedMentions: { parse: [] as never[], users: [], roles: [], repliedUser: false },
  };
}

export function allowsCustomCommand(
  command: CustomCommand,
  channelId: string,
  roles: ReadonlySet<string>,
  hasPermission: (permission: z.infer<typeof customCommandPermission>) => boolean,
): boolean {
  const { access } = command;
  return (!access.channelIds.length || access.channelIds.includes(channelId)) &&
    (!access.roleIds.length || access.roleIds.some(role => roles.has(role))) &&
    access.permissions.every(hasPermission);
}
