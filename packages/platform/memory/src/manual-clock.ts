import type { Clock } from '@fuzjay/contracts'

/** A clock the test drives by hand: nothing moves unless `advance` or `set` is called. */
export interface ManualClock extends Clock {
  advance(ms: number): void
  set(ms: number): void
}

export function createManualClock(startMs = 0): ManualClock {
  let current = startMs
  return {
    nowMs: () => current,
    advance: (ms) => {
      current += ms
    },
    set: (ms) => {
      current = ms
    },
  }
}
