import { err, ok, type Result } from '@fuzjay/std'
import {
  fuzjayError,
  type DeviceId,
  type EventMeta,
  type FuzjayError,
  type ProjectId,
  type SegmentHash,
  type SegmentHeader,
} from '@fuzjay/protocol'

/** The end of one device's published log for one project. */
export interface ChainTip {
  readonly lastSeq: number
  readonly hash: SegmentHash
}

export interface NextSegmentInput {
  readonly project: ProjectId
  readonly device: DeviceId
  readonly epoch: number
  readonly prev: ChainTip | null
  /** Events to publish, already ordered by `seq`. */
  readonly events: readonly EventMeta[]
}

/**
 * Header for the next segment in a device's chain. Events must continue the chain without gaps:
 * the first event is `prev.lastSeq + 1` (or 1), and every following event is one more.
 */
export function nextSegmentHeader(
  input: NextSegmentInput,
): Result<SegmentHeader, FuzjayError<'FJ-LOG-001'>> {
  const { events, prev } = input
  const first = events[0]
  const last = events.at(-1)
  const expected = (prev?.lastSeq ?? 0) + 1
  const contiguous = events.every((e, i) => e.seq === expected + i)
  if (first === undefined || last === undefined || !contiguous) {
    return err(fuzjayError('FJ-LOG-001', `expected seq ${String(expected)}..`))
  }
  return ok({
    v: 1,
    project: input.project,
    device: input.device,
    epoch: input.epoch,
    firstSeq: first.seq,
    lastSeq: last.seq,
    prevHash: prev?.hash ?? null,
    hlcFirst: first.hlc,
    hlcLast: last.hlc,
  })
}

/**
 * Check that `header` is the direct successor of `prev` in its device's chain. Storage can drop
 * or reorder files; it cannot fake a link, because the hash covers the whole previous segment.
 */
export function verifyChainLink(
  prev: ChainTip | null,
  header: SegmentHeader,
): Result<true, FuzjayError<'FJ-LOG-002' | 'FJ-LOG-003'>> {
  const expected = (prev?.lastSeq ?? 0) + 1
  if (header.firstSeq !== expected) {
    return err(fuzjayError('FJ-LOG-002', `expected seq ${String(expected)}, got ${String(header.firstSeq)}`))
  }
  if (header.prevHash !== (prev?.hash ?? null)) return err(fuzjayError('FJ-LOG-003'))
  return ok(true)
}
