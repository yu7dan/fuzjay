import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { err, ok, type Result } from '@fuzjay/std'
import type { ApiError, ApiParams, AwarenessStatus } from '@fuzjay/api'
import type { HookLauncher } from '@fuzjay/contracts'
import { notReady, type DaemonContext } from './daemon-context.js'

/** The hook shim bundle sits next to the daemon bundle in the repository layout; overridable for packaging. */
const launcher = (ctx: DaemonContext): HookLauncher => ({
  program: process.execPath,
  args: [
    ctx.env.FUZJAY_HOOK_BIN ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'hook-shim', 'dist', 'fuzjay-hook.mjs'),
    // Agents run hooks with their own environment: tell the shim which daemon to ask.
    '--home',
    ctx.dataDir,
  ],
})

export async function awarenessStatus(ctx: DaemonContext): Promise<Result<AwarenessStatus, ApiError>> {
  if (ctx.ports === null) return err(notReady())
  const { fs, platform, env } = ctx.ports
  const agents: AwarenessStatus['agents'][number][] = []
  for (const adapter of ctx.ports.adapters) {
    const install = await adapter.detect({ fs, platform, env })
    if (install === null) continue
    const enabled = adapter.awareness === undefined ? false : await adapter.awareness.isEnabled({ fs, platform, env }, install)
    agents.push({ agent: adapter.kind, name: adapter.displayName, supported: adapter.awareness !== undefined, enabled })
  }
  return ok({ agents })
}

export async function setAwareness(ctx: DaemonContext, p: ApiParams<'awareness.set'>): Promise<Result<AwarenessStatus, ApiError>> {
  if (ctx.ports === null) return err(notReady())
  const { fs, platform, env } = ctx.ports
  for (const adapter of ctx.ports.adapters) {
    const install = await adapter.detect({ fs, platform, env })
    if (install === null || adapter.awareness === undefined) continue
    if (p.enabled) await adapter.awareness.enable({ fs, platform, env }, install, launcher(ctx))
    else await adapter.awareness.disable({ fs, platform, env }, install)
  }
  return awarenessStatus(ctx)
}
