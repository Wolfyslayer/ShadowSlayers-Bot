import { z } from 'zod';

const retentionDays = z.number().int().min(7).max(365);
export const loggingSettingsSchema = z.strictObject({
  enabled: z.boolean().optional(),
  retentionDays: retentionDays.optional(),
  confirmedFromRetentionDays: retentionDays.optional(),
  channels: z.record(z.string(), z.string().max(100)).optional(),
});

export function requiresRetentionConfirmation(current: number, patch: z.infer<typeof loggingSettingsSchema>) {
  return patch.retentionDays !== undefined && patch.retentionDays < current &&
    patch.confirmedFromRetentionDays !== current;
}
