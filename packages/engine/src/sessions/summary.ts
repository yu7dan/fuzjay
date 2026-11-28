import type { AgentAdapter } from '@fuzjay/contracts'
import type { RecordNode, SessionGraph } from '@fuzjay/core'
import { decodeHlc, type DeviceId } from '@fuzjay/protocol'

/** What a person needs to recognise a session in a list. Derived from the graph; nothing is stored. */
export interface SessionSummary {
  /** The first thing the user asked, if the adapter can read prompts; `null` otherwise. */
  readonly title: string | null
  /** User prompts so far, across all branches. */
  readonly turns: number
  readonly lastAtMs: number | null
  /** Devices that wrote to the session, in order of their first record. */
  readonly devices: readonly DeviceId[]
}

/** Summarise one session. HLC strings sort in time order, so a string sort orders the records. */
export function summarizeSession(graph: SessionGraph, adapter: AgentAdapter | undefined): SessionSummary {
  const nodes = [...graph.nodes.values()].sort((a, b) => (a.hlc < b.hlc ? -1 : a.hlc > b.hlc ? 1 : 0))
  const prompts = nodes.map((n) => adapter?.describeRecord?.(n.record) ?? null).filter((item) => item?.kind === 'prompt')
  return {
    title: prompts[0]?.text ?? null,
    turns: prompts.length,
    lastAtMs: latest(nodes, adapter),
    devices: [...new Set(nodes.map((n) => n.device))],
  }
}

/** Prefer the agent's own clock: sessions imported later would otherwise all look brand new. */
function latest(nodes: readonly RecordNode[], adapter: AgentAdapter | undefined): number | null {
  let max: number | null = null
  for (const node of nodes) {
    const at = adapter?.recordTime?.(node.record) ?? hlcMs(node.hlc)
    if (at !== null && (max === null || at > max)) max = at
  }
  return max
}

function hlcMs(hlc: string): number | null {
  const decoded = decodeHlc(hlc)
  return decoded.ok ? decoded.value.wallMs : null
}
