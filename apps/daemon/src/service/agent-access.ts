import { get as httpGet } from 'node:http'
import { get as httpsGet } from 'node:https'
import type { IncomingMessage } from 'node:http'
import { err, ok, type Result } from '@fuzjay/std'
import type { AgentAccessInfo, ApiError, ApiResult } from '@fuzjay/api'
import type { AgentContext, ModelAccess } from '@fuzjay/contracts'
import { notReady, type DaemonContext } from './daemon-context.js'

/** Any HTTP response counts as reachable; the gateway does not need to answer correctly. */
const PROBE_TIMEOUT_MS = 1500

function probeOnce(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false
    const finish = (reachable: boolean): void => {
      if (settled) return
      settled = true
      resolve(reachable)
    }
    let target: URL
    try {
      target = new URL(url)
    } catch {
      finish(false)
      return
    }
    if (target.protocol !== 'http:' && target.protocol !== 'https:') {
      finish(false)
      return
    }
    const onResponse = (response: IncomingMessage): void => {
      response.resume()
      finish(true)
    }
    try {
      const request = target.protocol === 'https:' ? httpsGet(target, onResponse) : httpGet(target, onResponse)
      request.setTimeout(PROBE_TIMEOUT_MS, () => {
        request.destroy()
        finish(false)
      })
      request.on('error', () => {
        finish(false)
      })
    } catch {
      finish(false)
    }
  })
}

const fallbackAccess: ModelAccess = {
  kind: 'none',
  ready: false,
  detail: 'This agent does not report model access.',
  fix: 'Log in to the agent or set an API key.',
}

/** Probe installed adapters for model access. Read-only: no login state is touched. */
export async function agentAccessHandler(
  ctx: DaemonContext,
): Promise<Result<ApiResult<'agents.access'>, ApiError>> {
  if (ctx.ports === null) return err(notReady())
  const { fs, platform, env } = ctx.ports
  const context: AgentContext = { fs, platform, env, probe: probeOnce }
  const agents: AgentAccessInfo[] = []
  for (const adapter of ctx.ports.adapters) {
    const install = await adapter.detect(context)
    if (install === null) continue
    const access = adapter.modelAccess === undefined ? fallbackAccess : await adapter.modelAccess(context, install)
    agents.push({ agent: adapter.kind, name: adapter.displayName, access })
  }
  return ok(agents)
}
