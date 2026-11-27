import { execFile } from 'node:child_process'
import type { ExecException } from 'node:child_process'

/** What a finished git process left behind. Commands never throw for a non-zero exit code. */
export interface GitCommandResult {
  readonly ok: boolean
  readonly exitCode: number | null
  readonly stdout: string
  readonly stderr: string
}

const MAX_OUTPUT_BYTES = 16 * 1024 * 1024

/**
 * Run `git` through `execFile` without a shell: arguments stay an array and no user text is
 * interpreted. `GIT_TERMINAL_PROMPT=0` keeps the process from blocking on credential prompts.
 */
export function runGit(cwd: string, args: readonly string[]): Promise<GitCommandResult> {
  return new Promise((resolve) => {
    const options = {
      cwd,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      encoding: 'utf8' as const,
      maxBuffer: MAX_OUTPUT_BYTES,
      windowsHide: true,
    }
    execFile('git', [...args], options, (error, stdout, stderr) => {
      resolve({
        ok: error === null,
        exitCode: readExitCode(error),
        stdout,
        stderr,
      })
    })
  })
}

function readExitCode(error: ExecException | null): number | null {
  if (error === null) return 0
  return typeof error.code === 'number' ? error.code : null
}
