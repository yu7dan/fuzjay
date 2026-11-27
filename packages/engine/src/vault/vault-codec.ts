import { err, ok, type Result } from '@fuzjay/std'
import {
  canonicalJson,
  fromBase64Url,
  fuzjayError,
  toBase64Url,
  utf8Decode,
  utf8Encode,
  type FuzjayError,
  type Json,
} from '@fuzjay/protocol'
import type { PasswordWrap, Sealed } from '@fuzjay/crypto'
import * as v from 'valibot'

/** JSON codecs for vault files. Binary fields are base64url; documents are canonical JSON. */
type VaultError = FuzjayError<'FJ-VAULT-001'>

const b64 = v.pipe(
  v.string(),
  v.transform((s) => fromBase64Url(s)),
  v.custom<Uint8Array>((x) => x instanceof Uint8Array),
)
const sealedSchema = v.object({ v: v.literal(1), nonce: b64, ciphertext: b64 })
const passwordSchema = v.object({
  v: v.literal(1),
  salt: b64,
  opsLimit: v.number(),
  memLimit: v.number(),
  nonce: b64,
  ciphertext: b64,
})

export const encodeJson = (value: Json): Uint8Array => utf8Encode(canonicalJson(value))

export function decodeJson<T>(bytes: Uint8Array, schema: v.GenericSchema<unknown, T>, what: string): Result<T, VaultError> {
  try {
    const parsed = v.safeParse(schema, JSON.parse(utf8Decode(bytes)))
    return parsed.success ? ok(parsed.output) : err(fuzjayError('FJ-VAULT-001', `${what}: ${v.summarize(parsed.issues)}`))
  } catch {
    return err(fuzjayError('FJ-VAULT-001', `${what}: not UTF-8 JSON`))
  }
}

export const encodeSealed = (s: Sealed): Uint8Array =>
  encodeJson({ v: 1, nonce: toBase64Url(s.nonce), ciphertext: toBase64Url(s.ciphertext) })

export const decodeSealed = (bytes: Uint8Array): Result<Sealed, VaultError> => decodeJson(bytes, sealedSchema, 'sealed')

export const encodePasswordWrap = (w: PasswordWrap): Uint8Array =>
  encodeJson({
    v: 1,
    salt: toBase64Url(w.salt),
    opsLimit: w.kdf.opsLimit,
    memLimit: w.kdf.memLimit,
    nonce: toBase64Url(w.sealed.nonce),
    ciphertext: toBase64Url(w.sealed.ciphertext),
  })

export function decodePasswordWrap(bytes: Uint8Array): Result<PasswordWrap, VaultError> {
  const parsed = decodeJson(bytes, passwordSchema, 'password wrap')
  if (!parsed.ok) return parsed
  const p = parsed.value
  return ok({ salt: p.salt, kdf: { opsLimit: p.opsLimit, memLimit: p.memLimit }, sealed: { nonce: p.nonce, ciphertext: p.ciphertext } })
}

export { b64 as base64UrlSchema }
