import { describe, expect, it } from 'vitest'
import { canonicalJson, toBase64Url, utf8Decode, utf8Encode } from '../encoding/index.js'
import { encodeHlc } from '../hlc/index.js'
import {
  parseDeviceId,
  parseProjectId,
  parseSegmentHash,
  type DeviceId,
  type ProjectId,
  type SegmentHash,
} from '../ids/index.js'
import {
  decodeHeadFile,
  encodeHeadFile,
  headSigningPayload,
  type Head,
  type SignedHead,
} from './head.js'

function projectId(raw: string): ProjectId {
  const result = parseProjectId(raw)
  if (!result.ok) throw new Error(`invalid test fixture project ID: ${result.error.code}`)
  return result.value
}

function deviceId(raw: string): DeviceId {
  const result = parseDeviceId(raw)
  if (!result.ok) throw new Error(`invalid test fixture device ID: ${result.error.code}`)
  return result.value
}

function segmentHash(raw: string): SegmentHash {
  const result = parseSegmentHash(raw)
  if (!result.ok) throw new Error(`invalid test fixture segment hash: ${result.error.code}`)
  return result.value
}

function bytesOf(length: number, offset = 0): Uint8Array {
  return Uint8Array.from({ length }, (_, index) => (index + offset) % 256)
}

function rawHeadFile(value: unknown): Uint8Array {
  return utf8Encode(JSON.stringify(value))
}

const PROJECT = projectId('abcdef0123456789')
const DEVICE = deviceId('fedcba9876543210')
const HASH = segmentHash('0123456789abcdef'.repeat(4))
const HLC = encodeHlc({ wallMs: 1_700_000_000_000, counter: 5, device: DEVICE })
const SIGNATURE = bytesOf(64, 3)
const SIGNATURE_TEXT = toBase64Url(SIGNATURE)

function validHead(): Head {
  return { v: 1, project: PROJECT, device: DEVICE, lastSeq: 12, segmentHash: HASH, hlc: HLC }
}

function expectRejected(bytes: Uint8Array): void {
  const decoded = decodeHeadFile(bytes)
  expect(decoded.ok).toBe(false)
  if (decoded.ok) throw new Error('expected HEAD decoding to fail')
  expect(decoded.error.code).toBe('FJ-SEG-002')
}

describe('HEAD file round trip', () => {
  it('restores the head and the signature', () => {
    const signed: SignedHead = { head: validHead(), signature: SIGNATURE }
    expect(decodeHeadFile(encodeHeadFile(signed))).toEqual({ ok: true, value: signed })
  })

  it('preserves a head for the first segment', () => {
    const signed: SignedHead = {
      head: { ...validHead(), lastSeq: 1 },
      signature: bytesOf(64, 11),
    }
    expect(decodeHeadFile(encodeHeadFile(signed))).toEqual({ ok: true, value: signed })
  })
})

describe('headSigningPayload', () => {
  it('is canonical JSON of the head', () => {
    const head = validHead()
    const payload = headSigningPayload(head)
    expect(utf8Decode(payload)).toBe(canonicalJson({ ...head }))
  })

  it('does not depend on the property order of the input object', () => {
    const first = validHead()
    const second: Head = {
      hlc: first.hlc,
      segmentHash: first.segmentHash,
      lastSeq: first.lastSeq,
      device: first.device,
      project: first.project,
      v: first.v,
    }
    expect(headSigningPayload(second)).toEqual(headSigningPayload(first))
    expect(encodeHeadFile({ head: second, signature: SIGNATURE })).toEqual(
      encodeHeadFile({ head: first, signature: SIGNATURE }),
    )
  })
})

describe('decodeHeadFile rejects malformed files with FJ-SEG-002', () => {
  it('rejects non-JSON bytes', () => {
    expectRejected(utf8Encode('not json'))
  })

  it('rejects bytes that are not UTF-8', () => {
    expectRejected(Uint8Array.from([0xff, 0xfe]))
  })

  it('rejects a HEAD with an invalid version', () => {
    expectRejected(rawHeadFile({ head: { ...validHead(), v: 2 }, sig: SIGNATURE_TEXT }))
  })

  it('rejects a HEAD with an invalid project ID', () => {
    expectRejected(rawHeadFile({ head: { ...validHead(), project: 'short' }, sig: SIGNATURE_TEXT }))
  })

  it('rejects a HEAD with lastSeq 0', () => {
    expectRejected(rawHeadFile({ head: { ...validHead(), lastSeq: 0 }, sig: SIGNATURE_TEXT }))
  })

  it('rejects a HEAD with an invalid HLC', () => {
    expectRejected(rawHeadFile({ head: { ...validHead(), hlc: 'not-an-hlc' }, sig: SIGNATURE_TEXT }))
  })

  it('rejects a HEAD with a missing signature field', () => {
    expectRejected(rawHeadFile({ head: validHead() }))
  })

  it('rejects a HEAD that is not an object', () => {
    expectRejected(rawHeadFile({ head: null, sig: SIGNATURE_TEXT }))
  })

  it('rejects a signature that is not base64url', () => {
    for (const sig of ['AA==', 'not base64url!', 'AA+', 'AA/', 'AF']) {
      expectRejected(rawHeadFile({ head: validHead(), sig }))
    }
  })

  it('rejects a non-string signature', () => {
    expectRejected(rawHeadFile({ head: validHead(), sig: 42 }))
  })
})
