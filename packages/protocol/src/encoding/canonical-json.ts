/**
 * Canonical JSON: object keys sorted by UTF-16 code units (as in RFC 8785), no insignificant
 * whitespace. Two semantically equal values always produce the same string, so the output can be
 * hashed and signed. Used for every signed or content-addressed structure in the protocol.
 *
 * Serialization is explicit rather than via an intermediate object: `JSON.stringify` would put
 * integer-like keys first regardless of insertion order, and assigning `__proto__` into an object
 * literal would silently drop it.
 */
export type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json }

export function canonicalJson(value: Json): string {
  if (value === null || typeof value !== 'object') return primitive(value)
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  const record = value as Readonly<Record<string, Json | undefined>>
  const members = Object.keys(record)
    .sort()
    .flatMap((key) => {
      const child = record[key]
      return child === undefined ? [] : [`${JSON.stringify(key)}:${canonicalJson(child)}`]
    })
  return `{${members.join(',')}}`
}

function primitive(value: null | boolean | number | string): string {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new TypeError(`canonical JSON cannot encode ${String(value)}`)
  }
  return JSON.stringify(value)
}
