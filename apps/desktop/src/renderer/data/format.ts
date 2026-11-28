/** "now", "4m", "3h", "Tue", "12 Oct" — compact, like the rest of the UI. */
export function ago(ms: number | null, now = Date.now()): string {
  if (ms === null) return ''
  const s = Math.max(0, Math.round((now - ms) / 1000))
  if (s < 45) return 'now'
  if (s < 3600) return `${String(Math.round(s / 60))}m`
  if (s < 86_400) return `${String(Math.round(s / 3600))}h`
  const d = new Date(ms)
  if (s < 6 * 86_400) return d.toLocaleDateString('en', { weekday: 'short' })
  return d.toLocaleDateString('en', { day: 'numeric', month: 'short' })
}

/** Bucket for list headers. */
export function dayBucket(ms: number | null, now = Date.now()): 'Today' | 'This week' | 'Earlier' {
  if (ms === null) return 'Earlier'
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  if (ms >= start.getTime()) return 'Today'
  return now - ms < 7 * 86_400_000 ? 'This week' : 'Earlier'
}

export const shortId = (id: string): string => id.slice(0, 8)

/** Agent kinds as the adapters name them. */
export const AGENT_NAMES: Readonly<Record<string, string>> = { 'claude-code': 'Claude Code', codex: 'Codex' }
export const agentName = (kind: string): string => AGENT_NAMES[kind] ?? kind
