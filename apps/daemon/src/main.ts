import { mkdir, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { initCrypto } from '@fuzjay/crypto'
import { createConsoleLogger, createNodePlatform } from '@fuzjay/platform-node'
import { startRpcServer, startSyncLoop } from './server/index.js'
import { loadConfig, unlockOnStart, type DaemonContext } from './service/index.js'

const SYNC_INTERVAL_MS = 15_000

/** Entry point of `fuzjay-daemon`. Data dir: `$FUZJAY_HOME`, else `~/.fuzjay`. */
export async function main(): Promise<void> {
  await initCrypto()
  const dataDir = process.env.FUZJAY_HOME ?? join(homedir(), '.fuzjay')
  await mkdir(dataDir, { recursive: true, mode: 0o700 })
  const ctx: DaemonContext = {
    dataDir,
    env: process.env,
    logger: createConsoleLogger({ level: 'info' }),
    storageRoot: null,
    agentEnv: {},
    ports: null,
    unlocked: null,
    lastSyncAtMs: null,
    peers: null,
    requestSync: () => undefined,
    approver: null,
    applicant: null,
  }
  await loadConfig(ctx)
  await unlockOnStart(ctx)
  const server = await startRpcServer(ctx, createNodePlatform().os)
  const loop = startSyncLoop(ctx, SYNC_INTERVAL_MS)
  const pidFile = join(dataDir, 'daemon.pid')
  await writeFile(pidFile, String(process.pid))
  const shutdown = (): void => {
    loop.stop()
    void (ctx.peers?.stop() ?? Promise.resolve())
    void server
      .close()
      .then(() => rm(pidFile, { force: true }))
      .then(() => process.exit(0))
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}
