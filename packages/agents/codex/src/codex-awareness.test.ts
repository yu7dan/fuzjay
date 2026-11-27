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
import { codexAwareness } from './codex-awareness.js'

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

function contextFor(root: string, codexHome: string): AgentContext {
  return {
    fs: diskFileSystem(),
    platform: { os: HOST_OS, homeDir: join(root, 'home'), tempDir: join(root, 'tmp'), realpath },
    env: { CODEX_HOME: codexHome },
  }
}

const launchers = (dataDir: string): AwarenessLaunchers => ({
  hook: { program: '/usr/bin/node', args: ['/opt/fuzjay/hook.mjs'] },
  mcp: { program: '/usr/bin/node', args: ['/opt/fuzjay/mcp.mjs', '--home', dataDir] },
})

const OTHERS = [
  '[features]',
  'web_search = true',
  '',
  '[mcp_servers.other]',
  'command = "other-server"',
  'args = ["--flag"]',
  '',
].join('\n')

beforeAll(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'fuzjay-codex-awareness-')))
})

afterAll(async () => {
  await rm(base, { recursive: true, force: true })
})

describe('Codex awareness registration', () => {
  it('adds one MCP table, preserves other tables, and removes only our table', async () => {
    const root = join(base, 'home')
    const dataDir = join(root, 'codex')
    await mkdir(dataDir, { recursive: true })
    const ctx = contextFor(root, dataDir)
    const install: AgentInstall = {
      os: HOST_OS,
      version: null,
      dataDir,
      launchEnv: { CODEX_HOME: dataDir },
    }
    const configPath = join(dataDir, 'config.toml')
    const original = `model = "gpt-5"\n\n${OTHERS}`
    await writeFile(configPath, original)

    await codexAwareness.enable(ctx, install, launchers(dataDir))
    await codexAwareness.enable(ctx, install, launchers(dataDir))

    const text = await readFile(configPath, 'utf8')
    expect(text.split('[mcp_servers.fuzjay]').length - 1).toBe(1)
    expect(text).toContain(OTHERS)
    expect(text).toContain('model = "gpt-5"')
    expect(text).toContain('[mcp_servers.fuzjay]\ncommand = "/usr/bin/node"')
    expect(text).toContain(`args = ["/opt/fuzjay/mcp.mjs", "--home", ${JSON.stringify(dataDir)}]`)
    expect(await codexAwareness.isEnabled(ctx, install)).toBe(true)

    await codexAwareness.disable(ctx, install)

    expect(await readFile(configPath, 'utf8')).toBe(original)
    expect(await codexAwareness.isEnabled(ctx, install)).toBe(false)
  })

  it('creates a config that contains only our table when none existed', async () => {
    const root = join(base, 'fresh')
    const dataDir = join(root, 'codex')
    await mkdir(dataDir, { recursive: true })
    const ctx = contextFor(root, dataDir)
    const install: AgentInstall = {
      os: HOST_OS,
      version: null,
      dataDir,
      launchEnv: { CODEX_HOME: dataDir },
    }

    await codexAwareness.enable(ctx, install, launchers(dataDir))

    const text = await readFile(join(dataDir, 'config.toml'), 'utf8')
    expect(text.startsWith('[mcp_servers.fuzjay]\n')).toBe(true)

    await codexAwareness.disable(ctx, install)
    expect(await readFile(join(dataDir, 'config.toml'), 'utf8')).toBe('')
  })

  it('replaces our table when it sits between other tables', async () => {
    const root = join(base, 'middle')
    const dataDir = join(root, 'codex')
    await mkdir(dataDir, { recursive: true })
    const ctx = contextFor(root, dataDir)
    const install: AgentInstall = {
      os: HOST_OS,
      version: null,
      dataDir,
      launchEnv: { CODEX_HOME: dataDir },
    }
    const configPath = join(dataDir, 'config.toml')
    const old = '[mcp_servers.fuzjay]\ncommand = "old"\nargs = []\n'
    await writeFile(configPath, `model = "gpt-5"\n\n${old}\n${OTHERS}`)

    await codexAwareness.enable(ctx, install, launchers(dataDir))

    const text = await readFile(configPath, 'utf8')
    expect(text).not.toContain('"old"')
    expect(text.split('[mcp_servers.fuzjay]').length - 1).toBe(1)
    expect(text).toContain(OTHERS)
  })
})
