import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export interface TempRepository {
  readonly root: string
  readonly remote: string
}

/** True when the git CLI is on PATH; suites skip themselves otherwise. */
export function hasGit(): boolean {
  try {
    execFileSync('git', ['--version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

/** A fresh bare repository plus the temp root that owns it. */
export async function createTempRepository(): Promise<TempRepository> {
  const root = await mkdtemp(join(tmpdir(), 'fuzjay-git-storage-'))
  const remote = join(root, 'remote.git')
  execFileSync('git', ['init', '--bare', '--quiet', '--initial-branch=main', remote])
  return { root, remote }
}

export async function removeTempRepository(root: string): Promise<void> {
  await rm(root, { recursive: true, force: true })
}

/** Number of commits reachable from HEAD in a local clone. */
export function countCommits(workdir: string): number {
  const output = execFileSync('git', ['rev-list', '--count', 'HEAD'], {
    cwd: workdir,
    encoding: 'utf8',
  })
  return Number.parseInt(output, 10)
}
