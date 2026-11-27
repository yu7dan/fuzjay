import type { ChunkId, DeviceId, RecordId } from '../ids/index.js'
import type { AgentKind, SessionRef } from '../session/index.js'

/**
 * Events are the immutable unit of sync. Each device numbers its own events
 * per project with a gap-free `seq` starting at 1; `(device, seq)` identifies an event.
 * Events never carry the project ID: a segment belongs to exactly one project.
 */
export interface EventMeta {
  readonly v: 1
  readonly device: DeviceId
  readonly seq: number
  /** Encoded HLC timestamp (see `encodeHlc`). */
  readonly hlc: string
}

export type OsKind = 'darwin' | 'win32' | 'linux'

/**
 * New records appended to a session on this device. `after` is the record the batch continues
 * from (`null` = start of the session). Lines are the agent's records in portable form
 * (paths rewritten to `{project}` / `{home}`); record IDs are recomputed by readers.
 */
export interface SessionAppendBody {
  readonly session: SessionRef
  readonly after: RecordId | null
  readonly lines: readonly string[]
}

/**
 * Announces a session once, before its first append: which project directory it runs in
 * (portable, so every device can map it to its own path) and when it started.
 */
export interface SessionDeclareBody {
  readonly session: SessionRef
  readonly cwd: string
  readonly createdAtMs: number
}

/**
 * A device's uncommitted work in the project's Git repository, relative to `head`. Content lives in
 * encrypted chunks. Published only when it changes.
 */
export interface WorkspaceSnapshotBody {
  readonly head: string | null
  readonly branch: string | null
  /** Binary patch of tracked changes against `head` (`null` when there are none). */
  readonly patch: ChunkId | null
  /** Untracked, non-ignored files: project-relative path with `/` separators. */
  readonly files: readonly { readonly path: string; readonly chunk: ChunkId }[]
  /** Identity of the whole state (same state on two devices = same fingerprint). */
  readonly fingerprint: string
  /** The synced state this work was built on; lets devices tell "newer" from "concurrent". */
  readonly base: string | null
}

/**
 * A file an agent keeps for this project outside the project folder (e.g. Claude Code's project
 * memory). Text is stored in portable form; `chunk: null` means the file was deleted.
 */
export interface AgentFileBody {
  readonly agent: AgentKind
  /** Relative to the agent's per-project area, `/` separators. */
  readonly path: string
  readonly chunk: ChunkId | null
  /** The version this change was made on top of (`null` for a new file). */
  readonly base: ChunkId | null
}

export interface ProjectDeclareBody {
  readonly name: string
  readonly gitRemote: string | null
}

/** Where this device keeps the project. Informational: other devices choose their own path. */
export interface ProjectMountBody {
  readonly os: OsKind
  readonly nativeRoot: string
}

export interface DeviceAnnounceBody {
  readonly name: string
  readonly os: OsKind
  /** Ed25519 public key, base64url. */
  readonly signingKey: string
  /** X25519 public key, base64url. */
  readonly boxKey: string
}

type EventOf<T extends string, B> = EventMeta & { readonly type: T; readonly body: B }

export type SessionAppendEvent = EventOf<'session.append', SessionAppendBody>
export type SessionDeclareEvent = EventOf<'session.declare', SessionDeclareBody>
export type ProjectDeclareEvent = EventOf<'project.declare', ProjectDeclareBody>
export type WorkspaceSnapshotEvent = EventOf<'workspace.snapshot', WorkspaceSnapshotBody>
export type AgentFileEvent = EventOf<'agent.file', AgentFileBody>
export type ProjectMountEvent = EventOf<'project.mount', ProjectMountBody>
export type DeviceAnnounceEvent = EventOf<'device.announce', DeviceAnnounceBody>

export type FuzjayEvent =
  | SessionAppendEvent
  | SessionDeclareEvent
  | WorkspaceSnapshotEvent
  | AgentFileEvent
  | ProjectDeclareEvent
  | ProjectMountEvent
  | DeviceAnnounceEvent

export type EventType = FuzjayEvent['type']

/**
 * An event of a type this version does not understand (written by a newer client).
 * It is kept and re-shared, never dropped, but folds ignore it.
 */
export interface UnknownEvent extends EventMeta {
  readonly type: string
  readonly body: unknown
  readonly unknown: true
}

export type DecodedEvent = FuzjayEvent | UnknownEvent

export const isKnownEvent = (e: DecodedEvent): e is FuzjayEvent => !('unknown' in e)
