import { fromBase64Url, toBase64Url, utf8Decode, utf8Encode } from '@fuzjay/protocol'
import type { PeerAddress } from '@fuzjay/contracts'
import * as v from 'valibot'

/**
 * What the approving device shows (as text or QR): how to reach it plus a one-time token.
 * Format: `fzj1.<base64url(JSON)>`.
 */
export interface PairCode {
  readonly address: PeerAddress
  readonly token: string
  readonly expiresAtMs: number
}

const PREFIX = 'fzj1.'
const schema = v.object({
  e: v.string(),
  r: v.nullable(v.string()),
  d: v.array(v.string()),
  t: v.pipe(v.string(), v.minLength(16)),
  x: v.number(),
})

/** Direct addresses kept in a code: enough to pair on a LAN without internet, short enough for a QR code. */
const MAX_DIRECT = 2

/** Private IPv4 first (same Wi-Fi), then anything else. */
const preference = (a: string): number => (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a) ? 0 : a.startsWith('[') ? 2 : 1)

export function encodePairCode(code: PairCode): string {
  const { endpoint, relay, direct } = code.address
  const d = [...direct].sort((a, b) => preference(a) - preference(b)).slice(0, MAX_DIRECT)
  return PREFIX + toBase64Url(utf8Encode(JSON.stringify({ e: endpoint, r: relay, d, t: code.token, x: code.expiresAtMs })))
}

export function decodePairCode(text: string): PairCode | null {
  const bytes = text.trim().startsWith(PREFIX) ? fromBase64Url(text.trim().slice(PREFIX.length)) : null
  if (bytes === null) return null
  try {
    const parsed = v.safeParse(schema, JSON.parse(utf8Decode(bytes)))
    if (!parsed.success) return null
    const p = parsed.output
    return { address: { endpoint: p.e, relay: p.r, direct: p.d }, token: p.t, expiresAtMs: p.x }
  } catch {
    return null
  }
}
