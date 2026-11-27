import { utf8Decode, utf8Encode } from '@fuzjay/protocol'
import type {
  AgentContext,
  AgentInstall,
  AwarenessIntegration,
  HookLauncher,
} from '@fuzjay/contracts'
import { pathApi } from './codex-layout.js'

/** Fuzjay's MCP server lives in this table; everything else in the file is the user's. */
const TABLE = '[mcp_servers.fuzjay]'
const HEADER = /^\s*\[/m

const configPath = (install: AgentInstall): string =>
  pathApi(install.os).join(install.dataDir, 'config.toml')

async function readConfig(ctx: AgentContext, install: AgentInstall): Promise<string | null> {
  const bytes = await ctx.fs.readFile(configPath(install))
  return bytes === null ? null : utf8Decode(bytes)
}

const tomlString = (value: string): string => JSON.stringify(value)

const tableFor = (launcher: HookLauncher): string =>
  [
    TABLE,
    `command = ${tomlString(launcher.program)}`,
    `args = [${launcher.args.map(tomlString).join(', ')}]`,
    '',
  ].join('\n')

/** Drop exactly our table: from its header up to the next table header, leaving other bytes alone. */
export function withoutTable(text: string): string {
  const lines = text.split('\n')
  const start = lines.findIndex((line) => line.trim() === TABLE)
  if (start < 0) return text
  let end = start + 1
  while (end < lines.length && !HEADER.test(lines[end] ?? '')) end++
  return [...lines.slice(0, start), ...lines.slice(end)].join('\n')
}

/** Append our table to a config, replacing an existing one first. */
export function withTable(text: string, launcher: HookLauncher): string {
  const body = text.replace(/\n+$/, '')
  const table = tableFor(launcher)
  return body === '' ? table : `${body}\n\n${table}`
}

/** Codex has no hooks: awareness is one MCP server table in `config.toml`. */
export const codexAwareness: AwarenessIntegration = {
  enable: async (ctx, install, launchers) => {
    const text = (await readConfig(ctx, install)) ?? ''
    await ctx.fs.writeFileAtomic(
      configPath(install),
      utf8Encode(withTable(withoutTable(text), launchers.mcp)),
    )
  },
  disable: async (ctx, install) => {
    const text = await readConfig(ctx, install)
    if (text === null) return
    await ctx.fs.writeFileAtomic(configPath(install), utf8Encode(withoutTable(text)))
  },
  isEnabled: async (ctx, install) => {
    const text = await readConfig(ctx, install)
    return text?.split('\n').some((line) => line.trim() === TABLE) ?? false
  },
}
