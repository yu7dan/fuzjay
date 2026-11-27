import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, realpath, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createNodePlatform } from './platform.js'

let root = ''

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'fuzjay-platform-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('createNodePlatform', () => {
  it('reports a known OS kind, the home directory and the temp directory', () => {
    const platform = createNodePlatform()
    expect(['darwin', 'win32', 'linux']).toContain(platform.os)
    expect(platform.homeDir.length).toBeGreaterThan(0)
    expect(platform.tempDir.length).toBeGreaterThan(0)
  })

  it('resolves dot segments to a canonical absolute path', async () => {
    const platform = createNodePlatform()
    const dotted = join(root, 'a', '..')
    expect(await platform.realpath(dotted)).toBe(await realpath(root))
  })

  it.skipIf(process.platform === 'win32')('resolves symlinks to their target', async () => {
    const target = join(root, 'target')
    const link = join(root, 'link')
    await mkdir(target)
    await symlink(target, link, 'dir')
    const platform = createNodePlatform()
    expect(await platform.realpath(link)).toBe(await realpath(target))
  })
})
