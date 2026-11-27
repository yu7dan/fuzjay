/**
 * Global error-code table.
 * Rules: append only; never reuse a code or change its meaning. The UI and docs
 * reference this same table.
 */
export const ERROR_CODES = {
  'FJ-PROTO-001': 'Invalid device ID format',
  'FJ-HLC-001': 'Remote timestamp is too far ahead of the local clock; the peer clock may be wrong',
  'FJ-HLC-002': 'Logical counter overflow',
  'FJ-HLC-003': 'Invalid timestamp encoding',
  'FJ-PROTO-002': 'Invalid project ID format',
  'FJ-PROTO-003': 'Invalid digest (expected 64 lowercase hex characters)',
  'FJ-PROTO-004': 'Invalid agent kind',
  'FJ-PROTO-005': 'Invalid portable path',
  'FJ-PROTO-006': 'Malformed event',
  'FJ-SEG-001': 'Malformed segment file',
  'FJ-SEG-002': 'Malformed HEAD file',
  'FJ-CRYPTO-001': 'Signature verification failed',
  'FJ-CRYPTO-002': 'Decryption failed: wrong key or tampered data',
  'FJ-CRYPTO-003': 'Invalid recovery code',
  'FJ-CRYPTO-004': 'Wrong password or recovery code',
  'FJ-LOG-001': 'Events in a segment must have contiguous sequence numbers',
  'FJ-LOG-002': 'Gap in a device log: a segment is missing',
  'FJ-LOG-003': 'Broken hash chain: segment does not link to its predecessor',
  'FJ-VAULT-001': 'Malformed vault file',
  'FJ-VAULT-002': 'No account in this storage location',
  'FJ-VAULT-003': 'This storage location already holds an account',
  'FJ-VAULT-004': 'Device record failed authentication',
  'FJ-VAULT-005': 'This device is not registered or not unlocked',
  'FJ-CHUNK-001': 'Chunk missing or unreadable',
  'FJ-CHUNK-002': 'Chunk content does not match its ID',
} as const

export type ErrorCode = keyof typeof ERROR_CODES

/** The common shape of every expected error: a discriminating `code` plus optional human-readable detail. */
export interface FuzjayError<C extends ErrorCode = ErrorCode> {
  readonly code: C
  readonly detail?: string
}

export function fuzjayError<C extends ErrorCode>(code: C, detail?: string): FuzjayError<C> {
  return detail === undefined ? { code } : { code, detail }
}
