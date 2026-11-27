import { posix, win32 } from 'node:path'
import { readNewLines } from '@fuzjay/adapter-kit'
import type { AgentAdapter, AgentInstall } from '@fuzjay/contracts'
import { planSessionSync, type SessionGraph } from '@fuzjay/core'
import { utf8Encode, type RecordId, type SessionDeclareBody } from '@fuzjay/protocol'
import type { ProjectRuntime } from '../log/index.js'
import type { SessionState } from '../state/index.js'
import { sessionView, type SessionView } from './session-context.js'

/** A session file written in the last few seconds is assumed to be in use by its agent. */
const ACTIVE_WINDOW_MS = 10_000

export interface RestoreReport {
  created: number
  appended: number
  /** Sessions skipped this round because their agent is using them or they have uncaptured lines. */
  busy: number
  diverged: number
}

interface SessionTarget {
  readonly key: string
  readonly graph: SessionGraph
  readonly decl: SessionDeclareBody
  readonly adapter: AgentAdapter
  readonly install: AgentInstall
}

/** Write remote progress into local agent files, local-first and never into a busy session. */
export async function restore(rt: ProjectRuntime): Promise<RestoreReport> {
  const view = await sessionView(rt)
  const report: RestoreReport = { created: 0, appended: 0, busy: 0, diverged: 0 }
  for (const [key, graph] of view.graphs) {
    const decl = view.declarations.get(key)
    const agent = view.installs.get(graph.ref.agent)
    if (decl === undefined || agent === undefined || !decl.cwd.startsWith('{project}')) continue
    await restoreSession(rt, view, { key, graph, decl, ...agent }, report)
  }
  return report
}

async function restoreSession(rt: ProjectRuntime, view: SessionView, t: SessionTarget, report: RestoreReport): Promise<void> {
  const prior = rt.state.sessions[t.key]
  const file = prior?.file ?? t.adapter.sessionFile(t.install, t.graph.ref, view.mapper.toNative(t.decl.cwd), t.decl.createdAtMs)
  const plan = planSessionSync(t.graph, prior?.tip ? [prior.tip] : [])
  if (plan.kind === 'local-ahead') report.busy++
  else if (plan.kind === 'create') await applyCreate(rt, view, { t, file, ids: plan.records, mode: 'create' }, report)
  else await applySync(rt, view, { t, file, ids: plan.append, mode: 'append' }, { divergentTips: plan.divergentTips, report })
}

async function applyCreate(rt: ProjectRuntime, view: SessionView, write: WriteInput, report: RestoreReport): Promise<void> {
  const untracked = rt.state.sessions[write.t.key] === undefined && (await rt.ports.fs.stat(write.file)) !== null
  if (untracked) return // a local file capture has not seen yet: capture first
  await writeRecords(rt, view, write)
  report.created++
}

async function applySync(
  rt: ProjectRuntime,
  view: SessionView,
  write: WriteInput,
  { divergentTips, report }: { readonly divergentTips: readonly RecordId[]; readonly report: RestoreReport },
): Promise<void> {
  const prior = rt.state.sessions[write.t.key]
  const state: SessionState = { ...prior, file: write.file, cursor: prior?.cursor ?? null, tip: prior?.tip ?? null, declared: true, divergentTips }
  rt.state.sessions[write.t.key] = state
  if (divergentTips.length > 0) report.diverged++
  if (write.ids.length === 0) return
  if (await isBusy(rt, state)) {
    report.busy++
    return
  }
  await writeRecords(rt, view, write)
  report.appended++
}

/** In use by its agent, or holding lines we have not captured yet: do not touch it. */
async function isBusy(rt: ProjectRuntime, state: SessionState): Promise<boolean> {
  const stat = await rt.ports.fs.stat(state.file)
  if (stat === null) return false
  const recentlyWritten = stat.mtimeMs > rt.ports.clock.nowMs() - ACTIVE_WINDOW_MS && stat.mtimeMs !== state.ownWriteMtimeMs
  return recentlyWritten || stat.size !== (state.cursor?.offset ?? 0)
}

interface WriteInput {
  readonly t: SessionTarget
  readonly file: string
  readonly ids: readonly RecordId[]
  readonly mode: 'create' | 'append'
}

async function writeRecords(rt: ProjectRuntime, view: SessionView, { t, file, ids, mode }: WriteInput): Promise<void> {
  const native = ids.map((id) => t.adapter.toNative(t.graph.nodes.get(id)?.record ?? '', view.paths))
  const bytes = utf8Encode(native.join('\n') + '\n')
  const prior = rt.state.sessions[t.key]
  if (mode === 'create') {
    await rt.ports.fs.mkdirp((t.install.os === 'win32' ? win32 : posix).dirname(file))
    await rt.ports.fs.writeFileAtomic(file, bytes)
  } else {
    await rt.ports.fs.appendFile(file, bytes)
  }
  rt.state.sessions[t.key] = await afterOwnWrite(rt, { file, prior, tip: ids.at(-1) ?? null, fromStart: mode === 'create' })
}

/** Session state after Fuzjay wrote to the file: new cursor, new tip, and the write's own mtime. */
async function afterOwnWrite(
  rt: ProjectRuntime,
  w: { readonly file: string; readonly prior: SessionState | undefined; readonly tip: RecordId | null; readonly fromStart: boolean },
): Promise<SessionState> {
  const read = await readNewLines(rt.ports.fs, w.file, w.fromStart ? null : (w.prior?.cursor ?? null))
  const ownWriteMtimeMs = (await rt.ports.fs.stat(w.file))?.mtimeMs
  return {
    file: w.file,
    cursor: read.kind === 'lines' ? read.cursor : null,
    tip: w.tip,
    declared: true,
    divergentTips: w.prior?.divergentTips ?? [],
    ...(ownWriteMtimeMs === undefined ? {} : { ownWriteMtimeMs }),
  }
}
