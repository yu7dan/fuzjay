import type { AgentAdapter, AgentInstall } from '@fuzjay/contracts'
import { compareEvents } from '@fuzjay/core'
import { isKnownEvent, utf8Decode, utf8Encode, type AgentFileEvent, type ChunkId } from '@fuzjay/protocol'
import { getChunk, putChunk } from '../chunks/index.js'
import { recordLocal, type EventDraft, type ProjectRuntime } from '../log/index.js'
import type { SessionView } from '../sessions/session-context.js'
import { areaPath, fileKey, readArea, type AreaFile } from './agent-area.js'

export interface AgentFilesReport {
  written: number
  /** Changed here and on another device since the last sync: the local version was kept. */
  conflicts: number
}

type Synced = Record<string, ChunkId | null>

/** Apply other devices' newest version of each agent file where this device has not changed it. */
export async function restoreAgentFiles(rt: ProjectRuntime, view: SessionView): Promise<AgentFilesReport> {
  const report: AgentFilesReport = { written: 0, conflicts: 0 }
  const synced = (rt.state.agentFiles ??= {})
  for (const [key, event] of latestPerFile(rt)) {
    const dir = dirFor(view, event.body.agent, rt.root)
    const pending = event.device !== rt.unlocked.device && event.body.chunk !== synced[key]
    if (dir !== null && pending) await restoreOne(rt, view, { dir, key, event, synced, report })
  }
  return report
}

function latestPerFile(rt: ProjectRuntime): Map<string, AgentFileEvent> {
  const latest = new Map<string, AgentFileEvent>()
  const events = rt.events.filter(isKnownEvent).filter((e): e is AgentFileEvent => e.type === 'agent.file')
  for (const e of events.sort(compareEvents)) latest.set(fileKey(e.body.agent, e.body.path), e)
  return latest
}

interface RestoreOne {
  readonly dir: string
  readonly key: string
  readonly event: AgentFileEvent
  readonly synced: Synced
  readonly report: AgentFilesReport
}

async function restoreOne(rt: ProjectRuntime, view: SessionView, { dir, key, event, synced, report }: RestoreOne): Promise<void> {
  const local = (await readArea(rt, view, dir)).get(event.body.path)?.id ?? null
  if (local === event.body.chunk) {
    synced[key] = event.body.chunk // already identical here
  } else if (local !== (synced[key] ?? null)) {
    report.conflicts++ // edited here too since the last sync: keep this device's version
  } else if (await writeVersion(rt, view, { dir, event })) {
    synced[key] = event.body.chunk
    report.written++
  }
}

/** Publish this device's changes to agent files since the last sync. Returns how many changed. */
export async function publishAgentFiles(rt: ProjectRuntime, view: SessionView): Promise<number> {
  const synced = (rt.state.agentFiles ??= {})
  const drafts: EventDraft[] = []
  for (const { adapter, install } of view.installs.values()) {
    const dir = adapter.projectFilesDir?.(install, rt.root)
    if (dir === undefined) continue
    const current = await readArea(rt, view, dir)
    drafts.push(...(await changedFiles(rt, adapter, current, synced)), ...deletedFiles(adapter, current, synced))
  }
  if (drafts.length > 0) await recordLocal(rt, drafts)
  return drafts.length
}

async function changedFiles(rt: ProjectRuntime, adapter: AgentAdapter, current: ReadonlyMap<string, AreaFile>, synced: Synced): Promise<EventDraft[]> {
  const drafts: EventDraft[] = []
  for (const [path, file] of current) {
    const key = fileKey(adapter.kind, path)
    if (synced[key] === file.id) continue
    await putChunk(rt, file.portable)
    drafts.push({ type: 'agent.file', body: { agent: adapter.kind, path, chunk: file.id, base: synced[key] ?? null } })
    synced[key] = file.id
  }
  return drafts
}

function deletedFiles(adapter: AgentAdapter, current: ReadonlyMap<string, AreaFile>, synced: Synced): EventDraft[] {
  const prefix = `${adapter.kind}/`
  return Object.entries(synced).flatMap(([key, id]) => {
    const path = key.slice(prefix.length)
    if (!key.startsWith(prefix) || id === null || current.has(path)) return []
    synced[key] = null
    return [{ type: 'agent.file' as const, body: { agent: adapter.kind, path, chunk: null, base: id } }]
  })
}

function dirFor(view: SessionView, agent: string, root: string): string | null {
  const found: { readonly adapter: AgentAdapter; readonly install: AgentInstall } | undefined = view.installs.get(agent)
  return found?.adapter.projectFilesDir?.(found.install, root) ?? null
}

async function writeVersion(
  rt: ProjectRuntime,
  view: SessionView,
  { dir, event }: { readonly dir: string; readonly event: AgentFileEvent },
): Promise<boolean> {
  const target = areaPath(rt, dir, event.body.path)
  if (event.body.chunk === null) {
    await rt.ports.fs.remove(target)
    return true
  }
  const chunk = await getChunk(rt, event.body.chunk)
  if (!chunk.ok) return false
  await rt.ports.fs.mkdirp(dir)
  await rt.ports.fs.writeFileAtomic(target, utf8Encode(view.mapper.toNativeText(utf8Decode(chunk.value))))
  return true
}
