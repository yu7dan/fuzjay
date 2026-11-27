import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fromBase64Url, toBase64Url } from './bytes.js'

describe('base64url round trip', () => {
  it('restores every byte array of 0 to 300 bytes', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 300 }), (bytes) => {
        const text = toBase64Url(bytes)
        expect(text).toMatch(/^[A-Za-z0-9_-]*$/)
        expect(text).not.toContain('=')
        const restored = fromBase64Url(text)
        expect(restored).not.toBeNull()
        expect(restored).toEqual(bytes)
      }),
    )
  })
})
