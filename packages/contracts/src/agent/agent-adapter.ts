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

/** How this device can reach a model for the agent. */
export type ModelAccessKind = 'login' | 'api-key' | 'gateway' | 'none'

/** What this device can tell about the agent's model access. Never contains secrets. */
export interface ModelAccess {
  readonly kind: ModelAccessKind
  /** Ready to talk to a model as far as this device can tell. */
  readonly ready: boolean
  /** One plain-English sentence for the user; never contains secrets. */
  readonly detail: string
  /** What to do when not ready, e.g. "Run `claude login`". */
  readonly fix?: string
}

/** What happened in one record, in one short line (for awareness across devices and agents). */
export type ActivityKind = 'prompt' | 'reply' | 'edit' | 'read' | 'command'

export interface ActivityItem {
  readonly kind: ActivityKind
  /** At most ~160 characters, single line. */
  readonly text: string
}

/** Everything an adapter may touch. Adapters never import `node:fs` directly. */
export interface AgentContext {
  readonly fs: FileSystem
  readonly platform: PlatformInfo
  readonly env: Readonly<Record<string, string | undefined>>
  /** "Is this local gateway answering?" The daemon backs it with a short HTTP GET. */
  readonly probe?: (url: string) => Promise<boolean>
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

/** How to run one of Fuzjay's programs (absolute paths). */
export interface HookLauncher {
  readonly program: string
  readonly args: readonly string[]
}

/** The programs an integration may register: the hook shim and the MCP server. */
export interface AwarenessLaunchers {
  readonly hook: HookLauncher
  readonly mcp: HookLauncher
}

/**
 * Registering Fuzjay's awareness integrations in an agent's own settings. Entries Fuzjay adds must
 * be recognisable (they run Fuzjay's programs) so that enabling twice is a no-op and disabling
 * removes exactly them, never the user's own hooks, settings or other MCP servers.
 */
export interface AwarenessIntegration {
  enable(ctx: AgentContext, install: AgentInstall, launchers: AwarenessLaunchers): Promise<void>
  disable(ctx: AgentContext, install: AgentInstall): Promise<void>
  isEnabled(ctx: AgentContext, install: AgentInstall): Promise<boolean>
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

  /**
   * The folder where the agent keeps files about this project outside the project itself
   * (Claude Code: project memory). Synced like sessions; `undefined` when the agent has none.
   */
  projectFilesDir?(install: AgentInstall, projectRoot: string): string

  /** Where a session's file must live on this device for the agent to find it. */
  sessionFile(install: AgentInstall, ref: SessionRef, cwd: string, createdAtMs: number): string
  /** Rewrite portable records so they belong to a new native session ID (forks). */
  rebaseRecords?(records: readonly string[], newNativeId: string): readonly string[]

  /** Present when the agent can receive awareness context (deep tier). */
  readonly awareness?: AwarenessIntegration

  /** How this device can reach a model for the agent. Read-only: it never changes login state. */
  modelAccess?(ctx: AgentContext, install: AgentInstall): Promise<ModelAccess>

  /** One-line summary of a record, or `null` for bookkeeping records. Pure; works on any form. */
  describeRecord?(record: string): ActivityItem | null

  /** When the agent wrote the record (ms since epoch), or `null` when unknown. Pure; works on any form. */
  recordTime?(record: string): number | null

  resumeCommand(install: AgentInstall, ref: SessionRef, cwd: string): ResumeCommand
  /**
   * Files the agent writes outside its data dir for a session (e.g. Claude Code writes
   * `/tmp/claude-<uid>/…`). Guest-mode wipe removes them.
   */
  tempArtifacts(ctx: AgentContext, ref: SessionRef, cwd: string): Promise<readonly string[]>
}
