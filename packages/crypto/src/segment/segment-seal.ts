import { err, ok, type Result } from '@fuzjay/std'
import {
  encodeSegmentHeader,
  fuzjayError,
  segmentSigningPayload,
  type FuzjayError,
  type SegmentFile,
  type SegmentHeader,
} from '@fuzjay/protocol'
import { aeadOpen, aeadSeal, sign, verify } from '../primitives/index.js'

export interface SealSegmentInput {
  readonly header: SegmentHeader
  readonly plaintext: Uint8Array
  readonly contentKey: Uint8Array
  readonly signingSecretKey: Uint8Array
}

export interface OpenSegmentKeys {
  readonly contentKey: Uint8Array
  /** The signing key of `header.device`, taken from its trusted device certificate. */
  readonly signingPublicKey: Uint8Array
}

/**
 * Encrypt-then-sign. The header is the AEAD associated data, so it cannot be moved onto another
 * body; the signature covers header, nonce and ciphertext, so storage cannot forge or alter a segment.
 */
export function sealSegment(input: SealSegmentInput): SegmentFile {
  const { header, plaintext, contentKey, signingSecretKey } = input
  const { nonce, ciphertext } = aeadSeal(contentKey, plaintext, encodeSegmentHeader(header))
  const signature = sign(signingSecretKey, segmentSigningPayload(header, nonce, ciphertext))
  return { header, nonce, ciphertext, signature }
}

/** Verify first (cheap, needs no secret), then decrypt. */
export function openSegment(
  file: SegmentFile,
  keys: OpenSegmentKeys,
): Result<Uint8Array, FuzjayError<'FJ-CRYPTO-001' | 'FJ-CRYPTO-002'>> {
  const payload = segmentSigningPayload(file.header, file.nonce, file.ciphertext)
  if (!verify(keys.signingPublicKey, payload, file.signature)) return err(fuzjayError('FJ-CRYPTO-001'))
  const plaintext = aeadOpen(keys.contentKey, file, encodeSegmentHeader(file.header))
  return plaintext === null ? err(fuzjayError('FJ-CRYPTO-002')) : ok(plaintext)
}
