import { createPathMapper, type PathMapper } from '@fuzjay/adapter-kit'
import type { AgentAdapter, AgentContext, AgentInstall, PathMap } from '@fuzjay/contracts'
import { recordId } from '@fuzjay/crypto'
import { foldSessionGraphs, type SessionGraph } from '@fuzjay/core'
import { isKnownEvent, sessionKey, type SessionAppendEvent, type SessionDeclareBody } from '@fuzjay/protocol'
import type { ProjectRuntime } from '../log/index.js'

/** Shared view of a project's sessions for one capture or restore pass. */
export interface SessionView {
  readonly ctx: AgentContext
  readonly paths: PathMap
  readonly mapper: PathMapper
  readonly graphs: ReadonlyMap<string, SessionGraph>
  readonly declarations: ReadonlyMap<string, SessionDeclareBody>
  readonly installs: ReadonlyMap<string, { readonly adapter: AgentAdapter; readonly install: AgentInstall }>
}

export async function sessionView(rt: ProjectRuntime): Promise<SessionView> {
  const { fs, platform, env } = rt.ports
  const ctx: AgentContext = { fs, platform, env }
  const paths: PathMap = { os: platform.os, project: rt.root, home: platform.homeDir }
  const known = rt.events.filter(isKnownEvent)
  const appends = known.filter((e): e is SessionAppendEvent => e.type === 'session.append')
  const declarations = new Map<string, SessionDeclareBody>()
  for (const e of known) if (e.type === 'session.declare' && !declarations.has(sessionKey(e.body.session))) declarations.set(sessionKey(e.body.session), e.body)
  const installs = new Map<string, { adapter: AgentAdapter; install: AgentInstall }>()
  for (const adapter of rt.ports.adapters) {
    const install = await adapter.detect(ctx)
    if (install !== null) installs.set(adapter.kind, { adapter, install })
  }
  return { ctx, paths, mapper: createPathMapper(paths), graphs: foldSessionGraphs(appends, recordId), declarations, installs }
}
