import { err, ok, type Result } from '@fuzjay/std'
import * as v from 'valibot'
import { canonicalJson, fromBase64Url, toBase64Url, utf8Decode, utf8Encode } from '../encoding/index.js'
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
 * A device's latest published segment for a project. Written **last**, after the chunks and
 * the segment itself, so readers that trust only HEAD never see a half-written state.
 */
export interface Head {
  readonly v: 1
  readonly project: ProjectId
  readonly device: DeviceId
  readonly lastSeq: number
  readonly segmentHash: SegmentHash
  readonly hlc: string
}

export interface SignedHead {
  readonly head: Head
  readonly signature: Uint8Array
}

const id = <T>(parse: (raw: string) => { ok: boolean }) =>
  v.custom<T>((x) => typeof x === 'string' && parse(x).ok)

const headFileSchema = v.object({
  head: v.object({
    v: v.literal(1),
    project: id<ProjectId>(parseProjectId),
    device: id<DeviceId>(parseDeviceId),
    lastSeq: v.pipe(v.number(), v.integer(), v.minValue(1)),
    segmentHash: id<SegmentHash>(parseSegmentHash),
    hlc: v.custom<string>((x) => typeof x === 'string' && decodeHlc(x).ok),
  }),
  sig: v.string(),
})

export const headSigningPayload = (head: Head): Uint8Array => utf8Encode(canonicalJson({ ...head }))

export const encodeHeadFile = (h: SignedHead): Uint8Array =>
  utf8Encode(canonicalJson({ head: { ...h.head }, sig: toBase64Url(h.signature) }))

export function decodeHeadFile(bytes: Uint8Array): Result<SignedHead, FuzjayError<'FJ-SEG-002'>> {
  const fail = (why: string): Result<SignedHead, FuzjayError<'FJ-SEG-002'>> =>
    err(fuzjayError('FJ-SEG-002', why))
  let raw: unknown
  try {
    raw = JSON.parse(utf8Decode(bytes))
  } catch {
    return fail('not UTF-8 JSON')
  }
  const parsed = v.safeParse(headFileSchema, raw)
  if (!parsed.success) return fail(v.summarize(parsed.issues))
  const signature = fromBase64Url(parsed.output.sig)
  return signature === null ? fail('signature is not base64url') : ok({ head: parsed.output.head, signature })
}
