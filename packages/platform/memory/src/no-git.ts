import type { GitPort } from '@fuzjay/contracts'

/** A machine without Git (or a test that does not care): no directory is ever a repository. */
export function createNoGit(): GitPort {
  return {
    root: () => Promise.resolve(null),
    state: () => Promise.resolve({ head: null, branch: null, remoteUrl: null }),
    diff: () => Promise.resolve(new Uint8Array()),
    untracked: () => Promise.resolve([]),
    canApply: () => Promise.resolve(false),
    apply: () => Promise.resolve(false),
  }
}
