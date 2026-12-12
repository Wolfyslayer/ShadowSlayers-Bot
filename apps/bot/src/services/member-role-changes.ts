import type { BotControlPayloadMap, BotControlResultMap } from '../../../../packages/shared/src/bot-control.ts';

type Change = BotControlPayloadMap['member.applyRoleChanges']['changes'][number];

export async function executeMemberRoleChanges(
  changes: readonly Change[],
  apply: (change: Change) => Promise<{ ok: boolean; error?: string }>,
): Promise<BotControlResultMap['member.applyRoleChanges']> {
  let appliedCount = 0;
  for (const change of changes) {
    let result: Awaited<ReturnType<typeof apply>>;
    try {
      result = await apply(change);
    } catch {
      return { ok: false, appliedCount, error: 'Discord role update could not be verified. Check the member before retrying.' };
    }
    if (!result.ok) return { ...result, appliedCount };
    appliedCount++;
  }
  return { ok: true, appliedCount };
}
