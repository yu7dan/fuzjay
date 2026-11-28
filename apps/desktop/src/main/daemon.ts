import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { connectDaemon, defaultDataDir, type ApiClient } from '@fuzjay/api'

/**
 * Where the daemon bundle lives: inside the packaged app's resources, or next to this app in the
 * repository during development. `FUZJAY_DAEMON_BIN` overrides both.
 */
function daemonBin(): string {
  if (process.env.FUZJAY_DAEMON_BIN !== undefined) return process.env.FUZJAY_DAEMON_BIN
  if (app.isPackaged) return join(process.resourcesPath, 'daemon', 'fuzjay-daemon.mjs')
  return join(app.getAppPath(), '..', 'daemon', 'dist', 'fuzjay-daemon.mjs')
}

/** Run the daemon with Electron's own Node runtime, so users need no separate Node install. */
function startDaemon(): void {
  const bin = daemonBin()
  if (!existsSync(bin)) return
  const child = spawn(process.execPath, [bin], {
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  })
  child.unref()
}

/** One shared connection; reconnects (and restarts the daemon if needed) after it drops. */
export class DaemonLink {
  private client: ApiClient | null = null
  private connecting: Promise<ApiClient | null> | null = null

  async get(): Promise<ApiClient | null> {
    if (this.client !== null) return this.client
    this.connecting ??= connectDaemon({ dataDir: defaultDataDir(), start: startDaemon }).then((c) => {
      this.client = c
      this.connecting = null
      return c
    })
    return this.connecting
  }

  /** Forget a connection that failed, so the next call reconnects. */
  drop(): void {
    this.client?.close()
    this.client = null
  }
}
