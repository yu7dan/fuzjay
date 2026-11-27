import { describe, expect, it } from 'vitest'
import { andThen, err, map, mapErr, ok, unwrapOr, type Result } from './result.js'

describe('ok and err', () => {
  it('ok wraps a success value', () => {
    expect(ok(42)).toEqual({ ok: true, value: 42 })
  })

  it('err wraps an error value', () => {
    expect(err('boom')).toEqual({ ok: false, error: 'boom' })
  })
})

describe('map', () => {
  it('transforms the value on success', () => {
    expect(map(ok(2), (n) => n * 3)).toEqual({ ok: true, value: 6 })
  })

  it('passes a failure through unchanged and does not call the mapping function', () => {
    let called = false
    const result = map(err('boom'), () => {
      called = true
      return 0
    })
    expect(result).toEqual({ ok: false, error: 'boom' })
    expect(called).toBe(false)
  })
})

describe('mapErr', () => {
  it('transforms the error on failure', () => {
    expect(mapErr(err('boom'), (message) => message.length)).toEqual({
      ok: false,
      error: 4,
    })
  })

  it('passes a success through unchanged and does not call the mapping function', () => {
    let called = false
    const success: Result<number, string> = ok(1)
    const result = mapErr(success, (message: string) => {
      called = true
      return message.toUpperCase()
    })
    expect(result).toBe(success)
    expect(called).toBe(false)
  })
})

describe('andThen', () => {
  it('chains the next successful operation on success', () => {
    expect(andThen(ok(2), (n) => ok(n * 10))).toEqual({ ok: true, value: 20 })
  })

  it('short-circuits when the previous step fails and does not call the next function', () => {
    let called = false
    const result = andThen(err('first'), () => {
      called = true
      return ok(1)
    })
    expect(result).toEqual({ ok: false, error: 'first' })
    expect(called).toBe(false)
  })

  it('returns that error when the next step fails', () => {
    expect(andThen(ok(2), () => err('second'))).toEqual({ ok: false, error: 'second' })
  })
})

describe('unwrapOr', () => {
  it('returns the inner value on success', () => {
    expect(unwrapOr(ok(5), 0)).toBe(5)
  })

  it('returns the fallback value on failure', () => {
    expect(unwrapOr(err('boom'), 0)).toBe(0)
  })
})
