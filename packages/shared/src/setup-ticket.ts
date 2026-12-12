import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const lifetimeMs = 5 * 60_000;
const discordId = /^\d{17,20}$/;

export interface SetupTicket {
  guildId: string;
  userId: string;
  nonce: string;
  expiresAt: number;
}

export function canRedeemSetupTicket(ticket: SetupTicket, userId: string, authorizedGuildIds: readonly string[], now = Date.now()): boolean {
  return ticket.expiresAt > now && ticket.userId === userId && authorizedGuildIds.includes(ticket.guildId);
}

function signature(payload: string, secret: string): Buffer {
  return createHmac('sha256', secret).update('shadowslayers:setup:v1:').update(payload).digest();
}

export function issueSetupTicket(guildId: string, userId: string, secret: string, now = Date.now()): string {
  if (secret.length < 32 || !discordId.test(guildId) || !discordId.test(userId)) {
    throw new Error('Invalid setup ticket configuration.');
  }
  const ticket: SetupTicket = {
    guildId, userId, nonce: randomBytes(24).toString('base64url'), expiresAt: now + lifetimeMs,
  };
  const payload = Buffer.from(JSON.stringify(ticket)).toString('base64url');
  return `${payload}.${signature(payload, secret).toString('base64url')}`;
}

export function verifySetupTicket(value: string, secret: string, now = Date.now()): SetupTicket | null {
  if (secret.length < 32 || value.length > 512 || !/^[\w-]+\.[\w-]{43}$/.test(value)) return null;
  const [payload, encoded] = value.split('.');
  const actual = Buffer.from(encoded, 'base64url');
  const expected = signature(payload, secret);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const ticket = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as SetupTicket;
    if (typeof ticket.guildId !== 'string' || !discordId.test(ticket.guildId) ||
        typeof ticket.userId !== 'string' || !discordId.test(ticket.userId) ||
        typeof ticket.nonce !== 'string' || !/^[\w-]{32}$/.test(ticket.nonce) ||
        !Number.isSafeInteger(ticket.expiresAt) || ticket.expiresAt <= now ||
        ticket.expiresAt > now + lifetimeMs) return null;
    return ticket;
  } catch {
    return null;
  }
}
