import { describe, expect, it } from 'vitest'
import type { PathMap } from '@fuzjay/contracts'
import { codexAdapter } from './codex-adapter.js'

const SESSION = '0f1e2d3c-4b5a-4968-8778-695a4b3c2d1e'
const POSIX: PathMap = { os: 'linux', project: '/work/demo', home: '/home/alice' }
const WIN32: PathMap = {
  os: 'win32',
  project: 'C:\\Users\\alice\\proj',
  home: 'C:\\Users\\alice',
}

const posixRecords = (): readonly string[] => [
  JSON.stringify({
    timestamp: '2026-11-28T09:08:07.000Z',
    type: 'session_meta',
    payload: {
      id: SESSION,
      cwd: '/work/demo',
      runtime_workspace_roots: ['/work/demo', '/work/demo/packages'],
      originator: 'codex_cli_ts',
    },
  }),
  JSON.stringify({
    timestamp: '2026-11-28T09:08:08.000Z',
    type: 'turn_context',
    payload: { cwd: '/work/demo/src', model: 'gpt-5', effort: 'medium' },
  }),
  JSON.stringify({
    timestamp: '2026-11-28T09:08:09.000Z',
    type: 'response_item',
    payload: { content: [{ type: 'input_text', text: 'the file lives in /work/demo/src/app.ts' }] },
  }),
]

const win32Records = (): readonly string[] => [
  JSON.stringify({
    timestamp: '2026-11-28T09:08:07.000Z',
    type: 'session_meta',
    payload: {
      id: SESSION,
      cwd: 'c:\\users\\ALICE\\proj',
      runtime_workspace_roots: ['C:/Users/Alice/proj', 'C:\\Users\\Alice\\proj\\packages'],
      originator: 'codex_cli_ts',
    },
  }),
  JSON.stringify({
    timestamp: '2026-11-28T09:08:08.000Z',
    type: 'turn_context',
    payload: { cwd: 'C:\\Users\\ALICE\\proj\\src', model: 'gpt-5' },
  }),
]

describe('Codex records', () => {
  it('converts session_meta and turn_context paths and back on POSIX', () => {
    const [meta, turn] = posixRecords()
    const portableMeta = codexAdapter.toPortable(meta ?? '', POSIX)
    const portableTurn = codexAdapter.toPortable(turn ?? '', POSIX)
    expect(portableMeta).toContain('"cwd":"{project}"')
    expect(portableMeta).toContain('"{project}/packages"')
    expect(portableTurn).toContain('"cwd":"{project}/src"')
    expect(codexAdapter.toNative(portableMeta, POSIX)).toBe(meta)
    expect(codexAdapter.toNative(portableTurn, POSIX)).toBe(turn)
    expect(codexAdapter.toPortable(codexAdapter.toNative(portableMeta, POSIX), POSIX)).toBe(portableMeta)
  })

  it('rewrites project paths mentioned in free text, so every device reads its own paths', () => {
    const [, , message] = posixRecords()
    const portable = codexAdapter.toPortable(message ?? '', POSIX)
    expect(portable).toContain('the file lives in {project}/src/app.ts')
    expect(codexAdapter.toNative(portable, POSIX)).toBe(message)
  })

  it('leaves records without paths byte-identical', () => {
    const untouched = `{ "type" : "event_msg", "payload" : { "n" : 1 } }`
    expect(codexAdapter.toPortable(untouched, POSIX)).toBe(untouched)
    expect(codexAdapter.toPortable('raw line', POSIX)).toBe('raw line')
  })

  it('matches Windows prefixes case-insensitively and accepts both separators', () => {
    const [meta, turn] = win32Records()
    const portableMeta = codexAdapter.toPortable(meta ?? '', WIN32)
    const portableTurn = codexAdapter.toPortable(turn ?? '', WIN32)
    expect(portableMeta).toContain('"cwd":"{project}"')
    expect(portableMeta).toContain('"{project}/packages"')
    expect(portableTurn).toContain('"cwd":"{project}/src"')
    expect(codexAdapter.toNative(portableMeta, WIN32)).toContain(JSON.stringify('C:\\Users\\alice\\proj').slice(1, -1))
    expect(codexAdapter.toPortable(codexAdapter.toNative(portableMeta, WIN32), WIN32)).toBe(portableMeta)
  })

  it('rebases the session id only in session_meta records', () => {
    const records = [
      ...posixRecords(),
      JSON.stringify({ type: 'event_msg', payload: { id: 'keep-me', cwd: '/work/demo' } }),
      'raw line',
    ]
    const output = codexAdapter.rebaseRecords?.(records, 'new-session') ?? []
    expect(output).toHaveLength(5)
    const meta = JSON.parse(output[0] ?? '') as { type: string; payload: { id: string; cwd: string } }
    expect(meta.type).toBe('session_meta')
    expect(meta.payload.id).toBe('new-session')
    expect(meta.payload.cwd).toBe('/work/demo')
    expect(output[1]).toBe(records[1])
    expect(output[3]).toBe(records[3])
    expect(output[4]).toBe('raw line')
  })

  it('resumes with the detected data directory and environment', () => {
    const command = codexAdapter.resumeCommand(
      { os: 'linux', version: null, dataDir: '/home/alice/.codex', launchEnv: { CODEX_HOME: '/home/alice/.codex' } },
      { agent: codexAdapter.kind, nativeId: SESSION },
      '/work/demo',
    )
    expect(command).toEqual({
      program: 'codex',
      args: ['resume', SESSION],
      cwd: '/work/demo',
      env: { CODEX_HOME: '/home/alice/.codex' },
    })
  })
})
