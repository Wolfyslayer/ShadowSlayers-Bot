import type { ScheduledTask } from './types.ts';

export const interruptedWorkGraceMs = 10 * 60_000;

export function isRunnableScheduledTask(task: ScheduledTask, now: number, includeInterrupted: boolean): boolean {
  if (task.status === 'pending') return Date.parse(task.runAt) <= now;
  const started = Date.parse(task.startedAt ?? task.runAt);
  return includeInterrupted && task.status === 'running' &&
    (!Number.isFinite(started) || started + interruptedWorkGraceMs <= now);
}

export type TaskVersion = Pick<ScheduledTask, 'status' | 'attempts'>;
