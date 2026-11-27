import { execFile, spawn } from 'node:child_process'
import type { GitPort, GitState } from '@fuzjay/contracts'

/** Run git with an argument array (never a shell). Resolves with stdout bytes, or `null` on failure. */
function git(cwd: string, args: readonly string[], input?: Uint8Array): Promise<Uint8Array | null> {
  return new Promise((resolve) => {
    const child = spawn('git', [...args], { cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' } })
    const out: Buffer[] = []
    child.stdout.on('data', (d: Buffer) => out.push(d))
    child.on('error', () => { resolve(null); })
    child.on('close', (code) => { resolve(code === 0 ? new Uint8Array(Buffer.concat(out)) : null); })
    if (input !== undefined) child.stdin.end(Buffer.from(input))
    else child.stdin.end()
  })
}

const text = async (cwd: string, args: readonly string[]): Promise<string | null> => {
  const bytes = await git(cwd, args)
  return bytes === null ? null : Buffer.from(bytes).toString('utf8').trim()
}

/** `git` must exist for workspace sync; everything else in Fuzjay works without it. */
export const isGitAvailable = (): Promise<boolean> =>
  new Promise((resolve) => execFile('git', ['--version'], (e) => { resolve(e === null); }))

export function createNodeGit(): GitPort {
  return {
    root: (dir) => text(dir, ['rev-parse', '--show-toplevel']),
    state: async (root): Promise<GitState> => ({
      head: await text(root, ['rev-parse', '--verify', '--quiet', 'HEAD']),
      branch: await text(root, ['symbolic-ref', '--quiet', '--short', 'HEAD']),
      remoteUrl: await text(root, ['config', '--get', 'remote.origin.url']),
    }),
    diff: async (root) => (await git(root, ['diff', 'HEAD', '--binary', '--no-color', '--no-ext-diff'])) ?? new Uint8Array(),
    untracked: async (root) => {
      const out = await git(root, ['ls-files', '--others', '--exclude-standard', '-z'])
      return out === null ? [] : Buffer.from(out).toString('utf8').split('\0').filter((p) => p !== '')
    },
    canApply: async (root, patch, reverse) =>
      (await git(root, ['apply', '--check', '--binary', ...(reverse ? ['--reverse'] : []), '-'], patch)) !== null,
    apply: async (root, patch, reverse) =>
      (await git(root, ['apply', '--binary', ...(reverse ? ['--reverse'] : []), '-'], patch)) !== null,
  }
}
