import { posix, win32 } from 'node:path'
import type { AgentContext } from '@fuzjay/contracts'
import { utf8Decode } from '@fuzjay/protocol'

/** What this device has for running a local model gateway. Read-only: nothing is started. */
export interface GatewayHints {
  /** Magpie is configured on this device; `addr` is its listen address when readable. */
  readonly magpie: { readonly present: boolean; readonly addr: string | null }
  /** CC Switch keeps a database here; its contents are never opened. */
  readonly ccSwitch: boolean
}

const pathApi = (os: AgentContext['platform']['os']): typeof posix => (os === 'win32' ? win32 : posix)

async function readMagpieAddr(ctx: AgentContext): Promise<{ present: boolean; addr: string | null }> {
  const file = pathApi(ctx.platform.os).join(ctx.platform.homeDir, '.config', 'magpie', 'gateway.json')
  const bytes = await ctx.fs.readFile(file)
  if (bytes === null) return { present: false, addr: null }
  try {
    const parsed = JSON.parse(utf8Decode(bytes)) as { addr?: unknown }
    return { present: true, addr: typeof parsed.addr === 'string' && parsed.addr !== '' ? parsed.addr : null }
  } catch {
    return { present: true, addr: null }
  }
}

/** Detect Magpie and CC Switch without opening anything that holds credentials. */
export async function detectGatewayHints(ctx: AgentContext): Promise<GatewayHints> {
  const path = pathApi(ctx.platform.os)
  const [magpie, ccSwitch] = await Promise.all([
    readMagpieAddr(ctx),
    ctx.fs.stat(path.join(ctx.platform.homeDir, '.cc-switch', 'cc-switch.db')),
  ])
  return { magpie, ccSwitch: ccSwitch !== null }
}

/** One short clause for a user-facing sentence, or `null` when neither gateway is present. */
export function describeGatewayHints(hints: GatewayHints): string | null {
  const parts: string[] = []
  if (hints.magpie.present) {
    parts.push(hints.magpie.addr === null ? 'Magpie is installed' : `Magpie is configured at ${hints.magpie.addr}`)
  }
  if (hints.ccSwitch) parts.push('CC Switch is installed')
  return parts.length === 0 ? null : parts.join(' and ')
}
