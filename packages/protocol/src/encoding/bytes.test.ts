import { describe, expect, it } from 'vitest'
import {
  concatBytes,
  fromBase64Url,
  toBase64Url,
  toHex,
  utf8Decode,
  utf8Encode,
} from './bytes.js'

function decoded(text: string): Uint8Array {
  const bytes = fromBase64Url(text)
  expect(bytes).not.toBeNull()
  if (bytes === null) throw new Error(`expected "${text}" to be valid base64url`)
  return bytes
}

describe('toBase64Url', () => {
  it('uses the URL-safe alphabet without padding', () => {
    const bytes = Uint8Array.from([0xfb, 0xff, 0xbf, 0x00, 0x10])
    const text = toBase64Url(bytes)
    expect(text).toMatch(/^[A-Za-z0-9_-]*$/)
    expect(text).not.toContain('=')
    expect(text).toBe('-_-_ABA')
  })

  it('encodes the empty array as the empty string', () => {
    expect(toBase64Url(new Uint8Array())).toBe('')
  })

  it('encodes each remaining byte count without padding', () => {
    expect(toBase64Url(Uint8Array.from([0]))).toBe('AA')
    expect(toBase64Url(Uint8Array.from([0, 0]))).toBe('AAA')
    expect(toBase64Url(Uint8Array.from([0, 0, 0]))).toBe('AAAA')
  })
})

describe('fromBase64Url', () => {
  it('decodes known vectors', () => {
    expect(Array.from(decoded(''))).toEqual([])
    expect(Array.from(decoded('AA'))).toEqual([0])
    expect(Array.from(decoded('AQ'))).toEqual([1])
    expect(Array.from(decoded('AAA'))).toEqual([0, 0])
    expect(Array.from(decoded('-_-_ABA'))).toEqual([0xfb, 0xff, 0xbf, 0x00, 0x10])
  })

  it('rejects characters outside the base64url alphabet', () => {
    for (const text of ['+', '/', '=', 'AA+', 'AA/', 'AA=', 'A A', 'AA\n', 'AA.']) {
      expect(fromBase64Url(text)).toBeNull()
    }
  })

  it('rejects lengths with a remainder of one', () => {
    for (const text of ['A', 'AAAAA', 'A'.repeat(9)]) {
      expect(fromBase64Url(text)).toBeNull()
    }
  })

  it('rejects non-canonical trailing bits', () => {
    // "AF" and "AB" decode to one zero byte, but re-encoding those bytes yields "AA".
    expect(fromBase64Url('AF')).toBeNull()
    expect(fromBase64Url('AB')).toBeNull()
    expect(fromBase64Url('AAB')).toBeNull()
  })

  it('accepts strings whose trailing bits are zero', () => {
    expect(Array.from(decoded('AQ'))).toEqual([1])
    expect(Array.from(decoded('AAA'))).toEqual([0, 0])
  })
})

describe('toHex', () => {
  it('pads every byte to two lowercase digits', () => {
    expect(toHex(new Uint8Array())).toBe('')
    expect(toHex(Uint8Array.from([0]))).toBe('00')
    expect(toHex(Uint8Array.from([15, 16, 127, 128, 255]))).toBe('0f107f80ff')
    expect(toHex(Uint8Array.from([0xde, 0xad, 0xbe, 0xef]))).toBe('deadbeef')
  })
})

describe('utf8', () => {
  it('round trips empty and ASCII text', () => {
    expect(utf8Decode(utf8Encode(''))).toBe('')
    expect(utf8Decode(utf8Encode('hello, world'))).toBe('hello, world')
  })

  it('round trips non-ASCII text and emoji', () => {
    const text = 'caf\u00e9 \u00df \u{1f600} \u4f60\u597d'
    expect(utf8Decode(utf8Encode(text))).toBe(text)
  })

  it('encodes non-ASCII code points as UTF-8 bytes', () => {
    expect(toHex(utf8Encode('caf\u00e9'))).toBe('636166c3a9')
    expect(toHex(utf8Encode('\u{1f600}'))).toBe('f09f9880')
  })

  it('rejects invalid UTF-8 when decoding', () => {
    expect(() => utf8Decode(Uint8Array.from([0xff]))).toThrow()
  })
})

describe('concatBytes', () => {
  it('concatenates parts in order', () => {
    const parts = [Uint8Array.from([1, 2]), new Uint8Array(), Uint8Array.from([3, 4])]
    expect(Array.from(concatBytes(parts))).toEqual([1, 2, 3, 4])
  })

  it('returns an empty array for no parts', () => {
    expect(concatBytes([]).length).toBe(0)
  })
})
