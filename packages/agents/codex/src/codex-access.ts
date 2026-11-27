import type { AgentContext, AgentInstall, ModelAccess } from '@fuzjay/contracts'
import {
  describeGatewayHints,
  detectGatewayHints,
  parseLocalUrl,
  portOf,
} from '@fuzjay/adapter-kit'
import { utf8Decode } from '@fuzjay/protocol'
import { pathApi } from './codex-layout.js'

interface ProviderConfig {
  readonly name: string
  readonly baseUrl: string | null
  readonly envKey: string | null
}

interface CodexConfig {
  readonly active: string | null
  readonly providers: readonly ProviderConfig[]
}

interface MutableProvider {
  name: string
  baseUrl: string | null
  envKey: string | null
}

const PROVIDER_SECTION = /^\[model_providers?(?:\.(?:"([^"]+)"|([^\]]+)))?\]$/

const tomlValue = (raw: string): string => raw.replace(/#.*$/, '').trim().replace(/^["']|["']$/g, '')

const providerName = (line: string): string | null => {
  const section = PROVIDER_SECTION.exec(line)
  return section === null ? null : section[1] ?? section[2]?.trim() ?? ''
}

function assignment(line: string): { key: string; value: string } | null {
  const separator = line.indexOf('=')
  if (separator < 0) return null
  return { key: line.slice(0, separator).trim(), value: tomlValue(line.slice(separator + 1)) }
}

function applyProviderValue(provider: MutableProvider, pair: { key: string; value: string }): void {
  if (pair.key === 'base_url') provider.baseUrl = pair.value
  else if (pair.key === 'env_key') provider.envKey = pair.value
}

/** A line-based read of the few keys Fuzjay needs; enough for routing hints, not a TOML parser. */
function parseCodexConfig(text: string): CodexConfig {
  const providers: ProviderConfig[] = []
  let active: string | null = null
  let current: MutableProvider | null = null
  const finish = (): void => {
    if (current !== null) providers.push({ name: current.name, baseUrl: current.baseUrl, envKey: current.envKey })
    current = null
  }
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (line === '' || line.startsWith('#')) continue
    const name = providerName(line)
    if (name !== null) {
      finish()
      current = { name, baseUrl: null, envKey: null }
      continue
    }
    if (line.startsWith('[')) {
      finish()
      continue
    }
    const pair = assignment(line)
    if (pair === null) continue
    if (current === null) {
      if (pair.key === 'model_provider') active = pair.value
    } else {
      applyProviderValue(current, pair)
    }
  }
  finish()
  return { active, providers }
}

async function readConfig(ctx: AgentContext, install: AgentInstall): Promise<CodexConfig> {
  const file = pathApi(install.os).join(install.dataDir, 'config.toml')
  const bytes = await ctx.fs.readFile(file)
  return bytes === null ? { active: null, providers: [] } : parseCodexConfig(utf8Decode(bytes))
}

const activeProvider = (config: CodexConfig): ProviderConfig | null =>
  config.providers.find((p) => p.name === config.active) ??
  config.providers.find((p) => p.baseUrl !== null) ??
  config.providers[0] ??
  null

const isSet = (value: string | undefined): boolean => value !== undefined && value !== ''

async function gatewayAccess(ctx: AgentContext, url: URL): Promise<ModelAccess> {
  const hint = describeGatewayHints(await detectGatewayHints(ctx))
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
    detail: `No model access found for Codex on this device.${suffix}`,
    fix: 'Run `codex login`, or set an API key.',
  }
}

/** How this device reaches a model for Codex. Read-only: it never logs in or starts anything. */
export async function codexModelAccess(ctx: AgentContext, install: AgentInstall): Promise<ModelAccess> {
  const config = await readConfig(ctx, install)
  const provider = activeProvider(config)
  const gateway = provider?.baseUrl == null ? null : parseLocalUrl(provider.baseUrl)
  if (gateway !== null) return gatewayAccess(ctx, gateway)
  const providerKey = provider?.envKey == null ? false : isSet(ctx.env[provider.envKey])
  if (isSet(ctx.env.OPENAI_API_KEY) || providerKey) {
    return { kind: 'api-key', ready: true, detail: 'An OpenAI API key is set for Codex on this device.' }
  }
  const authFile = pathApi(install.os).join(install.dataDir, 'auth.json')
  if ((await ctx.fs.stat(authFile)) !== null) {
    return { kind: 'login', ready: true, detail: 'Codex is logged in on this device.' }
  }
  return noAccess(ctx)
}
