import { createHmac, timingSafeEqual } from 'node:crypto';
import type { AuthUserSession } from './types.ts';

const discordId = /^\d{17,20}$/;

export function verifyDashboardSession(token: string, key: string, now = Date.now()): AuthUserSession | null {
  const match = /^([\w-]{1,65536})\.([\w-]{43})$/.exec(token);
  if (!match) return null;
  const [, data, received] = match;
  const expected = createHmac('sha256', key).update(data).digest('base64url');
  if (!timingSafeEqual(Buffer.from(received), Buffer.from(expected))) return null;

  try {
    const session = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as AuthUserSession;
    if (session?.provider !== 'discord_oauth' || !discordId.test(session.userId) ||
        typeof session.userId !== 'string' || typeof session.username !== 'string' ||
        !Array.isArray(session.authorizedGuildIds) ||
        !session.authorizedGuildIds.every(id => typeof id === 'string' && discordId.test(id)) ||
        (session.guildId !== undefined && !session.authorizedGuildIds.includes(session.guildId))) return null;
    const expiresAt = typeof session.expiresAt === 'string' ? Date.parse(session.expiresAt) : NaN;
    return Number.isFinite(expiresAt) && expiresAt > now ? session : null;
  } catch {
    return null;
  }
}
