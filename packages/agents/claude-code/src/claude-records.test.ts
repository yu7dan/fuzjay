import { describe, expect, it } from 'vitest'
import type { PathMap } from '@fuzjay/contracts'
import { claudeCodeAdapter } from './claude-code-adapter.js'

const SESSION = '0f1e2d3c-4b5a-4968-8778-695a4b3c2d1e'
const POSIX: PathMap = { os: 'linux', project: '/work/demo', home: '/home/alice' }
const WIN32: PathMap = {
  os: 'win32',
  project: 'C:\\Users\\alice\\proj',
  home: 'C:\\Users\\alice',
}

const posixRecord = (): string =>
  JSON.stringify({
    sessionId: SESSION,
    type: 'assistant',
    cwd: '/work/demo/src',
    message: {
      role: 'assistant',
      content: [
        {
          type: 'tool_use',
          input: {
            file_path: '/work/demo/src/app.ts',
            path: '/home/alice/.config/tool.json',
            notebook_path: '/work/demo/notebooks/n.ipynb',
          },
        },
      ],
    },
    toolUseResult: { file: { filePath: '/work/demo/src/app.ts' }, filePath: '/home/alice/notes.txt' },
  })

const win32Record = (): string =>
  JSON.stringify({
    sessionId: SESSION,
    type: 'assistant',
    cwd: 'c:\\users\\ALICE\\proj\\src',
    message: {
      role: 'assistant',
      content: [
        {
          type: 'tool_use',
          input: {
            file_path: 'C:/Users/Alice/proj/src/app.ts',
            path: 'C:\\Users\\ALICE\\.config\\tool.json',
            notebook_path: 'C:\\Users\\Alice\\proj\\n.ipynb',
          },
        },
      ],
    },
    toolUseResult: { file: { filePath: 'C:\\Users\\alice\\proj\\a.ts' }, filePath: 'C:\\Users\\alice\\b.txt' },
  })

describe('Claude Code records', () => {
  it('converts every path field to portable form and back on POSIX', () => {
    const native = posixRecord()
    const portable = claudeCodeAdapter.toPortable(native, POSIX)
    expect(portable).not.toContain('/work/demo')
    expect(portable).not.toContain('/home/alice')
    expect(portable).toContain('{project}/src')
    expect(portable).toContain('{project}/src/app.ts')
    expect(portable).toContain('{home}/.config/tool.json')
    expect(portable).toContain('{project}/notebooks/n.ipynb')
    expect(portable).toContain('{home}/notes.txt')
    expect(claudeCodeAdapter.toNative(portable, POSIX)).toBe(native)
    expect(claudeCodeAdapter.toPortable(claudeCodeAdapter.toNative(portable, POSIX), POSIX)).toBe(portable)
  })

  it('matches Windows prefixes case-insensitively and accepts both separators', () => {
    const native = win32Record()
    const portable = claudeCodeAdapter.toPortable(native, WIN32)
    expect(portable).toContain('{project}/src')
    expect(portable).toContain('{project}/src/app.ts')
    expect(portable).toContain('{home}/.config/tool.json')
    expect(portable).toContain('{project}/n.ipynb')
    expect(portable).toContain('{project}/a.ts')
    expect(portable).toContain('{home}/b.txt')
    const roundTripped = claudeCodeAdapter.toNative(portable, WIN32)
    expect(roundTripped).toContain(JSON.stringify('C:\\Users\\alice\\proj\\src').slice(1, -1))
    expect(claudeCodeAdapter.toPortable(roundTripped, WIN32)).toBe(portable)
  })

  it('returns records without paths byte-identical', () => {
    const untouched = `{ "sessionId": "${SESSION}", "type" : "user" }`
    expect(claudeCodeAdapter.toPortable(untouched, POSIX)).toBe(untouched)
    expect(claudeCodeAdapter.toNative(untouched, POSIX)).toBe(untouched)
  })

  it('leaves non-JSON lines unchanged', () => {
    const plain = 'not a json record {'
    expect(claudeCodeAdapter.toPortable(plain, POSIX)).toBe(plain)
    expect(claudeCodeAdapter.toNative(plain, POSIX)).toBe(plain)
  })

  it('rebases only the session id fields', () => {
    const first = JSON.stringify({ sessionId: SESSION, type: 'user', cwd: '/work/demo' })
    const second = JSON.stringify({ type: 'assistant', message: { role: 'assistant' } })
    const plain = 'raw line'
    const output = claudeCodeAdapter.rebaseRecords?.([first, second, plain], 'new-session') ?? []
    expect(output).toEqual([
      JSON.stringify({ sessionId: 'new-session', type: 'user', cwd: '/work/demo' }),
      second,
      plain,
    ])
  })

  it('resumes in the session directory with the detected environment', () => {
    const command = claudeCodeAdapter.resumeCommand(
      { os: 'linux', version: '2.1.0', dataDir: '/home/alice/.claude', launchEnv: { CLAUDE_CONFIG_DIR: '/home/alice/.claude' } },
      { agent: claudeCodeAdapter.kind, nativeId: SESSION },
      '/work/demo',
    )
    expect(command).toEqual({
      program: 'claude',
      args: ['--resume', SESSION],
      cwd: '/work/demo',
      env: { CLAUDE_CONFIG_DIR: '/home/alice/.claude' },
    })
  })
})
