import type { RecordId } from '@fuzjay/protocol'
import { latestTip, pathTo, reachable, tipsAmong } from './branches.js'
import type { SessionGraph } from './session-graph.js'

/**
 * What a device should do with one session, local-first:
 * the device's own file decides which branch it is on, and it never silently switches.
 *
 * - `create`      no local file yet: materialize the latest branch.
 * - `local-ahead` the local file has records not yet captured: capture before anything else.
 * - `sync`        append records that extend the local branch; report branches that diverge
 *                 from it (`divergentTips`) so the user can open them as separate sessions.
 */
export type SessionSyncPlan =
  | { readonly kind: 'create'; readonly records: readonly RecordId[] }
  | { readonly kind: 'local-ahead' }
  | { readonly kind: 'sync'; readonly append: readonly RecordId[]; readonly divergentTips: readonly RecordId[] }

const NOTHING: SessionSyncPlan = { kind: 'sync', append: [], divergentTips: [] }

export function planSessionSync(graph: SessionGraph, localChain: readonly RecordId[]): SessionSyncPlan {
  const all = reachable(graph)
  const localTip = localChain.at(-1)
  if (localTip === undefined) {
    const tip = latestTip(graph, tipsAmong(graph, all))
    return tip === null ? NOTHING : { kind: 'create', records: pathTo(graph, tip) }
  }
  if (!all.has(localTip)) return { kind: 'local-ahead' }

  const below = reachable(graph, localTip)
  const tipsBelow = tipsAmong(graph, below)
  const follow = latestTip(graph, tipsBelow)
  const append = follow === null ? [] : pathTo(graph, follow).slice(pathTo(graph, localTip).length)
  const elsewhere = tipsAmong(graph, all).filter((t) => t !== localTip && !below.has(t))
  const divergentTips = [...elsewhere, ...tipsBelow.filter((t) => t !== follow)]
  return { kind: 'sync', append, divergentTips }
}
