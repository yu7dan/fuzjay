import { parseAgentKind, utf8Decode, type AgentKind } from '@fuzjay/protocol'
import { assert } from '@fuzjay/std'
import type { AgentContext, AgentInstall, LocalSession } from '@fuzjay/contracts'
import { pathApi, projectsDir } from './claude-layout.js'

const kind = parseAgentKind('claude-code')
assert(kind.ok, 'adapter kind must be a valid slug')
export const CLAUDE_CODE: AgentKind = kind.value

const HEAD_BYTES = 64 * 1024
const SESSION_FILE = /^[0-9a-f-]{36}\.jsonl$/

export function detectInstall(ctx: AgentContext): Promise<AgentInstall | null> {
  const custom = ctx.env.CLAUDE_CONFIG_DIR
  const dataDir = custom ?? pathApi(ctx.platform.os).join(ctx.platform.homeDir, '.claude')
  const launchEnv: Record<string, string> = custom === undefined ? {} : { CLAUDE_CONFIG_DIR: custom }
  return ctx.fs.stat(dataDir).then((s) => (s === null ? null : { os: ctx.platform.os, version: null, dataDir, launchEnv }))
}

/** Every session file on this device, with the working directory read from its records. */
export async function listSessions(ctx: AgentContext, install: AgentInstall): Promise<readonly LocalSession[]> {
  const path = pathApi(install.os)
  const root = projectsDir(install.os, install.dataDir)
  const found: LocalSession[] = []
  for (const dir of await ctx.fs.list(root)) {
    for (const name of (await ctx.fs.list(path.join(root, dir))).filter((n) => SESSION_FILE.test(n))) {
      const session = await readSession(ctx, path.join(root, dir, name), name.slice(0, -'.jsonl'.length))
      if (session !== null) found.push(session)
    }
  }
  return found
}

async function readSession(ctx: AgentContext, file: string, nativeId: string): Promise<LocalSession | null> {
  const [head, stat] = await Promise.all([ctx.fs.readFrom(file, 0, HEAD_BYTES), ctx.fs.stat(file)])
  const cwd = head === null ? null : firstCwd(utf8Decode(head.subarray(0, head.lastIndexOf(0x0a) + 1)))
  if (cwd === null || stat === null) return null
  return { ref: { agent: CLAUDE_CODE, nativeId }, cwd, file, updatedAtMs: stat.mtimeMs }
}

/** The first record carrying `cwd`; early records (queue operations) may not have one. */
function firstCwd(text: string): string | null {
  for (const line of text.split('\n')) {
    try {
      const cwd = (JSON.parse(line) as { cwd?: unknown }).cwd
      if (typeof cwd === 'string') return cwd
    } catch {
      continue
    }
  }
  return null
}
