import { readFile, realpath, writeFile } from 'node:fs/promises'
import { join, sep } from 'node:path'
import { err, ok, type Result } from '@fuzjay/std'
import type { ApiError, ApiParams, ApiResult } from '@fuzjay/api'
import { buildDigest, listMounts, projectAwareness, type MountedProject, type ProjectAwareness } from '@fuzjay/engine'
import { notReady, type DaemonContext } from './daemon-context.js'

/** Per-project awareness, refreshed after every sync so hook calls are a lookup. */
const cache = new Map<string, ProjectAwareness>()

export async function refreshAwareness(ctx: DaemonContext, mount: MountedProject): Promise<void> {
  if (ctx.ports === null || ctx.unlocked === null) return
  const result = await projectAwareness(ctx.ports, ctx.unlocked, mount)
  if (result.ok) cache.set(mount.id, result.value)
}

const cursorsPath = (ctx: DaemonContext): string => join(ctx.dataDir, 'awareness.json')

async function loadCursors(ctx: DaemonContext): Promise<Record<string, string>> {
  try {
    return JSON.parse(await readFile(cursorsPath(ctx), 'utf8')) as Record<string, string>
  } catch {
    return {}
  }
}

async function mountFor(ctx: DaemonContext, cwd: string): Promise<MountedProject | undefined> {
  if (ctx.ports === null) return undefined
  const here = await realpath(cwd).catch(() => cwd)
  return (await listMounts(ctx.ports)).find((m) => here === m.root || here.startsWith(m.root + sep))
}

/** Short, stable device labels for the digest; the raw device ID is meaningless to an agent. */
const deviceNamer =
  (awareness: ProjectAwareness) =>
  (device: string): string =>
    awareness.deviceNames.get(device) ?? device.slice(0, 8)

/** Load the cached awareness snapshot, refreshing it once after a daemon start. */
async function awarenessFor(ctx: DaemonContext, cwd: string): Promise<ProjectAwareness | null> {
  const mount = await mountFor(ctx, cwd)
  if (mount === undefined) return null
  if (!cache.has(mount.id)) await refreshAwareness(ctx, mount)
  return cache.get(mount.id) ?? null
}

/** A session key no real session can have (`agent:nativeId` always carries a colon). */
const NO_SESSION = ''

/** Answer a hook: what this session has not been told yet, then move its cursor forward. */
export async function digestHandler(
  ctx: DaemonContext,
  p: ApiParams<'awareness.digest'>,
): Promise<Result<ApiResult<'awareness.digest'>, ApiError>> {
  if (ctx.unlocked === null) return err(notReady())
  const awareness = await awarenessFor(ctx, p.cwd)
  if (awareness === null) return ok({ context: null })
  const session = `${p.agent}:${p.nativeId}`
  const cursors = await loadCursors(ctx)
  const name = deviceNamer(awareness)
  const digest = buildDigest({
    entries: awareness.entries,
    session,
    since: cursors[session] ?? null,
    deviceName: name,
    ...(p.event === 'SessionStart' ? { continuedFrom: (awareness.authors.get(session) ?? []).map(name) } : {}),
  })
  if (digest.latestHlc !== null) {
    await writeFile(cursorsPath(ctx), JSON.stringify({ ...cursors, [session]: digest.latestHlc }), { mode: 0o600 })
  }
  return ok({ context: digest.text })
}

/** A read-only digest for a front end: every session, no cursor movement. */
export async function activityHandler(
  ctx: DaemonContext,
  p: ApiParams<'awareness.activity'>,
): Promise<Result<ApiResult<'awareness.activity'>, ApiError>> {
  if (ctx.unlocked === null) return err(notReady())
  const awareness = await awarenessFor(ctx, p.cwd)
  if (awareness === null) return ok({ text: null })
  const digest = buildDigest({
    entries: awareness.entries,
    session: NO_SESSION,
    since: null,
    deviceName: deviceNamer(awareness),
    maxChars: p.limit ?? 3000,
  })
  return ok({ text: digest.text })
}
