import { array, assert, integer, property, record } from 'fast-check'
import { expect, it } from 'vitest'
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
import { foldSessionGraphs } from './session-graph.js'

const NUM_RUNS = 30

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

const DEVICES = [
  deviceId('aaaaaaaaaaaaaaaa'),
  deviceId('bbbbbbbbbbbbbbbb'),
  deviceId('cccccccccccccccc'),
] as const
const LINES = ['l0', 'l1', 'l2', 'l3', '{"k":1}', '{"k":2}'] as const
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

function pick<T>(items: readonly T[], index: number): T {
  const value = items[index % items.length]
  if (value === undefined) throw new Error('cannot pick from an empty list')
  return value
}

interface Step {
  readonly device: number
  readonly parent: number
  readonly line: number
  readonly count: number
}

const stepArbitrary = record({
  device: integer({ min: 0, max: DEVICES.length - 1 }),
  parent: integer({ min: -1, max: 20 }),
  line: integer({ min: 0, max: LINES.length - 1 }),
  count: integer({ min: 1, max: 2 }),
})

const stepsArbitrary = array(stepArbitrary, { minLength: 2, maxLength: 5 })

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

/** Interpret random steps against the records created so far, so parents always exist. */
function buildHistory(steps: readonly Step[]): SessionAppendEvent[] {
  const ids: RecordId[] = []
  const seqs = new Map<DeviceId, number>()
  const events: SessionAppendEvent[] = []
  steps.forEach((step, index) => {
    const device = pick(DEVICES, step.device)
    const after = step.parent < 0 || ids.length === 0 ? null : pick(ids, step.parent)
    const lines: string[] = []
    let parent = after
    for (let offset = 0; offset < step.count; offset += 1) {
      const line = pick(LINES, step.line + offset)
      lines.push(line)
      parent = testHasher(canonicalRecord(line), parent)
      ids.push(parent)
    }
    const seq = (seqs.get(device) ?? 0) + 1
    seqs.set(device, seq)
    events.push(
      append({ device: device, seq: seq, wallMs: 1_000 + index, after: after, lines: lines }),
    )
  })
  return events
}

function permutations<T>(items: readonly T[]): readonly (readonly T[])[] {
  if (items.length <= 1) return [items]
  const result: (readonly T[])[] = []
  items.forEach((item, index) => {
    const rest = [...items.slice(0, index), ...items.slice(index + 1)]
    for (const tail of permutations(rest)) result.push([item, ...tail])
  })
  return result
}

function compareStrings(a: string, b: string): number {
  if (a === b) return 0
  return a < b ? -1 : 1
}

/** A stable textual projection, including the exact order of every children list. */
function snapshot(events: readonly SessionAppendEvent[]): string {
  const graphs = foldSessionGraphs(events, testHasher)
  const sessions = [...graphs.entries()]
    .sort(([a], [b]) => compareStrings(a, b))
    .map(([key, graph]) => ({
      key,
      agent: graph.ref.agent,
      nativeId: graph.ref.nativeId,
      nodes: [...graph.nodes.values()]
        .map((node) => ({
          id: node.id,
          after: node.after,
          record: node.record,
          device: node.device,
          hlc: node.hlc,
        }))
        .sort((a, b) => compareStrings(a.id, b.id)),
      children: [...graph.children.entries()]
        .map(([from, children]) => ({ from: from ?? 'root', children: [...children] }))
        .sort((a, b) => compareStrings(a.from, b.from)),
    }))
  return JSON.stringify(sessions)
}

it('a. every permutation of a random multi-device history folds to the same graph', () => {
  assert(
    property(stepsArbitrary, (steps) => {
      const events = buildHistory(steps)
      const expected = snapshot(events)
      const graphs = foldSessionGraphs(events, testHasher)
      expect(graphs.has(sessionKey(SESSION))).toBe(true)
      for (const order of permutations(events)) {
        expect(snapshot(order)).toBe(expected)
        expect(foldSessionGraphs(order, testHasher).size).toBe(graphs.size)
      }
    }),
    { numRuns: NUM_RUNS },
  )
})
