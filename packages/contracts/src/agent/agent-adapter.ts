import type { AgentKind, OsKind, SessionRef } from '@fuzjay/protocol'
import type { FileSystem, PlatformInfo } from '../platform/index.js'

/** How the agent wants us to read its sessions. */
export type CaptureStrategy = 'tail' | 'snapshot'

/** Channels for "awareness" context injection. */
export type InjectChannel = 'session-start-hook' | 'prompt-hook' | 'mcp' | 'rules-block'

/** What an adapter can really do. The engine and the UI rely on it; it must never overclaim. */
export interface AgentCapabilities {
  readonly capture: CaptureStrategy
  readonly resume: boolean
  /** Can materialize a diverged branch as a new native session. */
  readonly fork: boolean
  readonly inject: readonly InjectChannel[]
  /** Supports redirecting all its data to a temp directory (guest mode). */
  readonly guestRedirect: boolean
}

/** Everything an adapter may touch. Adapters never import `node:fs` directly. */
export interface AgentContext {
  readonly fs: FileSystem
  readonly platform: PlatformInfo
  readonly env: Readonly<Record<string, string | undefined>>
}

export interface AgentInstall {
  /** The OS this install was detected on; decides path syntax for everything derived from it. */
  readonly os: OsKind
  readonly version: string | null
  /** Where the agent keeps its data on this device (e.g. `~/.claude`, `$CODEX_HOME`). */
  readonly dataDir: string
  /**
   * Environment needed to launch the agent against this data dir, e.g. `{ CODEX_HOME }`. Empty for
   * default installs: some agents change behavior when the variable is set at all.
   */
  readonly launchEnv: Readonly<Record<string, string>>
}

/** A session as found on this device. */
export interface LocalSession {
  readonly ref: SessionRef
  /** The session's working directory (native, real path). Decides which project it belongs to. */
  readonly cwd: string
  /** The append-only file holding the session's records. */
  readonly file: string
  readonly updatedAtMs: number
}

/** Native roots that portable path tokens resolve to on this device. */
export interface PathMap {
  readonly os: OsKind
  readonly project: string
  readonly home: string
}

export type ShellKind = 'posix' | 'powershell' | 'cmd'

export interface ResumeCommand {
  readonly program: string
  readonly args: readonly string[]
  readonly cwd: string
  readonly env: Readonly<Record<string, string>>
}

/**
 * The contract every agent integration implements.
 * Record conversion functions are pure and must round-trip:
 * `toPortable(toNative(p, map), map) === p` for any portable record `p`.
 */
export interface AgentAdapter {
  readonly kind: AgentKind
  readonly displayName: string
  readonly capabilities: AgentCapabilities

  /** `null` when the agent is not installed on this device. */
  detect(ctx: AgentContext): Promise<AgentInstall | null>
  listSessions(ctx: AgentContext, install: AgentInstall): Promise<readonly LocalSession[]>

  /** One native record (a JSONL line) → portable form: device paths become `{project}` / `{home}`. */
  toPortable(record: string, paths: PathMap): string
  /** One portable record → native form for this device. */
  toNative(record: string, paths: PathMap): string

  /** Where a session's file must live on this device for the agent to find it. */
  sessionFile(install: AgentInstall, ref: SessionRef, cwd: string, createdAtMs: number): string
  /** Rewrite portable records so they belong to a new native session ID (forks). */
  rebaseRecords?(records: readonly string[], newNativeId: string): readonly string[]

  resumeCommand(install: AgentInstall, ref: SessionRef, cwd: string): ResumeCommand
  /**
   * Files the agent writes outside its data dir for a session (e.g. Claude Code writes
   * `/tmp/claude-<uid>/…`). Guest-mode wipe removes them.
   */
  tempArtifacts(ctx: AgentContext, ref: SessionRef, cwd: string): Promise<readonly string[]>
}
