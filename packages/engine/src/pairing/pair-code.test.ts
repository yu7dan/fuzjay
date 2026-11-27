import { toBase64Url, utf8Encode } from '@fuzjay/protocol'
import { describe, expect, it } from 'vitest'
import { decodePairCode, encodePairCode, type PairCode } from './pair-code.js'

const TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90'
const NOW = 1_700_000_000_000

const codeWith = (patch: Partial<PairCode> = {}): PairCode => ({
  address: { endpoint: 'approver-endpoint', relay: 'https://relay.example', direct: ['192.168.1.20', '10.0.0.7'] },
  token: TOKEN,
  expiresAtMs: NOW,
  ...patch,
})

/** A well-formed prefix with a payload that decodes as base64url but not as the expected JSON. */
const payload = (value: unknown): string => `fzj1.${toBase64Url(utf8Encode(JSON.stringify(value)))}`

describe('pair code', () => {
  it('round-trips an encoded code', () => {
    const code = codeWith()
    expect(decodePairCode(encodePairCode(code))).toEqual(code)
  })

  it('round-trips a code without a relay and without direct addresses', () => {
    const code = codeWith({ address: { endpoint: 'e', relay: null, direct: [] } })
    expect(decodePairCode(encodePairCode(code))).toEqual(code)
  })

  it('rejects a wrong prefix', () => {
    const encoded = encodePairCode(codeWith())
    expect(decodePairCode(`fzj2.${encoded.slice('fzj1.'.length)}`)).toBeNull()
    expect(decodePairCode('not a pairing code at all')).toBeNull()
  })

  it('rejects a payload that is not canonical base64url', () => {
    expect(decodePairCode('fzj1.%%%%')).toBeNull()
    expect(decodePairCode('fzj1.a')).toBeNull()
    expect(decodePairCode('fzj1.=AAA')).toBeNull()
  })

  it('rejects valid base64url that is not a pair-code document', () => {
    expect(decodePairCode(`fzj1.${toBase64Url(utf8Encode('not json'))}`)).toBeNull()
    expect(decodePairCode(payload({ e: 'x', r: null, d: [], t: TOKEN }))).toBeNull()
    expect(decodePairCode(payload({ e: 'x', r: null, d: [], x: NOW }))).toBeNull()
    expect(decodePairCode(payload({ e: 'x', d: [], t: TOKEN, x: NOW }))).toBeNull()
  })

  it('rejects a token shorter than 16 characters', () => {
    expect(decodePairCode(encodePairCode(codeWith({ token: 'a'.repeat(15) })))).toBeNull()
    expect(decodePairCode(encodePairCode(codeWith({ token: 'a'.repeat(16) })))).not.toBeNull()
  })
})

describe('direct addresses in a pair code', () => {
  const decodedDirect = (direct: readonly string[]): readonly string[] | undefined =>
    decodePairCode(encodePairCode(codeWith({ address: { endpoint: 'e', relay: null, direct } })))?.address.direct

  it('keeps at most two addresses', () => {
    expect(decodedDirect(['203.0.113.9', '198.51.100.4', '192.0.2.10'])).toHaveLength(2)
  })

  it('prefers private IPv4 addresses over public ones and over IPv6', () => {
    const direct = ['203.0.113.9', '[2001:db8::1]', '192.168.0.8', '10.1.2.3']
    expect(decodedDirect(direct)).toEqual(['192.168.0.8', '10.1.2.3'])
  })

  it('falls back to non-private addresses when there is no private IPv4', () => {
    const direct = ['[2001:db8::1]', '203.0.113.9', '198.51.100.4']
    expect(decodedDirect(direct)).toEqual(['203.0.113.9', '198.51.100.4'])
  })
})
