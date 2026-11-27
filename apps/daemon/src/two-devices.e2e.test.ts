import { mkdtemp, mkdir, readFile, realpath, rm, utimes, writeFile, appendFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { encodeProjectDir } from '@fuzjay/agent-claude-code'
import { initCrypto, minimalKdf } from '@fuzjay/crypto'
import {
  addProject,
  createAccount,
  joinAccount,
  listProjects,
  mountProject,
  syncProject,
  type EnginePorts,
  type MountedProject,
  type UnlockedDevice,
} from '@fuzjay/engine'
import { createConsoleLogger } from '@fuzjay/platform-node'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createNodePorts } from './wiring/index.js'

/**
 * Two devices, one shared folder, real disks and real crypto: device A works on a project, device B
 * (project kept under a CJK-named folder) continues the same Claude Code session, and A receives B's
 * continuation. This is the core promise of the product, checked end to end.
 */
const SESSION = '0f1e2d3c-4b5a-4968-8778-695a4b3c2d1e'
const PASSWORD = 'correct horse battery staple'

interface Device {
  readonly ports: EnginePorts
  readonly unlocked: UnlockedDevice
  readonly mount: MountedProject
  readonly claudeDir: string
  readonly root: string
}

let base: string

const record = (fields: Record<string, unknown>): string => JSON.stringify({ sessionId: SESSION, ...fields })

function conversation(root: string): string[] {
  const file = join(root, 'notes.txt')
  return [
    record({ type: 'queue-operation', operation: 'enqueue', content: 'Remember the code in notes.txt' }),
    record({ type: 'user', uuid: 'u1', parentUuid: null, cwd: root, message: { role: 'user', content: 'Read notes.txt' } }),
    record({ type: 'assistant', uuid: 'a1', parentUuid: 'u1', cwd: root, message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Read', input: { file_path: file } }] } }),
    record({ type: 'user', uuid: 'u2', parentUuid: 'a1', cwd: root, toolUseResult: { file: { filePath: file, content: 'code: whale-9031' } } }),
  ]
}

const portsFor = (name: string, storageRoot: string, claudeDir: string): EnginePorts =>
  createNodePorts({
    dataDir: join(base, name, 'fuzjay'),
    storageRoot,
    env: { CLAUDE_CONFIG_DIR: claudeDir },
    logger: createConsoleLogger({ level: 'error' }),
  })

const sessionFile = (d: Device): string => join(d.claudeDir, 'projects', encodeProjectDir(d.root), `${SESSION}.jsonl`)
const linesOf = async (file: string): Promise<Record<string, unknown>[]> =>
  (await readFile(file, 'utf8')).trim().split('\n').map((l) => JSON.parse(l) as Record<string, unknown>)

async function makeDir(...parts: string[]): Promise<string> {
  const dir = join(base, ...parts)
  await mkdir(dir, { recursive: true })
  return realpath(dir)
}

let a: Device
let b: Device

beforeAll(async () => {
  await initCrypto()
  base = await realpath(await mkdtemp(join(tmpdir(), 'fuzjay-e2e-')))
  const storage = await makeDir('cloud-drive', 'Fuzjay')

  const aRoot = await makeDir('A', 'work', 'demo')
  const aClaude = await makeDir('A', 'claude')
  const aPorts = portsFor('A', storage, aClaude)
  const created = await createAccount(aPorts, { password: PASSWORD, deviceName: 'Mac mini', kdf: minimalKdf() })
  if (!created.ok) throw new Error(created.error.code)
  const added = await addProject(aPorts, created.value.unlocked, { root: aRoot, name: 'demo', gitRemote: null })
  if (!added.ok) throw new Error(added.error.code)
  a = { ports: aPorts, unlocked: created.value.unlocked, mount: added.value, claudeDir: aClaude, root: aRoot }

  // A CJK folder name on purpose: Claude Code's directory encoding is lossy for CJK characters.
  const bRoot = await makeDir('B', 'projects', '\u6f14\u793a\u9879\u76ee')
  const bClaude = await makeDir('B', 'claude')
  const bPorts = portsFor('B', storage, bClaude)
  const joined = await joinAccount(bPorts, { secret: { password: PASSWORD }, deviceName: 'ThinkPad' })
  if (!joined.ok) throw new Error(joined.error.code)
  b = { ports: bPorts, unlocked: joined.value, mount: { id: a.mount.id, name: 'demo', root: bRoot }, claudeDir: bClaude, root: bRoot }
}, 60_000)

afterAll(async () => {
  await rm(base, { recursive: true, force: true })
})

describe('two devices continue one Claude Code session', () => {
  it('device B sees the project created on device A', async () => {
    const projects = await listProjects(b.ports, b.unlocked)
    expect(projects.map((p) => p.name)).toEqual(['demo'])
    const mounted = await mountProject(b.ports, b.unlocked, { id: a.mount.id, name: 'demo', root: b.root })
    expect(mounted.ok).toBe(true)
  })

  it('A captures and publishes its session', async () => {
    await mkdir(join(a.claudeDir, 'projects', encodeProjectDir(a.root)), { recursive: true })
    await writeFile(sessionFile(a), conversation(a.root).join('\n') + '\n')
    const report = await syncProject(a.ports, a.unlocked, a.mount)
    expect(report.ok && report.value.captured).toBe(4)
    expect(report.ok && report.value.published).toBeGreaterThan(0)
  })

  it('B restores the session under its own paths, as the same session', async () => {
    const report = await syncProject(b.ports, b.unlocked, b.mount)
    expect(report.ok && report.value.pulled.rejected).toEqual([])
    expect(report.ok && report.value.restored.created).toBe(1)
    const lines = await linesOf(sessionFile(b))
    expect(lines).toHaveLength(4)
    expect(lines.every((l) => l.sessionId === SESSION)).toBe(true)
    expect(lines[1]?.cwd).toBe(b.root)
    expect(JSON.stringify(lines[2])).toContain(JSON.stringify(join(b.root, 'notes.txt')).slice(1, -1))
    expect(JSON.stringify(lines)).not.toContain(a.root)
  })

  it('B continues the session and A receives the continuation under its own paths', async () => {
    const more = [
      record({ type: 'user', uuid: 'u3', parentUuid: 'u2', cwd: b.root, message: { role: 'user', content: 'continue' } }),
      record({ type: 'assistant', uuid: 'a3', parentUuid: 'u3', cwd: b.root, message: { role: 'assistant', content: 'The code is whale-9031.' } }),
    ]
    await appendFile(sessionFile(b), more.join('\n') + '\n')
    const fromB = await syncProject(b.ports, b.unlocked, b.mount)
    expect(fromB.ok && fromB.value.captured).toBe(2)

    const idle = new Date(Date.now() - 60_000)
    await utimes(sessionFile(a), idle, idle)
    const toA = await syncProject(a.ports, a.unlocked, a.mount)
    expect(toA.ok && toA.value.restored.appended).toBe(1)
    const lines = await linesOf(sessionFile(a))
    expect(lines).toHaveLength(6)
    expect(lines[4]?.cwd).toBe(a.root)
    expect(lines[5]?.uuid).toBe('a3')
  })

  it('a further sync on either side changes nothing (no echo, no duplicates)', async () => {
    const again = await syncProject(a.ports, a.unlocked, a.mount)
    const againB = await syncProject(b.ports, b.unlocked, b.mount)
    expect(again.ok && again.value.captured).toBe(0)
    expect(againB.ok && againB.value.captured).toBe(0)
    expect(againB.ok && againB.value.restored.appended + againB.value.restored.created).toBe(0)
    expect(await linesOf(sessionFile(b))).toHaveLength(6)
  })
})
