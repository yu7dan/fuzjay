import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parsePortablePath, PATH_ROOT_TOKENS, portablePath, type PathRoot } from './portable-path.js'

const SEGMENT_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_ .{}'

const safeSegment = fc
  .string({ minLength: 1, maxLength: 8, unit: fc.constantFrom(...Array.from(SEGMENT_CHARS)) })
  .filter((segment) => segment !== '.' && segment !== '..')

const root = fc.constantFrom<PathRoot>('project', 'home')

describe('portablePath round trip', () => {
  it('restores the root and segments for every safe path', () => {
    fc.assert(
      fc.property(root, fc.array(safeSegment, { maxLength: 5 }), (pathRoot, segments) => {
        const encoded = portablePath(pathRoot, segments)
        expect(encoded.startsWith(PATH_ROOT_TOKENS[pathRoot])).toBe(true)
        expect(parsePortablePath(encoded)).toEqual({
          ok: true,
          value: { root: pathRoot, segments },
        })
      }),
    )
  })
})
