import { describe, expect, it } from 'vitest'
import { encodeHlc } from '../hlc/index.js'
import { parseDeviceId, parseRecordId, type DeviceId, type RecordId } from '../ids/index.js'
import { parseAgentKind, type AgentKind } from '../session/index.js'
import { decodeEvent } from './event-schema.js'
import {
  isKnownEvent,
  type DeviceAnnounceEvent,
  type FuzjayEvent,
  type ProjectDeclareEvent,
  type ProjectMountEvent,
  type SessionAppendEvent,
} from './event-types.js'

function deviceId(raw: string): DeviceId {
  const result = parseDeviceId(raw)
  if (!result.ok) throw new Error(`invalid test fixture device ID: ${result.error.code}`)
  return result.value
}

function agentKind(raw: string): AgentKind {
  const result = parseAgentKind(raw)
  if (!result.ok) throw new Error(`invalid test fixture agent kind: ${result.error.code}`)
  return result.value
}

function recordId(raw: string): RecordId {
  const result = parseRecordId(raw)
  if (!result.ok) throw new Error(`invalid test fixture record ID: ${result.error.code}`)
  return result.value
}

const DEVICE = deviceId('abcdef0123456789')
const RECORD = recordId('a'.repeat(64))
const HLC = encodeHlc({ wallMs: 1_700_000_000_000, counter: 3, device: DEVICE })

const SESSION_APPEND: SessionAppendEvent = {
  v: 1,
  device: DEVICE,
  seq: 1,
  hlc: HLC,
  type: 'session.append',
  body: {
    session: { agent: agentKind('claude-code'), nativeId: 'native-1' },
    after: RECORD,
    lines: ['{"type":"user"}', '{"type":"assistant"}'],
  },
}

const PROJECT_DECLARE: ProjectDeclareEvent = {
  v: 1,
  device: DEVICE,
  seq: 2,
  hlc: HLC,
  type: 'project.declare',
  body: { name: 'fuzjay', gitRemote: 'https://example.com/fuzjay.git' },
}

const PROJECT_MOUNT: ProjectMountEvent = {
  v: 1,
  device: DEVICE,
  seq: 3,
  hlc: HLC,
  type: 'project.mount',
  body: { os: 'darwin', nativeRoot: '/Users/me/fuzjay' },
}

const DEVICE_ANNOUNCE: DeviceAnnounceEvent = {
  v: 1,
  device: DEVICE,
  seq: 4,
  hlc: HLC,
  type: 'device.announce',
  body: {
    name: 'laptop',
    os: 'linux',
    signingKey: 'c2lnbmluZy1rZXk',
    boxKey: 'Ym94LWtleQ',
  },
}

function expectRejected(raw: unknown): void {
  const decoded = decodeEvent(raw)
  expect(decoded.ok).toBe(false)
  if (decoded.ok) throw new Error('expected decoding to fail')
  expect(decoded.error.code).toBe('FJ-PROTO-006')
}

describe('decodeEvent known types', () => {
  const knownEvents: { name: string; event: FuzjayEvent }[] = [
    { name: 'session.append', event: SESSION_APPEND },
    { name: 'project.declare', event: PROJECT_DECLARE },
    { name: 'project.mount', event: PROJECT_MOUNT },
    { name: 'device.announce', event: DEVICE_ANNOUNCE },
  ]

  for (const { name, event } of knownEvents) {
    it(`decodes ${name}`, () => {
      const decoded = decodeEvent(event)
      expect(decoded).toEqual({ ok: true, value: event })
      if (!decoded.ok) throw new Error(`expected ${name} to decode, got ${decoded.error.code}`)
      expect(isKnownEvent(decoded.value)).toBe(true)
    })
  }

  it('decodes session.append with after null and no lines', () => {
    const event: SessionAppendEvent = {
      ...SESSION_APPEND,
      body: { ...SESSION_APPEND.body, after: null, lines: [] },
    }
    expect(decodeEvent(event)).toEqual({ ok: true, value: event })
  })

  it('decodes project.declare without a git remote', () => {
    const event: ProjectDeclareEvent = {
      ...PROJECT_DECLARE,
      body: { ...PROJECT_DECLARE.body, gitRemote: null },
    }
    expect(decodeEvent(event)).toEqual({ ok: true, value: event })
  })
})

describe('decodeEvent rejects an invalid envelope', () => {
  it('rejects v !== 1', () => {
    expectRejected({ ...SESSION_APPEND, v: 2 })
  })

  it('rejects seq 0', () => {
    expectRejected({ ...SESSION_APPEND, seq: 0 })
  })

  it('rejects a non-integer seq', () => {
    expectRejected({ ...SESSION_APPEND, seq: 1.5 })
  })

  it('rejects a missing seq', () => {
    expectRejected({ ...SESSION_APPEND, seq: undefined })
  })

  it('rejects an invalid HLC string', () => {
    expectRejected({ ...SESSION_APPEND, hlc: 'not-an-hlc' })
    expectRejected({ ...SESSION_APPEND, hlc: '000000000000.0000.SHORT' })
  })

  it('rejects an invalid device ID', () => {
    expectRejected({ ...SESSION_APPEND, device: 'NOT-A-DEVICE' })
    expectRejected({ ...SESSION_APPEND, device: 'a'.repeat(15) })
  })
})

describe('decodeEvent rejects an invalid body for each known type', () => {
  it('rejects session.append with an invalid agent kind', () => {
    expectRejected({
      ...SESSION_APPEND,
      body: {
        ...SESSION_APPEND.body,
        session: { agent: 'Claude-Code', nativeId: 'native-1' },
      },
    })
  })

  it('rejects session.append with a non-string line', () => {
    expectRejected({
      ...SESSION_APPEND,
      body: { ...SESSION_APPEND.body, lines: ['ok', 2] },
    })
  })

  it('rejects project.declare with a non-nullable git remote', () => {
    expectRejected({
      ...PROJECT_DECLARE,
      body: { name: 'fuzjay', gitRemote: 42 },
    })
  })

  it('rejects project.declare without a name', () => {
    expectRejected({
      ...PROJECT_DECLARE,
      body: { gitRemote: null },
    })
  })

  it('rejects project.mount with an unknown OS', () => {
    expectRejected({
      ...PROJECT_MOUNT,
      body: { os: 'plan9', nativeRoot: '/tmp' },
    })
  })

  it('rejects device.announce with a non-string signing key', () => {
    expectRejected({
      ...DEVICE_ANNOUNCE,
      body: { ...DEVICE_ANNOUNCE.body, signingKey: 42 },
    })
  })

  it('rejects device.announce without a box key', () => {
    expectRejected({
      ...DEVICE_ANNOUNCE,
      body: { name: 'laptop', os: 'linux', signingKey: 'c2lnbmluZy1rZXk' },
    })
  })
})

describe('decodeEvent forward compatibility', () => {
  it('keeps an unknown type as UnknownEvent and preserves its body', () => {
    const body = { nested: [1, 'two', null], ok: true }
    const raw: unknown = {
      v: 1,
      device: DEVICE,
      seq: 7,
      hlc: HLC,
      type: 'future.thing',
      body,
    }

    const decoded = decodeEvent(raw)
    expect(decoded.ok).toBe(true)
    if (!decoded.ok) throw new Error(`expected future.thing to decode, got ${decoded.error.code}`)

    expect(decoded.value).toEqual({
      v: 1,
      device: DEVICE,
      seq: 7,
      hlc: HLC,
      type: 'future.thing',
      body,
      unknown: true,
    })
    expect(isKnownEvent(decoded.value)).toBe(false)
  })

  it('keeps an unknown type even when its body is null', () => {
    const decoded = decodeEvent({
      v: 1,
      device: DEVICE,
      seq: 8,
      hlc: HLC,
      type: 'future.thing',
      body: null,
    })
    expect(decoded.ok).toBe(true)
    if (!decoded.ok) throw new Error('expected future.thing to decode')
    expect(decoded.value.body).toBeNull()
    expect(isKnownEvent(decoded.value)).toBe(false)
  })

  // Known bug: the loose envelope copies extra top-level fields into `meta`, so an incoming
  // known event with a field literally named "unknown" keeps it and is misread as UnknownEvent
  // by isKnownEvent, which makes folds ignore a perfectly valid event.
  it('keeps a known event known when the envelope carries an extra "unknown" field', () => {
    const decoded = decodeEvent({ ...SESSION_APPEND, unknown: true })
    if (!decoded.ok) throw new Error(`expected session.append to decode: ${decoded.error.code}`)
    expect(isKnownEvent(decoded.value)).toBe(true)
  })
})
