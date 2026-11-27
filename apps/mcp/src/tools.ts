import { isAbsolute, relative } from 'node:path'
import type { ApiClient, ApiError, MountedProjectInfo, SessionInfo } from '@fuzjay/api'
import type { Result } from '@fuzjay/std'

export interface ToolDeps {
  /** The project is resolved from here, like an agent's working directory. */
  readonly cwd: string
  /** Opens a fresh connection per tool call, so a restarted daemon is picked up. */
  readonly connect: () => Promise<Result<ApiClient, ApiError>>
}

export interface ActivityInput {
  readonly limit?: number
}

/** Shown instead of an MCP error: a missing daemon is a normal state, not a tool failure. */
export const NOT_RUNNING_TEXT =
  'Fuzjay is not running on this device, so shared activity is unavailable. Start Fuzjay and try again.'
export const NOT_A_PROJECT_TEXT = 'This directory is not part of a Fuzjay project on this device.'

const UNREACHABLE = new Set(['FJ-API-001', 'FJ-API-002'])

function failureText(error: ApiError): string {
  return UNREACHABLE.has(error.code)
    ? NOT_RUNNING_TEXT
    : `Fuzjay returned an error (${error.code}): ${error.message}`
}

async function withClient(
  deps: ToolDeps,
  run: (client: ApiClient) => Promise<string>,
): Promise<string> {
  const client = await deps.connect()
  if (!client.ok) return NOT_RUNNING_TEXT
  try {
    return await run(client.value)
  } finally {
    client.value.close()
  }
}

/** Recent activity across devices and sessions; read-only, so repeated calls are harmless. */
export async function runActivity(deps: ToolDeps, input: ActivityInput): Promise<string> {
  return withClient(deps, async (client) => {
    const reply = await client.call('awareness.activity', {
      cwd: deps.cwd,
      ...(input.limit === undefined ? {} : { limit: input.limit }),
    })
    if (!reply.ok) return failureText(reply.error)
    return reply.value.text ?? 'No recent activity in this project.'
  })
}

const contains = (root: string, cwd: string): boolean => {
  const rel = relative(root, cwd)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

/** The most specific mounted root containing the working directory. */
function projectFor(
  mounted: readonly MountedProjectInfo[],
  cwd: string,
): MountedProjectInfo | undefined {
  return [...mounted]
    .filter((project) => contains(project.root, cwd))
    .sort((a, b) => b.root.length - a.root.length)[0]
}

const HEADERS = ['AGENT', 'SESSION', 'RECORDS', 'DIVERGED', 'LOCAL FILE'] as const

function rowFor(session: SessionInfo): readonly string[] {
  return [
    session.agent,
    session.nativeId,
    String(session.records),
    String(session.divergentBranches),
    session.file ?? '-',
  ]
}

function sessionsTable(sessions: readonly SessionInfo[]): string {
  if (sessions.length === 0) return 'No agent sessions found for this project.'
  const rows = sessions.map(rowFor)
  const widths = HEADERS.map((header, column) =>
    Math.max(header.length, ...rows.map((row) => row[column]?.length ?? 0)),
  )
  const line = (cells: readonly string[]): string =>
    cells
      .map((cell, column) =>
        column === cells.length - 1 ? cell : cell.padEnd(widths[column] ?? 0),
      )
      .join('  ')
  return [line(HEADERS), ...rows.map(line)].join('\n')
}

/** Sessions of the project containing the working directory, across every device. */
export async function runSessions(deps: ToolDeps): Promise<string> {
  return withClient(deps, async (client) => {
    const projects = await client.call('projects.list', {})
    if (!projects.ok) return failureText(projects.error)
    const project = projectFor(projects.value.mounted, deps.cwd)
    if (project === undefined) return NOT_A_PROJECT_TEXT
    const sessions = await client.call('sessions.list', { projectId: project.id })
    if (!sessions.ok) return failureText(sessions.error)
    return sessionsTable(sessions.value)
  })
}
