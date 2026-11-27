import type { PeerService } from '@fuzjay/contracts'
import type { EnginePorts } from '../ports.js'
import type { UnlockedDevice } from '../vault/index.js'

/**
 * What this device serves to its peers: only the files it published itself. Its local view of
 * those is always current (it wrote them), even when the cloud drive has not uploaded them yet.
 */
export function ownFilesService(ports: EnginePorts, unlocked: UnlockedDevice): PeerService {
  const own = new RegExp(`^projects/[a-z0-9]+/logs/${unlocked.device}(/|$)`)
  return {
    list: async (prefix) => (await ports.storage.list(prefix)).filter((key) => own.test(key)),
    get: async (key) => (own.test(key) ? ports.storage.get(key) : null),
  }
}
