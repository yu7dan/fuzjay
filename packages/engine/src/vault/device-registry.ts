import type { DeviceId } from '@fuzjay/protocol'
import { deriveAccountSubkeys } from '@fuzjay/crypto'
import type { EnginePorts } from '../ports.js'
import { StorageKeys } from '../storage-layout.js'
import type { UnlockedDevice } from './account.js'
import { decodeDeviceRecord, type DeviceRecord } from './device-record.js'

/** Every authentic device record in the account. Records that fail authentication are ignored and logged. */
export async function loadDeviceRegistry(
  ports: EnginePorts,
  unlocked: UnlockedDevice,
): Promise<ReadonlyMap<DeviceId, DeviceRecord>> {
  const { registryKey } = deriveAccountSubkeys(unlocked.rootKey)
  const registry = new Map<DeviceId, DeviceRecord>()
  for (const key of await ports.storage.list(StorageKeys.devices)) {
    const bytes = await ports.storage.get(key)
    const record = bytes === null ? null : decodeDeviceRecord(bytes, registryKey)
    if (record?.ok === true) registry.set(record.value.device, record.value)
    else ports.logger.warn('ignoring unauthenticated device record', { key })
  }
  return registry
}
