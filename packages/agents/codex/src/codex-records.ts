import { createRecordConverter } from '@fuzjay/adapter-kit'
import { PATH_FIELDS } from './codex-layout.js'

export const { toPortable, toNative } = createRecordConverter(PATH_FIELDS)

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function parseRecord(record: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(record)
    return isRecord(parsed) ? parsed : null
  } catch {
    return null
  }
}

/** The identity and working directory Codex stamps on the first line of every rollout. */
export function parseSessionMeta(record: string): { readonly id: string; readonly cwd: string } | null {
  const parsed = parseRecord(record)
  if (parsed?.type !== 'session_meta') return null
  const payload = parsed.payload
  if (!isRecord(payload)) return null
  return typeof payload.id === 'string' && typeof payload.cwd === 'string'
    ? { id: payload.id, cwd: payload.cwd }
    : null
}

/** Make records belong to another session: only `session_meta` carries the session ID. */
export const rebaseRecords = (records: readonly string[], newNativeId: string): readonly string[] =>
  records.map((record) => rebaseRecord(record, newNativeId))

function rebaseRecord(record: string, newNativeId: string): string {
  const parsed = parseRecord(record)
  if (parsed?.type !== 'session_meta') return record
  const payload = parsed.payload
  if (!isRecord(payload) || typeof payload.id !== 'string') return record
  payload.id = newNativeId
  return JSON.stringify(parsed)
}
