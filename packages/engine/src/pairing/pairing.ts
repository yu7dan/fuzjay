import { assert, err, ok, type Result } from '@fuzjay/std'
import {
  deriveAccountSubkeys,
  deviceIdFor,
  generateDeviceKeys,
  openSealedForDevice,
  sealToDevice,
  type DeviceKeys,
} from '@fuzjay/crypto'
import { fromBase64Url, toBase64Url, type FuzjayError, type OsKind } from '@fuzjay/protocol'
import type { PairApplicant, PairGrant } from '@fuzjay/contracts'
import type { EnginePorts } from '../ports.js'
import { StorageKeys } from '../storage-layout.js'
import { encodeDeviceRecord, type UnlockedDevice } from '../vault/index.js'
import { saveDeviceKeys } from '../vault/device-secrets.js'

const KEY_BYTES = 32

/** Applicant: fresh device keys and the public part to present to the approving device. */
export function prepareApplicant(name: string, os: OsKind): { readonly keys: DeviceKeys; readonly applicant: PairApplicant } {
  const keys = generateDeviceKeys()
  return { keys, applicant: { name, os, signingKey: toBase64Url(keys.signing.publicKey), boxKey: toBase64Url(keys.box.publicKey) } }
}

/**
 * Approver: register the applicant as an account device and hand it the root key, sealed so that
 * only the applicant's key can open it. Returns `null` for malformed keys.
 */
export async function grantApplicant(ports: EnginePorts, unlocked: UnlockedDevice, applicant: PairApplicant): Promise<PairGrant | null> {
  const signingKey = fromBase64Url(applicant.signingKey)
  const boxKey = fromBase64Url(applicant.boxKey)
  if (signingKey?.length !== KEY_BYTES || boxKey?.length !== KEY_BYTES) return null
  const os: OsKind = applicant.os === 'win32' || applicant.os === 'darwin' ? applicant.os : 'linux'
  const device = deviceIdFor(signingKey)
  const record = { device, name: applicant.name.slice(0, 64), os, signingKey, boxKey, createdAtMs: ports.clock.nowMs() }
  await ports.storage.put(StorageKeys.deviceWrap(device), sealToDevice(unlocked.rootKey, boxKey))
  await ports.storage.put(StorageKeys.deviceRecord(device), encodeDeviceRecord(record, deriveAccountSubkeys(unlocked.rootKey).registryKey))
  return { sealedRootKey: toBase64Url(sealToDevice(unlocked.rootKey, boxKey)) }
}

/** Applicant: open the grant and keep the device keys. The approver already registered this device. */
export async function completeApplicant(
  ports: EnginePorts,
  keys: DeviceKeys,
  grant: PairGrant,
): Promise<Result<UnlockedDevice, FuzjayError<'FJ-CRYPTO-002'>>> {
  const sealed = fromBase64Url(grant.sealedRootKey)
  const rootKey = sealed === null ? null : openSealedForDevice(sealed, keys.box)
  if (!rootKey?.ok) return rootKey ?? err({ code: 'FJ-CRYPTO-002' })
  assert(rootKey.value.length === KEY_BYTES, 'account root key must be 32 bytes')
  await saveDeviceKeys(ports.keyStore, keys)
  return ok({ device: deviceIdFor(keys.signing.publicKey), keys, rootKey: rootKey.value })
}
