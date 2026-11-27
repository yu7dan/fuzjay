import { lib } from '../sodium/index.js'

/** XChaCha20-Poly1305 output. The 24-byte random nonce makes nonce reuse practically impossible. */
export interface Sealed {
  readonly nonce: Uint8Array
  readonly ciphertext: Uint8Array
}

export const AEAD_KEY_BYTES = 32

export function aeadSeal(key: Uint8Array, plaintext: Uint8Array, ad: Uint8Array): Sealed {
  const s = lib()
  const nonce = s.randombytes_buf(s.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES)
  const ciphertext = s.crypto_aead_xchacha20poly1305_ietf_encrypt(plaintext, ad, null, nonce, key)
  return { nonce, ciphertext }
}

/** Returns `null` when the key is wrong or anything (ciphertext, nonce, AD) was tampered with. */
export function aeadOpen(key: Uint8Array, sealed: Sealed, ad: Uint8Array): Uint8Array | null {
  try {
    return lib().crypto_aead_xchacha20poly1305_ietf_decrypt(null, sealed.ciphertext, ad, sealed.nonce, key)
  } catch {
    return null
  }
}
