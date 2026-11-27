import { appendFile, mkdir, mkdtemp, readFile, realpath, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { encodeProjectDir } from '@fuzjay/agent-claude-code'
import type { StorageBackend } from '@fuzjay/contracts'
import { initCrypto, minimalKdf } from '@fuzjay/crypto'
import {
  addProject,
  createAccount,
  joinAccount,
  mountProject,
  type EnginePorts,
  type JoinSecret,
  type MountedProject,
  type UnlockedDevice,
} from '@fuzjay/engine'
import { createConsoleLogger } from '@fuzjay/platform-node'
import type { Result } from '@fuzjay/std'
import { createNodePorts } from './wiring/index.js'

/** A real session identity shared by every device in the fault-injection tests. */
export const SESSION = '7d6c5b4a-3928-4776-8a9b-0c1d2e3f4a5b'
export const PASSWORD = 'correct horse battery staple'

export interface World {
  readonly base: string
  readonly storageRoot: string
  readonly cleanup: () => Promise<void>
}

export interface TestDevice {
  readonly name: string
  readonly ports: EnginePorts
  readonly unlocked: UnlockedDevice
  readonly mount: MountedProject
  readonly claudeDir: string
  readonly root: string
}

/** One synthetic Claude Code record, with the session ID always present. */
export const record = (fields: Record<string, unknown>): string => JSON.stringify({ sessionId: SESSION, ...fields })

/** A small but realistic conversation whose paths all live under `root`. */
export function conversation(root: string): string[] {
  const file = join(root, 'notes.txt')
  return [
    record({ type: 'queue-operation', operation: 'enqueue', content: 'Remember the code in notes.txt' }),
    record({ type: 'user', uuid: 'u1', parentUuid: null, cwd: root, message: { role: 'user', content: 'Read notes.txt' } }),
    record({ type: 'assistant', uuid: 'a1', parentUuid: 'u1', cwd: root, message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Read', input: { file_path: file } }] } }),
    record({ type: 'user', uuid: 'u2', parentUuid: 'a1', cwd: root, toolUseResult: { file: { filePath: file, content: 'code: whale-9031' } } }),
  ]
}

export async function makeDir(...parts: string[]): Promise<string> {
  const dir = join(...parts)
  await mkdir(dir, { recursive: true })
  return realpath(dir)
}

export async function createWorld(label: string): Promise<World> {
  await initCrypto()
  const base = await realpath(await mkdtemp(join(tmpdir(), `fuzjay-${label}-`)))
  const storageRoot = await makeDir(base, 'cloud-drive', 'Fuzjay')
  return { base, storageRoot, cleanup: () => rm(base, { recursive: true, force: true }) }
}

function portsOf(world: World, name: string, claudeDir: string): EnginePorts {
  return createNodePorts({
    dataDir: join(world.base, name, 'fuzjay'),
    storageRoot: world.storageRoot,
    env: { CLAUDE_CONFIG_DIR: claudeDir },
    logger: createConsoleLogger({ level: 'error' }),
  })
}

export async function probePorts(world: World, name: string): Promise<EnginePorts> {
  return portsOf(world, name, await makeDir(world.base, name, 'claude'))
}

export async function createAccountDevice(world: World, name: string): Promise<{ device: TestDevice; recoveryCode: string }> {
  const root = await makeDir(world.base, name, 'work', 'demo')
  const claudeDir = await makeDir(world.base, name, 'claude')
  const ports = portsOf(world, name, claudeDir)
  const created = await createAccount(ports, { password: PASSWORD, deviceName: name, kdf: minimalKdf() })
  if (!created.ok) throw new Error(created.error.code)
  const added = await addProject(ports, created.value.unlocked, { root, name: 'demo', gitRemote: null })
  if (!added.ok) throw new Error(added.error.code)
  const device: TestDevice = { name, ports, unlocked: created.value.unlocked, mount: added.value, claudeDir, root }
  return { device, recoveryCode: created.value.recoveryCode }
}

export async function joinDevice(
  world: World,
  input: { readonly owner: TestDevice; readonly name: string; readonly secret: JoinSecret },
): Promise<TestDevice> {
  const root = await makeDir(world.base, input.name, 'work', 'demo')
  const claudeDir = await makeDir(world.base, input.name, 'claude')
  const ports = portsOf(world, input.name, claudeDir)
  const joined = await joinAccount(ports, { secret: input.secret, deviceName: input.name })
  if (!joined.ok) throw new Error(joined.error.code)
  const mount = await mountProject(ports, joined.value, { id: input.owner.mount.id, name: input.owner.mount.name, root })
  if (!mount.ok) throw new Error(mount.error.code)
  return { name: input.name, ports, unlocked: joined.value, mount: mount.value, claudeDir, root }
}

/** Replace a device's storage with one that fails the first `put` matching `matches`. */
export function withPutFailure(device: TestDevice, matches: (key: string) => boolean): TestDevice {
  const inner = device.ports.storage
  let failed = false
  const storage: StorageBackend = {
    id: inner.id,
    list: (prefix) => inner.list(prefix),
    get: (key) => inner.get(key),
    put: async (key, data) => {
      if (!failed && matches(key)) {
        failed = true
        throw new Error('injected storage failure')
      }
      await inner.put(key, data)
    },
    delete: (key) => inner.delete(key),
  }
  return { ...device, ports: { ...device.ports, storage } }
}

export const sessionFile = (d: TestDevice): string =>
  join(d.claudeDir, 'projects', encodeProjectDir(d.root), `${SESSION}.jsonl`)

export async function writeConversation(d: TestDevice): Promise<void> {
  await mkdir(dirname(sessionFile(d)), { recursive: true })
  await writeFile(sessionFile(d), conversation(d.root).join('\n') + '\n')
}

export async function appendRecords(d: TestDevice, records: readonly string[]): Promise<void> {
  await appendFile(sessionFile(d), records.join('\n') + '\n')
}

export async function linesOf(d: TestDevice): Promise<string[]> {
  return (await readFile(sessionFile(d), 'utf8')).trim().split('\n')
}

export async function recordsOf(d: TestDevice): Promise<Record<string, unknown>[]> {
  return (await linesOf(d)).map((line) => JSON.parse(line) as Record<string, unknown>)
}

export const setMtime = async (d: TestDevice, when: Date): Promise<void> => utimes(sessionFile(d), when, when)
export const past = (): Date => new Date(Date.now() - 60_000)

export async function fileExists(path: string): Promise<boolean> {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

export const headKey = (project: string, device: string): string => `projects/${project}/logs/${device}/HEAD`
export const segmentsOf = (project: string, device: string): string => `projects/${project}/logs/${device}/seg/`
export const segmentKey = (project: string, device: string, firstSeq: number): string =>
  `${segmentsOf(project, device)}${String(firstSeq).padStart(12, '0')}.seg`

export const storagePath = (world: World, key: string): string => join(world.storageRoot, ...key.split('/'))

export async function writeStorageKey(world: World, key: string, data: string | Uint8Array): Promise<void> {
  const path = storagePath(world, key)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, data)
}

export interface HeadFileJson {
  readonly head: { readonly lastSeq: number; readonly [key: string]: unknown }
  readonly sig: string
}

export async function readHeadJson(world: World, project: string, device: string): Promise<HeadFileJson> {
  return JSON.parse(await readFile(storagePath(world, headKey(project, device)), 'utf8')) as HeadFileJson
}

/** Replace a signed HEAD with a structurally valid one that carries a raised sequence number. */
export async function raiseHeadLastSeq(world: World, project: string, device: string, by: number): Promise<void> {
  const head = await readHeadJson(world, project, device)
  const forged = { head: { ...head.head, lastSeq: head.head.lastSeq + by }, sig: head.sig }
  await writeStorageKey(world, headKey(project, device), JSON.stringify(forged))
}

/** Flip one byte, counted from the end of the file, without changing its length. */
export async function flipByteFromEnd(path: string, offsetFromEnd: number): Promise<void> {
  const bytes = new Uint8Array(await readFile(path))
  const index = bytes.length - offsetFromEnd
  bytes[index] = (bytes[index] ?? 0) ^ 0xff
  await writeFile(path, bytes)
}

/** JSON string-escaped form of a path, as it appears inside a JSONL line (Windows backslashes double). */
const inJson = (path: string): string => JSON.stringify(path).slice(1, -1)

/** Swap one device's project root for another's inside raw JSONL lines. */
export const mapLines = (lines: readonly string[], from: string, to: string): string[] =>
  lines.map((line) => line.split(inJson(from)).join(inJson(to)))

export function valueOf<T>(result: Result<T, { readonly code: string }>): T {
  if (!result.ok) throw new Error(result.error.code)
  return result.value
}

export function failureCode(result: Result<unknown, { readonly code: string }>): string {
  if (result.ok) throw new Error('expected the operation to fail')
  return result.error.code
}
