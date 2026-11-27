import { describe, expect, it } from 'vitest'
import { parseDeviceId } from './device-id.js'
import { parseChunkId, parseRecordId, parseSegmentHash } from './digest-ids.js'
import { parseProjectId } from './project-id.js'

const digestParsers = [
  ['parseSegmentHash', parseSegmentHash],
  ['parseRecordId', parseRecordId],
  ['parseChunkId', parseChunkId],
] as const

const VALID_DIGESTS = [
  'a'.repeat(64),
  '0'.repeat(64),
  '0123456789abcdef'.repeat(4),
  'f'.repeat(64),
  'deadbeef'.repeat(8),
]

const INVALID_DIGESTS = [
  '',
  'a'.repeat(63),
  'a'.repeat(65),
  'A'.repeat(64),
  'a'.repeat(63) + 'A',
  'g'.repeat(64),
  'a'.repeat(63) + 'G',
  'a'.repeat(63) + '-',
  'a'.repeat(63) + ' ',
  'a'.repeat(63) + '/',
]

for (const [name, parse] of digestParsers) {
  describe(`${name} valid digests`, () => {
    for (const raw of VALID_DIGESTS) {
      it(`accepts "${raw}"`, () => {
        const result = parse(raw)
        expect(result.ok).toBe(true)
        if (!result.ok) throw new Error(`expected "${raw}" to be valid, got ${result.error.code}`)
        expect(result.value).toBe(raw)
      })
    }
  })

  describe(`${name} invalid digests`, () => {
    for (const raw of INVALID_DIGESTS) {
      it(`rejects ${JSON.stringify(raw)} with FJ-PROTO-003`, () => {
        const result = parse(raw)
        expect(result.ok).toBe(false)
        if (result.ok) throw new Error(`expected "${raw}" to be invalid, but parsing succeeded`)
        expect(result.error.code).toBe('FJ-PROTO-003')
      })
    }
  })
}

describe('ID parsers keep their assigned error codes', () => {
  it('parseDeviceId reports FJ-PROTO-001', () => {
    const result = parseDeviceId('not a device id')
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('expected the device ID to be invalid')
    expect(result.error.code).toBe('FJ-PROTO-001')
  })

  it('parseProjectId reports FJ-PROTO-002', () => {
    const result = parseProjectId('not a project id')
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('expected the project ID to be invalid')
    expect(result.error.code).toBe('FJ-PROTO-002')
  })
})
