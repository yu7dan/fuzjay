import type { Disposable } from '../platform/index.js'

/**
 * A durable place for ciphertext objects. Backends are deliberately dumb:
 * they never see plaintext, never merge, and are addressed by `/`-separated keys that follow
 * the storage layout. Each device writes only its own keys, plus content-addressed chunks.
 */
export interface StorageBackend {
  /** Stable identifier, e.g. `folder:/Users/me/Dropbox/fuzjay`. */
  readonly id: string
  /**
   * Keys under `prefix` (recursive), in no particular order. `prefix` is a **path** prefix: `a/b`
   * matches `a/b` and `a/b/…`, never `a/bc`. A trailing `/` is allowed and means the same.
   */
  list(prefix: string): Promise<readonly string[]>
  get(key: string): Promise<Uint8Array | null>
  /** Must be atomic: a reader sees the old object or the new one, never a mix. */
  put(key: string, data: Uint8Array): Promise<void>
  delete(key: string): Promise<void>
  /** Optional push notification of remote changes; callers poll when absent. */
  watch?(onChange: () => void): Promise<Disposable>
}
