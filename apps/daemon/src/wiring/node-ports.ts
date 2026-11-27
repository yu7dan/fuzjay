import { join } from 'node:path'
import { claudeCodeAdapter } from '@fuzjay/agent-claude-code'
import { codexAdapter } from '@fuzjay/agent-codex'
import type { AgentAdapter, Logger } from '@fuzjay/contracts'
import type { EnginePorts } from '@fuzjay/engine'
import {
  createConsoleLogger,
  createFileKeyStore,
  createNodeFileSystem,
  createNodeGit,
  createNodePlatform,
  createSystemClock,
} from '@fuzjay/platform-node'
import { createFolderStorage } from '@fuzjay/storage-folder'
import { cryptoRandom } from './crypto-random.js'

export interface NodePortsOptions {
  /** Device-local engine directory (`~/.fuzjay` by default). */
  readonly dataDir: string
  /** The synced folder that holds the account (cloud drive, NAS, USB stick). */
  readonly storageRoot: string
  readonly env?: Readonly<Record<string, string | undefined>>
  readonly logger?: Logger
  readonly adapters?: readonly AgentAdapter[]
}

export const DEFAULT_ADAPTERS: readonly AgentAdapter[] = [claudeCodeAdapter, codexAdapter]

/** The production wiring: every port of the engine backed by a real implementation. */
export function createNodePorts(options: NodePortsOptions): EnginePorts {
  return {
    fs: createNodeFileSystem(),
    git: createNodeGit(),
    storage: createFolderStorage(options.storageRoot),
    keyStore: createFileKeyStore(join(options.dataDir, 'keys.json')),
    clock: createSystemClock(),
    random: cryptoRandom,
    logger: options.logger ?? createConsoleLogger({ level: 'info' }),
    platform: createNodePlatform(),
    env: options.env ?? process.env,
    adapters: options.adapters ?? DEFAULT_ADAPTERS,
    dataDir: options.dataDir,
  }
}
