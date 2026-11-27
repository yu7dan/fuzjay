import { describe, expect, it } from 'vitest'
import {
  parsePortablePath,
  PATH_ROOT_TOKENS,
  portablePath,
  type ParsedPortablePath,
} from './portable-path.js'

function expectParsed(raw: string, expected: ParsedPortablePath): void {
  const result = parsePortablePath(raw)
  expect(result.ok).toBe(true)
  if (!result.ok) throw new Error(`expected "${raw}" to be valid, got ${result.error.code}`)
  expect(result.value).toEqual(expected)
}

function expectRejected(raw: string): void {
  const result = parsePortablePath(raw)
  expect(result.ok).toBe(false)
  if (result.ok) throw new Error(`expected "${raw}" to be invalid, but parsing succeeded`)
  expect(result.error.code).toBe('FJ-PROTO-005')
}

describe('PATH_ROOT_TOKENS', () => {
  it('maps each root to its portable token', () => {
    expect(PATH_ROOT_TOKENS).toEqual({ project: '{project}', home: '{home}' })
  })
})

describe('portablePath', () => {
  it('renders a root without segments', () => {
    expect(portablePath('project', [])).toBe('{project}')
    expect(portablePath('home', [])).toBe('{home}')
  })

  it('renders one segment per path component', () => {
    expect(portablePath('project', ['src', 'app.ts'])).toBe('{project}/src/app.ts')
    expect(portablePath('home', ['.config', 'tool.json'])).toBe('{home}/.config/tool.json')
  })
})

describe('parsePortablePath', () => {
  it('parses a root alone as an empty segment list', () => {
    expectParsed('{project}', { root: 'project', segments: [] })
    expectParsed('{home}', { root: 'home', segments: [] })
  })

  it('parses roots with nested segments', () => {
    expectParsed('{project}/src/app.ts', { root: 'project', segments: ['src', 'app.ts'] })
    expectParsed('{home}/.config/tool.json', { root: 'home', segments: ['.config', 'tool.json'] })
  })

  it('keeps dots that are part of a name', () => {
    expectParsed('{project}/a.b/...', { root: 'project', segments: ['a.b', '...'] })
  })

  it('rejects an unknown root', () => {
    for (const raw of ['{workspace}/a', '{root}', 'project/a', '/a', '']) expectRejected(raw)
  })

  it('rejects a root without a following slash', () => {
    expectRejected('{project}x')
    expectRejected('{home}name')
    expectRejected('{projectx}/a')
  })

  it('rejects dot segments', () => {
    expectRejected('{project}/.')
    expectRejected('{project}/..')
    expectRejected('{home}/a/../b')
  })

  it('rejects empty segments', () => {
    expectRejected('{project}//a')
    expectRejected('{project}/a/')
    expectRejected('{project}/')
  })

  it('rejects backslashes inside a segment', () => {
    expectRejected('{project}/a\\b')
    expectRejected('{home}/a\\')
  })
})
