import {
  array,
  assert,
  constantFrom,
  integer,
  nat,
  property,
  record,
  type Arbitrary,
} from 'fast-check'
import { describe, expect, it } from 'vitest'
import { compareHlc, initialTimestamp, receiveRemote, tickLocal } from './hybrid-clock.js'
import {
  decodeHlc,
  encodeHlc,
  HLC_MAX_COUNTER,
  HLC_MAX_WALL_MS,
  parseDeviceId,
  type DeviceId,
  type HlcTimestamp,
} from '@fuzjay/protocol'

const NUM_RUNS = 500
const DEVICE_ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789'

const deviceIdArbitrary: Arbitrary<DeviceId> = array(constantFrom(...Array.from(DEVICE_ID_CHARS)), {
  minLength: 16,
  maxLength: 16,
}).map((chars) => {
  const parsed = parseDeviceId(chars.join(''))
  if (!parsed.ok) throw new Error('generator produced an invalid device ID')
  return parsed.value
})

const timestampArbitrary: Arbitrary<HlcTimestamp> = record({
  wallMs: nat({ max: HLC_MAX_WALL_MS }),
  counter: integer({ min: 0, max: HLC_MAX_COUNTER }),
  device: deviceIdArbitrary,
})

/** Merge scenarios use small counters so tests focus on causal order, not the overflow path. */
const mergeTimestampArbitrary: Arbitrary<HlcTimestamp> = record({
  wallMs: nat({ max: HLC_MAX_WALL_MS }),
  counter: integer({ min: 0, max: HLC_MAX_COUNTER - 1_000 }),
  device: deviceIdArbitrary,
})

const nowSequenceArbitrary = array(nat({ max: HLC_MAX_WALL_MS }), { minLength: 1, maxLength: 100 })

function compareStrings(a: string, b: string): -1 | 0 | 1 {
  if (a === b) return 0
  return a < b ? -1 : 1
}

describe('HLC properties', () => {
  it('a. consecutive tickLocal calls increase strictly for any nowMs sequence', () => {
    assert(
      property(deviceIdArbitrary, nowSequenceArbitrary, (device, nows) => {
        let previous = initialTimestamp(device)
        for (const nowMs of nows) {
          const next = tickLocal(previous, nowMs)
          if (!next.ok) throw new Error(`tickLocal failed unexpectedly: ${next.error.code}`)
          expect(compareHlc(previous, next.value)).toBe(-1)
          previous = next.value
        }
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('b. a successful receiveRemote is strictly greater than both last and remote', () => {
    assert(
      property(
        mergeTimestampArbitrary,
        mergeTimestampArbitrary,
        nat({ max: HLC_MAX_WALL_MS }),
        (last, remote, nowMs) => {
          const result = receiveRemote(last, remote, nowMs, { maxDriftMs: HLC_MAX_WALL_MS })
          if (!result.ok) throw new Error(`receiveRemote failed unexpectedly: ${result.error.code}`)
          expect(compareHlc(last, result.value)).toBe(-1)
          expect(compareHlc(remote, result.value)).toBe(-1)
        },
      ),
      { numRuns: NUM_RUNS },
    )
  })

  it('c. compareHlc forms a total order', () => {
    assert(
      property(timestampArbitrary, timestampArbitrary, timestampArbitrary, (a, b, c) => {
        expect(compareHlc(a, a)).toBe(0)
        expect(compareHlc(b, b)).toBe(0)
        expect(compareHlc(c, c)).toBe(0)

        expect(compareHlc(a, b) + compareHlc(b, a)).toBe(0)
        expect(compareHlc(b, c) + compareHlc(c, b)).toBe(0)
        expect(compareHlc(a, c) + compareHlc(c, a)).toBe(0)

        if (compareHlc(a, b) <= 0 && compareHlc(b, c) <= 0) {
          expect(compareHlc(a, c)).toBeLessThanOrEqual(0)
        }
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('d. encodeHlc lexicographic order agrees with compareHlc', () => {
    assert(
      property(timestampArbitrary, timestampArbitrary, (a, b) => {
        expect(compareStrings(encodeHlc(a), encodeHlc(b))).toBe(compareHlc(a, b))
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('e. decodeHlc(encodeHlc(t)) equals t', () => {
    assert(
      property(timestampArbitrary, (timestamp) => {
        const decoded = decodeHlc(encodeHlc(timestamp))
        if (!decoded.ok) throw new Error(`decodeHlc failed unexpectedly: ${decoded.error.code}`)
        expect(decoded.value).toEqual(timestamp)
      }),
      { numRuns: NUM_RUNS },
    )
  })
})
