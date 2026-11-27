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
import { decodeHeadFile, encodeHeadFile, headSigningPayload, type Head } from './head.js'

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

const headArbitrary: fc.Arbitrary<Head> = fc
  .record({
    project: projectArbitrary,
    device: deviceArbitrary,
    lastSeq: fc.integer({ min: 1, max: 1_000_000 }),
    segmentHash: hashArbitrary,
    hlcWall: fc.integer({ min: 0, max: HLC_MAX_WALL_MS }),
    hlcCounter: fc.integer({ min: 0, max: HLC_MAX_COUNTER }),
  })
  .map((value) => ({
    v: 1,
    project: value.project,
    device: value.device,
    lastSeq: value.lastSeq,
    segmentHash: value.segmentHash,
    hlc: encodeHlc({
      wallMs: value.hlcWall,
      counter: value.hlcCounter,
      device: value.device,
    }),
  }))

const signatureArbitrary = fc.uint8Array({ minLength: 64, maxLength: 64 })

describe('HEAD file properties', () => {
  it('round trips any valid signed HEAD', () => {
    fc.assert(
      fc.property(headArbitrary, signatureArbitrary, (head, signature) => {
        const signed = { head, signature }
        expect(decodeHeadFile(encodeHeadFile(signed))).toEqual({ ok: true, value: signed })
      }),
    )
  })

  it('signs the same bytes regardless of the head property order', () => {
    fc.assert(
      fc.property(headArbitrary, (head) => {
        const reordered: Head = {
          hlc: head.hlc,
          segmentHash: head.segmentHash,
          lastSeq: head.lastSeq,
          device: head.device,
          project: head.project,
          v: head.v,
        }
        expect(headSigningPayload(reordered)).toEqual(headSigningPayload(head))
      }),
    )
  })
})
