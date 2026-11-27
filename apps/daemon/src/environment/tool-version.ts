import { execFile } from 'node:child_process'

/** Runs `<program> --version`; resolves `null` when the program is not available. */
export type VersionCommandRunner = (program: string) => Promise<string | null>

/** Detects a tool's installed version; `null` when this device does not have it. */
export type ToolVersion = (tool: string) => Promise<string | null>

/** Executables to try per tool, in order (macOS and many Linux systems only ship `python3`). */
const COMMANDS: Readonly<Record<string, readonly string[]>> = { rust: ['rustc'], python: ['python3', 'python'] }
const DOTTED = /\d+(?:\.\d+)+/
const MAJOR = /(\d+)/

export function extractVersion(output: string): string | null {
  return DOTTED.exec(output)?.[0] ?? MAJOR.exec(output)?.[1] ?? null
}

/** The real command runner: no shell, 3 s timeout, version text from stdout or stderr. */
export function runVersionCommand(program: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(program, ['--version'], { timeout: 3000, windowsHide: true }, (error, stdout, stderr) => {
      resolve(error !== null ? null : `${stdout}\n${stderr}`)
    })
  })
}

/** Wrap a command runner so tools without a version output count as not found. */
export function createToolVersion(run: VersionCommandRunner): ToolVersion {
  return async (tool) => {
    for (const program of COMMANDS[tool] ?? [tool]) {
      const output = await run(program)
      if (output !== null) return extractVersion(output)
    }
    return null
  }
}

export const defaultToolVersion: ToolVersion = createToolVersion(runVersionCommand)
