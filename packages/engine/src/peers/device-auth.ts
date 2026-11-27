import { sign, verify } from '@fuzjay/crypto'
import type { TransportAuth } from '@fuzjay/contracts'
import type { DeviceId } from '@fuzjay/protocol'
import type { EnginePorts } from '../ports.js'
import { loadDeviceRegistry, type DeviceRecord, type UnlockedDevice } from '../vault/index.js'

/**
 * Transport authentication with the account's device keys. A peer is accepted only when it is in
 * the authenticated registry and signs with that registry entry's key.
 */
export function deviceAuth(ports: EnginePorts, unlocked: UnlockedDevice): TransportAuth {
  let registry: ReadonlyMap<DeviceId, DeviceRecord> | null = null
  const lookup = async (device: DeviceId): Promise<DeviceRecord | undefined> => {
    if (registry?.has(device) !== true) registry = await loadDeviceRegistry(ports, unlocked)
    return registry.get(device)
  }
  return {
    device: unlocked.device,
    sign: (message) => sign(unlocked.keys.signing.secretKey, message),
    verify: async (device, message, signature) => {
      const record = await lookup(device)
      return record !== undefined && verify(record.signingKey, message, signature)
    },
  }
}
