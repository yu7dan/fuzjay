import type { Clock } from '@fuzjay/contracts'

export function createSystemClock(): Clock {
  return {
    nowMs: () => Date.now(),
  }
}
