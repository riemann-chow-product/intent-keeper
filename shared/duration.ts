/**
 * One place for the session length rules, shared by the UI, the IPC layer and
 * the session state machine.
 *
 * Five minutes is the floor because a shorter window cannot produce a usable
 * switch report: the gate needs at least a couple of real decisions before the
 * numbers mean anything.
 */
export const MIN_SESSION_MINUTES = 5
export const MAX_SESSION_MINUTES = 600
export const DEFAULT_SESSION_MINUTES = 90

export function clampMinutes(value: number, fallback = DEFAULT_SESSION_MINUTES): number {
  const minutes = Math.round(Number(value))
  if (!Number.isFinite(minutes) || minutes <= 0) return fallback
  return Math.min(MAX_SESSION_MINUTES, Math.max(MIN_SESSION_MINUTES, minutes))
}

/** Short label used by the duration hint: `90 分钟` / `1 小时 30 分`. */
export function durationLabel(minutes: number): string {
  if (minutes >= 60) {
    const h = Math.floor(minutes / 60)
    const m = minutes % 60
    return m > 0 ? `${h} 小时 ${m} 分` : `${h} 小时`
  }
  return `${minutes} 分钟`
}
