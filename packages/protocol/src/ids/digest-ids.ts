import type { Brand } from '@fuzjay/std'
import { digestParser } from './opaque-id.js'

/** Hash of a whole segment file; links each segment to its predecessor (hash chain). */
export type SegmentHash = Brand<string, 'SegmentHash'>

/** Content address of one session record (hash of its canonical portable form). */
export type RecordId = Brand<string, 'RecordId'>

/** Keyed content address of an encrypted chunk; equal plaintexts dedupe only within one project. */
export type ChunkId = Brand<string, 'ChunkId'>

export const parseSegmentHash = digestParser<'SegmentHash'>()
export const parseRecordId = digestParser<'RecordId'>()
export const parseChunkId = digestParser<'ChunkId'>()
