import { describeStorageContract } from '@fuzjay/adapter-kit'
import { afterAll, describe, vi } from 'vitest'

// Real git processes: slow on loaded CI machines.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })
import { createGitStorage } from './git-storage.js'
import type { GitStorage } from './git-storage.js'
import { createTempRepository, hasGit, removeTempRepository } from './temp-repository.js'

const roots: string[] = []
const storages: GitStorage[] = []

const freshStorage = async (): Promise<GitStorage> => {
  const { root, remote } = await createTempRepository()
  roots.push(root)
  const storage = createGitStorage({
    remote,
    workdir: `${root}/device`,
    branch: 'main',
    pullIntervalMs: 0,
    pushDelayMs: 60_000,
  })
  storages.push(storage)
  return storage
}

afterAll(async () => {
  await Promise.all(storages.map((storage) => storage.close()))
  await Promise.all(roots.map((root) => removeTempRepository(root)))
})

describe.skipIf(!hasGit())('git storage', () => {
  describeStorageContract('git storage', freshStorage)
})
