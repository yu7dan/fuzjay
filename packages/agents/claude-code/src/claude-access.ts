import type { AgentContext, AgentInstall, ModelAccess } from '@fuzjay/contracts'
import {
  describeGatewayHints,
  detectGatewayHints,
  parseLocalUrl,
  portOf,
} from '@fuzjay/adapter-kit'
import { utf8Decode } from '@fuzjay/protocol'
import { pathApi } from './claude-layout.js'

/** What the relevant environment variables say; values themselves are never kept. */
interface AccessEnv {
  readonly baseUrl: string | undefined
  readonly hasApiKey: boolean
  readonly hasAuthToken: boolean
}

const EMPTY: AccessEnv = { baseUrl: undefined, hasApiKey: false, hasAuthToken: false }

const isSet = (value: unknown): boolean => typeof value === 'string' && value !== ''

function readAccess(record: unknown): AccessEnv {
  if (typeof record !== 'object' || record === null) return EMPTY
  const values = record as Record<string, unknown>
  return {
    baseUrl: isSet(values.ANTHROPIC_BASE_URL) ? (values.ANTHROPIC_BASE_URL as string) : undefined,
    hasApiKey: isSet(values.ANTHROPIC_API_KEY),
    hasAuthToken: isSet(values.ANTHROPIC_AUTH_TOKEN),
  }
}

const mergeAccess = (fromEnv: AccessEnv, fromFile: AccessEnv): AccessEnv => ({
  baseUrl: fromEnv.baseUrl ?? fromFile.baseUrl,
  hasApiKey: fromEnv.hasApiKey || fromFile.hasApiKey,
  hasAuthToken: fromEnv.hasAuthToken || fromFile.hasAuthToken,
})

async function readSettingsAccess(ctx: AgentContext, install: AgentInstall): Promise<AccessEnv> {
  const file = pathApi(install.os).join(install.dataDir, 'settings.json')
  const bytes = await ctx.fs.readFile(file)
  if (bytes === null) return EMPTY
  try {
    const parsed = JSON.parse(utf8Decode(bytes)) as { env?: unknown }
    return readAccess(parsed.env)
  } catch {
    return EMPTY
  }
}

/** `<dataDir>/.claude.json` when CLAUDE_CONFIG_DIR is set, otherwise `~/.claude.json`. */
async function hasOauthAccount(ctx: AgentContext, install: AgentInstall): Promise<boolean> {
  const file =
    ctx.env.CLAUDE_CONFIG_DIR === undefined
      ? pathApi(install.os).join(ctx.platform.homeDir, '.claude.json')
      : pathApi(install.os).join(install.dataDir, '.claude.json')
  const bytes = await ctx.fs.readFile(file)
  if (bytes === null) return false
  try {
    const parsed = JSON.parse(utf8Decode(bytes)) as { oauthAccount?: unknown }
    const account = parsed.oauthAccount
    return typeof account === 'object' && account !== null && Object.keys(account).length > 0
  } catch {
    return false
  }
}

async function gatewayAccess(ctx: AgentContext, url: URL): Promise<ModelAccess> {
  const hints = await detectGatewayHints(ctx)
  const hint = describeGatewayHints(hints)
  const ready = ctx.probe === undefined ? true : await ctx.probe(url.href)
  const suffix = hint === null ? '' : `; ${hint}`
  return {
    kind: 'gateway',
    ready,
    detail: `Using a local model gateway on port ${portOf(url)} of this device${suffix}.`,
    fix: 'Start your model gateway (for example magpie or CC Switch) on this device.',
  }
}

async function noAccess(ctx: AgentContext): Promise<ModelAccess> {
  const hint = describeGatewayHints(await detectGatewayHints(ctx))
  const suffix = hint === null ? '' : ` ${hint} on this device.`
  return {
    kind: 'none',
    ready: false,
    detail: `No model access found for Claude Code on this device.${suffix}`,
    fix: 'Run `claude` once and log in, or set an API key.',
  }
}

/** How this device reaches a model for Claude Code. Read-only: it never logs in or starts anything. */
export async function claudeModelAccess(ctx: AgentContext, install: AgentInstall): Promise<ModelAccess> {
  const access = mergeAccess(readAccess(ctx.env), await readSettingsAccess(ctx, install))
  const gateway = access.baseUrl === undefined ? null : parseLocalUrl(access.baseUrl)
  if (gateway !== null) return gatewayAccess(ctx, gateway)
  if (access.hasApiKey || access.hasAuthToken) {
    return { kind: 'api-key', ready: true, detail: 'An Anthropic API key or auth token is set for Claude Code on this device.' }
  }
  if (await hasOauthAccount(ctx, install)) {
    return { kind: 'login', ready: true, detail: 'Claude Code is logged in on this device.' }
  }
  return noAccess(ctx)
}
