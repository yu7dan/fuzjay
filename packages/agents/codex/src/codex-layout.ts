import { posix, win32 } from 'node:path'
import type { OsKind } from '@fuzjay/protocol'

/**
 * Where Codex keeps things (verified against Codex CLI 0.172):
 *
 *   <dataDir>/sessions/YYYY/MM/DD/rollout-YYYY-MM-DDTHH-MM-SS-<uuid>.jsonl
 *
 * `dataDir` is `$CODEX_HOME` when set, otherwise `~/.codex`. The SQLite files next to it are
 * derived indexes rebuilt from the rollouts, so they are never read or written here.
 */
export const pathApi = (os: OsKind): typeof posix => (os === 'win32' ? win32 : posix)

export const sessionsDir = (os: OsKind, dataDir: string): string => pathApi(os).join(dataDir, 'sessions')

const two = (value: number): string => String(value).padStart(2, '0')

/** Dated rollout path from the creation time, in UTC so the same session lands in the same place. */
export function sessionFilePath(
  os: OsKind,
  dataDir: string,
  nativeId: string,
  createdAtMs: number,
): string {
  const at = new Date(createdAtMs)
  const year = String(at.getUTCFullYear()).padStart(4, '0')
  const month = two(at.getUTCMonth() + 1)
  const day = two(at.getUTCDate())
  const time = `${year}-${month}-${day}T${two(at.getUTCHours())}-${two(at.getUTCMinutes())}-${two(at.getUTCSeconds())}`
  return pathApi(os).join(sessionsDir(os, dataDir), year, month, day, `rollout-${time}-${nativeId}.jsonl`)
}

/**
 * JSON fields that hold file-system paths. `turn_context` records carry the working directory in
 * `payload.cwd` as well, so the same selector covers them along with `session_meta`.
 */
export const PATH_FIELDS: readonly string[] = ['payload.cwd', 'payload.runtime_workspace_roots[]']
