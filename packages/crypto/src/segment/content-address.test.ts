import { beforeAll, describe, expect, it } from 'vitest'
import { utf8Encode } from '@fuzjay/protocol'
import { randomBytes } from '../primitives/index.js'
import { initCrypto } from '../sodium/index.js'
import { chunkId, recordId, segmentHash } from './content-address.js'

beforeAll(initCrypto)

const KEY_BYTES = 32
const HASH_PATTERN = /^[0-9a-f]{64}$/

function flipBit(bytes: Uint8Array, index: number): Uint8Array {
  const copy = bytes.slice()
  const value = copy[index]
  if (value === undefined) throw new Error(`cannot flip byte ${String(index)}`)
  copy[index] = value ^ 0x01
  return copy
}

describe('segmentHash', () => {
  it('renders a 64-character hex digest', () => {
    expect(segmentHash(randomBytes(16))).toMatch(HASH_PATTERN)
  })

  it('is stable for identical bytes and changes when any byte changes', () => {
    const bytes = randomBytes(48)
    const original = segmentHash(bytes)
    expect(segmentHash(bytes.slice())).toBe(original)
    for (let index = 0; index < bytes.length; index += 1) {
      expect(segmentHash(flipBit(bytes, index))).not.toBe(original)
    }
  })
})

describe('recordId', () => {
  it('is deterministic for the same canonical record and parent', () => {
    expect(recordId('{"a":1}', null)).toBe(recordId('{"a":1}', null))
  })

  it('depends on the parent, so identical lines at different positions differ', () => {
    const parentA = recordId('parent-a', null)
    const parentB = recordId('parent-b', null)
    expect(recordId('same line', parentA)).not.toBe(recordId('same line', parentB))
    expect(recordId('same line', parentA)).toBe(recordId('same line', parentA))
    expect(recordId('same line', null)).not.toBe(recordId('same line', parentA))
  })

  it('depends on the canonical record text', () => {
    expect(recordId('line one', null)).not.toBe(recordId('line two', null))
  })
})

describe('chunkId', () => {
  it('is deterministic for one key and plaintext', () => {
    const key = randomBytes(KEY_BYTES)
    const plaintext = utf8Encode('chunk payload')
    expect(chunkId(key, plaintext)).toBe(chunkId(key, plaintext))
    expect(chunkId(key, plaintext)).toMatch(HASH_PATTERN)
  })

  it('differs under different keys', () => {
    const plaintext = utf8Encode('chunk payload')
    expect(chunkId(randomBytes(KEY_BYTES), plaintext)).not.toBe(
      chunkId(randomBytes(KEY_BYTES), plaintext),
    )
  })

  it('differs for different plaintexts under one key', () => {
    const key = randomBytes(KEY_BYTES)
    expect(chunkId(key, utf8Encode('one'))).not.toBe(chunkId(key, utf8Encode('two')))
  })
})
