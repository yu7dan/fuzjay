/**
 * The local API between the daemon and every front end (CLI, MCP server, hook shim, desktop).
 * One table maps each method to its params and result, so both sides are checked at compile time.
 * All values are plain JSON.
 */
export interface MountedProjectInfo {
  readonly id: string
  readonly name: string
  readonly root: string
}

export interface AvailableProjectInfo {
  readonly id: string
  readonly name: string
}

export interface SessionInfo {
  /** `agent:nativeId`, stable across devices. */
  readonly key: string
  readonly agent: string
  readonly nativeId: string
  /** Native path of the local session file; `null` if not on this device yet. */
  readonly file: string | null
  readonly records: number
  /** Number of remote branches that diverge from this device's copy. */
  readonly divergentBranches: number
  /** The first prompt, when the agent's records can be read; `null` otherwise. */
  readonly title: string | null
  /** User prompts so far, across all branches. */
  readonly turns: number
  readonly lastAtMs: number | null
  /** Device IDs that wrote to the session, in order of their first record. */
  readonly devices: readonly string[]
}

export interface ResumeInfo {
  readonly program: string
  readonly args: readonly string[]
  readonly cwd: string
  readonly env: Readonly<Record<string, string>>
}

export interface SyncSummary {
  readonly projectId: string
  readonly captured: number
  readonly published: number
  readonly pulled: number
  readonly created: number
  readonly appended: number
  readonly busy: number
  readonly diverged: number
  readonly rejected: readonly { readonly device: string; readonly reason: string }[]
}

export interface DaemonStatus {
  readonly version: string
  readonly device: string | null
  readonly storage: string | null
  readonly projects: number
  readonly lastSyncAtMs: number | null
}

/**
 * Where agents keep their data on this device (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`), as seen by the
 * CLI at setup. The daemon persists it: a daemon started at login does not inherit shell variables.
 */
export type AgentEnv = Readonly<Record<string, string>>

/** Environment variables that relocate an agent's data directory. */
export const AGENT_ENV_KEYS: readonly string[] = ['CLAUDE_CONFIG_DIR', 'CODEX_HOME']

/** How this device can reach a model for an agent. Mirrors the adapter contract; no secrets. */
export type ModelAccessKind = 'login' | 'api-key' | 'gateway' | 'none'

export interface ModelAccess {
  readonly kind: ModelAccessKind
  readonly ready: boolean
  /** One plain-English sentence for the user; never contains secrets. */
  readonly detail: string
  readonly fix?: string
}

export interface AgentAccessInfo {
  readonly agent: string
  readonly name: string
  readonly access: ModelAccess
}

/** One thing a project needs before its agents can run here. */
export interface Requirement {
  readonly name: string
  readonly wanted: string | null
  readonly found: string | null
  readonly ok: boolean
  /** Where the requirement came from, e.g. `pyproject.toml requires-python`. */
  readonly source: string
  /** A command that installs the tool on this OS, when it is missing. */
  readonly install?: string
}

/** A device in the account, as this device sees it. */
export interface DeviceInfo {
  readonly id: string
  readonly name: string
  readonly os: 'darwin' | 'win32' | 'linux'
  readonly addedAtMs: number
  readonly thisDevice: boolean
  /** A live peer-to-peer link is open right now. */
  readonly connected: boolean
}

export interface EnvironmentPlan {
  readonly requirements: readonly Requirement[]
}

interface Method<P, R> {
  readonly params: P
  readonly result: R
}

type NoParams = Readonly<Record<string, never>>

export interface ApiMethods {
  status: Method<NoParams, DaemonStatus>
  'account.create': Method<
    { storagePath: string; password: string; deviceName: string; agentEnv?: AgentEnv },
    { device: string; recoveryCode: string }
  >
  'account.join': Method<
    { storagePath: string; deviceName: string; password?: string; recoveryCode?: string; agentEnv?: AgentEnv },
    { device: string }
  >
  'projects.list': Method<NoParams, { mounted: readonly MountedProjectInfo[]; available: readonly AvailableProjectInfo[] }>
  'projects.add': Method<{ root: string; name: string }, MountedProjectInfo>
  'projects.mount': Method<{ id: string; root: string }, MountedProjectInfo>
  /** Read-only look at what the mounted project needs from this device (tools and versions). */
  'project.environment': Method<{ projectId: string }, EnvironmentPlan>
  'sync.now': Method<{ projectId?: string }, readonly SyncSummary[]>
  'sessions.list': Method<{ projectId: string }, readonly SessionInfo[]>
  'sessions.resume': Method<{ projectId: string; key: string }, ResumeInfo>
  /**
   * Called by agent hooks: what this session should know about the rest of the project.
   * Each call advances the session's delivery cursor, so nothing is told twice.
   */
  'awareness.digest': Method<
    { cwd: string; agent: string; nativeId: string; event: 'SessionStart' | 'UserPromptSubmit' },
    { context: string | null }
  >
  /**
   * Read-only look at recent activity in a project, across every device and every session.
   * Unlike `awareness.digest` it never moves a delivery cursor; `limit` is a character budget.
   */
  'awareness.activity': Method<{ cwd: string; limit?: number }, { text: string | null }>
  'awareness.status': Method<NoParams, AwarenessStatus>
  /** Install or remove Fuzjay's hooks in every installed agent that supports them. */
  'awareness.set': Method<{ enabled: boolean }, AwarenessStatus>
  /** Read-only diagnosis of how each installed agent reaches a model on this device. */
  'agents.access': Method<NoParams, readonly AgentAccessInfo[]>
  /** Every device in the account, with whether it is reachable right now. */
  'devices.list': Method<NoParams, readonly DeviceInfo[]>
  /** Approving device: create a one-time pairing code (valid 10 minutes). */
  'pair.offer': Method<NoParams, { code: string; expiresAtMs: number }>
  /** Approving device: wait for a device to use the code. `null` when nothing arrived in time. */
  'pair.next': Method<{ timeoutMs?: number }, PairRequestInfo | null>
  'pair.decide': Method<{ requestId: string; accept: boolean }, { device: string | null }>
  /** New device: get ready to join with a code; returns the digits to compare. */
  'pair.prepare': Method<{ storagePath: string; code: string; deviceName: string; agentEnv?: AgentEnv }, { sas: string }>
  /** New device: wait for the approving device's decision. */
  'pair.finish': Method<NoParams, { device: string }>
}

export interface AwarenessStatus {
  readonly agents: readonly { readonly agent: string; readonly name: string; readonly supported: boolean; readonly enabled: boolean }[]
}

export interface PairRequestInfo {
  readonly requestId: string
  /** Six digits; must match what the new device shows. */
  readonly sas: string
  readonly deviceName: string
  readonly os: string
}

export type ApiMethod = keyof ApiMethods
export type ApiParams<M extends ApiMethod> = ApiMethods[M]['params']
export type ApiResult<M extends ApiMethod> = ApiMethods[M]['result']

/** Every failure crossing the API carries a stable code (an `FJ-…` error code or `FJ-API-…`). */
export interface ApiError {
  readonly code: string
  readonly message: string
}
