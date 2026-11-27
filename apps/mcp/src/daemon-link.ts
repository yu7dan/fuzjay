import { readFile } from 'node:fs/promises'
import { homedir, platform } from 'node:os'
import { join } from 'node:path'
import {
  connectClient,
  socketPath,
  tokenFileName,
  type ApiClient,
  type ApiError,
} from '@fuzjay/api'
import { err, type Result } from '@fuzjay/std'

/** `--home <dir>` wins over `$FUZJAY_HOME`, which wins over `~/.fuzjay` (same as the daemon). */
export function dataDirFrom(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
): string {
  const at = argv.indexOf('--home')
  const home = at < 0 ? undefined : argv[at + 1]
  return home ?? env.FUZJAY_HOME ?? join(homedir(), '.fuzjay')
}

/** Connect to a running daemon exactly like the hook shim: token file plus its socket. */
export async function connectDaemon(dataDir: string): Promise<Result<ApiClient, ApiError>> {
  try {
    const token = (await readFile(join(dataDir, tokenFileName), 'utf8')).trim()
    return await connectClient(socketPath(dataDir, platform()), token)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return err({ code: 'FJ-API-001', message: `daemon not reachable: ${detail}` })
  }
}
