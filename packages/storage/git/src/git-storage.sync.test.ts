import { afterAll, describe, expect, it, vi } from 'vitest'

// Real git processes: slow on loaded CI machines.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })
import { createGitStorage } from './git-storage.js'
import { createTempRepository, hasGit, removeTempRepository } from './temp-repository.js'

const roots: string[] = []
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)

const newRepository = async () => {
  const repository = await createTempRepository()
  roots.push(repository.root)
  return repository
}

const device = (remote: string, workdir: string) =>
  createGitStorage({ remote, workdir, branch: 'main', pullIntervalMs: 0 })

afterAll(async () => {
  await Promise.all(roots.map((root) => removeTempRepository(root)))
})

describe.skipIf(!hasGit())('git storage between devices', () => {
  it('serves a flushed write to a second device', async () => {
    const { root, remote } = await newRepository()
    const first = device(remote, `${root}/device-1`)
    const key = 'projects/p/logs/d1/HEAD'
    await first.put(key, bytes('head-1'))
    await first.flush()

    const second = device(remote, `${root}/device-2`)
    expect(await second.get(key)).toEqual(bytes('head-1'))
    expect(await second.list('projects/p/logs')).toEqual([key])

    await first.close()
    await second.close()
  })

  it('keeps both files when two devices push disjoint paths at once', async () => {
    const { root, remote } = await newRepository()
    const first = device(remote, `${root}/device-1`)
    const second = device(remote, `${root}/device-2`)
    await first.put('projects/p/logs/d1/HEAD', bytes('head'))
    await first.flush()

    const headKey = 'projects/p/logs/d1/HEAD'
    const firstKey = 'projects/p/logs/d1/second'
    const secondKey = 'projects/p/logs/d2/HEAD'
    await first.put(firstKey, bytes('one'))
    await second.put(secondKey, bytes('two'))
    await Promise.all([first.flush(), second.flush()])

    expect([...(await first.list('projects/p/logs'))].sort()).toEqual([
      headKey,
      firstKey,
      secondKey,
    ])
    expect([...(await second.list('projects/p/logs'))].sort()).toEqual([
      headKey,
      firstKey,
      secondKey,
    ])
    expect(await first.get(secondKey)).toEqual(bytes('two'))
    expect(await second.get(firstKey)).toEqual(bytes('one'))

    await first.close()
    await second.close()
  })
})
