import { mkdir, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { authorConfigArgs } from './git-author.js'
import type { GitAuthor } from './git-author.js'
import { runGit } from './git-command.js'

const INITIAL_COMMIT_MESSAGE = 'fuzjay: initialise storage'

export interface RepositorySetup {
  readonly remote: string
  readonly workdir: string
  readonly branch: string | null
  readonly author: GitAuthor
}

/**
 * Clone the remote on first use. An empty remote has no commit to clone, so the branch is
 * started with an empty commit and pushed; this is the only place that needs to do so.
 */
export async function ensureRepository(setup: RepositorySetup): Promise<void> {
  if (!(await isGitRepository(setup.workdir))) await clone(setup)
  await selectBranch(setup)
  await createInitialCommitIfEmpty(setup)
}

async function clone(setup: RepositorySetup): Promise<void> {
  await mkdir(dirname(setup.workdir), { recursive: true })
  const result = await runGit(process.cwd(), ['clone', '--quiet', setup.remote, setup.workdir])
  if (!result.ok) throw new Error('git clone failed')
}

async function selectBranch(setup: RepositorySetup): Promise<void> {
  if (setup.branch === null) return
  const local = await runGit(setup.workdir, [
    'rev-parse',
    '--verify',
    '--quiet',
    `refs/heads/${setup.branch}`,
  ])
  if (local.ok) {
    await checkout(setup.workdir, ['checkout', '--quiet', setup.branch])
    return
  }
  const remote = await runGit(setup.workdir, [
    'rev-parse',
    '--verify',
    '--quiet',
    `refs/remotes/origin/${setup.branch}`,
  ])
  const start = remote.ok ? [`origin/${setup.branch}`] : []
  await checkout(setup.workdir, ['checkout', '--quiet', '-B', setup.branch, ...start])
}

async function checkout(workdir: string, args: string[]): Promise<void> {
  const result = await runGit(workdir, args)
  if (!result.ok) throw new Error('git checkout failed')
}

async function createInitialCommitIfEmpty(setup: RepositorySetup): Promise<void> {
  const head = await runGit(setup.workdir, ['rev-parse', '--verify', '--quiet', 'HEAD'])
  if (head.ok) return
  const commit = await runGit(setup.workdir, [
    ...authorConfigArgs(setup.author),
    'commit',
    '--quiet',
    '--allow-empty',
    '-m',
    INITIAL_COMMIT_MESSAGE,
  ])
  if (!commit.ok) throw new Error('git commit failed')
  const pushed = await runGit(setup.workdir, [
    'push',
    '--quiet',
    '--set-upstream',
    'origin',
    'HEAD',
  ])
  if (!pushed.ok) throw new Error('git push failed')
}

async function isGitRepository(workdir: string): Promise<boolean> {
  try {
    return (await stat(join(workdir, '.git'))).isDirectory()
  } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return false
    throw error
  }
}
