import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { homedir, platform } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { connectClient, socketPath, tokenFileName, type ApiClient } from '@fuzjay/api'

/** Must match the daemon: `$FUZJAY_HOME`, else `~/.fuzjay`. */
export const dataDir = (): string => process.env.FUZJAY_HOME ?? join(homedir(), '.fuzjay')

/** The daemon bundle sits next to the CLI bundle in the repository layout; overridable for packaging. */
const daemonBin = (): string =>
  process.env.FUZJAY_DAEMON_BIN ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'daemon', 'dist', 'fuzjay-daemon.mjs')

async function tryConnect(): Promise<ApiClient | null> {
  let token: string
  try {
    token = (await readFile(join(dataDir(), tokenFileName), 'utf8')).trim()
  } catch {
    return null
  }
  const client = await connectClient(socketPath(dataDir(), platform()), token)
  return client.ok ? client.value : null
}

/** Stop a running daemon via its pid file. Returns false when none was running. */
export async function stopDaemon(): Promise<boolean> {
  try {
    process.kill(Number(await readFile(join(dataDir(), 'daemon.pid'), 'utf8')), 'SIGTERM')
    return true
  } catch {
    return false
  }
}

export function startDaemon(): void {
  const child = spawn(process.execPath, [daemonBin()], { detached: true, stdio: 'ignore', env: process.env })
  child.unref()
}

/** Connect to the daemon, starting it in the background if it is not running yet. */
export async function connectDaemon(): Promise<ApiClient | null> {
  const existing = await tryConnect()
  if (existing !== null) return existing
  startDaemon()
  for (let attempt = 0; attempt < 40; attempt++) {
    await new Promise((r) => setTimeout(r, 150))
    const client = await tryConnect()
    if (client !== null) return client
  }
  return null
}
