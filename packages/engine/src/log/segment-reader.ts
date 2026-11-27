import { err, ok, type Result } from '@fuzjay/std'
import {
  decodeEvent,
  decodeSegmentFile,
  fuzjayError,
  utf8Decode,
  type DecodedEvent,
  type DeviceId,
  type FuzjayError,
  type SegmentFile,
} from '@fuzjay/protocol'
import { openSegment, segmentHash } from '@fuzjay/crypto'
import { verifyChainLink, type ChainTip } from '@fuzjay/core'
import type { PeerService } from '@fuzjay/contracts'
import type { DeviceRecord } from '../vault/index.js'
import type { ProjectRuntime } from './project-runtime.js'

export type SegmentRejection = FuzjayError<
  'FJ-SEG-001' | 'FJ-LOG-002' | 'FJ-LOG-003' | 'FJ-CRYPTO-001' | 'FJ-CRYPTO-002' | 'FJ-PROTO-006'
>

/** Where a device's files are read from: the durable storage, or the device itself over P2P. */
export type FileSource = Pick<PeerService, 'list' | 'get'>

export interface SegmentRead {
  readonly key: string
  readonly prev: ChainTip | null
  readonly device: DeviceRecord
  readonly source: FileSource
}

/** Fetch, verify, decrypt and decode one segment of `device`'s chain, from whichever source. */
export async function readSegment(
  rt: ProjectRuntime,
  { key, prev, device, source }: SegmentRead,
): Promise<Result<{ readonly events: readonly DecodedEvent[]; readonly tip: ChainTip }, SegmentRejection>> {
  const bytes = await source.get(key)
  const file = bytes === null ? err(fuzjayError('FJ-SEG-001', `missing ${key}`)) : decodeSegmentFile(bytes)
  if (!file.ok || bytes === null) return file.ok ? err(fuzjayError('FJ-SEG-001')) : file
  const h = file.value.header
  if (h.device !== device.device || h.project !== rt.project) return err(fuzjayError('FJ-SEG-001', 'segment filed under the wrong device or project'))
  const link = verifyChainLink(prev, h)
  if (!link.ok) return link
  const events = decryptEvents(rt, file.value, device)
  return events.ok ? ok({ events: events.value, tip: { lastSeq: h.lastSeq, hash: segmentHash(bytes) } }) : events
}

function decryptEvents(rt: ProjectRuntime, file: SegmentFile, device: DeviceRecord): Result<DecodedEvent[], SegmentRejection> {
  const keys = rt.keyring.epochs.get(file.header.epoch)
  if (keys === undefined) return err(fuzjayError('FJ-CRYPTO-002', `no key for epoch ${String(file.header.epoch)}`))
  const plain = openSegment(file, { contentKey: keys.contentKey, signingPublicKey: device.signingKey })
  if (!plain.ok) return plain
  return decodeOwnEvents(utf8Decode(plain.value), file, device.device)
}

/** Every event must belong to the signing device and to this segment's sequence range. */
function decodeOwnEvents(text: string, file: SegmentFile, device: DeviceId): Result<DecodedEvent[], SegmentRejection> {
  const raw: unknown = JSON.parse(text)
  if (!Array.isArray(raw)) return err(fuzjayError('FJ-PROTO-006', 'segment body is not an array'))
  const events: DecodedEvent[] = []
  for (const item of raw) {
    const e = decodeEvent(item)
    if (!e.ok) return e
    const inRange = e.value.seq >= file.header.firstSeq && e.value.seq <= file.header.lastSeq
    if (e.value.device !== device || !inRange) return err(fuzjayError('FJ-PROTO-006', 'event does not belong to this segment'))
    events.push(e.value)
  }
  return ok(events)
}
