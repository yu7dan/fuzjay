import { assert, err, ok, type Result } from '@fuzjay/std'
import { fuzjayError, parseDeviceId, toHex, type DeviceId, type FuzjayError } from '@fuzjay/protocol'
import { signingKeyPair, type KeyPair } from '../primitives/index.js'
import { lib } from '../sodium/index.js'

/**
 * Every device has two key pairs: Ed25519 to sign what it publishes, and X25519 so other
 * devices can hand it secrets (the account root key, project keys) in sealed boxes.
 * Secret keys never leave the device's OS keychain.
 */
export interface DeviceKeys {
  readonly signing: KeyPair
  readonly box: KeyPair
}

const DEVICE_ID_BYTES = 16

export function generateDeviceKeys(): DeviceKeys {
  const box = lib().crypto_box_keypair()
  return { signing: signingKeyPair(), box: { publicKey: box.publicKey, secretKey: box.privateKey } }
}

/** A device's ID is derived from its signing key, so anyone can check that a signature matches the ID. */
export function deviceIdFor(signingPublicKey: Uint8Array): DeviceId {
  const id = parseDeviceId(toHex(lib().crypto_generichash(DEVICE_ID_BYTES, signingPublicKey, null)))
  assert(id.ok, 'derived device id must be valid')
  return id.value
}

/** Encrypt a secret so that only the device owning `boxPublicKey` can open it. */
export const sealToDevice = (secret: Uint8Array, boxPublicKey: Uint8Array): Uint8Array =>
  lib().crypto_box_seal(secret, boxPublicKey)

export function openSealedForDevice(
  sealed: Uint8Array,
  box: KeyPair,
): Result<Uint8Array, FuzjayError<'FJ-CRYPTO-002'>> {
  try {
    return ok(lib().crypto_box_seal_open(sealed, box.publicKey, box.secretKey))
  } catch {
    return err(fuzjayError('FJ-CRYPTO-002'))
  }
}
