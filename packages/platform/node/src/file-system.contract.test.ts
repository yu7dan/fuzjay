import { afterAll } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describeFileSystemContract } from '@fuzjay/adapter-kit'
import { createNodeFileSystem } from './file-system.js'

const roots: string[] = []

describeFileSystemContract('node', async () => {
  const root = await mkdtemp(join(tmpdir(), 'fuzjay-fs-contract-'))
  roots.push(root)
  return { fs: createNodeFileSystem(), root, join }
})

afterAll(async () => {
  await Promise.all(roots.map((root) => rm(root, { recursive: true, force: true })))
})
