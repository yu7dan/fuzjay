import { describe, expect, it } from 'vitest'
import { parseAgentKind, sessionKey, type AgentKind, type SessionRef } from './session-ref.js'

function agentKind(raw: string): AgentKind {
  const result = parseAgentKind(raw)
  if (!result.ok) throw new Error(`invalid test fixture agent kind: ${result.error.code}`)
  return result.value
}

function expectValid(raw: string): AgentKind {
  const result = parseAgentKind(raw)
  expect(result.ok).toBe(true)
  if (!result.ok) throw new Error(`expected "${raw}" to be valid, got ${result.error.code}`)
  expect(result.value).toBe(raw)
  return result.value
}

function expectInvalid(raw: string): void {
  const result = parseAgentKind(raw)
  expect(result.ok).toBe(false)
  if (result.ok) throw new Error(`expected "${raw}" to be invalid, but parsing succeeded`)
  expect(result.error.code).toBe('FJ-PROTO-004')
}

describe('parseAgentKind valid slugs', () => {
  for (const raw of ['claude-code', 'codex', 'a1', 'a'.repeat(2), 'a'.repeat(32), 'agent-2']) {
    it(`accepts "${raw}"`, () => {
      expectValid(raw)
    })
  }
})

describe('parseAgentKind invalid slugs', () => {
  const invalid = [
    '',
    'A',
    '1abc',
    'x',
    'a'.repeat(33),
    'has space',
    'Codex',
    'claude_code',
    'claude.code',
    'codex!',
  ]

  for (const raw of invalid) {
    it(`rejects ${JSON.stringify(raw)} with FJ-PROTO-004`, () => {
      expectInvalid(raw)
    })
  }
})

describe('sessionKey', () => {
  it('joins the agent kind and the native session ID with a colon', () => {
    const ref: SessionRef = { agent: agentKind('claude-code'), nativeId: 'abc-123' }
    expect(sessionKey(ref)).toBe('claude-code:abc-123')
  })

  it('uses exactly one separator, even when the native ID contains colons', () => {
    const ref: SessionRef = { agent: agentKind('codex'), nativeId: 'a:b:c' }
    expect(sessionKey(ref)).toBe('codex:a:b:c')
  })

  it('distinguishes the same native ID on different agents', () => {
    const first: SessionRef = { agent: agentKind('claude-code'), nativeId: 'same' }
    const second: SessionRef = { agent: agentKind('codex'), nativeId: 'same' }
    expect(sessionKey(first)).not.toBe(sessionKey(second))
  })
})
