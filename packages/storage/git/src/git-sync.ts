import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { authorConfigArgs } from './git-author.js'
import type { GitAuthor } from './git-author.js'
import { runGit } from './git-command.js'

const COMMIT_MESSAGE = 'fuzjay: sync storage'
const MAX_PUSH_ATTEMPTS = 6
/**
 * Two devices pushing at the same instant can fail on the remote's ref lock rather than with a
 * plain rejection; retrying immediately just collides again. Back off with jitter instead.
 */
const backoff = (attempt: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 100 * 2 ** attempt * (0.5 + Math.random())))

export interface GitSyncOptions {
  readonly workdir: string
  readonly branch: string | null
  readonly author: GitAuthor
  readonly pushDelayMs: number
  readonly pullIntervalMs: number
}

/** Debounced commit and push, plus rate-limited pulls. All mutations run one at a time. */
export interface GitSync {
  /** Record a worktree-relative path written by this backend; schedules a commit. */
  markChanged(relativePath: string): void
  /** Pull at most once per `pullIntervalMs`; failures mean offline, so they are ignored. */
  pullIfDue(): Promise<void>
  /** Commit and push everything pending now. */
  flush(): Promise<void>
  /** Flush and stop the debounce timer. */
  close(): Promise<void>
}

interface SyncState {
  readonly options: GitSyncOptions
  readonly pending: Set<string>
  timer: ReturnType<typeof setTimeout> | null
  tail: Promise<void>
  lastPullAt: number
  pullInFlight: Promise<void> | null
  hasUnpushedCommit: boolean
  closed: boolean
}

export function createGitSync(options: GitSyncOptions): GitSync {
  const state: SyncState = {
    options,
    pending: new Set(),
    timer: null,
    tail: Promise.resolve(),
    lastPullAt: 0,
    pullInFlight: null,
    hasUnpushedCommit: false,
    closed: false,
  }
  return {
    markChanged: (relativePath) => {
      markChanged(state, relativePath)
    },
    pullIfDue: () => pullIfDue(state),
    flush: () => flush(state),
    close: () => close(state),
  }
}

function clearTimer(state: SyncState): void {
  if (state.timer === null) return
  clearTimeout(state.timer)
  state.timer = null
}

function enqueue(state: SyncState, task: () => Promise<void>): Promise<void> {
  const run = state.tail.then(task)
  state.tail = run.catch(() => undefined)
  return run
}

/**
 * Rebase onto the tracked branch, or onto the explicit branch when one was configured. Rebasing
 * rewrites commits, so it needs an identity too: a fresh machine may have no global git identity,
 * and without ours the rebase would fail and this device's work would never reach the remote.
 */
function pullArgs(state: SyncState): string[] {
  const { branch } = state.options
  const identity = authorConfigArgs(state.options.author)
  return branch === null
    ? [...identity, 'pull', '--rebase', '--quiet']
    : [...identity, 'pull', '--rebase', '--quiet', 'origin', branch]
}

async function pullNow(state: SyncState): Promise<void> {
  const pulled = await runGit(state.options.workdir, pullArgs(state))
  if (pulled.ok) return
  // A failed rebase must not leave the worktree stuck for later commits.
  await runGit(state.options.workdir, ['rebase', '--abort'])
}

function restorePending(state: SyncState, paths: readonly string[]): void {
  for (const path of paths) state.pending.add(path)
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await stat(path)
    return true
  } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return false
    throw error
  }
}

/** Drop paths that never existed: a delete of a missing key is not a change git can stage. */
async function stageablePaths(state: SyncState, paths: readonly string[]): Promise<string[]> {
  const existing: string[] = []
  const missing: string[] = []
  for (const path of paths) {
    const target = join(state.options.workdir, path)
    if (await fileExists(target)) existing.push(path)
    else missing.push(path)
  }
  if (missing.length === 0) return existing
  const tracked = await runGit(state.options.workdir, ['ls-files', '-z', '--', ...missing])
  const present = tracked.stdout.split('\0').filter((path) => path !== '')
  return [...existing, ...present]
}

async function commitPending(state: SyncState): Promise<void> {
  if (state.pending.size === 0) return
  const paths = [...state.pending].sort()
  state.pending.clear()
  const stageable = await stageablePaths(state, paths)
  if (stageable.length === 0) return
  const added = await runGit(state.options.workdir, ['add', '-A', '--', ...stageable])
  if (!added.ok) return failCommit(state, paths, 'git add failed')
  const diff = await runGit(state.options.workdir, ['diff', '--cached', '--quiet'])
  if (diff.exitCode === 0) return
  const commit = await runGit(state.options.workdir, [
    ...authorConfigArgs(state.options.author),
    'commit',
    '--quiet',
    '-m',
    COMMIT_MESSAGE,
  ])
  if (!commit.ok) return failCommit(state, paths, 'git commit failed')
  state.hasUnpushedCommit = true
}

function failCommit(state: SyncState, paths: readonly string[], message: string): never {
  restorePending(state, paths)
  throw new Error(message)
}

async function pushOnce(state: SyncState): Promise<boolean> {
  const result = await runGit(state.options.workdir, [
    'push',
    '--quiet',
    '--set-upstream',
    'origin',
    'HEAD',
  ])
  return result.ok
}

async function pushPending(state: SyncState): Promise<void> {
  if (!state.hasUnpushedCommit) return
  for (let attempt = 0; attempt < MAX_PUSH_ATTEMPTS; attempt += 1) {
    if (await pushOnce(state)) {
      state.hasUnpushedCommit = false
      return
    }
    if (attempt === MAX_PUSH_ATTEMPTS - 1) return
    await backoff(attempt)
    if (!(await runGit(state.options.workdir, pullArgs(state))).ok) {
      await runGit(state.options.workdir, ['rebase', '--abort'])
      return
    }
  }
}

async function syncNow(state: SyncState): Promise<void> {
  clearTimer(state)
  await commitPending(state)
  await pushPending(state)
}

function markChanged(state: SyncState, relativePath: string): void {
  state.pending.add(relativePath)
  if (state.closed) return
  clearTimer(state)
  const timer = setTimeout(() => {
    state.timer = null
    void enqueue(state, () => syncNow(state)).catch(() => undefined)
  }, state.options.pushDelayMs)
  state.timer = timer
  timer.unref()
}

async function pullIfDue(state: SyncState): Promise<void> {
  if (state.pullInFlight !== null) return state.pullInFlight
  if (Date.now() - state.lastPullAt < state.options.pullIntervalMs) return
  state.lastPullAt = Date.now()
  const inFlight = enqueue(state, () => pullNow(state))
    .catch(() => undefined)
    .finally(() => {
      state.pullInFlight = null
    })
  state.pullInFlight = inFlight
  return inFlight
}

function flush(state: SyncState): Promise<void> {
  clearTimer(state)
  return enqueue(state, () => syncNow(state))
}

async function close(state: SyncState): Promise<void> {
  state.closed = true
  clearTimer(state)
  await enqueue(state, () => syncNow(state))
}
