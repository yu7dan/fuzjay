import { err, ok, type Result } from '@fuzjay/std'
import { fuzjayError, type DeviceId, type FuzjayError } from '@fuzjay/protocol'
import {
  deriveAccountSubkeys,
  deviceIdFor,
  generateDeviceKeys,
  generateRecoveryCode,
  moderateKdf,
  openSealedForDevice,
  parseRecoveryCode,
  randomBytes,
  sealToDevice,
  unwrapWithPassword,
  unwrapWithRecoveryCode,
  wrapWithPassword,
  wrapWithRecoveryCode,
  type DeviceKeys,
  type KdfParams,
} from '@fuzjay/crypto'
import type { EnginePorts } from '../ports.js'
import { StorageKeys } from '../storage-layout.js'
import { encodeDeviceRecord } from './device-record.js'
import { loadDeviceKeys, saveDeviceKeys } from './device-secrets.js'
import { decodePasswordWrap, decodeSealed, encodeJson, encodePasswordWrap, encodeSealed } from './vault-codec.js'

/** A device that has its keys and the account root key in memory. */
export interface UnlockedDevice {
  readonly device: DeviceId
  readonly keys: DeviceKeys
  readonly rootKey: Uint8Array
}

export type JoinSecret = { readonly password: string } | { readonly recoveryCode: string }

type AccountError = FuzjayError<
  'FJ-VAULT-001' | 'FJ-VAULT-002' | 'FJ-VAULT-003' | 'FJ-VAULT-005' | 'FJ-CRYPTO-002' | 'FJ-CRYPTO-003' | 'FJ-CRYPTO-004'
>

/** First device: create the account in an empty storage location. Returns the recovery code to show once. */
export async function createAccount(
  ports: EnginePorts,
  input: { readonly password: string; readonly deviceName: string; readonly kdf?: KdfParams },
): Promise<Result<{ readonly unlocked: UnlockedDevice; readonly recoveryCode: string }, AccountError>> {
  if ((await ports.storage.get(StorageKeys.manifest)) !== null) return err(fuzjayError('FJ-VAULT-003'))
  const rootKey = randomBytes(32)
  const recoveryCode = generateRecoveryCode()
  const code = parseRecoveryCode(recoveryCode)
  if (!code.ok) return code
  await ports.storage.put(StorageKeys.passwordWrap, encodePasswordWrap(wrapWithPassword(rootKey, input.password, input.kdf ?? moderateKdf())))
  await ports.storage.put(StorageKeys.recoveryWrap, encodeSealed(wrapWithRecoveryCode(rootKey, code.value)))
  const unlocked = await registerThisDevice(ports, rootKey, input.deviceName)
  await ports.storage.put(StorageKeys.manifest, encodeJson({ v: 1, kind: 'fuzjay-storage' }))
  return ok({ unlocked, recoveryCode })
}

/** A new device joins with the password or the recovery code; no other device needs to be online. */
export async function joinAccount(
  ports: EnginePorts,
  input: { readonly secret: JoinSecret; readonly deviceName: string },
): Promise<Result<UnlockedDevice, AccountError>> {
  if ((await ports.storage.get(StorageKeys.manifest)) === null) return err(fuzjayError('FJ-VAULT-002'))
  const rootKey = await unwrapRootKey(ports, input.secret)
  if (!rootKey.ok) return rootKey
  return ok(await registerThisDevice(ports, rootKey.value, input.deviceName))
}

/** Every later start: keys from the keychain, root key from this device's sealed copy. */
export async function unlockDevice(ports: EnginePorts): Promise<Result<UnlockedDevice, AccountError>> {
  const keys = await loadDeviceKeys(ports.keyStore)
  if (keys === null) return err(fuzjayError('FJ-VAULT-005', 'no device keys in the keychain'))
  const device = deviceIdFor(keys.signing.publicKey)
  const sealed = await ports.storage.get(StorageKeys.deviceWrap(device))
  if (sealed === null) return err(fuzjayError('FJ-VAULT-005', 'device is not registered'))
  const rootKey = openSealedForDevice(sealed, keys.box)
  return rootKey.ok ? ok({ device, keys, rootKey: rootKey.value }) : rootKey
}

async function unwrapRootKey(ports: EnginePorts, secret: JoinSecret): Promise<Result<Uint8Array, AccountError>> {
  if ('password' in secret) {
    const file = await ports.storage.get(StorageKeys.passwordWrap)
    const wrap = file === null ? err(fuzjayError('FJ-VAULT-002')) : decodePasswordWrap(file)
    return wrap.ok ? unwrapWithPassword(wrap.value, secret.password) : wrap
  }
  const code = parseRecoveryCode(secret.recoveryCode)
  if (!code.ok) return code
  const file = await ports.storage.get(StorageKeys.recoveryWrap)
  const sealed = file === null ? err(fuzjayError('FJ-VAULT-002')) : decodeSealed(file)
  return sealed.ok ? unwrapWithRecoveryCode(sealed.value, code.value) : sealed
}

async function registerThisDevice(ports: EnginePorts, rootKey: Uint8Array, name: string): Promise<UnlockedDevice> {
  const keys = generateDeviceKeys()
  const device = deviceIdFor(keys.signing.publicKey)
  const record = { device, name, os: ports.platform.os, signingKey: keys.signing.publicKey, boxKey: keys.box.publicKey, createdAtMs: ports.clock.nowMs() }
  await ports.storage.put(StorageKeys.deviceWrap(device), sealToDevice(rootKey, keys.box.publicKey))
  await ports.storage.put(StorageKeys.deviceRecord(device), encodeDeviceRecord(record, deriveAccountSubkeys(rootKey).registryKey))
  await saveDeviceKeys(ports.keyStore, keys)
  return { device, keys, rootKey }
}
