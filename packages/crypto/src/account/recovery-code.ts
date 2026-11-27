import { err, ok, type Result } from '@fuzjay/std'
import { concatBytes, fuzjayError, utf8Encode, type FuzjayError } from '@fuzjay/protocol'
import { aeadOpen, aeadSeal, digest, randomBytes, type Sealed } from '../primitives/index.js'

/**
 * A recovery code is 160 random bits shown as 32 Crockford base32 characters in groups of 4
 * (e.g. `7K2Q-…`). Because it is already high-entropy, no slow KDF is needed to derive its key.
 * Crockford base32 has no I, L, O or U, so it is easy to read aloud and copy by hand.
 */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const CODE_BYTES = 20
const CODE_CHARS = 32
const AD = utf8Encode('fuzjay/recovery-wrap/v1')
const KEK_DOMAIN = utf8Encode('fuzjay/recovery-kek/v1')

type CodeError = FuzjayError<'FJ-CRYPTO-003'>

export function generateRecoveryCode(): string {
  const bytes = randomBytes(CODE_BYTES)
  let bits = 0
  let acc = 0
  let out = ''
  for (const b of bytes) {
    acc = (acc << 8) | b
    bits += 8
    while (bits >= 5) {
      bits -= 5
      out += ALPHABET.charAt((acc >> bits) & 31)
    }
  }
  return (out.match(/.{4}/g) ?? []).join('-')
}

/** Accepts lower case, spaces and dashes, and the usual look-alikes (I/L → 1, O → 0). */
export function parseRecoveryCode(input: string): Result<Uint8Array, CodeError> {
  const clean = input.toUpperCase().replace(/[\s-]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0')
  if (clean.length !== CODE_CHARS || !/^[0-9A-HJKMNP-TV-Z]+$/.test(clean)) {
    return err(fuzjayError('FJ-CRYPTO-003', `expected ${String(CODE_CHARS)} base32 characters`))
  }
  const out = new Uint8Array(CODE_BYTES)
  let bits = 0
  let acc = 0
  let o = 0
  for (const c of clean) {
    acc = (acc << 5) | ALPHABET.indexOf(c)
    bits += 5
    if (bits >= 8) {
      bits -= 8
      out[o++] = (acc >> bits) & 0xff
    }
  }
  return ok(out)
}

const kekFor = (code: Uint8Array): Uint8Array => digest(concatBytes([KEK_DOMAIN, code]))

export const wrapWithRecoveryCode = (secret: Uint8Array, code: Uint8Array): Sealed =>
  aeadSeal(kekFor(code), secret, AD)

export function unwrapWithRecoveryCode(
  sealed: Sealed,
  code: Uint8Array,
): Result<Uint8Array, FuzjayError<'FJ-CRYPTO-004'>> {
  const secret = aeadOpen(kekFor(code), sealed, AD)
  return secret === null ? err(fuzjayError('FJ-CRYPTO-004')) : ok(secret)
}
