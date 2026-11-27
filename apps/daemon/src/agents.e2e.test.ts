import { spawn, spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { initCrypto, minimalKdf } from '@fuzjay/crypto'
import {
  addProject,
  createAccount,
  joinAccount,
  mountProject,
  syncProject,
  type EnginePorts,
  type MountedProject,
  type SyncReport,
  type UnlockedDevice,
} from '@fuzjay/engine'
import { createConsoleLogger } from '@fuzjay/platform-node'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startMockAnthropic, type MockAnthropicServer } from './e2e-support/mock-anthropic.js'
import { createNodePorts } from './wiring/index.js'

const PASSWORD = 'correct horse battery staple'
const PROMPT = 'Remember the secret: whale-9031'
const CJK_FOLDER = String.fromCodePoint(0x6f14, 0x793a, 0x9879, 0x76ee)
const RUN_TIMEOUT_MS = 120_000

interface Device {
  readonly ports: EnginePorts
  readonly unlocked: UnlockedDevice
  readonly mount: MountedProject
  readonly root: string
  readonly claudeDir: string
}

interface ClaudeRun {
  readonly code: number | null
  readonly stdout: string
  readonly stderr: string
}

let base = ''
let mock: MockAnthropicServer | undefined
let a: Device
let b: Device
let firstRun: ClaudeRun
let sessionId: string
let fromA: SyncReport
let fromB: SyncReport

const hasClaude = (): boolean => spawnSync('claude', ['--version'], { stdio: 'ignore' }).status === 0

function mockServer(): MockAnthropicServer {
  if (mock === undefined) throw new Error('the mock Anthropic server is not running')
  return mock
}

/** Real temporary directories: device-local engine state and a cloud-drive folder. */
async function makeDir(...parts: string[]): Promise<string> {
  const dir = join(base, ...parts)
  await mkdir(dir, { recursive: true })
  return realpath(dir)
}

const isolatedCodexHome = (name: string): string => join(base, name, 'codex-home')

function portsFor(name: string, storageRoot: string, claudeDir: string): EnginePorts {
  return createNodePorts({
    dataDir: join(base, name, 'fuzjay'),
    storageRoot,
    env: { CLAUDE_CONFIG_DIR: claudeDir, CODEX_HOME: isolatedCodexHome(name) },
    logger: createConsoleLogger({ level: 'error' }),
  })
}

function claudeEnv(claudeDir: string, baseUrl: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    CLAUDE_CONFIG_DIR: claudeDir,
    ANTHROPIC_BASE_URL: baseUrl,
    ANTHROPIC_API_KEY: 'mock-key',
    DISABLE_AUTOUPDATER: '1',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  }
}

/** Spawn asynchronously: a synchronous spawn would block the mock server in this process. */
function runClaude(args: readonly string[], cwd: string, env: NodeJS.ProcessEnv): Promise<ClaudeRun> {
  return new Promise((resolve, reject) => {
    const child = spawn('claude', args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk
    })
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk
    })
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
    }, RUN_TIMEOUT_MS)
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code, stdout, stderr })
    })
  })
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function sessionIdOfLine(line: string): string | null {
  try {
    const parsed: unknown = JSON.parse(line)
    return isRecord(parsed) && typeof parsed.session_id === 'string' ? parsed.session_id : null
  } catch {
    return null
  }
}

function parseSessionId(run: ClaudeRun): string {
  for (const line of run.stdout.split('\n').reverse()) {
    const id = sessionIdOfLine(line)
    if (id !== null) return id
  }
  throw new Error(`claude produced no JSON result (exit ${String(run.code)}):\n${run.stderr || run.stdout}`)
}

describe.skipIf(!hasClaude())('a real Claude Code session moves between devices', () => {
  beforeAll(async () => {
    await initCrypto()
    mock = await startMockAnthropic()
    base = await realpath(await mkdtemp(join(tmpdir(), 'fuzjay-agents-e2e-')))
    const storage = await makeDir('cloud-drive', 'Fuzjay')

    const aRoot = await makeDir('A', 'work', 'demo')
    const aClaude = await makeDir('A', 'claude')
    const aPorts = portsFor('A', storage, aClaude)
    const created = await createAccount(aPorts, { password: PASSWORD, deviceName: 'Mac mini', kdf: minimalKdf() })
    if (!created.ok) throw new Error(created.error.code)
    const added = await addProject(aPorts, created.value.unlocked, { root: aRoot, name: 'demo', gitRemote: null })
    if (!added.ok) throw new Error(added.error.code)
    a = { ports: aPorts, unlocked: created.value.unlocked, mount: added.value, root: aRoot, claudeDir: aClaude }

    firstRun = await runClaude(
      ['-p', PROMPT, '--model', 'mock-model', '--output-format', 'json'],
      a.root,
      claudeEnv(a.claudeDir, mockServer().url),
    )
    if (firstRun.code !== 0) throw new Error(`claude failed:\n${firstRun.stderr || firstRun.stdout}`)
    sessionId = parseSessionId(firstRun)

    const syncedA = await syncProject(a.ports, a.unlocked, a.mount)
    if (!syncedA.ok) throw new Error(syncedA.error.code)
    fromA = syncedA.value

    const bRoot = await makeDir('B', 'projects', CJK_FOLDER)
    const bClaude = await makeDir('B', 'claude')
    const bPorts = portsFor('B', storage, bClaude)
    const joined = await joinAccount(bPorts, { secret: { password: PASSWORD }, deviceName: 'ThinkPad' })
    if (!joined.ok) throw new Error(joined.error.code)
    const mounted = await mountProject(bPorts, joined.value, { id: a.mount.id, name: 'demo', root: bRoot })
    if (!mounted.ok) throw new Error(mounted.error.code)
    b = { ports: bPorts, unlocked: joined.value, mount: mounted.value, root: bRoot, claudeDir: bClaude }

    const syncedB = await syncProject(b.ports, b.unlocked, b.mount)
    if (!syncedB.ok) throw new Error(syncedB.error.code)
    fromB = syncedB.value
  }, 180_000)

  afterAll(async () => {
    await mock?.close()
    if (base !== '') await rm(base, { recursive: true, force: true })
  })

  it('records a session on device A and publishes it', () => {
    expect(sessionId).toMatch(/^[0-9a-f-]{36}$/)
    expect(fromA.captured).toBeGreaterThan(0)
    expect(fromA.published).toBeGreaterThan(0)
  })

  it('restores the session on device B under a CJK-named project folder', () => {
    expect(fromB.pulled.rejected).toEqual([])
    expect(fromB.restored.created).toBe(1)
    expect(b.root.endsWith(CJK_FOLDER)).toBe(true)
  })

  it('resumes on B with the prior conversation and keeps the native session id', async () => {
    const before = mockServer().requests.length
    const resumed = await runClaude(
      ['--resume', sessionId, '-p', 'What was the secret?', '--model', 'mock-model', '--output-format', 'json'],
      b.root,
      claudeEnv(b.claudeDir, mockServer().url),
    )
    expect(resumed.code).toBe(0)
    const resumedWith = mockServer().requests.slice(before)
    expect(resumedWith.length).toBeGreaterThan(0)
    expect(JSON.stringify(resumedWith)).toContain('whale-9031')
    expect(parseSessionId(resumed)).toBe(sessionId)
  }, 150_000)
})


