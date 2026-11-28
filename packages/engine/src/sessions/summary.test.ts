import type { AgentAdapter } from '@fuzjay/contracts'
import type { RecordNode, SessionGraph } from '@fuzjay/core'
import { encodeHlc, type DeviceId, type RecordId } from '@fuzjay/protocol'
import { describe, expect, it } from 'vitest'
import { summarizeSession } from './summary.js'

const A = 'a'.repeat(32) as DeviceId
const B = 'b'.repeat(32) as DeviceId
const rec = (kind: string, text: string, at?: string): string => JSON.stringify({ kind, text, ...(at === undefined ? {} : { timestamp: at }) })

function graph(entries: readonly (readonly [DeviceId, number, string])[]): SessionGraph {
  const nodes = new Map<RecordId, RecordNode>()
  entries.forEach(([device, wallMs, record], i) => {
    const id = `r${String(i)}` as RecordId
    nodes.set(id, { id, after: i === 0 ? null : (`r${String(i - 1)}` as RecordId), record, device, hlc: encodeHlc({ wallMs, counter: 0, device }) })
  })
  return { ref: { agent: 'test', nativeId: 's1' }, nodes, children: new Map() } as unknown as SessionGraph
}

const adapter = {
  describeRecord: (r: string) => {
    const { kind, text } = JSON.parse(r) as { kind: string; text: string }
    return kind === 'prompt' || kind === 'reply' ? { kind, text } : null
  },
  recordTime: (r: string) => {
    const { timestamp } = JSON.parse(r) as { timestamp?: string }
    return timestamp === undefined ? null : Date.parse(timestamp)
  },
} as unknown as AgentAdapter

describe('summarizeSession', () => {
  it('takes the first prompt as title, counts prompts and lists devices in order of appearance', () => {
    const s = summarizeSession(graph([[A, 1000, rec('prompt', 'Add refunds')], [A, 2000, rec('reply', 'done')], [B, 3000, rec('prompt', 'Partial refunds')]]), adapter)
    expect(s).toMatchObject({ title: 'Add refunds', turns: 2, devices: [A, B] })
  })

  it("prefers the agent's own timestamps over capture time", () => {
    const s = summarizeSession(graph([[A, Date.UTC(2026, 10, 28, 12), rec('prompt', 'x', '2026-11-28T09:00:00.000Z')]]), adapter)
    expect(s.lastAtMs).toBe(Date.UTC(2026, 10, 28, 9))
  })

  it('falls back to the capture clock, and works without an adapter', () => {
    const s = summarizeSession(graph([[A, 5000, rec('prompt', 'x')]]), undefined)
    expect(s).toEqual({ title: null, turns: 0, lastAtMs: 5000, devices: [A] })
  })
})
