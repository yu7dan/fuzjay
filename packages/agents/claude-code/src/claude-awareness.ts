import { utf8Decode, utf8Encode } from '@fuzjay/protocol'
import type { AgentContext, AgentInstall, AwarenessIntegration, HookLauncher } from '@fuzjay/contracts'
import { pathApi } from './claude-layout.js'

/** Fuzjay's hook entries are the ones that run the hook shim. */
const MARK = 'fuzjay-hook'
const EVENTS = ['SessionStart', 'UserPromptSubmit'] as const

interface HookCommand {
  readonly type: string
  readonly command?: string
}
interface HookGroup {
  readonly hooks?: readonly HookCommand[]
}
type Settings = Record<string, unknown> & { hooks?: Record<string, HookGroup[] | undefined> }

const settingsPath = (install: AgentInstall): string => pathApi(install.os).join(install.dataDir, 'settings.json')
const isOurs = (group: HookGroup): boolean => group.hooks?.some((h) => h.command?.includes(MARK) === true) === true
const quote = (s: string): string => (/[\s"]/.test(s) ? JSON.stringify(s) : s)

async function readSettings(ctx: AgentContext, install: AgentInstall): Promise<Settings> {
  const bytes = await ctx.fs.readFile(settingsPath(install))
  return bytes === null ? {} : (JSON.parse(utf8Decode(bytes)) as Settings)
}

async function writeSettings(ctx: AgentContext, install: AgentInstall, settings: Settings): Promise<void> {
  await ctx.fs.writeFileAtomic(settingsPath(install), utf8Encode(`${JSON.stringify(settings, null, 2)}\n`))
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

export const claudeAwareness: AwarenessIntegration = {
  enable: async (ctx, install, launcher: HookLauncher) => {
    const settings = await readSettings(ctx, install)
    const hooks = withoutOurs(settings.hooks)
    const command = [launcher.program, ...launcher.args, '--agent', 'claude-code'].map(quote).join(' ')
    for (const event of EVENTS) hooks[event] = [...(hooks[event] ?? []), { hooks: [{ type: 'command', command }] }]
    await writeSettings(ctx, install, { ...settings, hooks })
  },
  disable: async (ctx, install) => {
    const settings = await readSettings(ctx, install)
    const hooks = withoutOurs(settings.hooks)
    const rest: Settings = { ...settings }
    delete rest.hooks
    await writeSettings(ctx, install, Object.keys(hooks).length > 0 ? { ...rest, hooks } : rest)
  },
  isEnabled: async (ctx, install) => {
    const settings = await readSettings(ctx, install)
    return EVENTS.every((event) => (settings.hooks?.[event] ?? []).some(isOurs))
  },
}
