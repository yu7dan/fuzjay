import type { ResumeCommand } from '@fuzjay/contracts'
import { reachable } from '@fuzjay/core'
import type { ProjectRuntime } from '../log/index.js'
import { sessionView } from './session-context.js'
import { summarizeSession, type SessionSummary } from './summary.js'

export interface SessionDescription {
  readonly key: string
  readonly agent: string
  readonly nativeId: string
  readonly file: string | null
  readonly records: number
  readonly divergentBranches: number
  /** `null` when the agent is not installed on this device or the session is outside the project. */
  readonly resume: ResumeCommand | null
  readonly summary: SessionSummary
}

/** Every session of the project as this device sees it. */
export async function describeSessions(rt: ProjectRuntime): Promise<readonly SessionDescription[]> {
  const view = await sessionView(rt)
  const out: SessionDescription[] = []
  for (const [key, graph] of view.graphs) {
    const state = rt.state.sessions[key]
    const decl = view.declarations.get(key)
    const agent = view.installs.get(graph.ref.agent)
    const resume =
      agent === undefined || !decl?.cwd.startsWith('{project}')
        ? null
        : agent.adapter.resumeCommand(agent.install, graph.ref, view.mapper.toNative(decl.cwd))
    out.push({
      key,
      agent: graph.ref.agent,
      nativeId: graph.ref.nativeId,
      file: state?.file ?? null,
      records: reachable(graph).size,
      divergentBranches: state?.divergentTips.length ?? 0,
      resume,
      summary: summarizeSession(graph, rt.ports.adapters.find((a) => a.kind === graph.ref.agent)),
    })
  }
  return out
}
