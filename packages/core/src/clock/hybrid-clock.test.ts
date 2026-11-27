import { describe, expect, it } from 'vitest'
import { compareHlc, initialTimestamp, receiveRemote, tickLocal } from './hybrid-clock.js'
import { HLC_MAX_COUNTER, parseDeviceId, type DeviceId, type HlcTimestamp } from '@fuzjay/protocol'

function deviceId(raw: string): DeviceId {
  const result = parseDeviceId(raw)
  if (!result.ok) throw new Error(`invalid test fixture device ID: ${result.error.code}`)
  return result.value
}

const LOCAL_DEVICE = deviceId('aaaaaaaaaaaaaaaa')
const REMOTE_DEVICE = deviceId('bbbbbbbbbbbbbbbb')

describe('tickLocal', () => {
  it('increases strictly even when the physical clock jumps back', () => {
    const first = tickLocal(initialTimestamp(LOCAL_DEVICE), 1_000)
    if (!first.ok) throw new Error(`first tickLocal failed: ${first.error.code}`)
    expect(first.value).toEqual({ wallMs: 1_000, counter: 0, device: LOCAL_DEVICE })

    const second = tickLocal(first.value, 500)
    if (!second.ok) throw new Error(`second tickLocal failed: ${second.error.code}`)
    expect(second.value).toEqual({ wallMs: 1_000, counter: 1, device: LOCAL_DEVICE })
    expect(compareHlc(first.value, second.value)).toBe(-1)
  })

  it('increments the logical counter when the physical clock does not advance', () => {
    const first = tickLocal(initialTimestamp(LOCAL_DEVICE), 7)
    if (!first.ok) throw new Error(`first tickLocal failed: ${first.error.code}`)
    const second = tickLocal(first.value, 7)
    if (!second.ok) throw new Error(`second tickLocal failed: ${second.error.code}`)
    expect(second.value.counter).toBe(1)
    expect(compareHlc(first.value, second.value)).toBe(-1)
  })
})

describe('receiveRemote drift protection', () => {
  it('returns FJ-HLC-001 when the remote leads by more than the limit', () => {
    const remote: HlcTimestamp = { wallMs: 10_000, counter: 0, device: REMOTE_DEVICE }
    const result = receiveRemote(initialTimestamp(LOCAL_DEVICE), remote, 1_000, {
      maxDriftMs: 500,
    })
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('expected receiveRemote to fail')
    expect(result.error.code).toBe('FJ-HLC-001')
  })

  it('accepts a remote that leads by exactly the limit', () => {
    const remote: HlcTimestamp = { wallMs: 10_000, counter: 0, device: REMOTE_DEVICE }
    const result = receiveRemote(initialTimestamp(LOCAL_DEVICE), remote, 9_500, {
      maxDriftMs: 500,
    })
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error(`expected receiveRemote to succeed: ${result.error.code}`)
    expect(compareHlc(remote, result.value)).toBe(-1)
  })
})

describe('counter overflow', () => {
  it('tickLocal returns FJ-HLC-002 when the counter exceeds the limit', () => {
    const last: HlcTimestamp = { wallMs: 1_000, counter: HLC_MAX_COUNTER, device: LOCAL_DEVICE }
    const result = tickLocal(last, 1_000)
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('expected tickLocal to fail')
    expect(result.error.code).toBe('FJ-HLC-002')
  })

  it('receiveRemote returns FJ-HLC-002 when the counter overflows after merging', () => {
    const last: HlcTimestamp = { wallMs: 1_000, counter: HLC_MAX_COUNTER, device: LOCAL_DEVICE }
    const remote: HlcTimestamp = { wallMs: 1_000, counter: 0, device: REMOTE_DEVICE }
    const result = receiveRemote(last, remote, 1_000, { maxDriftMs: 500 })
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('expected receiveRemote to fail')
    expect(result.error.code).toBe('FJ-HLC-002')
  })
})
