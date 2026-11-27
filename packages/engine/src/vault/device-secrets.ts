import type { KeyStore } from '@fuzjay/contracts'
import type { DeviceKeys } from '@fuzjay/crypto'

/** Device key pairs live only in the OS keychain. */
const NAMES = {
  signingPublic: 'fuzjay.device.signing.public',
  signingSecret: 'fuzjay.device.signing.secret',
  boxPublic: 'fuzjay.device.box.public',
  boxSecret: 'fuzjay.device.box.secret',
} as const

export async function saveDeviceKeys(store: KeyStore, keys: DeviceKeys): Promise<void> {
  await store.set(NAMES.signingPublic, keys.signing.publicKey)
  await store.set(NAMES.signingSecret, keys.signing.secretKey)
  await store.set(NAMES.boxPublic, keys.box.publicKey)
  await store.set(NAMES.boxSecret, keys.box.secretKey)
}

export async function loadDeviceKeys(store: KeyStore): Promise<DeviceKeys | null> {
  const [sp, ss, bp, bs] = await Promise.all([
    store.get(NAMES.signingPublic),
    store.get(NAMES.signingSecret),
    store.get(NAMES.boxPublic),
    store.get(NAMES.boxSecret),
  ])
  if (sp === null || ss === null || bp === null || bs === null) return null
  return { signing: { publicKey: sp, secretKey: ss }, box: { publicKey: bp, secretKey: bs } }
}

export async function forgetDeviceKeys(store: KeyStore): Promise<void> {
  for (const name of Object.values(NAMES)) await store.delete(name)
}
