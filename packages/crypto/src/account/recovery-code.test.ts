import { beforeAll, describe, expect, it } from 'vitest'
import type { Result } from '@fuzjay/std'
import { utf8Encode, type FuzjayError } from '@fuzjay/protocol'
import { randomBytes } from '../primitives/index.js'
import { initCrypto } from '../sodium/index.js'
import {
  generateRecoveryCode,
  parseRecoveryCode,
  unwrapWithRecoveryCode,
  wrapWithRecoveryCode,
} from './recovery-code.js'

beforeAll(initCrypto)

const CODE_PATTERN = /^([0-9A-HJKMNP-TV-Z]{4}-){7}[0-9A-HJKMNP-TV-Z]{4}$/
/** The Crockford base32 alphabet in order: a valid code with a `0` and a `1` to substitute. */
const CANONICAL = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const OTHER_CODE = '0'.repeat(32)

function parsed(input: string): Uint8Array {
  const result = parseRecoveryCode(input)
  if (!result.ok) throw new Error(`expected a valid recovery code, got ${result.error.code}`)
  return result.value
}

function expectInvalid(result: Result<Uint8Array, FuzjayError<'FJ-CRYPTO-003'>>): void {
  expect(result.ok).toBe(false)
  if (result.ok) throw new Error('expected parseRecoveryCode to fail')
  expect(result.error.code).toBe('FJ-CRYPTO-003')
}

describe('generateRecoveryCode', () => {
  it('renders 32 Crockford base32 characters in groups of four', () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      expect(generateRecoveryCode()).toMatch(CODE_PATTERN)
    }
  })
})

describe('parseRecoveryCode', () => {
  it('accepts lower case input', () => {
    expect(parsed(CANONICAL.toLowerCase())).toEqual(parsed(CANONICAL))
  })

  it('accepts spaces and missing dashes', () => {
    expect(parsed('0123 4567 89AB CDEF GHJK MNPQ RSTV WXYZ')).toEqual(parsed(CANONICAL))
    expect(parsed(CANONICAL)).toEqual(parsed('0123-4567-89AB-CDEF-GHJK-MNPQ-RSTV-WXYZ'))
  })

  it('maps the look-alikes I/L to 1 and O to 0', () => {
    const expected = parsed(CANONICAL)
    expect(parsed(CANONICAL.replace('1', 'I'))).toEqual(expected)
    expect(parsed(CANONICAL.replace('1', 'L'))).toEqual(expected)
    expect(parsed(CANONICAL.replace('0', 'O'))).toEqual(expected)
    expect(parsed(CANONICAL.replace('1', 'l').replace('0', 'o'))).toEqual(expected)
  })

  it('rejects the wrong length', () => {
    expectInvalid(parseRecoveryCode(CANONICAL.slice(0, 31)))
    expectInvalid(parseRecoveryCode(`${CANONICAL}0`))
    expectInvalid(parseRecoveryCode(''))
  })

  it("rejects the letter 'U', which Crockford base32 does not use", () => {
    expectInvalid(parseRecoveryCode(`${CANONICAL.slice(0, 31)}U`))
  })
})

describe('recovery-code wrap', () => {
  it('round-trips a secret with the same code', () => {
    const secret = randomBytes(32)
    const code = parsed(generateRecoveryCode())
    const sealed = wrapWithRecoveryCode(secret, code)
    expect(unwrapWithRecoveryCode(sealed, code)).toEqual({ ok: true, value: secret })
  })

  it('returns FJ-CRYPTO-004 for a different code', () => {
    const sealed = wrapWithRecoveryCode(randomBytes(32), parsed(CANONICAL))
    const result = unwrapWithRecoveryCode(sealed, parsed(OTHER_CODE))
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('expected unwrapWithRecoveryCode to fail')
    expect(result.error.code).toBe('FJ-CRYPTO-004')
  })

  it('returns FJ-CRYPTO-004 for tampered wrapped data', () => {
    const code = parsed(CANONICAL)
    const sealed = wrapWithRecoveryCode(utf8Encode('root key'), code)
    const ciphertext = sealed.ciphertext.slice()
    const value = ciphertext[0]
    if (value === undefined) throw new Error('sealed ciphertext must not be empty')
    ciphertext[0] = value ^ 0x01
    const result = unwrapWithRecoveryCode({ nonce: sealed.nonce, ciphertext }, code)
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('expected unwrapWithRecoveryCode to fail')
    expect(result.error.code).toBe('FJ-CRYPTO-004')
  })
})
