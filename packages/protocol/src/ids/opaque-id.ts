import { err, ok, type Brand, type Result } from '@fuzjay/std'
import { fuzjayError, type ErrorCode, type FuzjayError } from '../errors/index.js'

const OPAQUE_ID = /^[a-z0-9]{16,64}$/
const DIGEST = /^[0-9a-f]{64}$/

export type IdParser<B extends string, C extends ErrorCode> = (
  raw: string,
) => Result<Brand<string, B>, FuzjayError<C>>

function parserFor<B extends string, C extends ErrorCode>(
  pattern: RegExp,
  expectation: string,
  code: C,
): IdParser<B, C> {
  return (raw) =>
    pattern.test(raw)
      ? ok(raw as Brand<string, B>)
      : err(fuzjayError(code, `expected ${expectation}, got "${raw}"`))
}

/** Opaque identifiers (devices, projects): 16–64 lowercase letters or digits, compared lexicographically. */
export const opaqueIdParser = <B extends string, C extends ErrorCode>(code: C): IdParser<B, C> =>
  parserFor<B, C>(OPAQUE_ID, '16-64 lowercase letters or digits', code)

/** 32-byte digests (segment hashes, record IDs, chunk IDs) rendered as lowercase hex. */
export const digestParser = <B extends string>(): IdParser<B, 'FJ-PROTO-003'> =>
  parserFor<B, 'FJ-PROTO-003'>(DIGEST, '64 lowercase hex characters', 'FJ-PROTO-003')
