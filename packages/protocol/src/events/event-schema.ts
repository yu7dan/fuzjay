import { err, ok, type Result } from '@fuzjay/std'
import * as v from 'valibot'
import { fuzjayError, type FuzjayError } from '../errors/index.js'
import { decodeHlc } from '../hlc/index.js'
import { parseChunkId, parseDeviceId, parseRecordId, type ChunkId, type DeviceId, type RecordId } from '../ids/index.js'
import { parseAgentKind, type AgentKind } from '../session/index.js'
import type { DecodedEvent, EventType, FuzjayEvent } from './event-types.js'

const branded = <T>(parse: (raw: string) => { ok: boolean }) =>
  v.custom<T>((x) => typeof x === 'string' && parse(x).ok)

const deviceId = branded<DeviceId>(parseDeviceId)
const recordId = branded<RecordId>(parseRecordId)
const chunkId = branded<ChunkId>(parseChunkId)
const agentKind = branded<AgentKind>(parseAgentKind)
const hlc = v.custom<string>((x) => typeof x === 'string' && decodeHlc(x).ok)
const os = v.picklist(['darwin', 'win32', 'linux'])

const envelope = v.looseObject({
  v: v.literal(1),
  device: deviceId,
  seq: v.pipe(v.number(), v.integer(), v.minValue(1)),
  hlc,
  type: v.string(),
  body: v.unknown(),
})

const sessionRef = v.object({ agent: agentKind, nativeId: v.pipe(v.string(), v.minLength(1)) })

const BODY_SCHEMAS = {
  'session.declare': v.object({
    session: sessionRef,
    cwd: v.string(),
    createdAtMs: v.pipe(v.number(), v.integer(), v.minValue(0)),
  }),
  'session.append': v.object({
    session: sessionRef,
    after: v.nullable(recordId),
    lines: v.array(v.string()),
  }),
  'workspace.snapshot': v.object({
    head: v.nullable(v.string()),
    branch: v.nullable(v.string()),
    patch: v.nullable(chunkId),
    files: v.array(v.object({ path: v.string(), chunk: chunkId })),
    fingerprint: v.string(),
    base: v.nullable(v.string()),
  }),
  'agent.file': v.object({ agent: agentKind, path: v.string(), chunk: v.nullable(chunkId), base: v.nullable(chunkId) }),
  'project.declare': v.object({ name: v.string(), gitRemote: v.nullable(v.string()) }),
  'project.mount': v.object({ os, nativeRoot: v.string() }),
  'device.announce': v.object({ name: v.string(), os, signingKey: v.string(), boxKey: v.string() }),
} satisfies Record<EventType, v.GenericSchema>

const isKnownType = (t: string): t is EventType => Object.hasOwn(BODY_SCHEMAS, t)

/**
 * Validate an event that arrived from outside (a decrypted segment). Unknown types from newer
 * clients are returned as `UnknownEvent` rather than rejected (forward compatibility).
 */
export function decodeEvent(raw: unknown): Result<DecodedEvent, FuzjayError<'FJ-PROTO-006'>> {
  const outer = v.safeParse(envelope, raw)
  if (!outer.success) return err(fuzjayError('FJ-PROTO-006', v.summarize(outer.issues)))
  // Pick envelope fields explicitly: extra fields from newer clients must not leak into the event.
  const { v: version, device, seq, hlc: stamp, type, body } = outer.output
  const meta = { v: version, device, seq, hlc: stamp }
  if (!isKnownType(type)) return ok({ ...meta, type, body, unknown: true })
  const inner = v.safeParse(BODY_SCHEMAS[type], body)
  if (!inner.success) return err(fuzjayError('FJ-PROTO-006', `${type}: ${v.summarize(inner.issues)}`))
  return ok({ ...meta, type, body: inner.output } as FuzjayEvent)
}
