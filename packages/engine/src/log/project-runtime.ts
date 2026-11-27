import type { Result } from '@fuzjay/std'
import { ok } from '@fuzjay/std'
import type { DecodedEvent, FuzjayError, ProjectId } from '@fuzjay/protocol'
import type { EnginePorts } from '../ports.js'
import { loadKeyring, type ProjectKeyring } from '../project/index.js'
import { loadProjectState, readEventLog, saveProjectState, type ProjectState } from '../state/index.js'
import type { UnlockedDevice } from '../vault/index.js'

/** Everything one sync cycle needs for one project, loaded once and saved at the end. */
export interface ProjectRuntime {
  readonly ports: EnginePorts
  readonly unlocked: UnlockedDevice
  readonly project: ProjectId
  /** Where this device keeps the project (native path). */
  readonly root: string
  keyring: ProjectKeyring
  readonly events: DecodedEvent[]
  readonly state: ProjectState
}

export interface ProjectMount {
  readonly id: ProjectId
  readonly root: string
}

export async function openProject(
  ports: EnginePorts,
  unlocked: UnlockedDevice,
  mount: ProjectMount,
): Promise<Result<ProjectRuntime, FuzjayError<'FJ-CRYPTO-002' | 'FJ-VAULT-001' | 'FJ-VAULT-002'>>> {
  const [keyring, events, state] = await Promise.all([
    loadKeyring(ports, unlocked, mount.id),
    readEventLog(ports, mount.id),
    loadProjectState(ports, mount.id),
  ])
  if (!keyring.ok) return keyring
  return ok({ ports, unlocked, project: mount.id, root: mount.root, keyring: keyring.value, events, state })
}

export const saveProject = (rt: ProjectRuntime): Promise<void> => saveProjectState(rt.ports, rt.project, rt.state)
