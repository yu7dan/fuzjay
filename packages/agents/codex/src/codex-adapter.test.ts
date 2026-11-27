import {
  appendFile as appendBytes,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { AgentContext, AgentInstall, FileStat, FileSystem } from '@fuzjay/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { codexAdapter } from './index.js'

const SESSION = '0f1e2d3c-4b5a-4968-8778-695a4b3c2d1e'
const OTHER_SESSION = '11111111-2222-4333-8444-555555555555'

/** The real host OS (what `createNodePlatform().os` reports): these tests touch real temp dirs. */
const HOST_OS: AgentInstall['os'] =
  process.platform === 'win32' ? 'win32' : process.platform === 'darwin' ? 'darwin' : 'linux'

let base: string

async function readOrNull(path: string): Promise<Uint8Array | null> {
  try {
    return new Uint8Array(await readFile(path))
  } catch {
    return null
  }
}

async function statOrNull(path: string): Promise<FileStat | null> {
  try {
    const info = await stat(path)
    return {
      kind: info.isDirectory() ? 'directory' : 'file',
      size: info.size,
      mtimeMs: info.mtimeMs,
      fileId: `${String(info.dev)}:${String(info.ino)}`,
    }
  } catch {
    return null
  }
}

/** The port implementation the adapter sees, backed by a real temporary directory. */
function createDiskFileSystem(): FileSystem {
  return {
    readFile: readOrNull,
    readFrom: async (path, offset, length) =>
      (await readOrNull(path))?.subarray(
        offset,
        length === undefined ? undefined : offset + length,
      ) ?? null,
    stat: statOrNull,
    list: async (dir) => {
      try {
        return await readdir(dir)
      } catch {
        return []
      }
    },
    writeFileAtomic: async (path, data) => {
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, data)
    },
    appendFile: async (path, data) => {
      await mkdir(dirname(path), { recursive: true })
      await appendBytes(path, data)
    },
    mkdirp: async (dir) => {
      await mkdir(dir, { recursive: true })
    },
    remove: async (path) => {
      await rm(path, { recursive: true, force: true })
    },
  }
}

function contextFor(root: string, env: Readonly<Record<string, string | undefined>>): AgentContext {
  return {
    fs: createDiskFileSystem(),
    platform: {
      os: HOST_OS,
      homeDir: join(root, 'home'),
      tempDir: join(root, 'tmp'),
      realpath,
    },
    env,
  }
}

async function detected(ctx: AgentContext): Promise<AgentInstall> {
  const install = await codexAdapter.detect(ctx)
  if (install === null) throw new Error('expected Codex to be detected')
  return install
}

beforeAll(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'fuzjay-codex-adapter-')))
})

afterAll(async () => {
  await rm(base, { recursive: true, force: true })
})

describe('Codex detection', () => {
  it('uses ~/.codex and an empty launch environment when CODEX_HOME is unset', async () => {
    const root = join(base, 'default')
    const dataDir = join(root, 'home', '.codex')
    await mkdir(dataDir, { recursive: true })
    const install = await detected(contextFor(root, {}))
    expect(install).toEqual({ os: HOST_OS, version: null, dataDir, launchEnv: {} })
  })

  it('uses CODEX_HOME and passes it to the launched process when set', async () => {
    const root = join(base, 'custom')
    const dataDir = join(root, 'codex-home')
    await mkdir(dataDir, { recursive: true })
    const install = await detected(contextFor(root, { CODEX_HOME: dataDir }))
    expect(install).toEqual({
      os: HOST_OS,
      version: null,
      dataDir,
      launchEnv: { CODEX_HOME: dataDir },
    })
  })

  it('reports no install when the data directory does not exist', async () => {
    expect(await codexAdapter.detect(contextFor(join(base, 'missing'), {}))).toBeNull()
  })
})

describe('Codex session discovery', () => {
  it('walks the dated rollout tree and reads id and cwd from the first line', async () => {
    const root = join(base, 'sessions')
    const dataDir = join(root, 'codex')
    const dayDir = join(dataDir, 'sessions', '2026', '11', '28')
    await mkdir(dayDir, { recursive: true })
    const file = join(dayDir, `rollout-2026-11-28T09-08-07-${OTHER_SESSION}.jsonl`)
    const lines = [
      JSON.stringify({
        timestamp: '2026-11-28T09:08:07.000Z',
        type: 'session_meta',
        payload: { id: SESSION, cwd: '/work/demo', runtime_workspace_roots: ['/work/demo'] },
      }),
      JSON.stringify({
        timestamp: '2026-11-28T09:08:08.000Z',
        type: 'turn_context',
        payload: { cwd: '/work/demo' },
      }),
    ]
    await writeFile(file, lines.join('\n') + '\n')
    await writeFile(
      join(dayDir, 'rollout-broken.jsonl'),
      JSON.stringify({ type: 'turn_context', payload: {} }) + '\n',
    )
    await writeFile(join(dayDir, 'notes.jsonl'), '{}\n')
    await mkdir(join(dataDir, 'sessions', '2026', '11', 'notes'), { recursive: true })
    await writeFile(join(dataDir, 'sessions', '2026', '11', 'notes', 'rollout-x.jsonl'), '{}\n')

    const ctx = contextFor(root, { CODEX_HOME: dataDir })
    const install = await detected(ctx)
    const sessions = await codexAdapter.listSessions(ctx, install)
    expect(sessions).toHaveLength(1)
    expect(sessions[0]?.ref).toEqual({ agent: codexAdapter.kind, nativeId: SESSION })
    expect(sessions[0]?.cwd).toBe('/work/demo')
    expect(sessions[0]?.file).toBe(file)
    expect(sessions[0]?.updatedAtMs).toBeGreaterThan(0)
  })

  it('builds the dated rollout path on both path styles', () => {
    const posixInstall: AgentInstall = {
      os: 'linux',
      version: null,
      dataDir: '/home/alice/.codex',
      launchEnv: {},
    }
    const createdAtMs = Date.UTC(2026, 10, 28, 9, 8, 7)
    expect(
      codexAdapter.sessionFile(
        posixInstall,
        { agent: codexAdapter.kind, nativeId: SESSION },
        '/work/demo',
        createdAtMs,
      ),
    ).toBe(`/home/alice/.codex/sessions/2026/11/28/rollout-2026-11-28T09-08-07-${SESSION}.jsonl`)
    const win32Install: AgentInstall = {
      os: 'win32',
      version: null,
      dataDir: 'C:\\Users\\alice\\.codex',
      launchEnv: {},
    }
    expect(
      codexAdapter.sessionFile(
        win32Install,
        { agent: codexAdapter.kind, nativeId: SESSION },
        'C:\\work\\demo',
        createdAtMs,
      ),
    ).toBe(
      `C:\\Users\\alice\\.codex\\sessions\\2026\\11\\28\\rollout-2026-11-28T09-08-07-${SESSION}.jsonl`,
    )
  })
})

describe('Codex temporary artifacts', () => {
  it('has nothing outside its own data directory to wipe', async () => {
    const ctx = contextFor(join(base, 'temp-artifacts'), {})
    const found = await codexAdapter.tempArtifacts(
      ctx,
      { agent: codexAdapter.kind, nativeId: SESSION },
      '/work/demo',
    )
    expect(found).toEqual([])
  })
})
