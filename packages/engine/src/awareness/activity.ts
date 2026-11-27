import type { ActivityItem, AgentAdapter } from '@fuzjay/contracts'
import { compareEvents } from '@fuzjay/core'
import { isKnownEvent, sessionKey, type DeviceId, type SessionAppendEvent } from '@fuzjay/protocol'
import type { ProjectRuntime } from '../log/index.js'
import type { SessionView } from '../sessions/session-context.js'

/** One thing that happened in the project, already phrased for this device. */
export interface ActivityEntry {
  readonly hlc: string
  readonly device: DeviceId
  readonly session: string
  readonly agent: string
  readonly item: ActivityItem
}

/**
 * Everything describable that happened in the project, oldest first. Records are converted to
 * this device's paths before they are described, so the AI reads paths it can actually open.
 */
export function collectActivity(rt: ProjectRuntime, view: SessionView): readonly ActivityEntry[] {
  const adapters = new Map<string, AgentAdapter>(rt.ports.adapters.map((a) => [a.kind, a]))
  const appends = rt.events.filter(isKnownEvent).filter((e): e is SessionAppendEvent => e.type === 'session.append')
  const entries: ActivityEntry[] = []
  for (const event of appends.sort(compareEvents)) {
    const adapter = adapters.get(event.body.session.agent)
    if (adapter?.describeRecord === undefined) continue
    for (const line of event.body.lines) {
      const item = adapter.describeRecord(adapter.toNative(line, view.paths))
      if (item !== null) {
        entries.push({ hlc: event.hlc, device: event.device, session: sessionKey(event.body.session), agent: adapter.displayName, item })
      }
    }
  }
  return entries
}
