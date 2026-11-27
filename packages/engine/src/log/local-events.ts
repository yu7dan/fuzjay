import { assert } from '@fuzjay/std'
import { decodeHlc, encodeHlc, type FuzjayEvent, type HlcTimestamp } from '@fuzjay/protocol'
import { initialTimestamp, tickLocal } from '@fuzjay/core'
import { appendEventLog } from '../state/index.js'
import type { ProjectRuntime } from './project-runtime.js'

/** An event before it gets its device, sequence number and timestamp. */
export type EventDraft = FuzjayEvent extends infer E ? (E extends FuzjayEvent ? Pick<E, 'type' | 'body'> : never) : never

/**
 * Stamp and record events written by this device. Sequence numbers continue this device's chain;
 * the clock continues from the latest event known from any device, so local events always sort
 * after everything this device has already seen (causal order).
 */
export async function recordLocal(rt: ProjectRuntime, drafts: readonly EventDraft[]): Promise<readonly FuzjayEvent[]> {
  const self = rt.unlocked.device
  let seq = Math.max(0, ...rt.events.filter((e) => e.device === self).map((e) => e.seq))
  let clock = latestClock(rt)
  const stamped: FuzjayEvent[] = []
  for (const draft of drafts) {
    const next = tickLocal(clock, rt.ports.clock.nowMs())
    assert(next.ok, 'HLC counter overflow while stamping local events')
    clock = next.value
    stamped.push({ v: 1, device: self, seq: ++seq, hlc: encodeHlc(clock), ...draft })
  }
  await appendEventLog(rt.ports, rt.project, rt.events, stamped)
  return stamped
}

function latestClock(rt: ProjectRuntime): HlcTimestamp {
  const latest = rt.events.reduce<string | null>((max, e) => (max === null || e.hlc > max ? e.hlc : max), null)
  const decoded = latest === null ? null : decodeHlc(latest)
  const base = decoded?.ok === true ? decoded.value : initialTimestamp(rt.unlocked.device)
  return { ...base, device: rt.unlocked.device }
}
