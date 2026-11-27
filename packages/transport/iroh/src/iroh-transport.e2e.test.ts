import { describe, expect, it } from 'vitest'
import { utf8Encode, type DeviceId } from '@fuzjay/protocol'
import type { TransportAuth } from '@fuzjay/contracts'
import { createIrohTransport, generateEndpointSecret } from './iroh-transport.js'

/** Fake device auth: a device "signs" by tagging the message with its id; peers verify the tag. */
function fakeAuth(device: string, trusted: readonly string[]): TransportAuth {
  return {
    device: device as DeviceId,
    sign: (m) => utf8Encode(`${device}:${String(m.length)}`),
    verify: (d, m, sig) => Promise.resolve(trusted.includes(d) && new TextDecoder().decode(sig) === `${d}:${String(m.length)}`),
  }
}

const A = 'a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1'
const B = 'b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2'
const C = 'c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3'

describe('iroh transport (loopback, real QUIC)', () => {
  it('serves a peer its files after mutual device authentication, and rejects outsiders', async () => {
    const server = createIrohTransport({ auth: fakeAuth(A, [A, B]), secretKey: generateEndpointSecret() })
    const client = createIrohTransport({ auth: fakeAuth(B, [A, B]), secretKey: generateEndpointSecret() })
    const outsider = createIrohTransport({ auth: fakeAuth(C, [A, B, C]), secretKey: generateEndpointSecret() })
    const notices: unknown[] = []
    const files = new Map([['projects/p/logs/a/HEAD', utf8Encode('head')]])
    const address = await server.start({
      serve: { list: (prefix) => Promise.resolve([...files.keys()].filter((k) => k.startsWith(prefix))), get: (k) => Promise.resolve(files.get(k) ?? null) },
      onNotice: (n) => notices.push(n),
    })
    const noop = { serve: { list: () => Promise.resolve([]), get: () => Promise.resolve(null) }, onNotice: () => undefined }
    await client.start(noop)
    await outsider.start(noop)
    try {
      const peer = await client.connect(A as DeviceId, address)
      expect(peer?.device).toBe(A)
      expect(await peer?.list('projects/p/')).toEqual(['projects/p/logs/a/HEAD'])
      expect(new TextDecoder().decode((await peer?.get('projects/p/logs/a/HEAD')) ?? new Uint8Array())).toBe('head')
      expect(await peer?.get('missing')).toBeNull()
      await peer?.notify({ from: B as DeviceId, project: 'p' as never, lastSeq: 7 })
      expect(notices).toEqual([{ from: B, project: 'p', lastSeq: 7 }])
      expect(await outsider.connect(A as DeviceId, address)).toBeNull()
      void peer?.dispose()
    } finally {
      await Promise.all([server.stop(), client.stop(), outsider.stop()])
    }
  }, 60_000)
})
