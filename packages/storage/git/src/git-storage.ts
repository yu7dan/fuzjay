import { resolve } from 'node:path'
import type { StorageBackend } from '@fuzjay/contracts'
import { DEFAULT_GIT_AUTHOR } from './git-author.js'
import type { GitAuthor } from './git-author.js'
import { createGitSync } from './git-sync.js'
import { ensureRepository } from './repository-init.js'
import { listKeys, readObject, removeObject, writeObject } from './worktree.js'

const DEFAULT_PUSH_DELAY_MS = 2_000
const DEFAULT_PULL_INTERVAL_MS = 10_000

export interface GitStorageOptions {
  /** Remote URL or path of the shared repository. */
  readonly remote: string
  /** Private local clone owned by Fuzjay; created on first use. */
  readonly workdir: string
  /** Branch to use; the remote's default branch when omitted. */
  readonly branch?: string
  /** Debounce window for batching writes into one commit and push. */
  readonly pushDelayMs?: number
  /** Minimum interval between pulls on reads. */
  readonly pullIntervalMs?: number
  /** Fixed commit identity; defaults to `Fuzjay <fuzjay@localhost>`. */
  readonly author?: GitAuthor
}

/** A git-backed storage backend with an explicit way to wait for pending work. */
export interface GitStorage extends StorageBackend {
  /** Commit and push everything pending now. */
  flush(): Promise<void>
  /** Flush and stop timers; the backend performs no further background work. */
  close(): Promise<void>
}

/**
 * Ciphertext objects in a git repository. Reads come from the private clone and pull at most
 * once per interval; writes land atomically in the worktree and are committed and pushed in a
 * debounced batch. Disjoint device paths make rebase-on-rejection conflict-free.
 */
export function createGitStorage(options: GitStorageOptions): GitStorage {
  const workdir = resolve(options.workdir)
  const branch = options.branch ?? null
  const author = options.author ?? DEFAULT_GIT_AUTHOR
  const sync = createGitSync({
    workdir,
    branch,
    author,
    pushDelayMs: options.pushDelayMs ?? DEFAULT_PUSH_DELAY_MS,
    pullIntervalMs: options.pullIntervalMs ?? DEFAULT_PULL_INTERVAL_MS,
  })
  let ready: Promise<void> | null = null
  const prepare = (): Promise<void> => {
    ready ??= ensureRepository({ remote: options.remote, workdir, branch, author })
    return ready
  }
  return {
    id: `git:${options.remote}`,
    list: async (prefix) => {
      await prepare()
      await sync.pullIfDue()
      return listKeys(workdir, prefix)
    },
    get: async (key) => {
      await prepare()
      await sync.pullIfDue()
      return readObject(workdir, key)
    },
    put: async (key, data) => {
      await prepare()
      await writeObject(workdir, key, data)
      sync.markChanged(key)
    },
    delete: async (key) => {
      await prepare()
      await removeObject(workdir, key)
      sync.markChanged(key)
    },
    flush: () => sync.flush(),
    close: () => sync.close(),
  }
}
