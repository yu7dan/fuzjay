/** What Fuzjay needs to know about a working copy. */
export interface GitState {
  readonly head: string | null
  readonly branch: string | null
  readonly remoteUrl: string | null
}

/**
 * The Git operations the workspace sync needs, nothing more. Implementations run the user's own
 * `git`; they never commit, never move branches and never touch the user's stash.
 */
export interface GitPort {
  /** Root of the repository containing `dir`, or `null`. */
  root(dir: string): Promise<string | null>
  state(root: string): Promise<GitState>
  /** Binary patch of every tracked change (staged or not) against HEAD; empty when there are none. */
  diff(root: string): Promise<Uint8Array>
  /** Untracked files that are not ignored, relative to `root`, with `/` separators. */
  untracked(root: string): Promise<readonly string[]>
  /** Would this patch apply cleanly (`reverse`: would it un-apply cleanly)? */
  canApply(root: string, patch: Uint8Array, reverse: boolean): Promise<boolean>
  /** Apply (or un-apply) a patch to the working tree. Returns false and changes nothing on failure. */
  apply(root: string, patch: Uint8Array, reverse: boolean): Promise<boolean>
}
