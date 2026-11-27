import { describe, expect, it } from 'vitest'
import { canonicalJson, type Json } from './canonical-json.js'

describe('canonicalJson key order', () => {
  it('sorts object keys', () => {
    expect(canonicalJson({ b: 1, a: 2 })).toBe('{"a":2,"b":1}')
  })

  it('sorts nested object keys recursively', () => {
    expect(canonicalJson({ z: 1, a: { d: 2, c: { b: 1, a: 2 } } })).toBe(
      '{"a":{"c":{"a":2,"b":1},"d":2},"z":1}',
    )
  })

  it('produces the same output for objects built in a different key order', () => {
    const first = { version: 1, ids: { device: 'd', project: 'p' }, flags: [true, false] }
    const second = { flags: [true, false], ids: { project: 'p', device: 'd' }, version: 1 }
    expect(canonicalJson(first)).toBe(canonicalJson(second))
  })

  it('emits no insignificant whitespace', () => {
    expect(canonicalJson({ a: [1, 2], b: { c: true } })).toBe('{"a":[1,2],"b":{"c":true}}')
  })
})

describe('canonicalJson arrays and scalars', () => {
  it('keeps array order', () => {
    expect(canonicalJson([3, 1, 2])).toBe('[3,1,2]')
  })

  it('keeps array order while sorting objects inside the array', () => {
    expect(canonicalJson([{ b: 1, a: 2 }, { d: 3, c: 4 }])).toBe('[{"a":2,"b":1},{"c":4,"d":3}]')
  })

  it('encodes scalars and escapes strings like JSON', () => {
    expect(canonicalJson(null)).toBe('null')
    expect(canonicalJson(true)).toBe('true')
    expect(canonicalJson(0)).toBe('0')
    expect(canonicalJson('a"b')).toBe('"a\\"b"')
  })

  it('encodes empty containers', () => {
    expect(canonicalJson({})).toBe('{}')
    expect(canonicalJson([])).toBe('[]')
  })
})

describe('canonicalJson undefined properties', () => {
  it('omits undefined properties', () => {
    const value = { a: 1, b: undefined, c: 'kept' } as unknown as Json
    expect(canonicalJson(value)).toBe('{"a":1,"c":"kept"}')
  })

  it('omits undefined properties recursively', () => {
    const value = { a: { b: undefined, c: 2 }, d: undefined } as unknown as Json
    expect(canonicalJson(value)).toBe('{"a":{"c":2}}')
  })

  it('keeps a nested object empty when all of its properties are undefined', () => {
    const value = { a: { b: undefined }, c: 1 } as unknown as Json
    expect(canonicalJson(value)).toBe('{"a":{},"c":1}')
  })
})

describe('canonicalJson rejects non-finite numbers', () => {
  const nonFinite = [
    { name: 'NaN', value: Number.NaN },
    { name: 'Infinity', value: Number.POSITIVE_INFINITY },
    { name: '-Infinity', value: Number.NEGATIVE_INFINITY },
  ]

  for (const { name, value } of nonFinite) {
    it(`throws TypeError for top-level ${name}`, () => {
      expect(() => canonicalJson(value)).toThrow(TypeError)
    })

    it(`throws TypeError for ${name} inside an array`, () => {
      expect(() => canonicalJson([1, value])).toThrow(TypeError)
    })

    it(`throws TypeError for ${name} inside a nested object`, () => {
      expect(() => canonicalJson({ outer: { inner: value } })).toThrow(TypeError)
    })
  }
})

describe('canonicalJson special object keys', () => {
  // Known bug: sortKeys copies keys into a plain object literal, so an own "__proto__" key
  // runs the prototype setter instead of creating an own property and is silently dropped.
  it('preserves an own "__proto__" key', () => {
    const value = JSON.parse('{"__proto__":1,"a":2}') as Json
    expect(canonicalJson(value)).toBe('{"__proto__":1,"a":2}')
  })

  it('keeps a normal own key named "constructor"', () => {
    const value = JSON.parse('{"constructor":1,"a":2}') as Json
    expect(canonicalJson(value)).toBe('{"a":2,"constructor":1}')
  })

  // Known bug: JavaScript enumerates integer-index keys in ascending numeric order before
  // other keys, so JSON.stringify overrides the sorted insertion order. The output is not
  // lexicographically sorted ("2" comes before "10"), unlike canonical JSON.
  it('sorts integer-like keys lexicographically', () => {
    const value = JSON.parse('{"10":1,"2":2,"a":3}') as Json
    expect(canonicalJson(value)).toBe('{"10":1,"2":2,"a":3}')
  })
})
