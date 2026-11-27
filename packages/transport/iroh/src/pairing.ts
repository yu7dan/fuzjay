import { EndpointAddr, EndpointId, type Connection, type Endpoint } from '@number0/iroh'
import type { PairApplicant, PairGrant, PeerAddress, TransportHandlers } from '@fuzjay/contracts'
import { utf8Encode } from '@fuzjay/protocol'
import { readFrame, writeFrame, type FrameReader, type FrameWriter } from './frames.js'

export const PAIR_ALPN = Array.from(utf8Encode('fuzjay/pair/1'))
/** A human compares digits and clicks: give them time. */
const DECISION_TIMEOUT_MS = 5 * 60_000

interface PairMessage {
  readonly pair: { readonly token: string; readonly applicant: PairApplicant }
}

const isPairMessage = (m: unknown): m is PairMessage =>
  typeof (m as Partial<PairMessage> | null)?.pair?.token === 'string'

/** Approver side: answer one pairing request on a fresh connection. */
export async function servePair(
  conn: Connection,
  stream: { readonly send: FrameWriter; readonly recv: FrameReader },
  handlers: TransportHandlers,
  approverEndpoint: string,
): Promise<void> {
  const message = await readFrame(stream.recv)
  const grant =
    isPairMessage(message) && handlers.onPair !== undefined
      ? await handlers.onPair({ ...message.pair, approverEndpoint, applicantEndpoint: conn.remoteId().toString() })
      : null
  await writeFrame(stream.send, grant ?? { denied: true })
  await stream.send.finish()
}

/** Applicant side: ask, then wait for the human on the other device to decide. */
export async function requestPair(
  endpoint: Endpoint,
  address: PeerAddress,
  request: { readonly token: string; readonly applicant: PairApplicant },
): Promise<PairGrant | null> {
  const addr = new EndpointAddr(EndpointId.fromString(address.endpoint), address.relay, [...address.direct])
  const conn = await endpoint.connect(addr, PAIR_ALPN)
  try {
    const bi = await conn.openBi()
    await writeFrame(bi.send, { pair: request } satisfies PairMessage)
    await bi.send.finish()
    const reply = await Promise.race([
      readFrame(bi.recv),
      new Promise<null>((resolve) => setTimeout(() => { resolve(null); }, DECISION_TIMEOUT_MS)),
    ])
    const sealed = (reply as Partial<PairGrant> | null)?.sealedRootKey
    return typeof sealed === 'string' ? { sealedRootKey: sealed } : null
  } finally {
    conn.close(0n, [])
  }
}
