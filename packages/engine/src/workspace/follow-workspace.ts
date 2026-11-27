import { compareEvents } from '@fuzjay/core'
import { isKnownEvent, type WorkspaceSnapshotBody, type WorkspaceSnapshotEvent } from '@fuzjay/protocol'
import { getChunk } from '../chunks/index.js'
import type { ProjectRuntime } from '../log/index.js'
import { nativeJoin, takeSnapshot } from './snapshot.js'

/**
 * - `in-sync`        nothing newer from other devices
 * - `applied`        another device's newer work was applied here
 * - `local-changes`  this device has edits that are not synced yet: nothing touched
 * - `diverged`       both devices changed the same synced state: nothing touched, both versions kept in history
 * - `other-commit`   the other device is on another commit: nothing touched (pull or check out first)
 * - `conflict`       the work does not apply cleanly: everything was put back
 * - `not-a-repo`     the project root is not the root of a Git repository
 */
export type WorkspaceStatus = 'in-sync' | 'applied' | 'local-changes' | 'diverged' | 'other-commit' | 'conflict' | 'not-a-repo'

const snapshots = (rt: ProjectRuntime): WorkspaceSnapshotEvent[] =>
  rt.events
    .filter(isKnownEvent)
    .filter((e): e is WorkspaceSnapshotEvent => e.type === 'workspace.snapshot')
    .sort(compareEvents)

/**
 * Bring the newest work from other devices into this working copy, but only when that is provably
 * safe: same commit, and this copy is exactly what it last synced (no edits made here since).
 */
export async function followWorkspace(rt: ProjectRuntime): Promise<WorkspaceStatus> {
  const all = snapshots(rt)
  const newest = pendingSnapshot(rt, all)
  if (newest === null) return 'in-sync'
  const local = await takeSnapshot(rt)
  if (local === null) return 'not-a-repo'
  if (local.body.fingerprint === newest.body.fingerprint) return markSynced(rt, newest)
  const plan = planTransition(rt, all, local.body, newest.body)
  if (typeof plan === 'string') return plan
  return (await transition(rt, plan.previous, newest.body)) ? markSynced(rt, newest) : 'conflict'
}

/** The newest snapshot from another device that this device has not synced yet. */
function pendingSnapshot(rt: ProjectRuntime, all: readonly WorkspaceSnapshotEvent[]): WorkspaceSnapshotEvent | null {
  const newest = all.at(-1)
  if (newest === undefined || newest.device === rt.unlocked.device) return null
  const syncedHlc = rt.state.workspace?.hlc ?? null
  return syncedHlc !== null && newest.hlc <= syncedHlc ? null : newest
}

/** Safe to move from the local state to `next`? Returns what to undo first, or why not. */
function planTransition(
  rt: ProjectRuntime,
  all: readonly WorkspaceSnapshotEvent[],
  local: WorkspaceSnapshotBody,
  next: WorkspaceSnapshotBody,
): { readonly previous: WorkspaceSnapshotBody | null } | WorkspaceStatus {
  const synced = rt.state.workspace?.fingerprint
  const isClean = local.patch === null && local.files.length === 0
  if (!isClean && local.fingerprint !== synced) return 'local-changes'
  if (local.head !== next.head) return 'other-commit'
  if (isClean) return { previous: null } // nothing here to lose
  if (next.base !== synced) return 'diverged' // not built on top of what this device has
  const previous = all.findLast((e) => e.body.fingerprint === synced)?.body
  return previous === undefined ? 'local-changes' : { previous }
}

function markSynced(rt: ProjectRuntime, snapshot: WorkspaceSnapshotEvent): WorkspaceStatus {
  rt.state.workspace = { fingerprint: snapshot.body.fingerprint, hlc: snapshot.hlc }
  return 'applied'
}

/** previous → next, all or nothing. */
async function transition(rt: ProjectRuntime, previous: WorkspaceSnapshotBody | null, next: WorkspaceSnapshotBody): Promise<boolean> {
  const previousPaths = new Set(previous?.files.map((f) => f.path) ?? [])
  for (const file of next.files) {
    if (!previousPaths.has(file.path) && (await rt.ports.fs.stat(nativeJoin(rt, file.path))) !== null) return false
  }
  if (previous !== null && !(await undo(rt, previous))) return false
  if (await apply(rt, next)) return true
  if (previous !== null) await apply(rt, previous) // put this device back exactly as it was
  return false
}

async function patchBytes(rt: ProjectRuntime, snapshot: WorkspaceSnapshotBody): Promise<Uint8Array | null> {
  if (snapshot.patch === null) return new Uint8Array()
  const chunk = await getChunk(rt, snapshot.patch)
  return chunk.ok ? chunk.value : null
}

async function undo(rt: ProjectRuntime, snapshot: WorkspaceSnapshotBody): Promise<boolean> {
  const patch = await patchBytes(rt, snapshot)
  if (patch === null) return false
  if (patch.length > 0 && !(await rt.ports.git.apply(rt.root, patch, true))) return false
  for (const file of snapshot.files) await rt.ports.fs.remove(nativeJoin(rt, file.path))
  return true
}

async function apply(rt: ProjectRuntime, snapshot: WorkspaceSnapshotBody): Promise<boolean> {
  const patch = await patchBytes(rt, snapshot)
  if (patch === null || (patch.length > 0 && !(await rt.ports.git.canApply(rt.root, patch, false)))) return false
  const files: { path: string; bytes: Uint8Array }[] = []
  for (const file of snapshot.files) {
    const chunk = await getChunk(rt, file.chunk)
    if (!chunk.ok) return false
    files.push({ path: file.path, bytes: chunk.value })
  }
  if (patch.length > 0 && !(await rt.ports.git.apply(rt.root, patch, false))) return false
  for (const file of files) {
    const target = nativeJoin(rt, file.path)
    await rt.ports.fs.mkdirp(target.slice(0, Math.max(target.lastIndexOf('/'), target.lastIndexOf('\\'))))
    await rt.ports.fs.writeFileAtomic(target, file.bytes)
  }
  return true
}
