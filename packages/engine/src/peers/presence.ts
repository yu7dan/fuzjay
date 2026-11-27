import { aeadOpen, aeadSeal, deriveAccountSubkeys } from '@fuzjay/crypto'
import { parseDeviceId, utf8Decode, utf8Encode, type DeviceId } from '@fuzjay/protocol'
import type { PeerAddress } from '@fuzjay/contracts'
import * as v from 'valibot'
import type { EnginePorts } from '../ports.js'
import { StorageKeys } from '../storage-layout.js'
import { decodeSealed, encodeSealed, loadDeviceRegistry, type UnlockedDevice } from '../vault/index.js'

/** How to reach a device directly, published encrypted so storage learns nothing. */
export interface Presence {
  readonly device: DeviceId
  readonly address: PeerAddress
  readonly updatedAtMs: number
}

const AD = utf8Encode('fuzjay/presence/v1')
const presenceSchema = v.object({
  address: v.object({ endpoint: v.string(), relay: v.nullable(v.string()), direct: v.array(v.string()) }),
  updatedAtMs: v.number(),
})

export async function publishPresence(ports: EnginePorts, unlocked: UnlockedDevice, address: PeerAddress): Promise<void> {
  const body = utf8Encode(JSON.stringify({ address, updatedAtMs: ports.clock.nowMs() }))
  const sealed = aeadSeal(deriveAccountSubkeys(unlocked.rootKey).presenceKey, body, AD)
  await ports.storage.put(StorageKeys.presence(unlocked.device), encodeSealed(sealed))
}

/** Presence of every other registered device. Unreadable or unregistered entries are skipped. */
export async function loadPresences(ports: EnginePorts, unlocked: UnlockedDevice): Promise<readonly Presence[]> {
  const { presenceKey } = deriveAccountSubkeys(unlocked.rootKey)
  const registry = await loadDeviceRegistry(ports, unlocked)
  const found: Presence[] = []
  for (const key of await ports.storage.list(StorageKeys.presences)) {
    const device = parseDeviceId(/presence\/([a-z0-9]+)\.enc$/.exec(key)?.[1] ?? '')
    if (!device.ok || device.value === unlocked.device || !registry.has(device.value)) continue
    const presence = await readPresence(ports, key, presenceKey)
    if (presence !== null) found.push({ device: device.value, ...presence })
  }
  return found
}

async function readPresence(ports: EnginePorts, key: string, presenceKey: Uint8Array) {
  const file = await ports.storage.get(key)
  const sealed = file === null ? null : decodeSealed(file)
  const plain = sealed?.ok === true ? aeadOpen(presenceKey, sealed.value, AD) : null
  if (plain === null) return null
  try {
    const parsed = v.safeParse(presenceSchema, JSON.parse(utf8Decode(plain)))
    return parsed.success ? parsed.output : null
  } catch {
    return null
  }
}
