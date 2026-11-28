import { spawn } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { connectDaemon as connect, defaultDataDir, stopDaemon as stop, type ApiClient } from '@fuzjay/api'

export const dataDir = defaultDataDir

/** The daemon bundle sits next to the CLI bundle in the repository layout; overridable for packaging. */
const daemonBin = (): string =>
  process.env.FUZJAY_DAEMON_BIN ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'daemon', 'dist', 'fuzjay-daemon.mjs')

/** Stop a running daemon via its pid file. Returns false when none was running. */
export function stopDaemon(): Promise<boolean> {
  return stop(dataDir())
}

export function startDaemon(): void {
  const child = spawn(process.execPath, [daemonBin()], { detached: true, stdio: 'ignore', env: process.env })
  child.unref()
}

/** Connect to the daemon, starting it in the background if it is not running yet. */
export function connectDaemon(): Promise<ApiClient | null> {
  return connect({ dataDir: dataDir(), start: startDaemon })
}
