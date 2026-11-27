import type { ActivityEntry } from './activity.js'

/** What an agent session should be told, and how far that brings its delivery cursor. */
export interface Digest {
  readonly text: string | null
  readonly latestHlc: string | null
}

export interface DigestInput {
  readonly entries: readonly ActivityEntry[]
  /** The session being told; its own activity is already in its transcript. */
  readonly session: string
  /** Deliver only entries after this point (encoded HLC); `null` = from the beginning. */
  readonly since: string | null
  readonly deviceName: (device: string) => string
  /** Prefix for a session start: the session itself has history written on other devices. */
  readonly continuedFrom?: readonly string[]
  readonly maxChars?: number
}

const LABEL: Readonly<Record<ActivityEntry['item']['kind'], string>> = {
  prompt: 'asked',
  reply: 'answered',
  edit: 'edited',
  read: 'read',
  command: 'ran',
}

/** A compact, newest-first summary, grouped by device and session, within a character budget. */
export function buildDigest(input: DigestInput): Digest {
  const fresh = input.entries.filter((e) => e.session !== input.session && (input.since === null || e.hlc > input.since))
  const groups = groupBySession([...fresh].reverse()).map(
    (g) => `• ${input.deviceName(g.device)} · ${g.agent} (${g.session.split(':')[1]?.slice(0, 8) ?? ''}): ${g.summary}`,
  )
  const lines = [...headline(input.continuedFrom ?? [], groups.length > 0), ...fit(groups, input.maxChars ?? 1500)]
  return { text: lines.length === 0 ? null : lines.join('\n'), latestHlc: fresh.at(-1)?.hlc ?? null }
}

function headline(continuedFrom: readonly string[], hasActivity: boolean): string[] {
  const lines: string[] = []
  if (continuedFrom.length > 0) {
    lines.push(`[Fuzjay] This session also ran on ${continuedFrom.join(', ')}. File paths in it are mapped to this device.`)
  }
  if (hasActivity) lines.push('[Fuzjay] Meanwhile in this project:')
  return lines
}

/** Keep whole lines while they fit; say how many were left out. */
function fit(lines: readonly string[], budget: number): string[] {
  const kept: string[] = []
  let used = 0
  for (const line of lines) {
    if (used + line.length + 1 > budget) break
    kept.push(line)
    used += line.length + 1
  }
  const omitted = lines.length - kept.length
  return omitted > 0 ? [...kept, `(${String(omitted)} more — ask the fuzjay_activity tool for details)`] : kept
}

interface Group {
  readonly device: string
  readonly agent: string
  readonly session: string
  readonly summary: string
}

/** Up to three newest items per session, newest group first. */
function groupBySession(newestFirst: readonly ActivityEntry[]): Group[] {
  const order: string[] = []
  const items = new Map<string, ActivityEntry[]>()
  for (const e of newestFirst) {
    const key = `${e.device}|${e.session}`
    if (!items.has(key)) order.push(key)
    items.set(key, [...(items.get(key) ?? []), e])
  }
  return order.flatMap((key) => {
    const list = items.get(key) ?? []
    const first = list[0]
    if (first === undefined) return []
    const summary = list.slice(0, 3).map((e) => `${LABEL[e.item.kind]} ${quoteIfText(e)}`).join('; ')
    return [{ device: first.device, agent: first.agent, session: first.session, summary: list.length > 3 ? `${summary}; …` : summary }]
  })
}

const quoteIfText = (e: ActivityEntry): string =>
  e.item.kind === 'prompt' || e.item.kind === 'reply' ? `“${e.item.text}”` : e.item.text
