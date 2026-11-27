import { fromBase64Url, parseDeviceId, toBase64Url, utf8Encode, type DeviceId } from '@fuzjay/protocol'
import type { TransportAuth } from '@fuzjay/contracts'

/**
 * Mutual device authentication on top of iroh's endpoint authentication. Each side signs a message
 * that names both endpoints and a fresh nonce, so a signature cannot be replayed on any other
 * connection (channel binding).
 */
export interface Hello {
  readonly device: string
  readonly nonce: string
  readonly signature: string
}

export interface HelloContext {
  readonly client: string
  readonly server: string
}

const transcript = (role: 'client' | 'server', ctx: HelloContext, nonce: string): Uint8Array =>
  utf8Encode(`fuzjay-hello/v1|${role}|${ctx.client}|${ctx.server}|${nonce}`)

export function makeHello(auth: TransportAuth, role: 'client' | 'server', ctx: HelloContext, nonce: string): Hello {
  return { device: auth.device, nonce, signature: toBase64Url(auth.sign(transcript(role, ctx, nonce))) }
}

/** The authenticated device behind `hello`, or `null` when anything is off. */
export async function checkHello(
  auth: TransportAuth,
  hello: unknown,
  expect: { readonly role: 'client' | 'server'; readonly ctx: HelloContext; readonly nonce?: string },
): Promise<DeviceId | null> {
  const h = hello as Partial<Hello> | null
  if (typeof h?.device !== 'string' || typeof h.nonce !== 'string' || typeof h.signature !== 'string') return null
  if (expect.nonce !== undefined && h.nonce !== expect.nonce) return null
  const device = parseDeviceId(h.device)
  const signature = fromBase64Url(h.signature)
  if (!device.ok || signature === null) return null
  const valid = await auth.verify(device.value, transcript(expect.role, expect.ctx, h.nonce), signature)
  return valid ? device.value : null
}
