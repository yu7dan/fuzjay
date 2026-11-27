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

/** Answer a hook: what this session has not been told yet, then move its cursor forward. */
export async function digestHandler(
  ctx: DaemonContext,
  p: ApiParams<'awareness.digest'>,
): Promise<Result<ApiResult<'awareness.digest'>, ApiError>> {
  if (ctx.unlocked === null) return err(notReady())
  const mount = await mountFor(ctx, p.cwd)
  if (mount === undefined) return ok({ context: null })
  if (!cache.has(mount.id)) await refreshAwareness(ctx, mount)
  const awareness = cache.get(mount.id)
  if (awareness === undefined) return ok({ context: null })
  const session = `${p.agent}:${p.nativeId}`
  const cursors = await loadCursors(ctx)
  const name = (device: string): string => awareness.deviceNames.get(device) ?? device.slice(0, 8)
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
