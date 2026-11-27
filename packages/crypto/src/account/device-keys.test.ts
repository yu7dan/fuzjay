import { beforeAll, describe, expect, it } from 'vitest'
import { parseDeviceId, utf8Encode } from '@fuzjay/protocol'
import { initCrypto } from '../sodium/index.js'
import {
  deviceIdFor,
  generateDeviceKeys,
  openSealedForDevice,
  sealToDevice,
  type DeviceKeys,
} from './device-keys.js'

beforeAll(initCrypto)

function deviceKeys(): DeviceKeys {
  return generateDeviceKeys()
}

describe('deviceIdFor', () => {
  it('is deterministic for one signing key and parses as a DeviceId', () => {
    const keys = deviceKeys()
    const id = deviceIdFor(keys.signing.publicKey)
    expect(deviceIdFor(keys.signing.publicKey)).toBe(id)
    const parsed = parseDeviceId(id)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) throw new Error('deviceIdFor produced an invalid DeviceId')
    expect(parsed.value).toBe(id)
  })

  it('differs between devices', () => {
    expect(deviceIdFor(deviceKeys().signing.publicKey)).not.toBe(
      deviceIdFor(deviceKeys().signing.publicKey),
    )
  })
})

describe('sealToDevice / openSealedForDevice', () => {
  it('round-trips a secret for the owning device', () => {
    const keys = deviceKeys()
    const secret = utf8Encode('account root key material')
    const sealed = sealToDevice(secret, keys.box.publicKey)
    expect(openSealedForDevice(sealed, keys.box)).toEqual({ ok: true, value: secret })
  })

  it("returns FJ-CRYPTO-002 for another device's keys", () => {
    const sealed = sealToDevice(utf8Encode('for one device only'), deviceKeys().box.publicKey)
    const result = openSealedForDevice(sealed, deviceKeys().box)
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('expected openSealedForDevice to fail')
    expect(result.error.code).toBe('FJ-CRYPTO-002')
  })
})
