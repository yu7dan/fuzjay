import { lib } from '../sodium/index.js'

export const DIGEST_BYTES = 32

/** BLAKE2b-256. */
export const digest = (data: Uint8Array): Uint8Array => lib().crypto_generichash(DIGEST_BYTES, data, null)

/** Keyed BLAKE2b-256 (a MAC / keyed content address). */
export const keyedDigest = (key: Uint8Array, data: Uint8Array): Uint8Array =>
  lib().crypto_generichash(DIGEST_BYTES, data, key)
