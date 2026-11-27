import { describe, expect, it } from 'vitest'
import { createManualClock } from './manual-clock.js'

describe('createManualClock', () => {
  it('starts at zero by default and never advances on its own', () => {
    const clock = createManualClock()
    expect(clock.nowMs()).toBe(0)
    expect(clock.nowMs()).toBe(0)
  })

  it('accepts a starting time', () => {
    expect(createManualClock(1_700_000_000_000).nowMs()).toBe(1_700_000_000_000)
  })

  it('advances by the given number of milliseconds', () => {
    const clock = createManualClock(1_000)
    clock.advance(250)
    expect(clock.nowMs()).toBe(1_250)
    clock.advance(-1_000)
    expect(clock.nowMs()).toBe(250)
  })

  it('sets an absolute time', () => {
    const clock = createManualClock(1_000)
    clock.set(42)
    expect(clock.nowMs()).toBe(42)
  })
})
