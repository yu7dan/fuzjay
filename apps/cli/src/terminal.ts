import { createInterface } from 'node:readline'

const tty = process.stdout.isTTY && process.env.NO_COLOR === undefined
const paint = (code: string) => (text: string): string => (tty ? `\u001b[${code}m${text}\u001b[0m` : text)

export const style = {
  bold: paint('1'),
  dim: paint('2'),
  green: paint('32'),
  yellow: paint('33'),
  red: paint('31'),
  cyan: paint('36'),
}

export const print = (line = ''): void => {
  process.stdout.write(`${line}\n`)
}

export const fail = (message: string): never => {
  process.stderr.write(`${style.red('error')} ${message}\n`)
  process.exit(1)
}

/** Ask a question; with `hidden`, typed characters are not echoed (passwords, recovery codes). */
export function ask(question: string, hidden = false): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  if (hidden) {
    const write = (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput.bind(rl)
    ;(rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
      write(s.startsWith(question) ? question : '')
    }
  }
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close()
      if (hidden) process.stdout.write('\n')
      resolve(answer.trim())
    })
  })
}

/** Render rows as aligned columns. */
export function table(rows: readonly (readonly string[])[]): void {
  const widths = rows[0]?.map((_, i) => Math.max(...rows.map((r) => (r[i] ?? '').length))) ?? []
  for (const row of rows) print(row.map((cell, i) => cell.padEnd(widths[i] ?? 0)).join('  ').trimEnd())
}
