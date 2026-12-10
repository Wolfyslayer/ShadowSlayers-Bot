export function setupOutcome(response: {
  executionMode?: string;
  report?: { appliedCount?: number; failedCount?: number; skippedConflicts?: number };
}): 'verified' | 'partial' | 'unverified' {
  const { report } = response;
  if (response.executionMode !== 'live_discord' || !report ||
      typeof report.appliedCount !== 'number' || typeof report.failedCount !== 'number' ||
      typeof report.skippedConflicts !== 'number') return 'unverified';
  return report.failedCount || report.skippedConflicts ? 'partial' : 'verified';
}
