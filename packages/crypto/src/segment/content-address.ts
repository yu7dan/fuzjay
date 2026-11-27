import { assert } from '@fuzjay/std'
import {
  parseChunkId,
  parseRecordId,
  parseSegmentHash,
  toHex,
  utf8Encode,
  type ChunkId,
  type RecordId,
  type SegmentHash,
} from '@fuzjay/protocol'
import { digest, keyedDigest } from '../primitives/index.js'

function brand<T>(parse: (hex: string) => { ok: true; value: T } | { ok: false }, bytes: Uint8Array): T {
  const parsed = parse(toHex(bytes))
  assert(parsed.ok, 'a 32-byte digest always renders as a valid id')
  return parsed.value
}

/** Hash of the complete segment file bytes; the link in each device's hash chain. */
export const segmentHash = (fileBytes: Uint8Array): SegmentHash => brand(parseSegmentHash, digest(fileBytes))

/**
 * ID of a session record: hash of its canonical portable text **and its parent's ID**. Every
 * device computes the same ID, and identical lines at different positions never collide.
 */
export const recordId = (canonicalRecord: string, after: RecordId | null): RecordId =>
  brand(parseRecordId, digest(utf8Encode(`${after ?? 'root'}\n${canonicalRecord}`)))

/** Keyed content address of a chunk; equal plaintexts dedupe only within one project. */
export const chunkId = (chunkIdKey: Uint8Array, plaintext: Uint8Array): ChunkId =>
  brand(parseChunkId, keyedDigest(chunkIdKey, plaintext))
