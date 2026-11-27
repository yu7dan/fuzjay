import { posix } from 'node:path'
import type { ApiError } from '../methods/index.js'

/**
 * Newline-delimited JSON-RPC over a Unix socket (macOS/Linux) or a named pipe (Windows).
 * One request per line, one response per line, matched by `id`.
 */
export interface WireRequest {
  readonly id: number
  readonly method: string
  readonly params: unknown
  /** Contents of the daemon's token file: only the same OS user can talk to the daemon. */
  readonly token: string
}

export type WireResponse =
  | { readonly id: number; readonly result: unknown }
  | { readonly id: number; readonly error: ApiError }

/** Where the daemon listens, given its data directory. */
export function socketPath(dataDir: string, os: string): string {
  if (os === 'win32') return `\\\\.\\pipe\\fuzjay-${dataDir.replace(/[^a-zA-Z0-9]/g, '-').slice(-60)}`
  return posix.join(dataDir, 'daemon.sock')
}

export const tokenFileName = 'daemon.token'

/** Split a byte stream into complete lines; keeps the trailing partial line for the next chunk. */
export function lineSplitter(onLine: (line: string) => void): (chunk: string) => void {
  let buffer = ''
  return (chunk) => {
    buffer += chunk
    let newline = buffer.indexOf('\n')
    while (newline >= 0) {
      const line = buffer.slice(0, newline)
      buffer = buffer.slice(newline + 1)
      if (line.trim() !== '') onLine(line)
      newline = buffer.indexOf('\n')
    }
  }
}
