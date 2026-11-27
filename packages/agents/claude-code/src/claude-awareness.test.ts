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
import type {
  AgentContext,
  AgentInstall,
  AwarenessLaunchers,
  FileStat,
  FileSystem,
} from '@fuzjay/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { claudeAwareness } from './claude-awareness.js'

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

function diskFileSystem(): FileSystem {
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
    fs: diskFileSystem(),
    platform: { os: HOST_OS, homeDir: join(root, 'home'), tempDir: join(root, 'tmp'), realpath },
    env,
  }
}

const launchers = (dataDir: string): AwarenessLaunchers => ({
  hook: { program: '/usr/bin/node', args: ['/opt/fuzjay/fuzjay-hook.mjs'] },
  mcp: { program: '/usr/bin/node', args: ['/opt/fuzjay/mcp.mjs', '--home', dataDir] },
})

const readJson = async (path: string): Promise<Record<string, unknown>> =>
  JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>

beforeAll(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'fuzjay-claude-awareness-')))
})

afterAll(async () => {
  await rm(base, { recursive: true, force: true })
})

describe('Claude Code awareness registration', () => {
  it('adds hooks and one MCP entry, preserving every other key, and removes only ours', async () => {
    const root = join(base, 'config-dir')
    const dataDir = join(root, 'claude')
    await mkdir(dataDir, { recursive: true })
    const ctx = contextFor(root, { CLAUDE_CONFIG_DIR: dataDir })
    const install: AgentInstall = {
      os: HOST_OS,
      version: null,
      dataDir,
      launchEnv: { CLAUDE_CONFIG_DIR: dataDir },
    }
    const configPath = join(dataDir, '.claude.json')
    const settingsPath = join(dataDir, 'settings.json')
    const otherServer = { type: 'stdio', command: 'other-server', args: ['--flag'] }
    const projects = { '/work/demo': { history: ['hello'] } }
    await writeFile(
      configPath,
      JSON.stringify({ numStartups: 7, mcpServers: { other: otherServer }, projects }, null, 2),
    )
    await writeFile(
      settingsPath,
      JSON.stringify({
        hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'user-hook' }] }] },
      }),
    )

    await claudeAwareness.enable(ctx, install, launchers(dataDir))
    await claudeAwareness.enable(ctx, install, launchers(dataDir))

    const config = await readJson(configPath)
    expect(config.mcpServers).toEqual({
      other: otherServer,
      fuzjay: {
        type: 'stdio',
        command: '/usr/bin/node',
        args: ['/opt/fuzjay/mcp.mjs', '--home', dataDir],
      },
    })
    expect(config.numStartups).toBe(7)
    expect(config.projects).toEqual(projects)
    expect(Object.keys(config).sort()).toEqual(['mcpServers', 'numStartups', 'projects'])
    expect(await claudeAwareness.isEnabled(ctx, install)).toBe(true)

    const settings = await readJson(settingsPath)
    const sessions = settings.hooks as Record<string, unknown[]>
    expect(sessions.SessionStart).toHaveLength(2)
    expect(await readFile(settingsPath, 'utf8')).toContain('user-hook')

    await claudeAwareness.disable(ctx, install)

    const afterDisable = await readJson(configPath)
    expect(afterDisable).toEqual({ numStartups: 7, mcpServers: { other: otherServer }, projects })
    const settingsAfter = await readJson(settingsPath)
    expect(settingsAfter).toEqual({
      hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'user-hook' }] }] },
    })
    expect(await claudeAwareness.isEnabled(ctx, install)).toBe(false)
  })

  it('uses ~/.claude.json when CLAUDE_CONFIG_DIR is unset', async () => {
    const root = join(base, 'default-home')
    const dataDir = join(root, 'home', '.claude')
    await mkdir(dataDir, { recursive: true })
    const ctx = contextFor(root, {})
    const install: AgentInstall = { os: HOST_OS, version: null, dataDir, launchEnv: {} }

    await claudeAwareness.enable(ctx, install, launchers(dataDir))

    const config = await readJson(join(root, 'home', '.claude.json'))
    expect(config.mcpServers).toEqual({
      fuzjay: {
        type: 'stdio',
        command: '/usr/bin/node',
        args: ['/opt/fuzjay/mcp.mjs', '--home', dataDir],
      },
    })
    expect(await readOrNull(join(dataDir, '.claude.json'))).toBeNull()
  })

  it('does not create an MCP config file when disabling without one', async () => {
    const root = join(base, 'disable-missing')
    const dataDir = join(root, 'claude')
    await mkdir(dataDir, { recursive: true })
    const ctx = contextFor(root, { CLAUDE_CONFIG_DIR: dataDir })
    const install: AgentInstall = {
      os: HOST_OS,
      version: null,
      dataDir,
      launchEnv: { CLAUDE_CONFIG_DIR: dataDir },
    }

    await claudeAwareness.disable(ctx, install)

    expect(await readOrNull(join(dataDir, '.claude.json'))).toBeNull()
  })
})
