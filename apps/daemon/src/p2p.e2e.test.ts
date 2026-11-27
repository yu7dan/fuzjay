import { appendFile, copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join, relative, sep } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { encodeProjectDir } from '@fuzjay/agent-claude-code'
import type { PeerAddress, PeerConnection, PeerNotice, Transport } from '@fuzjay/contracts'
import { minimalKdf } from '@fuzjay/crypto'
import {
  addProject,
  createAccount,
  deviceAuth,
  joinAccount,
  loadPresences,
  mountProject,
  ownFilesService,
  publishPresence,
  syncProject,
  type EnginePorts,
  type MountedProject,
  type PeerMap,
  type UnlockedDevice,
} from '@fuzjay/engine'
import { createConsoleLogger } from '@fuzjay/platform-node'
import type {
  createIrohTransport as CreateIrohTransport,
  generateEndpointSecret as GenerateEndpointSecret,
} from '@fuzjay/transport-iroh'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createWorld, makeDir, PASSWORD, record, SESSION, type World } from './sync-faults-harness.js'
import { createNodePorts } from './wiring/index.js'

/**
 * The P2P fast path is the only way work moves between two devices here: each device has its own
 * storage folder, and only account files (everything except `projects/<p>/logs/…`) are copied
 * between them, as a cloud drive that has not uploaded the conversation logs yet would do.
 */

/** The native iroh module cannot load on every machine: skip the whole suite there. */
interface IrohModule {
  readonly createIrohTransport: typeof CreateIrohTransport
  readonly generateEndpointSecret: typeof GenerateEndpointSecret
}

async function loadIrohModule(): Promise<IrohModule | null> {
  try {
    await import('@number0/iroh')
    return await import('@fuzjay/transport-iroh')
  } catch {
    return null
  }
}

const irohModule = await loadIrohModule()
const irohLoaded = irohModule !== null

interface Device {
  readonly name: string
  readonly ports: EnginePorts
  readonly unlocked: UnlockedDevice
  readonly mount: MountedProject
  readonly claudeDir: string
  readonly root: string
}

interface Started {
  readonly transport: Transport
  readonly address: PeerAddress
}

let world: World | null = null
let folderA = ''
let folderB = ''
let a: Device
let b: Device
let aLink: Started | null = null
let bLink: Started | null = null
let bToA: PeerConnection | null = null
let aToB: PeerConnection | null = null
let bPeers: PeerMap = new Map()
const bNotices: PeerNotice[] = []
let bSyncError: unknown = null
let pendingBSync: Promise<void> = Promise.resolve()

const portsFor = (base: string, name: string, storageRoot: string, claudeDir: string): EnginePorts =>
  createNodePorts({
    dataDir: join(base, name, 'fuzjay'),
    storageRoot,
    env: { CLAUDE_CONFIG_DIR: claudeDir },
    logger: createConsoleLogger({ level: 'error' }),
  })

const sessionFile = (d: Device): string =>
  join(d.claudeDir, 'projects', encodeProjectDir(d.root), `${SESSION}.jsonl`)

function sessionLines(root: string): string[] {
  const file = join(root, 'notes.txt')
  return [
    record({ type: 'user', uuid: 'u1', parentUuid: null, cwd: root, message: { role: 'user', content: 'Read notes.txt' } }),
    record({ type: 'assistant', uuid: 'a1', parentUuid: 'u1', cwd: root, message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Read', input: { file_path: file } }] } }),
    record({ type: 'user', uuid: 'u2', parentUuid: 'a1', cwd: root, toolUseResult: { file: { filePath: file, content: 'code: whale-9031' } } }),
  ]
}

const continuationLines = (root: string): string[] => [
  record({ type: 'user', uuid: 'u3', parentUuid: 'u2', cwd: root, message: { role: 'user', content: 'continue' } }),
  record({ type: 'assistant', uuid: 'a3', parentUuid: 'u3', cwd: root, message: { role: 'assistant', content: 'The code is whale-9031.' } }),
]

async function writeSession(d: Device): Promise<void> {
  await mkdir(dirname(sessionFile(d)), { recursive: true })
  await writeFile(sessionFile(d), sessionLines(d.root).join('\n') + '\n')
}

async function readSession(d: Device): Promise<Record<string, unknown>[]> {
  const raw = await readFile(sessionFile(d), 'utf8')
  return raw.trim().split('\n').map((line) => JSON.parse(line) as Record<string, unknown>)
}

/** Poll the materialized session: a live P2P notice is asynchronous by nature. */
async function waitForLines(d: Device, expected: number, timeoutMs = 5_000): Promise<Record<string, unknown>[]> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const lines = await readSession(d).catch((): Record<string, unknown>[] => [])
    if (lines.length >= expected || Date.now() >= deadline) return lines
    await delay(100)
  }
}

/** Every file below `root`, as a forward-slash key relative to it. */
async function relativeFiles(root: string): Promise<string[]> {
  const found: string[] = []
  const visit = async (dir: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) await visit(full)
      else found.push(relative(root, full).split(sep).join('/'))
    }
  }
  await visit(root)
  return found
}

/** The cloud drive has not uploaded the conversation logs yet: every other account file travels. */
async function copyAccountFiles(from: string, to: string): Promise<void> {
  for (const key of await relativeFiles(from)) {
    if (key.includes('/logs/')) continue
    const target = join(to, ...key.split('/'))
    await mkdir(dirname(target), { recursive: true })
    await copyFile(join(from, ...key.split('/')), target)
  }
}

async function createDeviceA(base: string, storageRoot: string): Promise<Device> {
  const root = await makeDir(base, 'A', 'work', 'demo')
  const claudeDir = await makeDir(base, 'A', 'claude')
  const ports = portsFor(base, 'A', storageRoot, claudeDir)
  const created = await createAccount(ports, { password: PASSWORD, deviceName: 'A', kdf: minimalKdf() })
  if (!created.ok) throw new Error(created.error.code)
  const added = await addProject(ports, created.value.unlocked, { root, name: 'demo', gitRemote: null })
  if (!added.ok) throw new Error(added.error.code)
  return { name: 'A', ports, unlocked: created.value.unlocked, mount: added.value, claudeDir, root }
}

async function joinDeviceB(base: string, storageRoot: string, accountFolder: string, owner: MountedProject): Promise<Device> {
  // A CJK folder name on purpose: Claude Code's directory encoding is lossy for CJK characters.
  const root = await makeDir(base, 'B', 'projects', '\u6f14\u793a\u9879\u76ee')
  const claudeDir = await makeDir(base, 'B', 'claude')
  const ports = portsFor(base, 'B', storageRoot, claudeDir)
  const joined = await joinAccount(ports, { secret: { password: PASSWORD }, deviceName: 'B' })
  if (!joined.ok) throw new Error(joined.error.code)
  await copyAccountFiles(storageRoot, accountFolder)
  const mounted = await mountProject(ports, joined.value, { id: owner.id, name: owner.name, root })
  if (!mounted.ok) throw new Error(mounted.error.code)
  return { name: 'B', ports, unlocked: joined.value, mount: mounted.value, claudeDir, root }
}

async function startTransport(device: Device, onNotice: (notice: PeerNotice) => void): Promise<Started> {
  if (irohModule === null) throw new Error('iroh is unavailable')
  const transport = irohModule.createIrohTransport({
    auth: deviceAuth(device.ports, device.unlocked),
    secretKey: irohModule.generateEndpointSecret(),
  })
  const address = await transport.start({ serve: ownFilesService(device.ports, device.unlocked), onNotice })
  await publishPresence(device.ports, device.unlocked, address)
  return { transport, address }
}

const ignoreNotice = (): void => undefined

/** Notice from A: re-sync with the live peers, exactly as the daemon's requestSync does. */
function onNoticeFromPeer(notice: PeerNotice): void {
  bNotices.push(notice)
  if (notice.project !== b.mount.id) return
  pendingBSync = pendingBSync
    .then(async () => {
      const report = await syncProject(b.ports, b.unlocked, b.mount, bPeers)
      if (!report.ok) bSyncError = report.error
    })
    .catch((error: unknown) => {
      bSyncError = error
    })
}

const links = (): [Started, Started] => {
  if (aLink === null || bLink === null) throw new Error('transports are not started')
  return [aLink, bLink]
}

beforeAll(async () => {
  world = await createWorld('p2p')
  folderA = await makeDir(world.base, 'drive-a', 'Fuzjay')
  folderB = await makeDir(world.base, 'drive-b', 'Fuzjay')

  a = await createDeviceA(world.base, folderA)
  await writeSession(a)
  const synced = await syncProject(a.ports, a.unlocked, a.mount)
  if (!synced.ok) throw new Error(synced.error.code)
  expect(synced.value.captured).toBe(3)
  expect(synced.value.published).toBeGreaterThan(0)

  await copyAccountFiles(folderA, folderB)
  b = await joinDeviceB(world.base, folderB, folderA, a.mount)

  aLink = await startTransport(a, ignoreNotice)
  bLink = await startTransport(b, onNoticeFromPeer)
  await copyAccountFiles(folderA, folderB)
  await copyAccountFiles(folderB, folderA)
}, 120_000)

afterAll(async () => {
  await Promise.all([aToB?.dispose(), bToA?.dispose()])
  await Promise.all([aLink?.transport.stop() ?? Promise.resolve(), bLink?.transport.stop() ?? Promise.resolve()])
  await world?.cleanup()
}, 60_000)

describe.skipIf(!irohLoaded)('P2P between two devices with separate storage folders', () => {
  it("B restores A's session over P2P although B's folder has no conversation logs", async () => {
    const [, bStarted] = links()
    const presence = (await loadPresences(b.ports, b.unlocked)).find((p) => p.device === a.unlocked.device)
    if (presence === undefined) throw new Error('A did not publish a presence visible to B')
    bToA = await bStarted.transport.connect(presence.device, presence.address)
    if (bToA === null) throw new Error('B could not connect to A')
    bPeers = new Map([[a.unlocked.device, bToA]])

    const report = await syncProject(b.ports, b.unlocked, b.mount, bPeers)
    if (!report.ok) throw new Error(report.error.code)
    expect(report.value.pulled.rejected).toEqual([])
    expect(report.value.restored.created).toBe(1)

    const lines = await readSession(b)
    expect(lines).toHaveLength(3)
    expect(lines.every((line) => line.sessionId === SESSION)).toBe(true)
    expect(lines[0]?.cwd).toBe(b.root)
    expect(lines[2]?.cwd).toBe(b.root)
    const raw = JSON.stringify(lines)
    expect(raw).toContain(JSON.stringify(join(b.root, 'notes.txt')).slice(1, -1))
    expect(raw).not.toContain(a.root)
  }, 60_000)

  it("B's storage folder never receives A's log files", async () => {
    const files = await relativeFiles(folderB)
    const aLogs = files.filter((key) => key.includes(`/logs/${a.unlocked.device}/`))
    expect(aLogs).toEqual([])
    expect(files.some((key) => key.includes(`/logs/${b.unlocked.device}/`))).toBe(true)
  })

  it("A's live notice brings A's continuation to B within five seconds", async () => {
    const [aStarted] = links()
    // B's file was just written by Fuzjay itself (the first restore). That is not agent activity,
    // so the continuation must flow in immediately, without waiting for the busy window.
    await appendFile(sessionFile(a), continuationLines(a.root).join('\n') + '\n')
    const synced = await syncProject(a.ports, a.unlocked, a.mount)
    if (!synced.ok) throw new Error(synced.error.code)
    expect(synced.value.captured).toBe(2)
    expect(synced.value.published).toBeGreaterThan(0)

    const presence = (await loadPresences(a.ports, a.unlocked)).find((p) => p.device === b.unlocked.device)
    if (presence === undefined) throw new Error('B did not publish a presence visible to A')
    aToB = await aStarted.transport.connect(presence.device, presence.address)
    if (aToB === null) throw new Error('A could not connect to B')
    await aToB.notify({ from: a.unlocked.device, project: a.mount.id, lastSeq: synced.value.lastSeq })

    const lines = await waitForLines(b, 5)
    await pendingBSync
    expect(bSyncError).toBeNull()
    expect(bNotices.map((notice) => notice.project)).toContain(a.mount.id)
    expect(lines).toHaveLength(5)
    expect(lines[3]?.cwd).toBe(b.root)
    expect(lines[4]?.uuid).toBe('a3')
    expect(JSON.stringify(lines)).not.toContain(a.root)
  }, 60_000)
})
