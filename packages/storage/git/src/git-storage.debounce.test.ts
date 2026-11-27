import { afterAll, describe, expect, it, vi } from 'vitest'

// Real git processes: slow on loaded CI machines.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })
import { createGitStorage } from './git-storage.js'
import {
  countCommits,
  createTempRepository,
  hasGit,
  removeTempRepository,
} from './temp-repository.js'

const roots: string[] = []
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)

afterAll(async () => {
  await Promise.all(roots.map((root) => removeTempRepository(root)))
})

describe.skipIf(!hasGit())('git storage debounce', () => {
  it('turns five quick writes into one commit', async () => {
    const { root, remote } = await createTempRepository()
    roots.push(root)
    const workdir = `${root}/device`
    const storage = createGitStorage({
      remote,
      workdir,
      branch: 'main',
      pullIntervalMs: 0,
      pushDelayMs: 60_000,
    })
    await storage.put('projects/p/logs/d1/seg/warmup', bytes('warmup'))
    await storage.flush()
    const before = countCommits(workdir)

    for (let index = 0; index < 5; index += 1) {
      await storage.put(`projects/p/logs/d1/seg/${String(index)}`, bytes(`value-${String(index)}`))
    }
    await storage.flush()

    expect(countCommits(workdir)).toBe(before + 1)
    await storage.close()
  })
})
