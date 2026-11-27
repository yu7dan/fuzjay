import { err, ok, type Brand, type Result } from '@fuzjay/std'
import { fuzjayError, type FuzjayError } from '../errors/index.js'

/** Which agent a session belongs to, e.g. `claude-code`, `codex`. Matches the adapter's ID. */
export type AgentKind = Brand<string, 'AgentKind'>

/**
 * A session as its agent knows it. Native session IDs are UUIDs, so `(agent, nativeId)` is
 * globally unique without naming the device that created it.
 */
export interface SessionRef {
  readonly agent: AgentKind
  readonly nativeId: string
}

const AGENT_KIND = /^[a-z][a-z0-9-]{1,31}$/

export function parseAgentKind(raw: string): Result<AgentKind, FuzjayError<'FJ-PROTO-004'>> {
  return AGENT_KIND.test(raw)
    ? ok(raw as AgentKind)
    : err(fuzjayError('FJ-PROTO-004', `expected a lowercase slug, got "${raw}"`))
}

/** Stable string key for maps and logs. */
export const sessionKey = (ref: SessionRef): string => `${ref.agent}:${ref.nativeId}`
