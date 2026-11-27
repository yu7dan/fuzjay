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
import { dirname, join, posix, win32 } from 'node:path'
import type { AgentContext, AgentInstall, FileStat, FileSystem } from '@fuzjay/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { claudeCodeAdapter, encodeProjectDir } from './index.js'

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
  const install = await claudeCodeAdapter.detect(ctx)
  if (install === null) throw new Error('expected Claude Code to be detected')
  return install
}

beforeAll(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'fuzjay-claude-adapter-')))
})

afterAll(async () => {
  await rm(base, { recursive: true, force: true })
})

describe('Claude Code detection', () => {
  it('uses ~/.claude and an empty launch environment when CLAUDE_CONFIG_DIR is unset', async () => {
    const root = join(base, 'default')
    const dataDir = join(root, 'home', '.claude')
    await mkdir(dataDir, { recursive: true })
    const install = await detected(contextFor(root, {}))
    expect(install).toEqual({ os: HOST_OS, version: null, dataDir, launchEnv: {} })
  })

  it('uses CLAUDE_CONFIG_DIR and passes it to the launched process when set', async () => {
    const root = join(base, 'custom')
    const dataDir = join(root, 'claude-config')
    await mkdir(dataDir, { recursive: true })
    const install = await detected(contextFor(root, { CLAUDE_CONFIG_DIR: dataDir }))
    expect(install).toEqual({
      os: HOST_OS,
      version: null,
      dataDir,
      launchEnv: { CLAUDE_CONFIG_DIR: dataDir },
    })
  })

  it('reports no install when the data directory does not exist', async () => {
    expect(await claudeCodeAdapter.detect(contextFor(join(base, 'missing'), {}))).toBeNull()
  })
})

describe('Claude Code session discovery', () => {
  it('finds session files and reads their working directory, ignoring unrelated files', async () => {
    const root = join(base, 'sessions')
    const dataDir = join(root, 'claude')
    const projects = join(dataDir, 'projects')
    const project = join(projects, encodeProjectDir('/work/demo'))
    await mkdir(project, { recursive: true })
    const records = [
      JSON.stringify({ type: 'queue-operation', operation: 'enqueue' }),
      JSON.stringify({
        type: 'user',
        sessionId: SESSION,
        cwd: '/work/demo',
        message: { role: 'user', content: 'hi' },
      }),
    ]
    await writeFile(join(project, `${SESSION}.jsonl`), records.join('\n') + '\n')
    await writeFile(
      join(project, `${OTHER_SESSION}.jsonl`),
      JSON.stringify({ type: 'queue-operation' }) + '\n',
    )
    await writeFile(join(project, 'notes.txt'), 'not a session')
    await mkdir(join(projects, '-elsewhere'), { recursive: true })
    await writeFile(join(projects, '-elsewhere', 'x.jsonl'), '{}\n')

    const ctx = contextFor(root, { CLAUDE_CONFIG_DIR: dataDir })
    const install = await detected(ctx)
    const sessions = await claudeCodeAdapter.listSessions(ctx, install)
    expect(sessions).toHaveLength(1)
    expect(sessions[0]?.ref).toEqual({ agent: claudeCodeAdapter.kind, nativeId: SESSION })
    expect(sessions[0]?.cwd).toBe('/work/demo')
    expect(sessions[0]?.file).toBe(join(project, `${SESSION}.jsonl`))
    expect(sessions[0]?.updatedAtMs).toBeGreaterThan(0)
  })

  it('builds the encoded project directory and session file paths on both path styles', () => {
    const posixInstall: AgentInstall = {
      os: 'linux',
      version: null,
      dataDir: '/home/alice/.claude',
      launchEnv: {},
    }
    expect(
      claudeCodeAdapter.sessionFile(
        posixInstall,
        { agent: claudeCodeAdapter.kind, nativeId: SESSION },
        '/work/demo',
        0,
      ),
    ).toBe(posix.join('/home/alice/.claude/projects', '-work-demo', `${SESSION}.jsonl`))
    const win32Install: AgentInstall = {
      os: 'win32',
      version: null,
      dataDir: 'C:\\Users\\alice\\.claude',
      launchEnv: {},
    }
    expect(
      claudeCodeAdapter.sessionFile(
        win32Install,
        { agent: claudeCodeAdapter.kind, nativeId: SESSION },
        'C:\\Users\\alice\\proj',
        0,
      ),
    ).toBe(
      win32.join(
        'C:\\Users\\alice\\.claude',
        'projects',
        'C--Users-alice-proj',
        `${SESSION}.jsonl`,
      ),
    )
  })
})

describe('Claude Code temporary artifacts', () => {
  it('finds the existing per-session temp directory and nothing else', async () => {
    const root = join(base, 'temp-artifacts')
    const cwd = join(root, 'work', 'demo')
    const tempDir = join(root, 'tmp')
    const artifact = join(tempDir, 'claude-501', encodeProjectDir(cwd), SESSION)
    await mkdir(artifact, { recursive: true })
    await mkdir(join(tempDir, 'claude-501', encodeProjectDir('/other'), SESSION), {
      recursive: true,
    })
    await mkdir(join(tempDir, 'unrelated', encodeProjectDir(cwd), SESSION), { recursive: true })

    const ctx = contextFor(root, {})
    const found = await claudeCodeAdapter.tempArtifacts(
      ctx,
      { agent: claudeCodeAdapter.kind, nativeId: SESSION },
      cwd,
    )
    expect(found).toEqual([artifact])
  })
})
