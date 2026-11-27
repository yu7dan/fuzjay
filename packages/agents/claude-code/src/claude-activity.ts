import { clip } from '@fuzjay/adapter-kit'
import type { ActivityItem } from '@fuzjay/contracts'

interface Part {
  readonly type?: string
  readonly text?: string
  readonly name?: string
  readonly input?: { readonly file_path?: string; readonly command?: string; readonly notebook_path?: string }
}

interface ClaudeRecord {
  readonly type?: string
  readonly isMeta?: boolean
  readonly message?: { readonly content?: string | readonly Part[] }
}

type ToolInput = NonNullable<Part['input']>

const editOf = (i: ToolInput): ActivityItem | null => {
  const file = i.file_path ?? i.notebook_path
  return file === undefined ? null : { kind: 'edit', text: clip(file) }
}

/** How each tool call reads as activity; tools not listed are not worth mentioning. */
const TOOLS: Readonly<Record<string, (input: ToolInput) => ActivityItem | null>> = {
  Edit: editOf,
  Write: editOf,
  MultiEdit: editOf,
  NotebookEdit: editOf,
  Read: (i) => (i.file_path === undefined ? null : { kind: 'read', text: clip(i.file_path) }),
  Bash: (i) => (i.command === undefined ? null : { kind: 'command', text: clip(i.command) }),
}

/** The most telling thing a record says: an edit beats a command beats a prompt beats a reply beats a read. */
const RANK: Readonly<Record<ActivityItem['kind'], number>> = { edit: 0, command: 1, prompt: 2, reply: 3, read: 4 }

/**
 * Text that is not something the user said or the assistant answered: Claude Code's own injected
 * blocks (system reminders, command output, environment) and Fuzjay's own awareness digests.
 */
const NOT_CONVERSATION = /^\s*(<[a-z-]+>|#\s*Environment\b|Caveat:|\[Fuzjay\]|\S+ hook additional context:)/i

function parse(record: string): ClaudeRecord | null {
  try {
    const parsed = JSON.parse(record) as ClaudeRecord
    const conversational = (parsed.type === 'user' || parsed.type === 'assistant') && parsed.isMeta !== true
    return conversational ? parsed : null
  } catch {
    return null
  }
}

export function describeRecord(record: string): ActivityItem | null {
  const parsed = parse(record)
  const content = parsed?.message?.content
  if (parsed === null || content === undefined) return null
  const parts: readonly Part[] = typeof content === 'string' ? [{ type: 'text', text: content }] : content
  const items = parts.flatMap((part) => describePart(part, parsed.type === 'user' ? 'prompt' : 'reply'))
  return items.sort((a, b) => RANK[a.kind] - RANK[b.kind])[0] ?? null
}

function describePart(part: Part, textKind: 'prompt' | 'reply'): ActivityItem[] {
  if (part.type === 'text') return describeText(part.text ?? '', textKind)
  const describe = part.type === 'tool_use' && part.name !== undefined ? TOOLS[part.name] : undefined
  const item = describe?.(part.input ?? {}) ?? null
  return item === null ? [] : [item]
}

function describeText(text: string, kind: 'prompt' | 'reply'): ActivityItem[] {
  return text.trim() === '' || NOT_CONVERSATION.test(text) ? [] : [{ kind, text: clip(text) }]
}
