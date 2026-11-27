import {
  assert,
  constant,
  constantFrom,
  integer,
  property,
  record,
  type Arbitrary,
} from 'fast-check'
import { describe, expect, it } from 'vitest'
import { encodeHlc, parseDeviceId, type DeviceId, type EventMeta } from '@fuzjay/protocol'
import { compareEvents } from './event-order.js'

const NUM_RUNS = 500

function deviceId(raw: string): DeviceId {
  const parsed = parseDeviceId(raw)
  if (!parsed.ok) throw new Error(`invalid test device ID: ${raw}`)
  return parsed.value
}

const DEVICE_A = deviceId('aaaaaaaaaaaaaaaa')
const DEVICE_B = deviceId('bbbbbbbbbbbbbbbb')
const DEVICE_C = deviceId('cccccccccccccccc')

const DEVICES = [DEVICE_A, DEVICE_B, DEVICE_C] as const
const HLC_VALUES = [
  encodeHlc({ wallMs: 1_000, counter: 0, device: DEVICE_A }),
  encodeHlc({ wallMs: 1_000, counter: 1, device: DEVICE_A }),
  encodeHlc({ wallMs: 1_000, counter: 0, device: DEVICE_B }),
  encodeHlc({ wallMs: 1_001, counter: 0, device: DEVICE_C }),
] as const

const metaArbitrary: Arbitrary<EventMeta> = record({
  v: constant(1 as const),
  device: constantFrom(...DEVICES),
  seq: integer({ min: 1, max: 3 }),
  hlc: constantFrom(...HLC_VALUES),
})

const sameIdentity = (a: EventMeta, b: EventMeta): boolean =>
  a.hlc === b.hlc && a.device === b.device && a.seq === b.seq

describe('compareEvents', () => {
  it('h. is antisymmetric', () => {
    assert(
      property(metaArbitrary, metaArbitrary, (a, b) => {
        const ab = compareEvents(a, b)
        const ba = compareEvents(b, a)
        expect(ab + ba).toBe(0)
        expect(ab > 0).toBe(ba < 0)
        expect(ab < 0).toBe(ba > 0)
        expect(ab === 0).toBe(ba === 0)
        expect(ab === 0).toBe(sameIdentity(a, b))
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('h. is transitive', () => {
    assert(
      property(metaArbitrary, metaArbitrary, metaArbitrary, (a, b, c) => {
        if (compareEvents(a, b) <= 0 && compareEvents(b, c) <= 0) {
          expect(compareEvents(a, c)).toBeLessThanOrEqual(0)
        }
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('orders by HLC, then device, then sequence number', () => {
    const base: EventMeta = { v: 1, device: DEVICE_A, seq: 1, hlc: HLC_VALUES[0] }
    expect(compareEvents(base, { ...base, seq: 2 })).toBe(-1)
    expect(compareEvents({ ...base, seq: 2 }, base)).toBe(1)
    const sameStamp: EventMeta = { v: 1, device: DEVICE_A, seq: 1, hlc: HLC_VALUES[0] }
    expect(compareEvents(base, sameStamp)).toBe(0)

    const byDevice: EventMeta = { v: 1, device: DEVICE_B, seq: 1, hlc: HLC_VALUES[0] }
    expect(compareEvents(base, byDevice)).toBe(-1)
    expect(compareEvents(byDevice, base)).toBe(1)

    const laterHlc: EventMeta = { v: 1, device: DEVICE_C, seq: 1, hlc: HLC_VALUES[3] }
    expect(compareEvents(base, laterHlc)).toBe(-1)
  })

  it('h. gives a total order: every pair is comparable', () => {
    assert(
      property(metaArbitrary, metaArbitrary, (a, b) => {
        expect(compareEvents(a, b) <= 0 || compareEvents(b, a) <= 0).toBe(true)
      }),
      { numRuns: NUM_RUNS },
    )
  })
})
