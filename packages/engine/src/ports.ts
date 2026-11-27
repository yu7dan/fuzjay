import type {
  AgentAdapter,
  Clock,
  FileSystem,
  GitPort,
  KeyStore,
  Logger,
  PlatformInfo,
  Random,
  StorageBackend,
} from '@fuzjay/contracts'

/** Everything the engine needs from the outside world. The daemon wires real implementations. */
export interface EnginePorts {
  readonly fs: FileSystem
  readonly git: GitPort
  readonly storage: StorageBackend
  readonly keyStore: KeyStore
  readonly clock: Clock
  readonly random: Random
  readonly logger: Logger
  readonly platform: PlatformInfo
  readonly env: Readonly<Record<string, string | undefined>>
  readonly adapters: readonly AgentAdapter[]
  /** Device-local directory for engine state. Never synced. */
  readonly dataDir: string
}
