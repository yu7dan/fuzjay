import { posix, win32 } from 'node:path'
import type { OsKind } from '@fuzjay/protocol'

/**
 * Where Claude Code keeps things (verified against real installs):
 *
 *   <dataDir>/projects/<encoded cwd>/<sessionId>.jsonl
 *   /tmp/claude-<uid>/<encoded cwd>/<sessionId>/          (temp artifacts, even when redirected)
 *
 * `dataDir` is `$CLAUDE_CONFIG_DIR` when set, otherwise `~/.claude`.
 */
export const pathApi = (os: OsKind): typeof posix => (os === 'win32' ? win32 : posix)

/**
 * Claude Code's project directory name: every non-alphanumeric character becomes `-`.
 * Lossy: CJK names of equal length collide, so a project is never identified by this name.
 */
export const encodeProjectDir = (cwd: string): string => cwd.replace(/[^a-zA-Z0-9]/g, '-')

export const projectsDir = (os: OsKind, dataDir: string): string => pathApi(os).join(dataDir, 'projects')

export function sessionFilePath(os: OsKind, dataDir: string, cwd: string, sessionId: string): string {
  return pathApi(os).join(projectsDir(os, dataDir), encodeProjectDir(cwd), `${sessionId}.jsonl`)
}

/** JSON fields that hold file-system paths. Free text inside messages is left untouched. */
export const PATH_FIELDS: readonly string[] = [
  'cwd',
  'message.content[].input.file_path',
  'message.content[].input.path',
  'message.content[].input.notebook_path',
  'toolUseResult.file.filePath',
  'toolUseResult.filePath',
]
