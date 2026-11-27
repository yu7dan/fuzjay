import { fromBase64Url, toBase64Url, utf8Decode } from '@fuzjay/protocol'
import type { FileSystem } from '@fuzjay/contracts'

/**
 * Where we stopped reading an append-only JSONL file. `guard` holds the last bytes before
 * `offset`; if they no longer match, the file was rewritten (not appended) and must be re-read
 * from the start.
 */
export interface TailCursor {
  readonly fileId: string
  readonly offset: number
  readonly guard: string
}

export type TailResult =
  | { readonly kind: 'lines'; readonly lines: readonly string[]; readonly cursor: TailCursor }
  | { readonly kind: 'rewritten' }
  | { readonly kind: 'missing' }

const GUARD_BYTES = 64
const NEWLINE = 0x0a

/** Read complete new lines after `cursor` (or from the start). A trailing partial line is left for next time. */
export async function readNewLines(
  fs: FileSystem,
  file: string,
  cursor: TailCursor | null,
): Promise<TailResult> {
  const stat = await fs.stat(file)
  if (stat === null) return { kind: 'missing' }
  const from = cursor !== null && cursor.fileId === stat.fileId ? cursor.offset : 0
  if (cursor !== null && from > 0 && !(await guardHolds(fs, file, cursor))) return { kind: 'rewritten' }
  const bytes = (await fs.readFrom(file, from)) ?? new Uint8Array()
  const end = bytes.lastIndexOf(NEWLINE) + 1
  const offset = from + end
  const text = utf8Decode(bytes.subarray(0, end))
  const lines = text.split('\n').filter((l) => l.trim() !== '')
  return { kind: 'lines', lines, cursor: { fileId: stat.fileId, offset, guard: await guardAt(fs, file, offset) } }
}

async function guardAt(fs: FileSystem, file: string, offset: number): Promise<string> {
  const start = Math.max(0, offset - GUARD_BYTES)
  const bytes = await fs.readFrom(file, start, offset - start)
  return toBase64Url(bytes ?? new Uint8Array())
}

async function guardHolds(fs: FileSystem, file: string, cursor: TailCursor): Promise<boolean> {
  const expected = fromBase64Url(cursor.guard)
  const start = Math.max(0, cursor.offset - GUARD_BYTES)
  const actual = await fs.readFrom(file, start, cursor.offset - start)
  return expected !== null && actual !== null && toBase64Url(actual) === toBase64Url(expected)
}
