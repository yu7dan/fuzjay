import { err, ok, type Result } from '@fuzjay/std'
import { concatBytes, utf8Encode } from '../encoding/index.js'
import { fuzjayError, type FuzjayError } from '../errors/index.js'
import { decodeSegmentHeader, encodeSegmentHeader, type SegmentHeader } from './segment-header.js'

/**
 * Binary layout of a segment file:
 *
 *   "FJS1" | u32 headerLen | header (canonical JSON) | nonce (24) | u32 ctLen | ciphertext | signature (64)
 *
 * The signature covers every byte before it. The body is AEAD-encrypted by @fuzjay/crypto with
 * the header bytes as associated data, so a header cannot be swapped onto another body.
 */
export interface SegmentFile {
  readonly header: SegmentHeader
  readonly nonce: Uint8Array
  readonly ciphertext: Uint8Array
  readonly signature: Uint8Array
}

export const SEGMENT_MAGIC = utf8Encode('FJS1')
export const SEGMENT_NONCE_BYTES = 24
export const SEGMENT_SIGNATURE_BYTES = 64

type SegmentError = FuzjayError<'FJ-SEG-001'>

const u32 = (n: number): Uint8Array => {
  const b = new Uint8Array(4)
  new DataView(b.buffer).setUint32(0, n)
  return b
}

/** The exact bytes that get signed: everything except the trailing signature. */
export function segmentSigningPayload(
  header: SegmentHeader,
  nonce: Uint8Array,
  ciphertext: Uint8Array,
): Uint8Array {
  const h = encodeSegmentHeader(header)
  return concatBytes([SEGMENT_MAGIC, u32(h.length), h, nonce, u32(ciphertext.length), ciphertext])
}

export function encodeSegmentFile(f: SegmentFile): Uint8Array {
  return concatBytes([segmentSigningPayload(f.header, f.nonce, f.ciphertext), f.signature])
}

export function decodeSegmentFile(bytes: Uint8Array): Result<SegmentFile, SegmentError> {
  const fail = (why: string): Result<SegmentFile, SegmentError> => err(fuzjayError('FJ-SEG-001', why))
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.length < 8 || !SEGMENT_MAGIC.every((b, i) => bytes[i] === b)) return fail('bad magic')
  const headerLen = view.getUint32(4)
  const nonceAt = 8 + headerLen
  const ctLenAt = nonceAt + SEGMENT_NONCE_BYTES
  if (bytes.length < ctLenAt + 4) return fail('truncated before ciphertext length')
  const ctLen = view.getUint32(ctLenAt)
  const sigAt = ctLenAt + 4 + ctLen
  if (bytes.length !== sigAt + SEGMENT_SIGNATURE_BYTES) return fail('length mismatch')
  const header = decodeSegmentHeader(bytes.subarray(8, nonceAt))
  if (!header.ok) return header
  return ok({
    header: header.value,
    nonce: bytes.slice(nonceAt, ctLenAt),
    ciphertext: bytes.slice(ctLenAt + 4, sigAt),
    signature: bytes.slice(sigAt),
  })
}
