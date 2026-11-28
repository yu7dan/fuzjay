import type {
  ApiClient,
  ApiError,
  ApiMethod,
  ApiParams,
  ApiResult,
  MountedProjectInfo,
  SessionInfo,
} from '@fuzjay/api'
import { err, ok, type Result } from '@fuzjay/std'
import { describe, expect, it } from 'vitest'
import {
  NOT_A_PROJECT_TEXT,
  NOT_RUNNING_TEXT,
  runActivity,
  runSessions,
  type ToolDeps,
} from './tools.js'

type Reply = (method: ApiMethod, params: unknown) => Promise<Result<unknown, ApiError>>

/** The generic `call` cannot be implemented directly, so the fake narrows at the boundary. */
function fakeClient(reply: Reply): ApiClient {
  return {
    call: <M extends ApiMethod>(method: M, params: ApiParams<M>) =>
      reply(method, params) as Promise<Result<ApiResult<M>, ApiError>>,
    close: () => undefined,
  }
}

const deps = (client: ApiClient): ToolDeps => ({
  cwd: '/work/demo/src',
  connect: () => Promise.resolve(ok(client)),
})

const project = (id: string, root: string): MountedProjectInfo => ({ id, name: id, root })

const session = (overrides: Partial<SessionInfo>): SessionInfo => ({
  key: 'claude-code:0f1e2d3c',
  agent: 'claude-code',
  nativeId: '0f1e2d3c',
  file: '/home/alice/.claude/sessions/0f1e2d3c.jsonl',
  records: 12,
  divergentBranches: 1,
  title: null,
  turns: 0,
  lastAtMs: null,
  devices: [],
  ...overrides,
})

describe('fuzjay_activity tool', () => {
  it('asks for the read-only digest of the working directory with the character limit', async () => {
    const calls: { method: ApiMethod; params: unknown }[] = []
    const client = fakeClient((method, params) => {
      calls.push({ method, params })
      return Promise.resolve(
        ok({ text: 'Meanwhile in this project:\n• laptop · Codex (0f1e2d3c): ran pnpm test' }),
      )
    })
    const text = await runActivity(deps(client), { limit: 500 })
    expect(text).toContain('ran pnpm test')
    expect(calls).toEqual([
      { method: 'awareness.activity', params: { cwd: '/work/demo/src', limit: 500 } },
    ])
  })

  it('omits the limit when the caller did not set one', async () => {
    const calls: { method: ApiMethod; params: unknown }[] = []
    const client = fakeClient((method, params) => {
      calls.push({ method, params })
      return Promise.resolve(ok({ text: null }))
    })
    expect(await runActivity(deps(client), {})).toBe('No recent activity in this project.')
    expect(calls[0]?.params).toEqual({ cwd: '/work/demo/src' })
  })

  it('explains that Fuzjay is not running instead of failing the tool', async () => {
    const offline: ToolDeps = {
      cwd: '/work/demo/src',
      connect: () => Promise.resolve(err({ code: 'FJ-API-001', message: 'daemon not reachable' })),
    }
    expect(await runActivity(offline, {})).toBe(NOT_RUNNING_TEXT)
  })

  it('treats a closed daemon connection as not running', async () => {
    const client = fakeClient(() =>
      Promise.resolve(err({ code: 'FJ-API-002', message: 'daemon closed' })),
    )
    expect(await runActivity(deps(client), {})).toBe(NOT_RUNNING_TEXT)
  })
})

describe('fuzjay_sessions tool', () => {
  it('resolves the most specific mounted project and renders a compact table', async () => {
    const calls: { method: ApiMethod; params: unknown }[] = []
    const client = fakeClient((method, params) => {
      calls.push({ method, params })
      if (method === 'projects.list') {
        return Promise.resolve(
          ok({
            mounted: [project('outer', '/work'), project('inner', '/work/demo')],
            available: [],
          }),
        )
      }
      return Promise.resolve(
        ok([
          session({}),
          session({
            key: 'codex:abc',
            agent: 'codex',
            nativeId: 'abc',
            records: 3,
            divergentBranches: 0,
            file: null,
          }),
        ]),
      )
    })
    const text = await runSessions(deps(client))
    expect(calls.map((call) => call.method)).toEqual(['projects.list', 'sessions.list'])
    expect(calls[1]?.params).toEqual({ projectId: 'inner' })
    const lines = text.split('\n')
    expect(lines[0]).toContain('AGENT')
    expect(lines[0]).toContain('LOCAL FILE')
    expect(lines[1]).toContain('claude-code')
    expect(lines[1]).toContain('0f1e2d3c')
    expect(lines[2]).toContain('-')
  })

  it('says so when the working directory belongs to no project', async () => {
    const client = fakeClient(() =>
      Promise.resolve(ok({ mounted: [project('other', '/elsewhere')], available: [] })),
    )
    expect(await runSessions(deps(client))).toBe(NOT_A_PROJECT_TEXT)
  })

  it('says so when the project has no sessions', async () => {
    const client = fakeClient((method) =>
      Promise.resolve(
        method === 'projects.list'
          ? ok({ mounted: [project('demo', '/work/demo')], available: [] })
          : ok([]),
      ),
    )
    expect(await runSessions(deps(client))).toBe('No agent sessions found for this project.')
  })

  it('reports other API errors without turning them into MCP errors', async () => {
    const client = fakeClient(() =>
      Promise.resolve(err({ code: 'FJ-LOG-003', message: 'broken log' })),
    )
    expect(await runSessions(deps(client))).toBe(
      'Fuzjay returned an error (FJ-LOG-003): broken log',
    )
  })
})
