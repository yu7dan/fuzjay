import type { RecordId } from '@fuzjay/protocol'
import type { SessionGraph } from './session-graph.js'

/** Records reachable from the session start, i.e. not waiting for a parent that has not arrived yet. */
export function reachable(graph: SessionGraph, from: RecordId | null = null): ReadonlySet<RecordId> {
  const seen = new Set<RecordId>()
  const stack = [...(graph.children.get(from) ?? [])]
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    if (seen.has(id)) continue
    seen.add(id)
    stack.push(...(graph.children.get(id) ?? []))
  }
  return seen
}

/** Leaves among `ids`: records with no children. */
export const tipsAmong = (graph: SessionGraph, ids: Iterable<RecordId>): RecordId[] =>
  [...ids].filter((id) => (graph.children.get(id)?.length ?? 0) === 0)

/** The path from the session start to `tip`, inclusive. */
export function pathTo(graph: SessionGraph, tip: RecordId): RecordId[] {
  const path: RecordId[] = []
  for (let id: RecordId | null = tip; id !== null; id = graph.nodes.get(id)?.after ?? null) path.push(id)
  return path.reverse()
}

/** The most recently written tip (ties broken by ID): the branch a fresh device follows. */
export function latestTip(graph: SessionGraph, tips: readonly RecordId[]): RecordId | null {
  let best: RecordId | null = null
  for (const id of tips) {
    if (best === null || isLater(graph, id, best)) best = id
  }
  return best
}

function isLater(graph: SessionGraph, a: RecordId, b: RecordId): boolean {
  const ha = graph.nodes.get(a)?.hlc ?? ''
  const hb = graph.nodes.get(b)?.hlc ?? ''
  return ha !== hb ? ha > hb : a > b
}
