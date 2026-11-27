import { beforeAll, describe, expect, it } from 'vitest'
import type { Result } from '@fuzjay/std'
import {
  encodeHlc,
  parseProjectId,
  utf8Encode,
  type FuzjayError,
  type ProjectId,
  type SegmentFile,
  type SegmentHeader,
} from '@fuzjay/protocol'
import { deviceIdFor, generateDeviceKeys, type DeviceKeys } from '../account/index.js'
import { randomBytes } from '../primitives/index.js'
import { initCrypto } from '../sodium/index.js'
import { openSegment, sealSegment, type OpenSegmentKeys } from './segment-seal.js'

beforeAll(initCrypto)

const PROJECT: ProjectId = projectId('aaaaaaaaaaaaaaaa')

function projectId(raw: string): ProjectId {
  const parsed = parseProjectId(raw)
  if (!parsed.ok) throw new Error(`invalid test project ID: ${raw}`)
  return parsed.value
}

function flipBit(bytes: Uint8Array, index: number): Uint8Array {
  const copy = bytes.slice()
  const value = copy[index]
  if (value === undefined) throw new Error(`cannot flip byte ${String(index)}`)
  copy[index] = value ^ 0x01
  return copy
}

interface Fixture {
  readonly keys: DeviceKeys
  readonly openKeys: OpenSegmentKeys
  readonly file: SegmentFile
  readonly plaintext: Uint8Array
}

function fixture(): Fixture {
  const keys = generateDeviceKeys()
  const device = deviceIdFor(keys.signing.publicKey)
  const hlc = encodeHlc({ wallMs: 1_700_000_000_000, counter: 0, device })
  const header: SegmentHeader = {
    v: 1,
    project: PROJECT,
    device,
    epoch: 0,
    firstSeq: 1,
    lastSeq: 3,
    prevHash: null,
    hlcFirst: hlc,
    hlcLast: hlc,
  }
  const contentKey = randomBytes(32)
  const plaintext = utf8Encode('{"type":"session.append","seq":1}')
  const file = sealSegment({
    header,
    plaintext,
    contentKey,
    signingSecretKey: keys.signing.secretKey,
  })
  return {
    keys,
    openKeys: { contentKey, signingPublicKey: keys.signing.publicKey },
    file,
    plaintext,
  }
}

type OpenError = FuzjayError<'FJ-CRYPTO-001' | 'FJ-CRYPTO-002'>

function expectOpenFailure(result: Result<Uint8Array, OpenError>, code: OpenError['code']): void {
  expect(result.ok).toBe(false)
  if (result.ok) throw new Error('expected openSegment to fail')
  expect(result.error.code).toBe(code)
}

describe('sealSegment / openSegment', () => {
  it('round-trips a segment', () => {
    const f = fixture()
    const opened = openSegment(f.file, f.openKeys)
    expect(opened).toEqual({ ok: true, value: f.plaintext })
  })

  it('rejects a tampered header field with FJ-CRYPTO-001', () => {
    const f = fixture()
    const tampered: SegmentFile = { ...f.file, header: { ...f.file.header, epoch: 1 } }
    expectOpenFailure(openSegment(tampered, f.openKeys), 'FJ-CRYPTO-001')
  })

  it('rejects a tampered nonce with FJ-CRYPTO-001', () => {
    const f = fixture()
    const tampered: SegmentFile = { ...f.file, nonce: flipBit(f.file.nonce, 0) }
    expectOpenFailure(openSegment(tampered, f.openKeys), 'FJ-CRYPTO-001')
  })

  it('rejects tampered ciphertext with FJ-CRYPTO-001', () => {
    const f = fixture()
    const tampered: SegmentFile = { ...f.file, ciphertext: flipBit(f.file.ciphertext, 0) }
    expectOpenFailure(openSegment(tampered, f.openKeys), 'FJ-CRYPTO-001')
  })

  it('rejects a tampered signature with FJ-CRYPTO-001', () => {
    const f = fixture()
    const tampered: SegmentFile = { ...f.file, signature: flipBit(f.file.signature, 0) }
    expectOpenFailure(openSegment(tampered, f.openKeys), 'FJ-CRYPTO-001')
  })

  it('rejects a wrong signing key with FJ-CRYPTO-001', () => {
    const f = fixture()
    const wrong: OpenSegmentKeys = {
      contentKey: f.openKeys.contentKey,
      signingPublicKey: generateDeviceKeys().signing.publicKey,
    }
    expectOpenFailure(openSegment(f.file, wrong), 'FJ-CRYPTO-001')
  })

  it('reports FJ-CRYPTO-002 for a correct signature but the wrong content key', () => {
    const f = fixture()
    const wrong: OpenSegmentKeys = {
      contentKey: randomBytes(32),
      signingPublicKey: f.openKeys.signingPublicKey,
    }
    expectOpenFailure(openSegment(f.file, wrong), 'FJ-CRYPTO-002')
  })
})
