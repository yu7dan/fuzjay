import { execFile, spawn } from 'node:child_process'
import type { ResumeInfo } from '@fuzjay/api'

/** POSIX single-quote escaping: safe for any byte sequence except NUL. */
export const shQuote = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`

/** PowerShell single-quote escaping. */
export const psQuote = (s: string): string => `'${s.replace(/'/g, "''")}'`

/** The command line a POSIX shell runs: change directory, set the agent's variables, start it. */
export function posixLine(info: ResumeInfo): string {
  const env = Object.entries(info.env).map(([k, v]) => `${k}=${shQuote(v)}`)
  return [`cd ${shQuote(info.cwd)} &&`, ...(env.length > 0 ? ['env', ...env] : []), info.program, ...info.args.map(shQuote)].join(' ')
}

/** The same for PowerShell. */
export function powershellLine(info: ResumeInfo): string {
  const env = Object.entries(info.env).map(([k, v]) => `$env:${k}=${psQuote(v)};`)
  return [`Set-Location -LiteralPath ${psQuote(info.cwd)};`, ...env, `& ${psQuote(info.program)}`, ...info.args.map(psQuote)].join(' ')
}

/** AppleScript string literal. */
const asQuote = (s: string): string => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

/** Open a new terminal window running the resumed agent. Resolves false when no terminal could be started. */
export function openInTerminal(info: ResumeInfo): Promise<boolean> {
  return new Promise((resolve) => {
    if (process.platform === 'darwin') {
      const script = `tell application "Terminal"\n  activate\n  do script ${asQuote(posixLine(info))}\nend tell`
      execFile('osascript', ['-e', script], (error) => {
        resolve(error === null)
      })
      return
    }
    const child =
      process.platform === 'win32'
        ? spawn('cmd.exe', ['/c', 'start', '""', 'powershell.exe', '-NoExit', '-Command', powershellLine(info)], { detached: true, stdio: 'ignore', windowsHide: false })
        : spawn('x-terminal-emulator', ['-e', 'sh', '-c', `${posixLine(info)}; exec "$SHELL"`], { detached: true, stdio: 'ignore' })
    child.once('error', () => {
      resolve(false)
    })
    child.once('spawn', () => {
      child.unref()
      resolve(true)
    })
  })
}
