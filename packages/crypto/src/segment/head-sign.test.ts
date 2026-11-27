import { beforeAll, describe, expect, it } from 'vitest'
import {
  encodeHlc,
  parseProjectId,
  type Head,
  type ProjectId,
  type SignedHead,
} from '@fuzjay/protocol'
import { deviceIdFor, generateDeviceKeys, type DeviceKeys } from '../account/index.js'
import { randomBytes } from '../primitives/index.js'
import { initCrypto } from '../sodium/index.js'
import { segmentHash } from './content-address.js'
import { signHead, verifyHead } from './head-sign.js'

beforeAll(initCrypto)

const PROJECT: ProjectId = projectId('aaaaaaaaaaaaaaaa')

function projectId(raw: string): ProjectId {
  const parsed = parseProjectId(raw)
  if (!parsed.ok) throw new Error(`invalid test project ID: ${raw}`)
  return parsed.value
}

function fixture(): { keys: DeviceKeys; head: Head } {
  const keys = generateDeviceKeys()
  const device = deviceIdFor(keys.signing.publicKey)
  return {
    keys,
    head: {
      v: 1,
      project: PROJECT,
      device,
      lastSeq: 3,
      segmentHash: segmentHash(randomBytes(32)),
      hlc: encodeHlc({ wallMs: 1_700_000_000_000, counter: 0, device }),
    },
  }
}

describe('signHead / verifyHead', () => {
  it('verifies a head signed by the device', () => {
    const { keys, head } = fixture()
    expect(verifyHead(signHead(head, keys.signing.secretKey), keys.signing.publicKey)).toBe(true)
  })

  it('rejects a head checked against another public key', () => {
    const { keys, head } = fixture()
    const signed = signHead(head, keys.signing.secretKey)
    expect(verifyHead(signed, generateDeviceKeys().signing.publicKey)).toBe(false)
  })

  it('rejects a tampered head', () => {
    const { keys, head } = fixture()
    const signed = signHead(head, keys.signing.secretKey)
    const tampered: SignedHead = {
      head: { ...signed.head, lastSeq: signed.head.lastSeq + 1 },
      signature: signed.signature,
    }
    expect(verifyHead(tampered, keys.signing.publicKey)).toBe(false)
  })

  it('rejects a tampered signature', () => {
    const { keys, head } = fixture()
    const signed = signHead(head, keys.signing.secretKey)
    const signature = signed.signature.slice()
    const value = signature[0]
    if (value === undefined) throw new Error('signature must not be empty')
    signature[0] = value ^ 0x01
    expect(verifyHead({ head: signed.head, signature }, keys.signing.publicKey)).toBe(false)
  })
})
