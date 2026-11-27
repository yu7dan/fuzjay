import { describe, expect, it } from 'vitest'
import { parseDeviceId } from './device-id.js'

function expectValid(raw: string): void {
  const result = parseDeviceId(raw)
  expect(result.ok).toBe(true)
  if (!result.ok)
    throw new Error(`expected "${raw}" to be valid, got error code ${result.error.code}`)
  expect(result.value).toBe(raw)
}

function expectInvalid(raw: string): void {
  const result = parseDeviceId(raw)
  expect(result.ok).toBe(false)
  if (result.ok) throw new Error(`expected "${raw}" to be invalid, but parsing succeeded`)
  expect(result.error.code).toBe('FJ-PROTO-001')
}

describe('parseDeviceId valid IDs', () => {
  const validIds = [
    'a'.repeat(16),
    '0'.repeat(16),
    'abcdef0123456789',
    '0123456789abcdef0123456789abcdef',
    'a'.repeat(63),
    'a'.repeat(64),
  ]

  for (const raw of validIds) {
    it(`accepts "${raw}"`, () => {
      expectValid(raw)
    })
  }
})

describe('parseDeviceId invalid IDs', () => {
  // Non-ASCII input (latin letters with accents) must be rejected; no CJK in source.
  const invalidIds = [
    '',
    'a'.repeat(15),
    'a'.repeat(65),
    'A'.repeat(16),
    'ABCDEF0123456789',
    'abcdefghijklmno-',
    'abcdefghijklmno_',
    'abcdefghijklmno.',
    'abcdefghijklmno ',
    'abcdefghijklmnop!',
    'é'.repeat(16),
  ]

  for (const raw of invalidIds) {
    it(`rejects ${JSON.stringify(raw)}`, () => {
      expectInvalid(raw)
    })
  }
})
