import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { canonicalJson, type Json } from './canonical-json.js'

const KEY_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

const jsonArbitrary: fc.Arbitrary<Json> = fc.letrec<{ value: Json }>((tie) => ({
  value: fc.oneof(
    { depthSize: 'small', maxDepth: 4 },
    fc.constant(null),
    fc.boolean(),
    fc.integer({ min: -1_000_000, max: 1_000_000 }),
    fc.string({ maxLength: 8 }),
    fc.array(tie('value'), { maxLength: 4 }),
    fc.dictionary(
      fc.string({ minLength: 1, maxLength: 4, unit: fc.constantFrom(...Array.from(KEY_CHARS)) }),
      tie('value'),
      { maxKeys: 4 },
    ),
  ),
})).value

/** Deterministic PRNG so a failing case is reproducible from fast-check's seed. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }
}

/** Rebuild objects with their keys in a random order, recursively; arrays keep their order. */
function shuffled(value: Json, random: () => number): Json {
  if (Array.isArray(value)) {
    const items = value as readonly Json[]
    return items.map((item) => shuffled(item, random))
  }
  if (value === null || typeof value !== 'object') return value
  const record = value as Readonly<Record<string, Json>>
  const keys = Object.keys(record)
  for (let i = keys.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    const current = keys[i]
    const other = keys[j]
    if (current !== undefined && other !== undefined) {
      keys[i] = other
      keys[j] = current
    }
  }
  const result: Record<string, Json> = {}
  for (const key of keys) {
    const child = record[key]
    if (child !== undefined) result[key] = shuffled(child, random)
  }
  return result
}

describe('canonicalJson invariants', () => {
  it('is unchanged when object keys are shuffled recursively', () => {
    fc.assert(
      fc.property(jsonArbitrary, fc.integer({ min: 0, max: 2 ** 31 - 1 }), (value, seed) => {
        expect(canonicalJson(shuffled(value, seededRandom(seed)))).toBe(canonicalJson(value))
      }),
    )
  })

  it('round trips JSON-safe values through JSON.parse', () => {
    fc.assert(
      fc.property(jsonArbitrary, (value) => {
        const parsed: unknown = JSON.parse(canonicalJson(value))
        expect(parsed).toEqual(value)
      }),
    )
  })

  it('produces stable output when parsed and canonicalized again', () => {
    fc.assert(
      fc.property(jsonArbitrary, (value) => {
        const once = canonicalJson(value)
        const twice = canonicalJson(JSON.parse(once) as Json)
        expect(twice).toBe(once)
      }),
    )
  })
})
