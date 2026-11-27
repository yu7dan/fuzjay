import { readNewLines, type TailCursor } from '@fuzjay/adapter-kit'
import type { AgentAdapter, LocalSession } from '@fuzjay/contracts'
import { recordId } from '@fuzjay/crypto'
import { canonicalRecord, sessionKey, type RecordId } from '@fuzjay/protocol'
import { recordLocal, type EventDraft, type ProjectRuntime } from '../log/index.js'
import type { SessionState } from '../state/index.js'
import { sessionView, type SessionView } from './session-context.js'

/** Turn new local agent records into events. Records any device already published are skipped. */
export async function capture(rt: ProjectRuntime): Promise<number> {
  const view = await sessionView(rt)
  let records = 0
  for (const { adapter, install } of view.installs.values()) {
    for (const session of await adapter.listSessions(view.ctx, install)) {
      if (!view.mapper.toPortable(session.cwd).startsWith('{project}')) continue
      records += await captureSession(rt, view, adapter, session)
    }
  }
  return records
}

async function captureSession(rt: ProjectRuntime, view: SessionView, adapter: AgentAdapter, session: LocalSession): Promise<number> {
  const key = sessionKey(session.ref)
  const prior = rt.state.sessions[key]
  const start: SessionState = prior?.file === session.file ? prior : { file: session.file, cursor: null, tip: null, declared: false, divergentTips: [] }
  let read = await readNewLines(rt.ports.fs, session.file, start.cursor)
  const fromScratch = read.kind === 'rewritten'
  if (fromScratch) read = await readNewLines(rt.ports.fs, session.file, null)
  if (read.kind !== 'lines') return 0
  const base = fromScratch ? null : start.tip
  const { drafts, tip, count } = draftAppends({ view, adapter, session, lines: read.lines, base })
  const declared = start.declared || view.declarations.has(key)
  const declare: EventDraft[] = declared ? [] : [{ type: 'session.declare', body: { session: session.ref, cwd: view.mapper.toPortable(session.cwd), createdAtMs: Math.floor(session.updatedAtMs) } }]
  if (declare.length + drafts.length > 0) await recordLocal(rt, [...declare, ...drafts])
  rt.state.sessions[key] = { ...start, cursor: read.cursor satisfies TailCursor, tip, declared: true }
  return count
}

interface DraftInput {
  readonly view: SessionView
  readonly adapter: AgentAdapter
  readonly session: LocalSession
  readonly lines: readonly string[]
  /** ID of the record just before `lines` (the last one captured earlier). */
  readonly base: RecordId | null
}

interface DraftOutput {
  readonly drafts: readonly EventDraft[]
  readonly tip: RecordId | null
  readonly count: number
}

/** Group consecutive unknown records into `session.append` drafts, chained by record ID. */
function draftAppends({ view, adapter, session, lines, base }: DraftInput): DraftOutput {
  const graph = view.graphs.get(sessionKey(session.ref))
  const drafts: EventDraft[] = []
  let batch: { after: RecordId | null; lines: string[] } | null = null
  let after = base
  let count = 0
  for (const line of lines) {
    const portable = adapter.toPortable(line, view.paths)
    const id = recordId(canonicalRecord(portable), after)
    if (graph?.nodes.has(id) === true) {
      if (batch !== null) drafts.push({ type: 'session.append', body: { session: session.ref, ...batch } })
      batch = null
    } else {
      batch ??= { after, lines: [] }
      batch.lines.push(portable)
      count++
    }
    after = id
  }
  if (batch !== null) drafts.push({ type: 'session.append', body: { session: session.ref, ...batch } })
  return { drafts, tip: after, count }
}
