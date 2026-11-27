import { lib } from '../sodium/index.js'

export interface KeyPair {
  readonly publicKey: Uint8Array
  readonly secretKey: Uint8Array
}

/** Ed25519. */
export function signingKeyPair(): KeyPair {
  const kp = lib().crypto_sign_keypair()
  return { publicKey: kp.publicKey, secretKey: kp.privateKey }
}

export const sign = (secretKey: Uint8Array, message: Uint8Array): Uint8Array =>
  lib().crypto_sign_detached(message, secretKey)

export function verify(publicKey: Uint8Array, message: Uint8Array, signature: Uint8Array): boolean {
  try {
    return lib().crypto_sign_verify_detached(signature, message, publicKey)
  } catch {
    return false
  }
}
