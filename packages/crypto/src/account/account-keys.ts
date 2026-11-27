import { keyedDigest } from '../primitives/index.js'
import { lib } from '../sodium/index.js'

/** Keys derived from the account root key (ARK), one per purpose. */
export interface AccountSubkeys {
  /** Authenticates device registry records: any ARK holder can create and verify them. */
  readonly registryKey: Uint8Array
  /** Encrypts presence records (how to reach each device directly). */
  readonly presenceKey: Uint8Array
}

const KDF_CONTEXT = 'fjacct01'
const REGISTRY_SUBKEY = 1
const PRESENCE_SUBKEY = 2

export const deriveAccountSubkeys = (rootKey: Uint8Array): AccountSubkeys => ({
  registryKey: lib().crypto_kdf_derive_from_key(32, REGISTRY_SUBKEY, KDF_CONTEXT, rootKey),
  presenceKey: lib().crypto_kdf_derive_from_key(32, PRESENCE_SUBKEY, KDF_CONTEXT, rootKey),
})

/** Keyed BLAKE2b MAC. */
export const mac = (key: Uint8Array, data: Uint8Array): Uint8Array => keyedDigest(key, data)

/** Constant-time MAC check. */
export function verifyMac(key: Uint8Array, data: Uint8Array, tag: Uint8Array): boolean {
  const expected = mac(key, data)
  return expected.length === tag.length && lib().memcmp(expected, tag)
}
