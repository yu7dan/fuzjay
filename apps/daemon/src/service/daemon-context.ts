import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ApiError } from '@fuzjay/api'
import type { Logger } from '@fuzjay/contracts'
import type { EnginePorts, UnlockedDevice } from '@fuzjay/engine'
import type { PeerManager } from '../p2p/index.js'
import type { Applicant, PairingApprover } from '../pairing/index.js'
import { ERROR_CODES, type FuzjayError } from '@fuzjay/protocol'
import { createNodePorts } from '../wiring/index.js'

/** Mutable daemon state shared by all handlers. */
export interface DaemonContext {
  readonly dataDir: string
  readonly env: Readonly<Record<string, string | undefined>>
  readonly logger: Logger
  storageRoot: string | null
  agentEnv: Readonly<Record<string, string>>
  ports: EnginePorts | null
  unlocked: UnlockedDevice | null
  lastSyncAtMs: number | null
  /** P2P links to other devices; `null` until unlocked or when P2P is off. */
  peers: PeerManager | null
  /** Ask for a sync soon (e.g. a peer just published). Set by the sync loop. */
  requestSync: () => void
  /** Approving side of pairing (when this device is in the account). */
  approver: PairingApprover | null
  /** A device in the middle of joining through a pairing code. */
  applicant: Applicant | null
}

interface DaemonConfig {
  readonly storageRoot: string | null
  /** Agent data-dir variables recorded at setup; they win over the daemon's own environment. */
  readonly agentEnv?: Readonly<Record<string, string>>
}

const configPath = (ctx: DaemonContext): string => join(ctx.dataDir, 'config.json')

export async function loadConfig(ctx: DaemonContext): Promise<void> {
  try {
    const config = JSON.parse(await readFile(configPath(ctx), 'utf8')) as DaemonConfig
    ctx.storageRoot = config.storageRoot
    ctx.agentEnv = config.agentEnv ?? {}
  } catch {
    ctx.storageRoot = null
  }
}

export async function useStorage(
  ctx: DaemonContext,
  storageRoot: string,
  agentEnv: Readonly<Record<string, string>> = ctx.agentEnv,
): Promise<EnginePorts> {
  await mkdir(ctx.dataDir, { recursive: true })
  await writeFile(configPath(ctx), `${JSON.stringify({ storageRoot, agentEnv } satisfies DaemonConfig, null, 2)}\n`)
  ctx.storageRoot = storageRoot
  ctx.agentEnv = agentEnv
  ctx.ports = createNodePorts({ dataDir: ctx.dataDir, storageRoot, env: { ...ctx.env, ...agentEnv }, logger: ctx.logger })
  return ctx.ports
}

/** Engine errors carry stable codes; the API passes them through with a readable message. */
export function toApiError(e: FuzjayError): ApiError {
  const base = ERROR_CODES[e.code]
  return { code: e.code, message: e.detail === undefined ? base : `${base}: ${e.detail}` }
}

export const notReady = (): ApiError => ({
  code: 'FJ-API-003',
  message: 'No account on this device yet. Run `fuzjay init` or `fuzjay join` first.',
})
