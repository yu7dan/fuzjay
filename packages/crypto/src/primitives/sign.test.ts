import { beforeAll, describe, expect, it } from 'vitest'
import { utf8Encode } from '@fuzjay/protocol'
import { initCrypto } from '../sodium/index.js'
import { sign, signingKeyPair, verify } from './sign.js'

beforeAll(initCrypto)

function flipBit(bytes: Uint8Array, index: number): Uint8Array {
  const copy = bytes.slice()
  const value = copy[index]
  if (value === undefined) {
    throw new Error(`cannot flip byte ${String(index)}`)
  }
  copy[index] = value ^ 0x01
  return copy
}

describe('Ed25519 sign / verify', () => {
  it('verifies a signature made with the matching secret key', () => {
    const keys = signingKeyPair()
    const message = utf8Encode('segment signing payload')
    const signature = sign(keys.secretKey, message)
    expect(verify(keys.publicKey, message, signature)).toBe(true)
  })

  it('rejects a signature checked against a different public key', () => {
    const keys = signingKeyPair()
    const other = signingKeyPair()
    const message = utf8Encode('segment signing payload')
    const signature = sign(keys.secretKey, message)
    expect(verify(other.publicKey, message, signature)).toBe(false)
  })

  it('rejects a modified message', () => {
    const keys = signingKeyPair()
    const signature = sign(keys.secretKey, utf8Encode('original'))
    expect(verify(keys.publicKey, utf8Encode('original!'), signature)).toBe(false)
  })

  it('rejects a modified signature', () => {
    const keys = signingKeyPair()
    const message = utf8Encode('segment signing payload')
    const signature = sign(keys.secretKey, message)
    expect(verify(keys.publicKey, message, flipBit(signature, 0))).toBe(false)
  })

  it('returns false instead of throwing for malformed signature lengths', () => {
    const keys = signingKeyPair()
    const message = utf8Encode('segment signing payload')
    const signature = sign(keys.secretKey, message)
    const truncated = signature.slice(0, signature.length - 1)
    const extended = new Uint8Array([...signature, 0])
    expect(() => verify(keys.publicKey, message, truncated)).not.toThrow()
    expect(() => verify(keys.publicKey, message, extended)).not.toThrow()
    expect(() => verify(keys.publicKey, message, new Uint8Array(0))).not.toThrow()
    expect(verify(keys.publicKey, message, truncated)).toBe(false)
    expect(verify(keys.publicKey, message, extended)).toBe(false)
    expect(verify(keys.publicKey, message, new Uint8Array(0))).toBe(false)
  })
})
