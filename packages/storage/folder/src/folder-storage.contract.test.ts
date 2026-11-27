import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describeStorageContract } from '@fuzjay/adapter-kit'
import { afterAll, describe, expect, it } from 'vitest'
import { createFolderStorage } from './folder-storage.js'

const roots: string[] = []
const freshRoot = async (): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), 'fuzjay-folder-'))
  roots.push(dir)
  return dir
}

afterAll(async () => {
  await Promise.all(roots.map((r) => rm(r, { recursive: true, force: true })))
})

describeStorageContract('folder storage', async () => createFolderStorage(await freshRoot()))

describe('folder storage noise', () => {
  it('ignores cloud-drive conflict copies, placeholders and temp files', async () => {
    const root = await freshRoot()
    const storage = createFolderStorage(root)
    await storage.put('devices/a.json', new Uint8Array([1]))
    await mkdir(join(root, 'devices'), { recursive: true })
    for (const name of ['a (conflicted copy 2026-11-28).json', 'a (1).json', '.a.json.icloud', 'a.json.fj-tmp-x1', 'a-conflict-20261128.json']) {
      await writeFile(join(root, 'devices', name), 'x')
    }
    expect(await storage.list('devices/')).toEqual(['devices/a.json'])
  })
})
