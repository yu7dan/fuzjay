/**
 * When a JSON-lines record was written, from its top-level ISO `timestamp` (Claude Code and Codex
 * both stamp every line). `null` when the line is not JSON or carries no usable timestamp. Pure.
 */
export function jsonRecordTime(record: string): number | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(record)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null
  const stamp = (parsed as { readonly timestamp?: unknown }).timestamp
  if (typeof stamp !== 'string') return null
  const ms = Date.parse(stamp)
  return Number.isFinite(ms) ? ms : null
}
