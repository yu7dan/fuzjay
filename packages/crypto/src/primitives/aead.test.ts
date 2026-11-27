import { beforeAll, describe, expect, it } from 'vitest'
import { utf8Encode } from '@fuzjay/protocol'
import { initCrypto } from '../sodium/index.js'
import { aeadOpen, aeadSeal, AEAD_KEY_BYTES, type Sealed } from './aead.js'
import { randomBytes } from './random.js'

beforeAll(initCrypto)

const AD = utf8Encode('fuzjay/test/aead/v1')
const NONCE_BYTES = 24

function freshKey(): Uint8Array {
  return randomBytes(AEAD_KEY_BYTES)
}

/** Copy `bytes` and flip the lowest bit of one byte. */
function flipBit(bytes: Uint8Array, index: number): Uint8Array {
  const copy = bytes.slice()
  const value = copy[index]
  if (value === undefined) {
    throw new Error(`cannot flip byte ${String(index)} of a ${String(bytes.length)}-byte array`)
  }
  copy[index] = value ^ 0x01
  return copy
}

describe('aeadSeal / aeadOpen', () => {
  it('writes a fresh 24-byte nonce and round-trips the plaintext', () => {
    const key = freshKey()
    const plaintext = utf8Encode('{"record":"hello"}')
    const sealed = aeadSeal(key, plaintext, AD)
    expect(sealed.nonce).toHaveLength(NONCE_BYTES)
    expect(aeadOpen(key, sealed, AD)).toEqual(plaintext)
  })

  it('round-trips an empty plaintext', () => {
    const key = freshKey()
    const sealed = aeadSeal(key, new Uint8Array(0), AD)
    expect(aeadOpen(key, sealed, AD)).toEqual(new Uint8Array(0))
  })

  it('returns null for a wrong key', () => {
    const sealed = aeadSeal(freshKey(), utf8Encode('account root key'), AD)
    expect(aeadOpen(freshKey(), sealed, AD)).toBeNull()
  })

  it('returns null when one ciphertext bit is flipped', () => {
    const key = freshKey()
    const sealed = aeadSeal(key, utf8Encode('tamper me'), AD)
    const tampered: Sealed = { nonce: sealed.nonce, ciphertext: flipBit(sealed.ciphertext, 0) }
    expect(aeadOpen(key, tampered, AD)).toBeNull()
  })

  it('returns null when one nonce bit is flipped', () => {
    const key = freshKey()
    const sealed = aeadSeal(key, utf8Encode('tamper me'), AD)
    const tampered: Sealed = {
      nonce: flipBit(sealed.nonce, NONCE_BYTES - 1),
      ciphertext: sealed.ciphertext,
    }
    expect(aeadOpen(key, tampered, AD)).toBeNull()
  })

  it('returns null for different associated data', () => {
    const key = freshKey()
    const sealed = aeadSeal(key, utf8Encode('bound to its header'), AD)
    expect(aeadOpen(key, sealed, utf8Encode('a different header'))).toBeNull()
  })
})
