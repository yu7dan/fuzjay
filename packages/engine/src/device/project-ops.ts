import type { Result } from '@fuzjay/std'
import { ok } from '@fuzjay/std'
import type { FuzjayError, ProjectId } from '@fuzjay/protocol'
import { openProject, pull, publish, recordLocal, saveProject, type PeerMap, type PullReport } from '../log/index.js'
import type { EnginePorts } from '../ports.js'
import { createProject } from '../project/index.js'
import { capture, describeSessions, restore, type RestoreReport, type SessionDescription } from '../sessions/index.js'
import type { UnlockedDevice } from '../vault/index.js'
import { followWorkspace, publishWorkspace, type WorkspaceStatus } from '../workspace/index.js'
import { publishAgentFiles, restoreAgentFiles, type AgentFilesReport } from '../agent-files/index.js'
import { sessionView } from '../sessions/session-context.js'
import { saveMount, type MountedProject } from './mounts.js'

type OpenError = FuzjayError<'FJ-CRYPTO-002' | 'FJ-VAULT-001' | 'FJ-VAULT-002'>

export interface SyncReport {
  readonly captured: number
  readonly published: number
  /** This device's last published sequence number afterwards (for peer notices). */
  readonly lastSeq: number
  readonly pulled: PullReport
  readonly restored: RestoreReport
  /** Uncommitted work: whether this device published its own, and what happened to others'. */
  readonly workspace: { readonly published: boolean; readonly status: WorkspaceStatus }
  /** Files agents keep about the project (e.g. memory). */
  readonly agentFiles: AgentFilesReport & { readonly published: number }
}

/** Start syncing a local directory as a new project. */
export async function addProject(
  ports: EnginePorts,
  unlocked: UnlockedDevice,
  input: { readonly root: string; readonly name: string; readonly gitRemote: string | null },
): Promise<Result<MountedProject, OpenError>> {
  const info = await createProject(ports, unlocked, { name: input.name, gitRemote: input.gitRemote })
  return mountProject(ports, unlocked, { id: info.id, name: info.name, root: input.root, announce: true })
}

/** Keep an existing project (created on another device) at `root` on this device. */
export async function mountProject(
  ports: EnginePorts,
  unlocked: UnlockedDevice,
  input: { readonly id: ProjectId; readonly name: string; readonly root: string; readonly announce?: boolean },
): Promise<Result<MountedProject, OpenError>> {
  const mount: MountedProject = { id: input.id, name: input.name, root: await ports.platform.realpath(input.root) }
  const rt = await openProject(ports, unlocked, mount)
  if (!rt.ok) return rt
  const declare = input.announce === true ? [{ type: 'project.declare' as const, body: { name: input.name, gitRemote: null } }] : []
  await recordLocal(rt.value, [...declare, { type: 'project.mount', body: { os: ports.platform.os, nativeRoot: mount.root } }])
  await saveProject(rt.value)
  await saveMount(ports, mount)
  return ok(mount)
}

/** One full cycle: capture local work, publish it, pull everyone else's, restore it locally. */
export async function syncProject(
  ports: EnginePorts,
  unlocked: UnlockedDevice,
  mount: MountedProject,
  peers: PeerMap = new Map(),
): Promise<Result<SyncReport, OpenError>> {
  const opened = await openProject(ports, unlocked, mount)
  if (!opened.ok) return opened
  const rt = opened.value
  try {
    const captured = await capture(rt)
    let published = await publish(rt)
    const pulled = await pull(rt, peers)
    const restored = await restore(rt)
    // First adopt other devices' work, then publish this device's own on top of it (accurate base).
    const status = await followWorkspace(rt)
    const view = await sessionView(rt)
    const filesRestored = await restoreAgentFiles(rt, view)
    const workspacePublished = await publishWorkspace(rt)
    const filesPublished = await publishAgentFiles(rt, view)
    if (workspacePublished || filesPublished > 0) published += await publish(rt)
    const workspace = { published: workspacePublished, status }
    const agentFiles = { ...filesRestored, published: filesPublished }
    const lastSeq = Math.max(0, ...rt.events.filter((e) => e.device === unlocked.device).map((e) => e.seq))
    return ok({ captured, published, lastSeq, pulled, restored, workspace, agentFiles })
  } finally {
    await saveProject(rt)
  }
}

/** Sessions of a mounted project, with resume commands for this device. */
export async function projectSessions(
  ports: EnginePorts,
  unlocked: UnlockedDevice,
  mount: MountedProject,
): Promise<Result<readonly SessionDescription[], OpenError>> {
  const opened = await openProject(ports, unlocked, mount)
  return opened.ok ? ok(await describeSessions(opened.value)) : opened
}
