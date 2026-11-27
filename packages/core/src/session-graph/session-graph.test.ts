import { describe, expect, it } from 'vitest'
import {
  canonicalRecord,
  encodeHlc,
  parseAgentKind,
  parseDeviceId,
  parseRecordId,
  sessionKey,
  type AgentKind,
  type DeviceId,
  type RecordId,
  type SessionAppendEvent,
  type SessionRef,
} from '@fuzjay/protocol'
import { pathTo, reachable, tipsAmong } from './branches.js'
import { foldSessionGraphs, type SessionGraph } from './session-graph.js'

function deviceId(raw: string): DeviceId {
  const parsed = parseDeviceId(raw)
  if (!parsed.ok) throw new Error(`invalid test device ID: ${raw}`)
  return parsed.value
}

function agentKind(raw: string): AgentKind {
  const parsed = parseAgentKind(raw)
  if (!parsed.ok) throw new Error(`invalid test agent kind: ${raw}`)
  return parsed.value
}

const DEVICE_A = deviceId('aaaaaaaaaaaaaaaa')
const DEVICE_B = deviceId('bbbbbbbbbbbbbbbb')
const DEVICE_C = deviceId('cccccccccccccccc')
const SESSION: SessionRef = { agent: agentKind('claude-code'), nativeId: 'session-0001' }

/** Small deterministic FNV-1a based stand-in for the crypto record hasher. */
function fnv1a(text: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash >>> 0
}

function testHasher(canonical: string, after: RecordId | null): RecordId {
  const input = `${after ?? 'root'}\n${canonical}`
  let hex = ''
  for (let round = 0; round < 8; round += 1) {
    hex += fnv1a(`${String(round)}:${input}`)
      .toString(16)
      .padStart(8, '0')
  }
  const parsed = parseRecordId(hex)
  if (!parsed.ok) throw new Error(`test hasher produced an invalid record ID: ${hex}`)
  return parsed.value
}

const id = (line: string, after: RecordId | null): RecordId =>
  testHasher(canonicalRecord(line), after)

interface Batch {
  readonly device: DeviceId
  readonly seq: number
  readonly wallMs: number
  readonly after: RecordId | null
  readonly lines: readonly string[]
}

function append({ device, seq, wallMs, after, lines }: Batch): SessionAppendEvent {
  return {
    v: 1,
    device,
    seq,
    hlc: encodeHlc({ wallMs, counter: 0, device }),
    type: 'session.append',
    body: { session: SESSION, after, lines },
  }
}

function fold(events: readonly SessionAppendEvent[]): SessionGraph {
  const graph = foldSessionGraphs(events, testHasher).get(sessionKey(SESSION))
  if (graph === undefined) throw new Error('expected a graph for the test session')
  return graph
}

function onlyTip(graph: SessionGraph): RecordId {
  const tips = tipsAmong(graph, reachable(graph))
  expect(tips).toHaveLength(1)
  const tip = tips[0]
  if (tip === undefined) throw new Error('expected exactly one tip')
  return tip
}

describe('foldSessionGraphs', () => {
  it('b. folds a linear history continued by another device into one path of six', () => {
    const first = append({
      device: DEVICE_A,
      seq: 1,
      wallMs: 1_000,
      after: null,
      lines: ['a1', 'a2', 'a3'],
    })
    const a1 = id('a1', null)
    const a2 = id('a2', a1)
    const a3 = id('a3', a2)
    const second = append({
      device: DEVICE_B,
      seq: 1,
      wallMs: 2_000,
      after: a3,
      lines: ['b1', 'b2', 'b3'],
    })
    const graph = fold([first, second])

    expect(graph.nodes.size).toBe(6)
    expect(reachable(graph).size).toBe(6)
    const tip = onlyTip(graph)
    const path = pathTo(graph, tip)
    expect(path).toHaveLength(6)
    expect(path).toEqual([
      a1,
      a2,
      a3,
      id('b1', a3),
      id('b2', id('b1', a3)),
      id('b3', id('b2', id('b1', a3))),
    ])
  })

  it('c. ignores a duplicate delivery of the same event', () => {
    const event = append({
      device: DEVICE_A,
      seq: 1,
      wallMs: 1_000,
      after: null,
      lines: ['x', 'y'],
    })
    const graph = fold([event, event])
    expect(graph.nodes.size).toBe(2)
    expect(graph.children.get(null)).toHaveLength(1)
  })

  it('d. gives identical line text at two positions two different nodes', () => {
    const graph = fold([
      append({ device: DEVICE_A, seq: 1, wallMs: 1_000, after: null, lines: ['same', 'same'] }),
    ])
    const first = id('same', null)
    const second = id('same', first)
    expect(first).not.toBe(second)
    expect(graph.nodes.size).toBe(2)
    expect(graph.nodes.has(first)).toBe(true)
    expect(graph.nodes.get(second)?.after).toBe(first)
  })

  it('e. records divergence as two children of the same record', () => {
    const base = id('base', null)
    const graph = fold([
      append({ device: DEVICE_A, seq: 1, wallMs: 1_000, after: null, lines: ['base'] }),
      append({ device: DEVICE_B, seq: 1, wallMs: 2_000, after: base, lines: ['from-b'] }),
      append({ device: DEVICE_C, seq: 1, wallMs: 3_000, after: base, lines: ['from-c'] }),
    ])
    expect(graph.children.get(base)).toHaveLength(2)
    expect(tipsAmong(graph, reachable(graph))).toHaveLength(2)
  })

  it('f. keeps orphans out of the reachable graph', () => {
    const phantom = id('never-appended', null)
    const graph = fold([
      append({ device: DEVICE_A, seq: 1, wallMs: 1_000, after: phantom, lines: ['o1', 'o2'] }),
    ])
    expect(graph.nodes.size).toBe(2)
    expect(reachable(graph).size).toBe(0)
    expect(graph.nodes.has(id('o1', phantom))).toBe(true)
    expect(graph.nodes.has(id('o2', id('o1', phantom)))).toBe(true)
  })
})
