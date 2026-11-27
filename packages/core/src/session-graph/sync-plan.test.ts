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
import { foldSessionGraphs, type SessionGraph } from './session-graph.js'
import { planSessionSync } from './sync-plan.js'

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

describe('planSessionSync', () => {
  it('g1. creates the latest branch when the local chain is empty', () => {
    const graph = fold([
      append({ device: DEVICE_A, seq: 1, wallMs: 1_000, after: null, lines: ['a1'] }),
      append({ device: DEVICE_B, seq: 1, wallMs: 2_000, after: null, lines: ['b1'] }),
      append({ device: DEVICE_B, seq: 2, wallMs: 3_000, after: id('b1', null), lines: ['b2'] }),
    ])
    expect(planSessionSync(graph, [])).toEqual({
      kind: 'create',
      records: [id('b1', null), id('b2', id('b1', null))],
    })
  })

  it('g2. reports local-ahead when the local tip is unknown to the graph', () => {
    const graph = fold([
      append({ device: DEVICE_A, seq: 1, wallMs: 1_000, after: null, lines: ['a1', 'a2'] }),
    ])
    expect(planSessionSync(graph, [id('unknown', null)])).toEqual({ kind: 'local-ahead' })
  })

  it('g3. syncs with nothing to append when the local tip is the only tip', () => {
    const graph = fold([
      append({ device: DEVICE_A, seq: 1, wallMs: 1_000, after: null, lines: ['a1', 'a2'] }),
    ])
    const a1 = id('a1', null)
    const a2 = id('a2', a1)
    expect(planSessionSync(graph, [a1, a2])).toEqual({
      kind: 'sync',
      append: [],
      divergentTips: [],
    })
  })

  it('g4. appends exactly the missing records in order when the remote extends the local tip', () => {
    const a1 = id('a1', null)
    const a2 = id('a2', a1)
    const b1 = id('b1', a2)
    const b2 = id('b2', b1)
    const graph = fold([
      append({ device: DEVICE_A, seq: 1, wallMs: 1_000, after: null, lines: ['a1', 'a2'] }),
      append({ device: DEVICE_B, seq: 1, wallMs: 2_000, after: a2, lines: ['b1', 'b2'] }),
    ])
    expect(planSessionSync(graph, [a1, a2])).toEqual({
      kind: 'sync',
      append: [b1, b2],
      divergentTips: [],
    })
  })

  it('g5. reports a divergent tip elsewhere and appends nothing', () => {
    const a1 = id('a1', null)
    const a2 = id('a2', a1)
    const b1 = id('b1', a1)
    const graph = fold([
      append({ device: DEVICE_A, seq: 1, wallMs: 1_000, after: null, lines: ['a1'] }),
      append({ device: DEVICE_A, seq: 2, wallMs: 1_100, after: a1, lines: ['a2'] }),
      append({ device: DEVICE_B, seq: 1, wallMs: 1_200, after: a1, lines: ['b1'] }),
    ])
    expect(planSessionSync(graph, [a1, a2])).toEqual({
      kind: 'sync',
      append: [],
      divergentTips: [b1],
    })
  })

  it('g6. follows the latest of two remote extensions and reports the other as divergent', () => {
    const a1 = id('a1', null)
    const a2 = id('a2', a1)
    const b1 = id('b1', a2)
    const c1 = id('c1', a2)
    const graph = fold([
      append({ device: DEVICE_A, seq: 1, wallMs: 1_000, after: null, lines: ['a1'] }),
      append({ device: DEVICE_A, seq: 2, wallMs: 1_100, after: a1, lines: ['a2'] }),
      append({ device: DEVICE_B, seq: 1, wallMs: 1_200, after: a2, lines: ['b1'] }),
      append({ device: DEVICE_C, seq: 1, wallMs: 1_300, after: a2, lines: ['c1'] }),
    ])
    expect(planSessionSync(graph, [a1, a2])).toEqual({
      kind: 'sync',
      append: [c1],
      divergentTips: [b1],
    })
  })
})
