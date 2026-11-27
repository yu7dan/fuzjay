import type { OsKind } from '@fuzjay/protocol'

/** Resource that must be released. Every watcher, timer and connection returns one. */
export interface Disposable {
  dispose(): void | Promise<void>
}

/** Wall-clock time. Injected so core and engine stay deterministic in tests. */
export interface Clock {
  nowMs(): number
}

/** Randomness. Injected for the same reason as `Clock`. */
export interface Random {
  bytes(length: number): Uint8Array
  /** A fresh opaque identifier (lowercase alphanumeric, 26 chars). */
  id(): string
}

export type LogFields = Readonly<Record<string, string | number | boolean | null>>

/** Structured logging. Implementations must redact secrets and never log session content. */
export interface Logger {
  debug(message: string, fields?: LogFields): void
  info(message: string, fields?: LogFields): void
  warn(message: string, fields?: LogFields): void
  error(message: string, fields?: LogFields): void
  child(fields: LogFields): Logger
}

export interface PlatformInfo {
  readonly os: OsKind
  readonly homeDir: string
  readonly tempDir: string
  /** Resolve symlinks (macOS `/tmp` → `/private/tmp`); agents record real paths. */
  realpath(path: string): Promise<string>
}

/** The device's OS keychain (macOS Keychain, Windows Credential Manager, libsecret). */
export interface KeyStore {
  get(name: string): Promise<Uint8Array | null>
  set(name: string, value: Uint8Array): Promise<void>
  delete(name: string): Promise<void>
}
