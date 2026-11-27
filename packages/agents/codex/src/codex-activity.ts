import { clip } from '@fuzjay/adapter-kit'
import type { ActivityItem } from '@fuzjay/contracts'

type Json = Record<string, unknown>

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function parseRecord(record: string): Json | null {
  try {
    const parsed: unknown = JSON.parse(record)
    return isRecord(parsed) ? parsed : null
  } catch {
    return null
  }
}

/** Text that starts with `<` is an injected context block (`<environment_context>` and friends). */
function conversationalText(text: string): string | null {
  const trimmed = text.trimStart()
  return trimmed === '' || trimmed.startsWith('<') ? null : text
}

/**
 * The most telling thing a Codex rollout record says: a prompt, a reply, a command or an edit.
 * Bookkeeping records and injected context are not activity.
 */
export function describeRecord(record: string): ActivityItem | null {
  const parsed = parseRecord(record)
  const payload = isRecord(parsed?.payload) ? parsed.payload : null
  if (parsed === null || payload === null) return null
  if (parsed.type === 'response_item') return describeResponseItem(payload)
  if (parsed.type === 'event_msg' && payload.type === 'user_message')
    return promptItem(payload.message)
  return null
}

function describeResponseItem(payload: Json): ActivityItem | null {
  if (payload.type === 'message') return messageItem(payload)
  if (payload.type === 'function_call') return callItem(payload)
  return null
}

function messageItem(payload: Json): ActivityItem | null {
  const kind = payload.role === 'user' ? 'prompt' : payload.role === 'assistant' ? 'reply' : null
  if (kind === null) return null
  const text = messageText(payload.content, kind === 'prompt' ? 'input_text' : 'output_text')
  return text === null ? null : { kind, text: clip(text) }
}

function messageText(content: unknown, partType: string): string | null {
  if (!Array.isArray(content)) return null
  for (const part of content) {
    if (!isRecord(part) || part.type !== partType || typeof part.text !== 'string') continue
    const text = conversationalText(part.text)
    if (text !== null) return text
  }
  return null
}

function promptItem(message: unknown): ActivityItem | null {
  if (typeof message !== 'string') return null
  const text = conversationalText(message)
  return text === null ? null : { kind: 'prompt', text: clip(text) }
}

function callItem(payload: Json): ActivityItem | null {
  const args = parseArguments(payload.arguments)
  if (payload.name === 'shell') return commandItem(args)
  if (payload.name === 'apply_patch') return editItem(patchText(args))
  return null
}

/** `arguments` is normally a JSON string; a malformed one is kept as text so `apply_patch` still reads. */
function parseArguments(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value) as unknown
  } catch {
    return value
  }
}

function commandItem(args: unknown): ActivityItem | null {
  if (!isRecord(args)) return null
  const command = args.command
  if (typeof command === 'string') return commandText(command)
  if (!Array.isArray(command)) return null
  const parts = command.filter((part): part is string => typeof part === 'string')
  return parts.length === 0 ? null : { kind: 'command', text: clip(parts.join(' ')) }
}

function commandText(command: string): ActivityItem | null {
  return command.trim() === '' ? null : { kind: 'command', text: clip(command) }
}

/** The patch text may sit in `input`, `patch` or `text`, or be the whole arguments string. */
function patchText(args: unknown): string | null {
  if (typeof args === 'string') return args
  if (!isRecord(args)) return null
  const candidates = [args.input, args.patch, args.text]
  return candidates.find((value): value is string => typeof value === 'string') ?? null
}

const FILE_LINE = /^\*\*\* (?:Update|Add) File: (.+)$/

function editItem(patch: string | null): ActivityItem | null {
  if (patch === null) return null
  for (const line of patch.split('\n')) {
    const path = FILE_LINE.exec(line.trim())?.[1]
    if (path !== undefined) return { kind: 'edit', text: clip(path) }
  }
  return null
}
