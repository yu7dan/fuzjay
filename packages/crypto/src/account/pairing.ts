import { utf8Encode } from '@fuzjay/protocol'
import { digest } from '../primitives/index.js'

/**
 * The 6-digit code both devices show while pairing. It covers the one-time token and both
 * endpoint identities, so a stranger who saw the pairing code and connected first would produce
 * different digits on the screen of the device being asked to approve.
 */
export function pairingSas(token: string, approverEndpoint: string, applicantEndpoint: string): string {
  const hash = digest(utf8Encode(`fuzjay-pair-sas/v1|${token}|${approverEndpoint}|${applicantEndpoint}`))
  const n = ((hash[0] ?? 0) << 16) | ((hash[1] ?? 0) << 8) | (hash[2] ?? 0)
  return String(n % 1_000_000).padStart(6, '0')
}
