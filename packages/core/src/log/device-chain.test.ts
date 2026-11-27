import { describe, expect, it } from 'vitest'
import type { Result } from '@fuzjay/std'
import {
  encodeHlc,
  parseDeviceId,
  parseProjectId,
  parseSegmentHash,
  type DeviceId,
  type EventMeta,
  type FuzjayError,
  type ProjectId,
  type SegmentHash,
  type SegmentHeader,
} from '@fuzjay/protocol'
import { nextSegmentHeader, verifyChainLink, type ChainTip } from './device-chain.js'

function deviceId(raw: string): DeviceId {
  const parsed = parseDeviceId(raw)
  if (!parsed.ok) throw new Error(`invalid test device ID: ${raw}`)
  return parsed.value
}

function projectId(raw: string): ProjectId {
  const parsed = parseProjectId(raw)
  if (!parsed.ok) throw new Error(`invalid test project ID: ${raw}`)
  return parsed.value
}

function segmentHash(hex: string): SegmentHash {
  const parsed = parseSegmentHash(hex)
  if (!parsed.ok) throw new Error(`invalid test segment hash: ${hex}`)
  return parsed.value
}

const DEVICE = deviceId('aaaaaaaaaaaaaaaa')
const PROJECT = projectId('bbbbbbbbbbbbbbbb')
const HASH_ONE = segmentHash('1'.repeat(64))
const HASH_TWO = segmentHash('2'.repeat(64))

function event(seq: number): EventMeta {
  return {
    v: 1,
    device: DEVICE,
    seq,
    hlc: encodeHlc({ wallMs: 1_000 + seq, counter: 0, device: DEVICE }),
  }
}

function header(firstSeq: number, prevHash: SegmentHash | null): SegmentHeader {
  const hlc = encodeHlc({ wallMs: 2_000, counter: 0, device: DEVICE })
  return {
    v: 1,
    project: PROJECT,
    device: DEVICE,
    epoch: 0,
    firstSeq,
    lastSeq: firstSeq,
    prevHash,
    hlcFirst: hlc,
    hlcLast: hlc,
  }
}

function expectLogError(
  result: Result<unknown, FuzjayError<'FJ-LOG-001'>>,
  code: 'FJ-LOG-001',
): void {
  expect(result.ok).toBe(false)
  if (result.ok) throw new Error('expected nextSegmentHeader to fail')
  expect(result.error.code).toBe(code)
}

function expectLinkError(
  result: Result<true, FuzjayError<'FJ-LOG-002' | 'FJ-LOG-003'>>,
  code: 'FJ-LOG-002' | 'FJ-LOG-003',
): void {
  expect(result.ok).toBe(false)
  if (result.ok) throw new Error('expected verifyChainLink to fail')
  expect(result.error.code).toBe(code)
}

describe('nextSegmentHeader', () => {
  it('starts a chain at seq 1 with no previous hash', () => {
    const first = event(1)
    const second = event(2)
    const result = nextSegmentHeader({
      project: PROJECT,
      device: DEVICE,
      epoch: 0,
      prev: null,
      events: [first, second],
    })
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('expected nextSegmentHeader to succeed')
    expect(result.value).toEqual({
      v: 1,
      project: PROJECT,
      device: DEVICE,
      epoch: 0,
      firstSeq: 1,
      lastSeq: 2,
      prevHash: null,
      hlcFirst: first.hlc,
      hlcLast: second.hlc,
    })
  })

  it('continues a chain after the previous tip', () => {
    const prev: ChainTip = { lastSeq: 2, hash: HASH_ONE }
    const result = nextSegmentHeader({
      project: PROJECT,
      device: DEVICE,
      epoch: 3,
      prev,
      events: [event(3), event(4)],
    })
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('expected nextSegmentHeader to succeed')
    expect(result.value.firstSeq).toBe(3)
    expect(result.value.lastSeq).toBe(4)
    expect(result.value.prevHash).toBe(HASH_ONE)
    expect(result.value.epoch).toBe(3)
  })

  it('returns FJ-LOG-001 for a gap in the sequence numbers', () => {
    expectLogError(
      nextSegmentHeader({
        project: PROJECT,
        device: DEVICE,
        epoch: 0,
        prev: null,
        events: [event(1), event(3)],
      }),
      'FJ-LOG-001',
    )
  })

  it('returns FJ-LOG-001 when the first seq does not follow the tip', () => {
    const prev: ChainTip = { lastSeq: 2, hash: HASH_ONE }
    expectLogError(
      nextSegmentHeader({ project: PROJECT, device: DEVICE, epoch: 0, prev, events: [event(4)] }),
      'FJ-LOG-001',
    )
    expectLogError(
      nextSegmentHeader({
        project: PROJECT,
        device: DEVICE,
        epoch: 0,
        prev: null,
        events: [event(2)],
      }),
      'FJ-LOG-001',
    )
  })

  it('returns FJ-LOG-001 for an empty event list', () => {
    expectLogError(
      nextSegmentHeader({ project: PROJECT, device: DEVICE, epoch: 0, prev: null, events: [] }),
      'FJ-LOG-001',
    )
    expectLogError(
      nextSegmentHeader({
        project: PROJECT,
        device: DEVICE,
        epoch: 0,
        prev: { lastSeq: 5, hash: HASH_ONE },
        events: [],
      }),
      'FJ-LOG-001',
    )
  })
})

describe('verifyChainLink', () => {
  it('accepts the first segment of a chain', () => {
    expect(verifyChainLink(null, header(1, null))).toEqual({ ok: true, value: true })
  })

  it('accepts the direct successor of a tip', () => {
    const prev: ChainTip = { lastSeq: 2, hash: HASH_ONE }
    expect(verifyChainLink(prev, header(3, HASH_ONE))).toEqual({ ok: true, value: true })
  })

  it('returns FJ-LOG-002 for a gap', () => {
    const prev: ChainTip = { lastSeq: 2, hash: HASH_ONE }
    expectLinkError(verifyChainLink(prev, header(4, HASH_ONE)), 'FJ-LOG-002')
    expectLinkError(verifyChainLink(null, header(2, null)), 'FJ-LOG-002')
  })

  it('returns FJ-LOG-003 for a broken hash link', () => {
    const prev: ChainTip = { lastSeq: 2, hash: HASH_ONE }
    expectLinkError(verifyChainLink(prev, header(3, HASH_TWO)), 'FJ-LOG-003')
    expectLinkError(verifyChainLink(null, header(1, HASH_ONE)), 'FJ-LOG-003')
  })
})
