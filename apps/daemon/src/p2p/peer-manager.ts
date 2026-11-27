import type { PairGrant, PairRequest, PeerAddress, PeerConnection, PeerNotice } from '@fuzjay/contracts'
import {
  deviceAuth,
  loadPresences,
  ownFilesService,
  publishPresence,
  type EnginePorts,
  type PeerMap,
  type UnlockedDevice,
} from '@fuzjay/engine'
import type { DeviceId } from '@fuzjay/protocol'
import { createIrohTransport, generateEndpointSecret } from '@fuzjay/transport-iroh'

const ENDPOINT_SECRET = 'fuzjay.transport.endpoint'

/** Live P2P links to the account's other devices; the durable storage stays the source of truth. */
export interface PeerManager {
  /** How other devices reach this one (used in pairing codes). */
  readonly address: PeerAddress
  peers(): PeerMap
  /** Connect to devices that published a presence and are not connected yet. */
  refresh(): Promise<void>
  /** Tell every connected device that this one published something new. */
  notifyAll(notice: PeerNotice): Promise<void>
  stop(): Promise<void>
}

export interface PeerEvents {
  readonly onNotice: (notice: PeerNotice) => void
  readonly onPair: (request: PairRequest) => Promise<PairGrant | null>
}

export async function startPeerManager(ports: EnginePorts, unlocked: UnlockedDevice, events: PeerEvents): Promise<PeerManager> {
  const secretKey = await endpointSecret(ports)
  const transport = createIrohTransport({ auth: deviceAuth(ports, unlocked), secretKey })
  const address = await transport.start({ serve: ownFilesService(ports, unlocked), ...events })
  await publishPresence(ports, unlocked, address)
  ports.logger.info('p2p ready', { relay: address.relay, direct: address.direct.length })
  const connections = new Map<DeviceId, PeerConnection>()
  return {
    address,
    peers: () => new Map(connections),
    refresh: async () => {
      const missing = (await loadPresences(ports, unlocked)).filter((p) => !connections.has(p.device))
      await Promise.all(
        missing.map(async (p) => {
          const connection = await transport.connect(p.device, p.address)
          if (connection !== null) connections.set(p.device, connection)
        }),
      )
    },
    notifyAll: async (notice) => {
      await Promise.all(
        [...connections].map(async ([device, connection]) => {
          try {
            await connection.notify(notice)
          } catch {
            void connection.dispose()
            connections.delete(device) // reconnects on the next refresh
          }
        }),
      )
    },
    stop: async () => {
      for (const connection of connections.values()) void connection.dispose()
      connections.clear()
      await transport.stop()
    },
  }
}

/** One stable P2P identity per device, kept in the keychain. */
async function endpointSecret(ports: EnginePorts): Promise<Uint8Array> {
  const existing = await ports.keyStore.get(ENDPOINT_SECRET)
  if (existing !== null) return existing
  const fresh = generateEndpointSecret()
  await ports.keyStore.set(ENDPOINT_SECRET, fresh)
  return fresh
}
