import { describe, expect, it } from 'vitest'
import { rewriteJsonFields } from './json-fields.js'

const upper = (value: string): string => value.toUpperCase()

describe('rewriteJsonFields', () => {
  it('rewrites a dotted string field', () => {
    const record = JSON.stringify({ payload: { cwd: '/work/demo' }, type: 'session_meta' })
    expect(rewriteJsonFields(record, ['payload.cwd'], () => '{project}')).toBe(
      JSON.stringify({ payload: { cwd: '{project}' }, type: 'session_meta' }),
    )
  })

  it('rewrites a field inside every element of an object array', () => {
    const record = JSON.stringify({ message: { content: [{ input: { file_path: '/a' } }, { input: {} }] } })
    const output = rewriteJsonFields(record, ['message.content[].input.file_path'], () => '{project}/a')
    expect(output).toContain('"{project}/a"')
  })

  it('rewrites every string element of an array', () => {
    const record = JSON.stringify({ payload: { runtime_workspace_roots: ['/work/demo', '/work/demo/pkg'] } })
    const output = rewriteJsonFields(record, ['payload.runtime_workspace_roots[]'], (value) => value.replace('/work/demo', '{project}'))
    expect(JSON.parse(output)).toEqual({ payload: { runtime_workspace_roots: ['{project}', '{project}/pkg'] } })
  })

  it('returns records unchanged byte for byte when nothing matches', () => {
    const untouched = '{ "type" : "user" }'
    expect(rewriteJsonFields(untouched, ['payload.cwd'], upper)).toBe(untouched)
    expect(rewriteJsonFields('raw line', ['payload.cwd'], upper)).toBe('raw line')
  })
})
