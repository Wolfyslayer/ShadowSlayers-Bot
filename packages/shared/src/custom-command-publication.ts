import { createHmac, timingSafeEqual } from 'node:crypto';

type PublicationScope = { guildId: string; userId: string; name: string; revision: string };

export function issueCommandPreview(scope: PublicationScope, key: string, now = Date.now()): string {
  const expiry = now + 5 * 60_000;
  return `${expiry}.${previewSignature(scope, expiry, key)}`;
}

export function verifyCommandPreview(receipt: unknown, scope: PublicationScope, key: string, now = Date.now()): boolean {
  if (typeof receipt !== 'string' || !/^\d{13}\.[\w-]{43}$/.test(receipt)) return false;
  const [expires, signature] = receipt.split('.');
  const expiry = Number(expires);
  if (expiry <= now || expiry > now + 5 * 60_000) return false;
  return timingSafeEqual(Buffer.from(signature), Buffer.from(previewSignature(scope, expiry, key)));
}

function previewSignature({ guildId, userId, name, revision }: PublicationScope, expiry: number, key: string): string {
  return createHmac('sha256', key)
    .update(JSON.stringify(['custom-command-preview-v1', guildId, userId, name, revision, expiry]))
    .digest('base64url');
}
