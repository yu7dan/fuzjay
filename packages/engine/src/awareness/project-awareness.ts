import { ok, type Result } from '@fuzjay/std'
import { isKnownEvent, sessionKey, type DeviceId, type FuzjayError } from '@fuzjay/protocol'
import type { MountedProject } from '../device/mounts.js'
import { openProject } from '../log/index.js'
import type { EnginePorts } from '../ports.js'
import { sessionView } from '../sessions/session-context.js'
import { loadDeviceRegistry, type UnlockedDevice } from '../vault/index.js'
import { collectActivity, type ActivityEntry } from './activity.js'

/** Everything needed to answer "what happened elsewhere?" for any session of a project, cheaply. */
export interface ProjectAwareness {
  readonly entries: readonly ActivityEntry[]
  /** For each session: the other devices that wrote to it. */
  readonly authors: ReadonlyMap<string, readonly DeviceId[]>
  readonly deviceNames: ReadonlyMap<string, string>
}

export async function projectAwareness(
  ports: EnginePorts,
  unlocked: UnlockedDevice,
  mount: MountedProject,
): Promise<Result<ProjectAwareness, FuzjayError<'FJ-CRYPTO-002' | 'FJ-VAULT-001' | 'FJ-VAULT-002'>>> {
  const opened = await openProject(ports, unlocked, mount)
  if (!opened.ok) return opened
  const rt = opened.value
  const view = await sessionView(rt)
  const registry = await loadDeviceRegistry(ports, unlocked)
  const authors = new Map<string, DeviceId[]>()
  for (const e of rt.events.filter(isKnownEvent)) {
    if (e.type !== 'session.append' || e.device === unlocked.device) continue
    const key = sessionKey((e).body.session)
    const list = authors.get(key) ?? []
    if (!list.includes(e.device)) authors.set(key, [...list, e.device])
  }
  const deviceNames = new Map([...registry].map(([id, r]) => [id as string, r.name]))
  return ok({ entries: collectActivity(rt, view), authors, deviceNames })
}
