import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { encodeHlc, HLC_MAX_COUNTER, HLC_MAX_WALL_MS } from '../hlc/index.js'
import {
  parseDeviceId,
  parseProjectId,
  parseSegmentHash,
  type DeviceId,
  type ProjectId,
  type SegmentHash,
} from '../ids/index.js'
import {
  decodeSegmentFile,
  encodeSegmentFile,
  SEGMENT_SIGNATURE_BYTES,
  segmentSigningPayload,
  type SegmentFile,
} from './segment-file.js'
import type { SegmentHeader } from './segment-header.js'

const LOWER_ALNUM = 'abcdefghijklmnopqrstuvwxyz0123456789'
const HEX = '0123456789abcdef'

function projectId(raw: string): ProjectId {
  const result = parseProjectId(raw)
  if (!result.ok) throw new Error(`generated an invalid project ID: ${raw}`)
  return result.value
}

function deviceId(raw: string): DeviceId {
  const result = parseDeviceId(raw)
  if (!result.ok) throw new Error(`generated an invalid device ID: ${raw}`)
  return result.value
}

function segmentHash(raw: string): SegmentHash {
  const result = parseSegmentHash(raw)
  if (!result.ok) throw new Error(`generated an invalid segment hash: ${raw}`)
  return result.value
}

const projectArbitrary = fc
  .string({ minLength: 16, maxLength: 64, unit: fc.constantFrom(...Array.from(LOWER_ALNUM)) })
  .map(projectId)

const deviceArbitrary = fc
  .string({ minLength: 16, maxLength: 64, unit: fc.constantFrom(...Array.from(LOWER_ALNUM)) })
  .map(deviceId)

const hashArbitrary = fc
  .string({ minLength: 64, maxLength: 64, unit: fc.constantFrom(...Array.from(HEX)) })
  .map(segmentHash)

const headerArbitrary: fc.Arbitrary<SegmentHeader> = fc
  .record({
    project: projectArbitrary,
    device: deviceArbitrary,
    epoch: fc.integer({ min: 0, max: 1_000_000 }),
    firstSeq: fc.integer({ min: 1, max: 1_000_000 }),
    span: fc.integer({ min: 0, max: 1_000_000 }),
    prevHash: fc.option(hashArbitrary, { nil: null }),
    hlcWallFirst: fc.integer({ min: 0, max: HLC_MAX_WALL_MS }),
    hlcCounterFirst: fc.integer({ min: 0, max: HLC_MAX_COUNTER }),
    hlcWallLast: fc.integer({ min: 0, max: HLC_MAX_WALL_MS }),
    hlcCounterLast: fc.integer({ min: 0, max: HLC_MAX_COUNTER }),
  })
  .map((value) => ({
    v: 1,
    project: value.project,
    device: value.device,
    epoch: value.epoch,
    firstSeq: value.firstSeq,
    lastSeq: value.firstSeq + value.span,
    prevHash: value.prevHash,
    hlcFirst: encodeHlc({
      wallMs: value.hlcWallFirst,
      counter: value.hlcCounterFirst,
      device: value.device,
    }),
    hlcLast: encodeHlc({
      wallMs: value.hlcWallLast,
      counter: value.hlcCounterLast,
      device: value.device,
    }),
  }))

const nonceArbitrary = fc.uint8Array({ minLength: 24, maxLength: 24 })
const ciphertextArbitrary = fc.uint8Array({ maxLength: 4096 })
const signatureArbitrary = fc.uint8Array({
  minLength: SEGMENT_SIGNATURE_BYTES,
  maxLength: SEGMENT_SIGNATURE_BYTES,
})

describe('segment file properties', () => {
  it('round trips any valid segment file', () => {
    fc.assert(
      fc.property(
        headerArbitrary,
        nonceArbitrary,
        ciphertextArbitrary,
        signatureArbitrary,
        (header, nonce, ciphertext, signature) => {
          const file: SegmentFile = { header, nonce, ciphertext, signature }
          const encoded = encodeSegmentFile(file)

          expect(segmentSigningPayload(header, nonce, ciphertext)).toEqual(
            encoded.slice(0, encoded.length - SEGMENT_SIGNATURE_BYTES),
          )

          const decoded = decodeSegmentFile(encoded)
          expect(decoded.ok).toBe(true)
          if (!decoded.ok) throw new Error(`segment decode failed: ${decoded.error.detail ?? ''}`)
          expect(decoded.value).toEqual(file)
        },
      ),
    )
  })
})
