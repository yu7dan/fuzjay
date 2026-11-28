import { readFile } from 'node:fs/promises'
import { homedir, platform } from 'node:os'
import { join } from 'node:path'
import { connectClient, type ApiClient } from './client.js'
import { socketPath, tokenFileName } from './wire.js'

/** Where the daemon keeps its data: `$FUZJAY_HOME`, else `~/.fuzjay`. Every front end must agree. */
export function defaultDataDir(): string {
  return process.env.FUZJAY_HOME ?? join(homedir(), '.fuzjay')
}

/** Connect to a running daemon; `null` when none is listening or its token file is missing. */
export async function tryConnectDaemon(dataDir: string): Promise<ApiClient | null> {
  let token: string
  try {
    token = (await readFile(join(dataDir, tokenFileName), 'utf8')).trim()
  } catch {
    return null
  }
  const client = await connectClient(socketPath(dataDir, platform()), token)
  return client.ok ? client.value : null
}

export interface DaemonLinkOptions {
  readonly dataDir: string
  /** Starts the daemon in the background; each front end knows where its daemon bundle lives. */
  readonly start: () => void
  /** How long to wait for a freshly started daemon (default 6 s). */
  readonly waitMs?: number
}

/** Connect to the daemon, starting it if it is not running yet. */
export async function connectDaemon(options: DaemonLinkOptions): Promise<ApiClient | null> {
  const existing = await tryConnectDaemon(options.dataDir)
  if (existing !== null) return existing
  options.start()
  const deadline = Date.now() + (options.waitMs ?? 6000)
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 150))
    const client = await tryConnectDaemon(options.dataDir)
    if (client !== null) return client
  }
  return null
}

/** Stop a running daemon via its pid file. Returns false when none was running. */
export async function stopDaemon(dataDir: string): Promise<boolean> {
  try {
    process.kill(Number(await readFile(join(dataDir, 'daemon.pid'), 'utf8')), 'SIGTERM')
    return true
  } catch {
    return false
  }
}
