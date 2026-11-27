import { err, ok, type Result } from '@fuzjay/std'
import { fuzjayError, utf8Encode, type FuzjayError } from '@fuzjay/protocol'
import { aeadOpen, aeadSeal, randomBytes, type Sealed } from '../primitives/index.js'
import { lib } from '../sodium/index.js'

/** Argon2id cost. Stored with the wrap so parameters can be raised later without breaking old vaults. */
export interface KdfParams {
  readonly opsLimit: number
  readonly memLimit: number
}

export interface PasswordWrap {
  readonly salt: Uint8Array
  readonly kdf: KdfParams
  readonly sealed: Sealed
}

const AD = utf8Encode('fuzjay/password-wrap/v1')

/** libsodium's MODERATE profile (~256 MiB, ~0.7 s): the cost an attacker pays per password guess. */
export function moderateKdf(): KdfParams {
  const s = lib()
  return { opsLimit: s.crypto_pwhash_OPSLIMIT_MODERATE, memLimit: s.crypto_pwhash_MEMLIMIT_MODERATE }
}

/** The cheapest allowed profile. For tests only. */
export function minimalKdf(): KdfParams {
  const s = lib()
  return { opsLimit: s.crypto_pwhash_OPSLIMIT_MIN, memLimit: s.crypto_pwhash_MEMLIMIT_MIN }
}

function deriveKek(password: string, salt: Uint8Array, kdf: KdfParams): Uint8Array {
  const s = lib()
  return s.crypto_pwhash(32, password, salt, kdf.opsLimit, kdf.memLimit, s.crypto_pwhash_ALG_ARGON2ID13)
}

export function wrapWithPassword(secret: Uint8Array, password: string, kdf: KdfParams): PasswordWrap {
  const salt = randomBytes(lib().crypto_pwhash_SALTBYTES)
  return { salt, kdf, sealed: aeadSeal(deriveKek(password, salt, kdf), secret, AD) }
}

export function unwrapWithPassword(
  wrap: PasswordWrap,
  password: string,
): Result<Uint8Array, FuzjayError<'FJ-CRYPTO-004'>> {
  const secret = aeadOpen(deriveKek(password, wrap.salt, wrap.kdf), wrap.sealed, AD)
  return secret === null ? err(fuzjayError('FJ-CRYPTO-004')) : ok(secret)
}
