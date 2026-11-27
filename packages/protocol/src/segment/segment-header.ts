import { err, ok, type Result } from '@fuzjay/std'
import * as v from 'valibot'
import { canonicalJson, utf8Decode, utf8Encode } from '../encoding/index.js'
import { fuzjayError, type FuzjayError } from '../errors/index.js'
import { decodeHlc } from '../hlc/index.js'
import {
  parseDeviceId,
  parseProjectId,
  parseSegmentHash,
  type DeviceId,
  type ProjectId,
  type SegmentHash,
} from '../ids/index.js'

/**
 * The plaintext part of a segment. Storage backends can see it, so it holds only routing and
 * integrity data: opaque IDs, sequence range, hash-chain link, HLC range. Never content.
 */
export interface SegmentHeader {
  readonly v: 1
  readonly project: ProjectId
  readonly device: DeviceId
  /** Project-key epoch used to encrypt the body (rotates when a device is revoked). */
  readonly epoch: number
  readonly firstSeq: number
  readonly lastSeq: number
  /** Hash of this device's previous segment in this project; `null` for its first one. */
  readonly prevHash: SegmentHash | null
  readonly hlcFirst: string
  readonly hlcLast: string
}

const id = <T>(parse: (raw: string) => { ok: boolean }) =>
  v.custom<T>((x) => typeof x === 'string' && parse(x).ok)
const hlc = v.custom<string>((x) => typeof x === 'string' && decodeHlc(x).ok)
const seq = v.pipe(v.number(), v.integer(), v.minValue(1))

const headerSchema = v.pipe(
  v.object({
    v: v.literal(1),
    project: id<ProjectId>(parseProjectId),
    device: id<DeviceId>(parseDeviceId),
    epoch: v.pipe(v.number(), v.integer(), v.minValue(0)),
    firstSeq: seq,
    lastSeq: seq,
    prevHash: v.nullable(id<SegmentHash>(parseSegmentHash)),
    hlcFirst: hlc,
    hlcLast: hlc,
  }),
  v.check((h) => h.lastSeq >= h.firstSeq, 'lastSeq must be >= firstSeq'),
)

export const encodeSegmentHeader = (h: SegmentHeader): Uint8Array =>
  utf8Encode(canonicalJson({ ...h }))

export function decodeSegmentHeader(
  bytes: Uint8Array,
): Result<SegmentHeader, FuzjayError<'FJ-SEG-001'>> {
  let raw: unknown
  try {
    raw = JSON.parse(utf8Decode(bytes))
  } catch {
    return err(fuzjayError('FJ-SEG-001', 'header is not UTF-8 JSON'))
  }
  const parsed = v.safeParse(headerSchema, raw)
  return parsed.success
    ? ok(parsed.output)
    : err(fuzjayError('FJ-SEG-001', `header: ${v.summarize(parsed.issues)}`))
}
