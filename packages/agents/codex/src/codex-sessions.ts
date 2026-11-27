import { parseAgentKind, utf8Decode, type AgentKind } from '@fuzjay/protocol'
import { assert } from '@fuzjay/std'
import type { AgentContext, AgentInstall, LocalSession } from '@fuzjay/contracts'
import { pathApi, sessionsDir } from './codex-layout.js'
import { parseSessionMeta } from './codex-records.js'

const kind = parseAgentKind('codex')
assert(kind.ok, 'adapter kind must be a valid slug')
export const CODEX: AgentKind = kind.value

const HEAD_BYTES = 64 * 1024
const ROLLOUT_FILE = /^rollout-.*\.jsonl$/

export function detectInstall(ctx: AgentContext): Promise<AgentInstall | null> {
  const custom = ctx.env.CODEX_HOME
  const dataDir = custom ?? pathApi(ctx.platform.os).join(ctx.platform.homeDir, '.codex')
  const launchEnv: Record<string, string> = custom === undefined ? {} : { CODEX_HOME: custom }
  return ctx.fs.stat(dataDir).then((s) => (s === null ? null : { os: ctx.platform.os, version: null, dataDir, launchEnv }))
}

/** Every rollout on this device, with identity and working directory from its first line. */
export async function listSessions(ctx: AgentContext, install: AgentInstall): Promise<readonly LocalSession[]> {
  const path = pathApi(install.os)
  const root = sessionsDir(install.os, install.dataDir)
  const found: LocalSession[] = []
  for (const year of await ctx.fs.list(root)) {
    for (const month of await ctx.fs.list(path.join(root, year))) {
      for (const day of await ctx.fs.list(path.join(root, year, month))) {
        found.push(...(await readDay(ctx, path, path.join(root, year, month, day))))
      }
    }
  }
  return found
}

async function readDay(
  ctx: AgentContext,
  path: ReturnType<typeof pathApi>,
  dir: string,
): Promise<readonly LocalSession[]> {
  const sessions: LocalSession[] = []
  for (const name of (await ctx.fs.list(dir)).filter((n) => ROLLOUT_FILE.test(n))) {
    const session = await readSession(ctx, path.join(dir, name))
    if (session !== null) sessions.push(session)
  }
  return sessions
}

async function readSession(ctx: AgentContext, file: string): Promise<LocalSession | null> {
  const [head, stat] = await Promise.all([ctx.fs.readFrom(file, 0, HEAD_BYTES), ctx.fs.stat(file)])
  const end = head === null ? -1 : head.indexOf(0x0a)
  if (head === null || stat === null || end < 0) return null
  const meta = parseSessionMeta(utf8Decode(head.subarray(0, end)))
  if (meta === null) return null
  return { ref: { agent: CODEX, nativeId: meta.id }, cwd: meta.cwd, file, updatedAtMs: stat.mtimeMs }
}
