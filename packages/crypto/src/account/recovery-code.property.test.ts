import { assert, property, uint8Array } from 'fast-check'
import { beforeAll, expect, it } from 'vitest'
import { initCrypto } from '../sodium/index.js'
import {
  generateRecoveryCode,
  parseRecoveryCode,
  unwrapWithRecoveryCode,
  wrapWithRecoveryCode,
} from './recovery-code.js'

beforeAll(initCrypto)

const CODE_PATTERN = /^([0-9A-HJKMNP-TV-Z]{4}-){7}[0-9A-HJKMNP-TV-Z]{4}$/
const NUM_RUNS = 50

it('a. every generated code parses and round-trips a wrap', () => {
  assert(
    property(uint8Array({ minLength: 0, maxLength: 64 }), (secret) => {
      const code = generateRecoveryCode()
      expect(code).toMatch(CODE_PATTERN)
      const parsed = parseRecoveryCode(code)
      if (!parsed.ok) throw new Error(`generated code did not parse: ${parsed.error.code}`)
      const sealed = wrapWithRecoveryCode(secret, parsed.value)
      expect(unwrapWithRecoveryCode(sealed, parsed.value)).toEqual({ ok: true, value: secret })
    }),
    { numRuns: NUM_RUNS },
  )
})
