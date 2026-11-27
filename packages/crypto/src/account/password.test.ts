import { beforeAll, describe, expect, it } from 'vitest'
import type { Result } from '@fuzjay/std'
import type { FuzjayError } from '@fuzjay/protocol'
import { randomBytes } from '../primitives/index.js'
import { initCrypto } from '../sodium/index.js'
import { minimalKdf, unwrapWithPassword, wrapWithPassword, type PasswordWrap } from './password.js'

beforeAll(initCrypto)

const ARK_BYTES = 32
const PASSWORD = 'correct horse battery staple'

function accountRootKey(): Uint8Array {
  return randomBytes(ARK_BYTES)
}

function expectWrongSecret(result: Result<Uint8Array, FuzjayError<'FJ-CRYPTO-004'>>): void {
  expect(result.ok).toBe(false)
  if (result.ok) throw new Error('expected unwrapWithPassword to fail')
  expect(result.error.code).toBe('FJ-CRYPTO-004')
}

describe('password wrap', () => {
  it('round-trips the account root key with minimalKdf', () => {
    const ark = accountRootKey()
    const wrap = wrapWithPassword(ark, PASSWORD, minimalKdf())
    expect(wrap.kdf).toEqual(minimalKdf())
    expect(unwrapWithPassword(wrap, PASSWORD)).toEqual({ ok: true, value: ark })
  })

  it('returns FJ-CRYPTO-004 for a wrong password', () => {
    const wrap = wrapWithPassword(accountRootKey(), PASSWORD, minimalKdf())
    expectWrongSecret(unwrapWithPassword(wrap, 'wrong horse battery staple'))
  })

  it('uses a fresh salt and nonce on every wrap', () => {
    const ark = accountRootKey()
    const first: PasswordWrap = wrapWithPassword(ark, PASSWORD, minimalKdf())
    const second: PasswordWrap = wrapWithPassword(ark, PASSWORD, minimalKdf())
    expect(first.salt).not.toEqual(second.salt)
    expect(first.sealed.nonce).not.toEqual(second.sealed.nonce)
    expect(first.sealed.ciphertext).not.toEqual(second.sealed.ciphertext)
    expect(unwrapWithPassword(first, PASSWORD)).toEqual({ ok: true, value: ark })
    expect(unwrapWithPassword(second, PASSWORD)).toEqual({ ok: true, value: ark })
  })
})
