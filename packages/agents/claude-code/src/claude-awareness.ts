import { utf8Decode, utf8Encode } from '@fuzjay/protocol'
import type {
  AgentContext,
  AgentInstall,
  AwarenessIntegration,
  HookLauncher,
} from '@fuzjay/contracts'
import { pathApi } from './claude-layout.js'

/** Fuzjay's hook entries are the ones that run the hook shim. */
const MARK = 'fuzjay-hook'
const EVENTS = ['SessionStart', 'UserPromptSubmit'] as const

interface McpServerEntry {
  readonly type: 'stdio'
  readonly command: string
  readonly args: readonly string[]
}

interface HookCommand {
  readonly type: string
  readonly command?: string
}
interface HookGroup {
  readonly hooks?: readonly HookCommand[]
}
type Settings = Record<string, unknown> & { hooks?: Record<string, HookGroup[] | undefined> }

interface McpConfig extends Record<string, unknown> {
  mcpServers?: Record<string, unknown>
}

const settingsPath = (install: AgentInstall): string =>
  pathApi(install.os).join(install.dataDir, 'settings.json')
const isOurs = (group: HookGroup): boolean =>
  group.hooks?.some((h) => h.command?.includes(MARK) === true) === true
const quote = (s: string): string => (/[\s"]/.test(s) ? JSON.stringify(s) : s)

async function readSettings(ctx: AgentContext, install: AgentInstall): Promise<Settings> {
  const bytes = await ctx.fs.readFile(settingsPath(install))
  return bytes === null ? {} : (JSON.parse(utf8Decode(bytes)) as Settings)
}

async function writeSettings(
  ctx: AgentContext,
  install: AgentInstall,
  settings: Settings,
): Promise<void> {
  await ctx.fs.writeFileAtomic(
    settingsPath(install),
    utf8Encode(`${JSON.stringify(settings, null, 2)}\n`),
  )
}

/** Remove our groups from every event; keep the user's own hooks and drop events left empty. */
function withoutOurs(hooks: Settings['hooks']): Record<string, HookGroup[]> {
  const out: Record<string, HookGroup[]> = {}
  for (const [event, groups] of Object.entries(hooks ?? {})) {
    const kept = (groups ?? []).filter((g) => !isOurs(g))
    if (kept.length > 0) out[event] = kept
  }
  return out
}

/** User-scope MCP config: `<dataDir>/.claude.json` with CLAUDE_CONFIG_DIR, else `~/.claude.json`. */
const mcpConfigPath = (ctx: AgentContext, install: AgentInstall): string =>
  ctx.env.CLAUDE_CONFIG_DIR === undefined
    ? pathApi(install.os).join(ctx.platform.homeDir, '.claude.json')
    : pathApi(install.os).join(install.dataDir, '.claude.json')

async function readMcpConfig(ctx: AgentContext, install: AgentInstall): Promise<McpConfig | null> {
  const bytes = await ctx.fs.readFile(mcpConfigPath(ctx, install))
  return bytes === null ? null : (JSON.parse(utf8Decode(bytes)) as McpConfig)
}

async function writeMcpConfig(
  ctx: AgentContext,
  install: AgentInstall,
  config: McpConfig,
): Promise<void> {
  await ctx.fs.writeFileAtomic(
    mcpConfigPath(ctx, install),
    utf8Encode(`${JSON.stringify(config, null, 2)}\n`),
  )
}

const mcpEntry = (launcher: HookLauncher): McpServerEntry => ({
  type: 'stdio',
  command: launcher.program,
  args: [...launcher.args],
})

/** Replace only the `fuzjay` key; every other server and key of the file is kept. */
function withMcpServer(config: McpConfig, launcher: HookLauncher): McpConfig {
  return { ...config, mcpServers: { ...(config.mcpServers ?? {}), fuzjay: mcpEntry(launcher) } }
}

function withoutMcpServer(config: McpConfig): McpConfig {
  if (config.mcpServers === undefined) return config
  const mcpServers = { ...config.mcpServers }
  delete mcpServers.fuzjay
  if (Object.keys(mcpServers).length > 0) return { ...config, mcpServers }
  const rest = { ...config }
  delete rest.mcpServers
  return rest
}

const hasMcpServer = (config: McpConfig | null): boolean =>
  config?.mcpServers !== undefined && 'fuzjay' in config.mcpServers

export const claudeAwareness: AwarenessIntegration = {
  enable: async (ctx, install, launchers) => {
    const settings = await readSettings(ctx, install)
    const hooks = withoutOurs(settings.hooks)
    const command = [launchers.hook.program, ...launchers.hook.args, '--agent', 'claude-code']
      .map(quote)
      .join(' ')
    for (const event of EVENTS)
      hooks[event] = [...(hooks[event] ?? []), { hooks: [{ type: 'command', command }] }]
    await writeSettings(ctx, install, { ...settings, hooks })
    const config = (await readMcpConfig(ctx, install)) ?? {}
    await writeMcpConfig(ctx, install, withMcpServer(config, launchers.mcp))
  },
  disable: async (ctx, install) => {
    const settings = await readSettings(ctx, install)
    const hooks = withoutOurs(settings.hooks)
    const rest: Settings = { ...settings }
    delete rest.hooks
    await writeSettings(ctx, install, Object.keys(hooks).length > 0 ? { ...rest, hooks } : rest)
    const config = await readMcpConfig(ctx, install)
    if (config !== null) await writeMcpConfig(ctx, install, withoutMcpServer(config))
  },
  isEnabled: async (ctx, install) => {
    const settings = await readSettings(ctx, install)
    const hooksAreOurs = EVENTS.every((event) => (settings.hooks?.[event] ?? []).some(isOurs))
    return hooksAreOurs && hasMcpServer(await readMcpConfig(ctx, install))
  },
}
