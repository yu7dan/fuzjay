import { basename } from 'node:path'
import { err, ok, type Result } from '@fuzjay/std'
import type { ApiError, ApiMethods, ApiParams, ApiResult, SessionInfo, SyncSummary } from '@fuzjay/api'
import {
  addProject,
  findMount,
  listMounts,
  listProjects,
  mountProject,
  projectSessions,
  syncProject,
  type EnginePorts,
  type MountedProject,
  type SyncReport,
  type UnlockedDevice,
} from '@fuzjay/engine'
import { parseProjectId } from '@fuzjay/protocol'
import { refreshAwareness } from './awareness.js'
import { notReady, toApiError, type DaemonContext } from './daemon-context.js'

interface Ready {
  readonly ports: EnginePorts
  readonly unlocked: UnlockedDevice
}
type Reply<M extends keyof ApiMethods> = Promise<Result<ApiResult<M>, ApiError>>

const ready = (ctx: DaemonContext): Ready | null =>
  ctx.ports === null || ctx.unlocked === null ? null : { ports: ctx.ports, unlocked: ctx.unlocked }

const mountInfo = (m: MountedProject): ApiResult<'projects.add'> => ({ id: m.id, name: m.name, root: m.root })

export async function listProjectsHandler(ctx: DaemonContext): Reply<'projects.list'> {
  const r = ready(ctx)
  if (r === null) return err(notReady())
  const mounted = await listMounts(r.ports)
  const all = await listProjects(r.ports, r.unlocked)
  const available = all.filter((p) => !mounted.some((m) => m.id === p.id)).map((p) => ({ id: p.id, name: p.name }))
  return ok({ mounted: mounted.map(mountInfo), available })
}

export async function addProjectHandler(ctx: DaemonContext, p: ApiParams<'projects.add'>): Reply<'projects.add'> {
  const r = ready(ctx)
  if (r === null) return err(notReady())
  const added = await addProject(r.ports, r.unlocked, { root: p.root, name: p.name === '' ? basename(p.root) : p.name, gitRemote: null })
  return added.ok ? ok(mountInfo(added.value)) : err(toApiError(added.error))
}

export async function mountProjectHandler(ctx: DaemonContext, p: ApiParams<'projects.mount'>): Reply<'projects.mount'> {
  const r = ready(ctx)
  const id = parseProjectId(p.id)
  if (r === null) return err(notReady())
  if (!id.ok) return err(toApiError(id.error))
  const info = (await listProjects(r.ports, r.unlocked)).find((x) => x.id === id.value)
  if (info === undefined) return err({ code: 'FJ-API-005', message: `No project ${p.id} in this account.` })
  const mounted = await mountProject(r.ports, r.unlocked, { id: id.value, name: info.name, root: p.root })
  return mounted.ok ? ok(mountInfo(mounted.value)) : err(toApiError(mounted.error))
}

export async function syncHandler(ctx: DaemonContext, p: ApiParams<'sync.now'>): Reply<'sync.now'> {
  const r = ready(ctx)
  if (r === null) return err(notReady())
  const mounts = (await listMounts(r.ports)).filter((m) => p.projectId === undefined || m.id === p.projectId)
  const summaries: SyncSummary[] = []
  await ctx.peers?.refresh()
  for (const mount of mounts) {
    const report = await syncProject(r.ports, r.unlocked, mount, ctx.peers?.peers())
    if (!report.ok) return err(toApiError(report.error))
    if (report.value.published > 0) {
      await ctx.peers?.notifyAll({ from: r.unlocked.device, project: mount.id, lastSeq: report.value.lastSeq })
    }
    summaries.push(summarize(mount, report.value))
    await refreshAwareness(ctx, mount)
  }
  ctx.lastSyncAtMs = Date.now()
  return ok(summaries)
}

const summarize = (mount: MountedProject, s: SyncReport): SyncSummary => ({
  projectId: mount.id,
  captured: s.captured,
  published: s.published,
  pulled: s.pulled.added,
  ...s.restored,
  rejected: s.pulled.rejected,
})

export async function sessionsHandler(ctx: DaemonContext, p: ApiParams<'sessions.list'>): Reply<'sessions.list'> {
  const found = await describe(ctx, p.projectId)
  if (!found.ok) return found
  return ok(
    found.value.map((s): SessionInfo => ({
      key: s.key,
      agent: s.agent,
      nativeId: s.nativeId,
      file: s.file,
      records: s.records,
      divergentBranches: s.divergentBranches,
      title: s.summary.title,
      turns: s.summary.turns,
      lastAtMs: s.summary.lastAtMs,
      devices: s.summary.devices,
    })),
  )
}

export async function resumeHandler(ctx: DaemonContext, p: ApiParams<'sessions.resume'>): Reply<'sessions.resume'> {
  const found = await describe(ctx, p.projectId)
  if (!found.ok) return found
  const session = found.value.find((s) => s.key === p.key || s.nativeId === p.key || s.nativeId.startsWith(p.key))
  if (session?.resume == null) return err({ code: 'FJ-API-006', message: `Session ${p.key} cannot be resumed on this device.` })
  return ok(session.resume)
}

async function describe(ctx: DaemonContext, projectId: string) {
  const r = ready(ctx)
  if (r === null) return err(notReady())
  const id = parseProjectId(projectId)
  const mount = id.ok ? await findMount(r.ports, id.value) : undefined
  if (mount === undefined) return err<ApiError>({ code: 'FJ-API-005', message: `Project ${projectId} is not on this device.` })
  const sessions = await projectSessions(r.ports, r.unlocked, mount)
  return sessions.ok ? ok(sessions.value) : err(toApiError(sessions.error))
}
