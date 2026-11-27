import { err, ok, type Result } from '@fuzjay/std'
import {
  fuzjayError,
  HLC_MAX_COUNTER,
  type DeviceId,
  type FuzjayError,
  type HlcTimestamp,
} from '@fuzjay/protocol'

/**
 * Advancement rules for the hybrid logical clock.
 *
 * Pure functions: the caller supplies the current physical time (engine reads it
 * through the Clock port), so identical inputs always yield identical outputs and
 * tests stay deterministic.
 *
 * Guarantees:
 *  1. Locally produced timestamps increase strictly, even if the physical clock jumps back;
 *  2. after a remote timestamp is received, every timestamp this machine produces later
 *     sorts after it (causal order).
 */
export interface HlcPolicy {
  /** How many milliseconds a remote timestamp may lead the local physical clock before it is rejected, so one device with a wrong clock cannot "pollute" everyone. */
  readonly maxDriftMs: number
}

export type HlcError = FuzjayError<'FJ-HLC-001' | 'FJ-HLC-002'>

export function initialTimestamp(device: DeviceId): HlcTimestamp {
  return { wallMs: 0, counter: 0, device }
}

/** Produce a timestamp for a new local event. */
export function tickLocal(last: HlcTimestamp, nowMs: number): Result<HlcTimestamp, HlcError> {
  const wallMs = Math.max(last.wallMs, nowMs)
  const counter = wallMs === last.wallMs ? last.counter + 1 : 0
  return stamp(last.device, wallMs, counter)
}

/** Advance the local clock when a remote event arrives. */
export function receiveRemote(
  last: HlcTimestamp,
  remote: HlcTimestamp,
  nowMs: number,
  policy: HlcPolicy,
): Result<HlcTimestamp, HlcError> {
  const lead = remote.wallMs - nowMs
  if (lead > policy.maxDriftMs) {
    return err(fuzjayError('FJ-HLC-001', `remote leads by ${String(lead)}ms, limit ${String(policy.maxDriftMs)}ms`))
  }
  const wallMs = Math.max(last.wallMs, remote.wallMs, nowMs)
  return stamp(last.device, wallMs, counterAfterMerge(wallMs, last, remote))
}

/** Total-order comparison: physical milliseconds first, then logical counter, then device ID. */
export function compareHlc(a: HlcTimestamp, b: HlcTimestamp): -1 | 0 | 1 {
  if (a.wallMs !== b.wallMs) return a.wallMs < b.wallMs ? -1 : 1
  if (a.counter !== b.counter) return a.counter < b.counter ? -1 : 1
  if (a.device !== b.device) return a.device < b.device ? -1 : 1
  return 0
}

function counterAfterMerge(wallMs: number, last: HlcTimestamp, remote: HlcTimestamp): number {
  const fromLast = wallMs === last.wallMs ? last.counter : -1
  const fromRemote = wallMs === remote.wallMs ? remote.counter : -1
  return Math.max(fromLast, fromRemote) + 1
}

function stamp(device: DeviceId, wallMs: number, counter: number): Result<HlcTimestamp, HlcError> {
  return counter > HLC_MAX_COUNTER
    ? err(fuzjayError('FJ-HLC-002', `counter ${String(counter)} exceeds the limit`))
    : ok({ wallMs, counter, device })
}
