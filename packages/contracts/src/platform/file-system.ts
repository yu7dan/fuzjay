import type { Disposable } from './runtime.js'

export interface FileStat {
  /** `stat` works for directories too (agents are detected by their data directory). */
  readonly kind: 'file' | 'directory'
  readonly size: number
  readonly mtimeMs: number
  /** Stable per-file identity (inode / file index), to notice a file being replaced. */
  readonly fileId: string
}

/**
 * The only door to the disk for engine and adapters. Paths are native absolute paths of the
 * current device. Missing files are `null`, not errors: absence is an expected outcome.
 */
export interface FileSystem {
  readFile(path: string): Promise<Uint8Array | null>
  /** Bytes from `offset` to end of file (or `length` bytes). Used to tail append-only logs. */
  readFrom(path: string, offset: number, length?: number): Promise<Uint8Array | null>
  stat(path: string): Promise<FileStat | null>
  /** Entry names (not paths) in `dir`; empty when `dir` does not exist. */
  list(dir: string): Promise<readonly string[]>
  /** Write to a temp file in the same directory, then rename: readers never see half a file. */
  writeFileAtomic(path: string, data: Uint8Array): Promise<void>
  appendFile(path: string, data: Uint8Array): Promise<void>
  mkdirp(dir: string): Promise<void>
  remove(path: string): Promise<void>
}

export interface FileWatcher {
  /** Calls back with changed paths (debounced by the implementation). */
  watch(dir: string, onChange: (paths: readonly string[]) => void): Promise<Disposable>
}
