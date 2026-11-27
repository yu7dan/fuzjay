import {
  canonicalRecord,
  sessionKey,
  type DeviceId,
  type RecordId,
  type SessionAppendEvent,
  type SessionRef,
} from '@fuzjay/protocol'
import { compareEvents } from './event-order.js'

/** Computes a record ID from its canonical text and its parent (injected: core stays crypto-free). */
export type RecordHasher = (canonical: string, after: RecordId | null) => RecordId

export interface RecordNode {
  readonly id: RecordId
  readonly after: RecordId | null
  /** The record in portable form, exactly as appended. */
  readonly record: string
  /** First device known to have written it, and the HLC of that event. */
  readonly device: DeviceId
  readonly hlc: string
}

/**
 * All records of one session from all devices, as a tree. A linear session is a single path;
 * concurrent continuation on two devices shows up as two children of the same record.
 */
export interface SessionGraph {
  readonly ref: SessionRef
  readonly nodes: ReadonlyMap<RecordId, RecordNode>
  /** Child IDs per parent (`null` = session start), in deterministic order. */
  readonly children: ReadonlyMap<RecordId | null, readonly RecordId[]>
}

interface MutableGraph {
  ref: SessionRef
  nodes: Map<RecordId, RecordNode>
  children: Map<RecordId | null, RecordId[]>
}

/** Fold `session.append` events into one graph per session. Arrival order does not matter. */
export function foldSessionGraphs(
  events: readonly SessionAppendEvent[],
  hash: RecordHasher,
): ReadonlyMap<string, SessionGraph> {
  const graphs = new Map<string, MutableGraph>()
  for (const event of [...events].sort(compareEvents)) {
    const key = sessionKey(event.body.session)
    let graph = graphs.get(key)
    if (graph === undefined) {
      graph = { ref: event.body.session, nodes: new Map(), children: new Map() }
      graphs.set(key, graph)
    }
    addBatch(graph, event, hash)
  }
  for (const graph of graphs.values()) sortChildren(graph)
  return graphs
}

function addBatch(graph: MutableGraph, event: SessionAppendEvent, hash: RecordHasher): void {
  let after = event.body.after
  for (const record of event.body.lines) {
    const id = hash(canonicalRecord(record), after)
    if (!graph.nodes.has(id)) {
      graph.nodes.set(id, { id, after, record, device: event.device, hlc: event.hlc })
      const siblings = graph.children.get(after) ?? []
      siblings.push(id)
      graph.children.set(after, siblings)
    }
    after = id
  }
}

function sortChildren(graph: MutableGraph): void {
  for (const ids of graph.children.values()) {
    ids.sort((a, b) => {
      const na = graph.nodes.get(a)
      const nb = graph.nodes.get(b)
      if (na?.hlc !== nb?.hlc) return (na?.hlc ?? '') < (nb?.hlc ?? '') ? -1 : 1
      return a < b ? -1 : 1
    })
  }
}
