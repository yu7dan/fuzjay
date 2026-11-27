import { assert } from '@fuzjay/std'
import * as namespace from 'libsodium-wrappers-sumo'

export type Sodium = typeof namespace

/**
 * libsodium attaches its functions to the module object only after `ready` resolves. Some
 * loaders (CJS interop, Vitest) snapshot named exports before that, so always use the live
 * default object when there is one.
 */
const sodium: Sodium = (namespace as unknown as { default?: Sodium }).default ?? namespace

let initialized = false

/** Loads libsodium. Must be awaited once (per process) before any other function in this package. */
export async function initCrypto(): Promise<void> {
  await sodium.ready
  initialized = true
}

/** The initialized libsodium instance. Internal to this package. */
export function lib(): Sodium {
  assert(initialized, 'await initCrypto() before using @fuzjay/crypto')
  return sodium
}
