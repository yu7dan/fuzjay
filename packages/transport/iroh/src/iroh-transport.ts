import { Endpoint, EndpointAddr, EndpointId, presetN0, SecretKey, type Connection } from '@number0/iroh'
import { fromBase64Url, toBase64Url, toHex, utf8Encode, type DeviceId } from '@fuzjay/protocol'
import type { PeerAddress, PeerConnection, Transport, TransportAuth, TransportHandlers } from '@fuzjay/contracts'
import { readFrame, writeFrame } from './frames.js'
import { checkHello, makeHello, type Hello } from './handshake.js'
import { PAIR_ALPN, requestPair, servePair } from './pairing.js'

const ALPN = Array.from(utf8Encode('fuzjay/sync/1'))
const CONNECT_TIMEOUT_MS = 15_000
const ONLINE_TIMEOUT_MS = 10_000

type Request =
  | { readonly op: 'list'; readonly prefix: string }
  | { readonly op: 'get'; readonly key: string }
  | { readonly op: 'notice'; readonly project: string; readonly lastSeq: number }

export interface IrohTransportOptions {
  readonly auth: TransportAuth
  /** 32-byte endpoint identity; persist it so the device keeps one address. */
  readonly secretKey: Uint8Array
}

/** A fresh endpoint identity to persist in the device keychain. */
export const generateEndpointSecret = (): Uint8Array => Uint8Array.from(SecretKey.generate().toBytes())

const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((resolve) => setTimeout(() => { resolve(null); }, ms))])

/** The P2P fast path: QUIC with hole punching, relay fallback and automatic upgrade to direct. */
export function createIrohTransport(options: IrohTransportOptions): Transport {
  let endpoint: Endpoint | null = null
  const local = (): string => endpoint?.id().toString() ?? ''
  return {
    id: 'iroh',
    start: async (handlers) => {
      const builder = Endpoint.builder()
      presetN0(builder)
      builder.secretKey(Array.from(options.secretKey))
      builder.alpns([ALPN, PAIR_ALPN])
      endpoint = await builder.bind()
      await withTimeout(endpoint.online(), ONLINE_TIMEOUT_MS)
      void acceptLoop(endpoint, handlers, options.auth)
      const addr = endpoint.addr()
      return { endpoint: local(), relay: addr.relayUrl(), direct: addr.directAddresses() }
    },
    connect: async (device, address) => {
      if (endpoint === null) return null
      try {
        return await dial(endpoint, options.auth, { device, address })
      } catch {
        return null // unreachable, refused or failed the handshake: never an exception to the caller
      }
    },
    pair: async (address, token, applicant) => {
      if (endpoint === null) return null
      try {
        return await requestPair(endpoint, address, { token, applicant })
      } catch {
        return null
      }
    },
    endpoint: local,
    stop: async () => {
      await endpoint?.close()
      endpoint = null
    },
  }
}

async function acceptLoop(endpoint: Endpoint, handlers: TransportHandlers, auth: TransportAuth): Promise<void> {
  for (let incoming = await endpoint.acceptNext(); incoming !== null; incoming = await endpoint.acceptNext()) {
    const accepted = incoming
    void (async () => {
      try {
        await route(await accepted.accept(), handlers, auth, endpoint.id().toString())
      } catch {
        // A peer that fails the handshake or drops mid-request only loses its own connection.
      }
    })()
  }
}

/** Pairing connections carry their own ALPN; everything else must pass the device handshake. */
async function route(
  accepting: { alpn(): Promise<number[]>; connect(): Promise<Connection> },
  handlers: TransportHandlers,
  auth: TransportAuth,
  self: string,
): Promise<void> {
  const isPairing = (await accepting.alpn()).join() === PAIR_ALPN.join()
  const conn = await accepting.connect()
  if (isPairing) await servePair(conn, await conn.acceptBi(), handlers, self)
  else await serveConnection(conn, handlers, auth, self)
}

async function serveConnection(conn: Connection, handlers: TransportHandlers, auth: TransportAuth, self: string): Promise<void> {
  const first = await conn.acceptBi()
  const hello = (await readFrame(first.recv)) as Partial<Hello>
  const ctx = { client: conn.remoteId().toString(), server: self }
  const peer = await checkHello(auth, hello, { role: 'client', ctx })
  if (peer === null || typeof hello.nonce !== 'string') {
    conn.close(1n, Array.from(utf8Encode('unauthorized')))
    return
  }
  await writeFrame(first.send, makeHello(auth, 'server', ctx, hello.nonce))
  await first.send.finish()
  for (;;) {
    const bi = await conn.acceptBi()
    void (async () => {
      await writeFrame(bi.send, await answer((await readFrame(bi.recv)) as Request, peer, handlers))
      await bi.send.finish()
    })()
  }
}

async function answer(req: Request, peer: DeviceId, handlers: TransportHandlers): Promise<unknown> {
  if (req.op === 'list') return { keys: await handlers.serve.list(req.prefix) }
  if (req.op === 'get') {
    const data = await handlers.serve.get(req.key)
    return { data: data === null ? null : toBase64Url(data) }
  }
  handlers.onNotice({ from: peer, project: req.project as never, lastSeq: req.lastSeq })
  return { ok: true }
}

async function dial(
  endpoint: Endpoint,
  auth: TransportAuth,
  target: { readonly device: DeviceId; readonly address: PeerAddress },
): Promise<PeerConnection | null> {
  const { address } = target
  const addr = new EndpointAddr(EndpointId.fromString(address.endpoint), address.relay, [...address.direct])
  const conn = await withTimeout(endpoint.connect(addr, ALPN).catch(() => null), CONNECT_TIMEOUT_MS)
  if (conn === null) return null
  const ctx = { client: endpoint.id().toString(), server: address.endpoint }
  const nonce = toHex(globalThis.crypto.getRandomValues(new Uint8Array(16)))
  const bi = await conn.openBi()
  await writeFrame(bi.send, makeHello(auth, 'client', ctx, nonce))
  await bi.send.finish()
  const peer = await checkHello(auth, await readFrame(bi.recv), { role: 'server', ctx, nonce })
  if (peer !== target.device) {
    conn.close(1n, Array.from(utf8Encode('unexpected peer')))
    return null
  }
  return peerConnection(conn, peer)
}

function peerConnection(conn: Connection, device: DeviceId): PeerConnection {
  const request = async (req: Request): Promise<Record<string, unknown>> => {
    const bi = await conn.openBi()
    await writeFrame(bi.send, req)
    await bi.send.finish()
    return (await readFrame(bi.recv)) as Record<string, unknown>
  }
  return {
    device,
    list: async (prefix) => ((await request({ op: 'list', prefix })).keys as string[] | undefined) ?? [],
    get: async (key) => {
      const data = (await request({ op: 'get', key })).data
      return typeof data === 'string' ? fromBase64Url(data) : null
    },
    notify: async (notice) => {
      await request({ op: 'notice', project: notice.project, lastSeq: notice.lastSeq })
    },
    dispose: () => {
      conn.close(0n, [])
    },
  }
}
