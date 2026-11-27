import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { encodeProjectDir } from '@fuzjay/agent-claude-code'
import { initCrypto } from '@fuzjay/crypto'
import { syncProject } from '@fuzjay/engine'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAccountDevice, createWorld, joinDevice, PASSWORD, type TestDevice, type World } from './sync-faults-harness.js'

/** What an agent remembers about a project follows the project, in each device's own paths. */
let world: World
let a: TestDevice
let b: TestDevice

const memoryDir = (d: TestDevice): string => join(d.claudeDir, 'projects', encodeProjectDir(d.root), 'memory')
const sync = async (d: TestDevice) => {
  const report = await syncProject(d.ports, d.unlocked, d.mount)
  if (!report.ok) throw new Error(report.error.code)
  return report.value.agentFiles
}

describe('agent project memory', () => {
  beforeAll(async () => {
    await initCrypto()
    world = await createWorld('agent-files')
    a = (await createAccountDevice(world, 'A')).device
    b = await joinDevice(world, { owner: a, name: 'B', secret: { password: PASSWORD } })
  }, 60_000)

  afterAll(async () => {
    await world.cleanup()
  })

  it("A's memory appears on B with B's paths", async () => {
    await mkdir(memoryDir(a), { recursive: true })
    await writeFile(join(memoryDir(a), 'MEMORY.md'), `- Payments logic lives in ${join(a.root, 'src', 'payments.ts')}\n`)
    expect((await sync(a)).published).toBe(1)
    expect((await sync(b)).written).toBe(1)
    const onB = await readFile(join(memoryDir(b), 'MEMORY.md'), 'utf8')
    expect(onB).toBe(`- Payments logic lives in ${join(b.root, 'src', 'payments.ts')}\n`)
  })

  it("B's edit flows back to A; nothing is echoed or duplicated", async () => {
    await writeFile(join(memoryDir(b), 'MEMORY.md'), `- Payments logic lives in ${join(b.root, 'src', 'pay.ts')}\n`)
    expect((await sync(b)).published).toBe(1)
    expect((await sync(a)).written).toBe(1)
    expect(await readFile(join(memoryDir(a), 'MEMORY.md'), 'utf8')).toBe(`- Payments logic lives in ${join(a.root, 'src', 'pay.ts')}\n`)
    expect((await sync(a)).published).toBe(0)
    expect((await sync(b)).written).toBe(0)
  })
})
