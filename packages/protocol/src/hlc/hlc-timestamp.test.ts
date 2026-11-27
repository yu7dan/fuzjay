import { InvariantError } from '@fuzjay/std'
import { describe, expect, it } from 'vitest'
import { parseDeviceId, type DeviceId } from '../ids/index.js'
import {
  decodeHlc,
  encodeHlc,
  HLC_MAX_COUNTER,
  HLC_MAX_WALL_MS,
  isEncodableHlc,
  type HlcTimestamp,
} from './hlc-timestamp.js'

function deviceId(raw: string): DeviceId {
  const result = parseDeviceId(raw)
  if (!result.ok) throw new Error(`invalid test fixture device ID: ${result.error.code}`)
  return result.value
}

const DEVICE = deviceId('abcdef0123456789')

function expectDecodeError(encoded: string, code: 'FJ-HLC-003' | 'FJ-PROTO-001'): void {
  const result = decodeHlc(encoded)
  expect(result.ok).toBe(false)
  if (result.ok) throw new Error(`expected decoding to fail: ${encoded}`)
  expect(result.error.code).toBe(code)
}

describe('encodeHlc', () => {
  it('emits a fixed-width 12.4 string', () => {
    expect(encodeHlc({ wallMs: 0, counter: 0, device: DEVICE })).toBe(
      '000000000000.0000.abcdef0123456789',
    )
    expect(encodeHlc({ wallMs: 0xabc, counter: 0x1f, device: DEVICE })).toBe(
      '000000000abc.001f.abcdef0123456789',
    )
  })
})

describe('isEncodableHlc boundaries', () => {
  const encodable: { label: string; wallMs: number; counter: number }[] = [
    { label: 'lower bound wallMs=0 counter=0', wallMs: 0, counter: 0 },
    {
      label: 'upper bound wallMs=MAX counter=MAX',
      wallMs: HLC_MAX_WALL_MS,
      counter: HLC_MAX_COUNTER,
    },
    { label: 'wallMs upper bound with counter=0', wallMs: HLC_MAX_WALL_MS, counter: 0 },
    { label: 'counter upper bound with wallMs=0', wallMs: 0, counter: HLC_MAX_COUNTER },
  ]

  for (const { label, wallMs, counter } of encodable) {
    it(`accepts ${label}`, () => {
      expect(isEncodableHlc({ wallMs, counter, device: DEVICE })).toBe(true)
    })
  }

  const invalidWall = [
    { label: 'negative', wallMs: -1 },
    { label: 'MAX_WALL_MS+1', wallMs: HLC_MAX_WALL_MS + 1 },
    { label: 'fractional', wallMs: 1.5 },
    { label: 'NaN', wallMs: Number.NaN },
    { label: 'Infinity', wallMs: Number.POSITIVE_INFINITY },
  ]

  for (const { label, wallMs } of invalidWall) {
    it(`rejects out-of-range wallMs: ${label}`, () => {
      expect(isEncodableHlc({ wallMs, counter: 0, device: DEVICE })).toBe(false)
    })
  }

  const invalidCounter = [
    { label: 'negative', counter: -1 },
    { label: 'MAX_COUNTER+1', counter: HLC_MAX_COUNTER + 1 },
    { label: 'fractional', counter: 1.5 },
  ]

  for (const { label, counter } of invalidCounter) {
    it(`rejects out-of-range counter: ${label}`, () => {
      expect(isEncodableHlc({ wallMs: 0, counter, device: DEVICE })).toBe(false)
    })
  }
})

describe('encodeHlc throws InvariantError out of range', () => {
  const outOfRange: { label: string; timestamp: HlcTimestamp }[] = [
    { label: 'wallMs negative', timestamp: { wallMs: -1, counter: 0, device: DEVICE } },
    {
      label: 'wallMs above upper bound',
      timestamp: { wallMs: HLC_MAX_WALL_MS + 1, counter: 0, device: DEVICE },
    },
    { label: 'wallMs fractional', timestamp: { wallMs: 0.5, counter: 0, device: DEVICE } },
    { label: 'wallMs NaN', timestamp: { wallMs: Number.NaN, counter: 0, device: DEVICE } },
    {
      label: 'wallMs Infinity',
      timestamp: { wallMs: Number.POSITIVE_INFINITY, counter: 0, device: DEVICE },
    },
    { label: 'counter negative', timestamp: { wallMs: 0, counter: -1, device: DEVICE } },
    {
      label: 'counter above upper bound',
      timestamp: { wallMs: 0, counter: HLC_MAX_COUNTER + 1, device: DEVICE },
    },
    { label: 'counter fractional', timestamp: { wallMs: 0, counter: 1.5, device: DEVICE } },
  ]

  for (const { label, timestamp } of outOfRange) {
    it(`rejects ${label}`, () => {
      expect(() => encodeHlc(timestamp)).toThrow(InvariantError)
    })
  }

  it('encodes the maximum in-range value and round-trips it unchanged', () => {
    const maxTimestamp: HlcTimestamp = {
      wallMs: HLC_MAX_WALL_MS,
      counter: HLC_MAX_COUNTER,
      device: DEVICE,
    }
    expect(encodeHlc(maxTimestamp)).toBe('ffffffffffff.ffff.abcdef0123456789')
    expect(decodeHlc(encodeHlc(maxTimestamp))).toEqual({ ok: true, value: maxTimestamp })
  })
})

describe('decodeHlc / encodeHlc round trip', () => {
  const samples: HlcTimestamp[] = [
    { wallMs: 0, counter: 0, device: DEVICE },
    { wallMs: 1, counter: 1, device: DEVICE },
    { wallMs: 0x123456789abc, counter: 0x1234, device: DEVICE },
    { wallMs: 0xffffffffffff, counter: HLC_MAX_COUNTER, device: DEVICE },
  ]

  for (const timestamp of samples) {
    it(`restores wallMs=${String(timestamp.wallMs)} counter=${String(timestamp.counter)}`, () => {
      expect(decodeHlc(encodeHlc(timestamp))).toEqual({ ok: true, value: timestamp })
    })
  }
})

describe('decodeHlc returns FJ-HLC-003 for invalid strings', () => {
  const invalidEncodings = [
    '',
    'abc',
    '000000000000.0000',
    '00000000000.0000.abcdef0123456789',
    '0000000000000.0000.abcdef0123456789',
    '000000000000.00000.abcdef0123456789',
    '00000000000g.0000.abcdef0123456789',
    '00000000000A.0000.abcdef0123456789',
    '000000000000:0000:abcdef0123456789',
  ]

  for (const encoded of invalidEncodings) {
    it(`rejects ${JSON.stringify(encoded)}`, () => {
      expectDecodeError(encoded, 'FJ-HLC-003')
    })
  }
})

describe('decodeHlc returns FJ-PROTO-001 for an invalid device segment', () => {
  const invalidDevices = [
    'a'.repeat(15),
    'a'.repeat(65),
    'A'.repeat(16),
    'abcdefghijklmno-',
    'abcdefghijklmnop!',
    'abcdef0123456789.extra',
  ]

  for (const rawDevice of invalidDevices) {
    it(`rejects device segment ${JSON.stringify(rawDevice)}`, () => {
      expectDecodeError(`000000000000.0000.${rawDevice}`, 'FJ-PROTO-001')
    })
  }
})
