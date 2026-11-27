import { err, ok, type Brand, type Result } from '@fuzjay/std'
import { fuzjayError, type FuzjayError } from '../errors/index.js'

/**
 * A path expressed relative to a well-known root, so it means the same thing on every device
 * and every OS. Always uses `/` separators.
 *
 *   {project}/src/app.ts      inside the project
 *   {home}/.config/tool.json  inside the user's home directory
 */
export type PortablePath = Brand<string, 'PortablePath'>

export type PathRoot = 'project' | 'home'

export interface ParsedPortablePath {
  readonly root: PathRoot
  readonly segments: readonly string[]
}

export const PATH_ROOT_TOKENS: Readonly<Record<PathRoot, string>> = {
  project: '{project}',
  home: '{home}',
}

const BAD_SEGMENT = /[\\/]|^\.\.?$|^$/

export function portablePath(root: PathRoot, segments: readonly string[]): PortablePath {
  return (PATH_ROOT_TOKENS[root] + segments.map((s) => `/${s}`).join('')) as PortablePath
}

export function parsePortablePath(
  raw: string,
): Result<ParsedPortablePath, FuzjayError<'FJ-PROTO-005'>> {
  const root = (Object.keys(PATH_ROOT_TOKENS) as PathRoot[]).find((r) =>
    raw.startsWith(PATH_ROOT_TOKENS[r]),
  )
  if (root === undefined) return err(fuzjayError('FJ-PROTO-005', `unknown root in "${raw}"`))
  const rest = raw.slice(PATH_ROOT_TOKENS[root].length)
  if (rest !== '' && !rest.startsWith('/')) return err(fuzjayError('FJ-PROTO-005', raw))
  const segments = rest === '' ? [] : rest.slice(1).split('/')
  return segments.some((s) => BAD_SEGMENT.test(s))
    ? err(fuzjayError('FJ-PROTO-005', `unsafe segment in "${raw}"`))
    : ok({ root, segments })
}
