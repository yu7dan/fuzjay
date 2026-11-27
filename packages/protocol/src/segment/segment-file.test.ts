import { describe, expect, it } from 'vitest'
import { concatBytes, utf8Encode } from '../encoding/index.js'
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
  decodeSegmentFile,
  encodeSegmentFile,
  SEGMENT_MAGIC,
  SEGMENT_SIGNATURE_BYTES,
  segmentSigningPayload,
  type SegmentFile,
} from './segment-file.js'
import { encodeSegmentHeader, type SegmentHeader } from './segment-header.js'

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

const PROJECT = projectId('abcdef0123456789')
const DEVICE = deviceId('fedcba9876543210')
const PREV_HASH = segmentHash('0123456789abcdef'.repeat(4))

function validHeader(): SegmentHeader {
  return {
    v: 1,
    project: PROJECT,
    device: DEVICE,
    epoch: 2,
    firstSeq: 10,
    lastSeq: 12,
    prevHash: PREV_HASH,
    hlcFirst: encodeHlc({ wallMs: 1_700_000_000_000, counter: 0, device: DEVICE }),
    hlcLast: encodeHlc({ wallMs: 1_700_000_001_000, counter: 1, device: DEVICE }),
  }
}

function validSegmentFile(): SegmentFile {
  return {
    header: validHeader(),
    nonce: bytesOf(24, 1),
    ciphertext: utf8Encode('encrypted segment body'),
    signature: bytesOf(SEGMENT_SIGNATURE_BYTES, 7),
  }
}

function expectRejected(bytes: Uint8Array): void {
  const decoded = decodeSegmentFile(bytes)
  expect(decoded.ok).toBe(false)
  if (decoded.ok) throw new Error('expected segment decoding to fail')
  expect(decoded.error.code).toBe('FJ-SEG-001')
}

function u32(value: number): Uint8Array {
  const bytes = new Uint8Array(4)
  new DataView(bytes.buffer).setUint32(0, value)
  return bytes
}

function jsonBytes(value: unknown): Uint8Array {
  return utf8Encode(JSON.stringify(value))
}

function buildRawSegment(
  headerBytes: Uint8Array,
  nonce: Uint8Array,
  ciphertext: Uint8Array,
  signature: Uint8Array,
): Uint8Array {
  return concatBytes([
    SEGMENT_MAGIC,
    u32(headerBytes.length),
    headerBytes,
    nonce,
    u32(ciphertext.length),
    ciphertext,
    signature,
  ])
}

describe('segment file round trip', () => {
  it('restores the header, nonce, ciphertext and signature', () => {
    const file = validSegmentFile()
    const decoded = decodeSegmentFile(encodeSegmentFile(file))
    expect(decoded).toEqual({ ok: true, value: file })
  })

  it('writes the magic bytes first', () => {
    const encoded = encodeSegmentFile(validSegmentFile())
    expect(Array.from(encoded.slice(0, 4))).toEqual(Array.from(SEGMENT_MAGIC))
  })

  it('encodes an empty ciphertext', () => {
    const file: SegmentFile = { ...validSegmentFile(), ciphertext: new Uint8Array() }
    expect(decodeSegmentFile(encodeSegmentFile(file))).toEqual({ ok: true, value: file })
  })
})

describe('segmentSigningPayload', () => {
  it('is the encoded file without the trailing signature', () => {
    const file = validSegmentFile()
    const encoded = encodeSegmentFile(file)
    const payload = segmentSigningPayload(file.header, file.nonce, file.ciphertext)
    expect(payload).toEqual(encoded.slice(0, encoded.length - SEGMENT_SIGNATURE_BYTES))
  })

  it('covers the header, nonce and ciphertext', () => {
    const file = validSegmentFile()
    const payload = segmentSigningPayload(file.header, file.nonce, file.ciphertext)
    const header = encodeSegmentHeader(file.header)
    expect(payload.length).toBe(
      SEGMENT_MAGIC.length + 4 + header.length + file.nonce.length + 4 + file.ciphertext.length,
    )
  })
})

describe('decodeSegmentFile rejects malformed files with FJ-SEG-001', () => {
  it('rejects bad magic', () => {
    const bad = encodeSegmentFile(validSegmentFile()).slice()
    bad[0] = 0x00
    expectRejected(bad)
  })

  it('rejects a truncated file', () => {
    const encoded = encodeSegmentFile(validSegmentFile())
    expectRejected(encoded.slice(0, encoded.length - 1))
    expectRejected(encoded.slice(0, encoded.length - SEGMENT_SIGNATURE_BYTES))
    expectRejected(encoded.slice(0, 8))
    expectRejected(new Uint8Array())
  })

  it('rejects trailing extra bytes', () => {
    const encoded = encodeSegmentFile(validSegmentFile())
    expectRejected(concatBytes([encoded, Uint8Array.from([0])]))
  })

  it('rejects a header that is not JSON', () => {
    const file = validSegmentFile()
    expectRejected(
      buildRawSegment(
        utf8Encode('not json'),
        file.nonce,
        file.ciphertext,
        file.signature,
      ),
    )
  })

  it('rejects a header that is not valid UTF-8', () => {
    const file = validSegmentFile()
    expectRejected(
      buildRawSegment(Uint8Array.from([0xff, 0xfe]), file.nonce, file.ciphertext, file.signature),
    )
  })

  it('rejects a header whose lastSeq is below firstSeq', () => {
    const file = validSegmentFile()
    const header = encodeSegmentHeader({ ...validHeader(), firstSeq: 5, lastSeq: 4 })
    expectRejected(buildRawSegment(header, file.nonce, file.ciphertext, file.signature))
  })

  it('rejects a header with invalid fields', () => {
    const file = validSegmentFile()
    expectRejected(
      buildRawSegment(
        jsonBytes({ ...validHeader(), v: 2, project: 'short' }),
        file.nonce,
        file.ciphertext,
        file.signature,
      ),
    )
  })
})
