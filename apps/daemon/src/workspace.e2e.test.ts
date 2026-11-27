import { execFile } from 'node:child_process'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { initCrypto } from '@fuzjay/crypto'
import { syncProject } from '@fuzjay/engine'
import { isGitAvailable } from '@fuzjay/platform-node'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAccountDevice, createWorld, joinDevice, PASSWORD, type TestDevice, type World } from './sync-faults-harness.js'

/**
 * Uncommitted work follows the developer between devices on real Git repositories — and is never
 * applied over work that was not built on top of it.
 */
const run = promisify(execFile)
const git = (cwd: string, ...args: string[]) => run('git', args, { cwd })
const hasGit = await isGitAvailable()

let world: World
let a: TestDevice
let b: TestDevice

const sync = async (d: TestDevice) => {
  const report = await syncProject(d.ports, d.unlocked, d.mount)
  if (!report.ok) throw new Error(report.error.code)
  return report.value.workspace
}
/** Git on Windows checks files out with CRLF (core.autocrlf); compare content, not line endings. */
const read = async (d: TestDevice, path: string) => (await readFile(join(d.root, path), 'utf8')).replace(/\r\n/g, '\n')

describe.skipIf(!hasGit)('workspace sync on real Git repositories', () => {
  beforeAll(async () => {
    await initCrypto()
    world = await createWorld('workspace')
    a = (await createAccountDevice(world, 'A')).device
    b = await joinDevice(world, { owner: a, name: 'B', secret: { password: PASSWORD } })
    const remote = join(world.base, 'remote.git')
    await run('git', ['init', '--bare', '-b', 'main', remote])
    for (const args of [['init', '-b', 'main'], ['config', 'user.email', 't@t'], ['config', 'user.name', 't']]) await git(a.root, ...args)
    await writeFile(join(a.root, 'README.md'), 'v1\n')
    await git(a.root, 'add', '.')
    await git(a.root, 'commit', '-m', 'init')
    await git(a.root, 'remote', 'add', 'origin', remote)
    await git(a.root, 'push', '-u', 'origin', 'main')
    await run('git', ['clone', remote, b.root])
  }, 60_000)

  afterAll(async () => {
    await world.cleanup()
  })

  it("A's uncommitted edit and new file appear on B", async () => {
    await writeFile(join(a.root, 'README.md'), 'v2 from A\n')
    await mkdir(join(a.root, 'notes'), { recursive: true })
    await writeFile(join(a.root, 'notes', 'todo.txt'), 'ship it\n')
    expect((await sync(a)).published).toBe(true)
    expect((await sync(b)).status).toBe('applied')
    expect(await read(b, 'README.md')).toBe('v2 from A\n')
    expect(await read(b, 'notes/todo.txt')).toBe('ship it\n')
  })

  it("B builds on top of it and A follows", async () => {
    await writeFile(join(b.root, 'README.md'), 'v3 from B\n')
    expect((await sync(b)).published).toBe(true)
    expect((await sync(a)).status).toBe('applied')
    expect(await read(a, 'README.md')).toBe('v3 from B\n')
    expect(await read(a, 'notes/todo.txt')).toBe('ship it\n')
  })

  it('concurrent edits on both devices are reported, and nobody loses work', async () => {
    await writeFile(join(a.root, 'README.md'), 'A edits concurrently\n')
    await writeFile(join(b.root, 'README.md'), 'B edits concurrently\n')
    await sync(b)
    const onA = await sync(a)
    const onB = await sync(b)
    expect([onA.status, onB.status]).toContain('diverged')
    expect(await read(a, 'README.md')).toBe('A edits concurrently\n')
    expect(await read(b, 'README.md')).toBe('B edits concurrently\n')
  })
})
