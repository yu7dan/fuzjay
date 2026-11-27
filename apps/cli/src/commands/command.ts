import { realpath } from 'node:fs/promises'
import { sep } from 'node:path'
import type { ApiClient, ApiMethod, ApiParams, ApiResult } from '@fuzjay/api'
import { fail } from '../terminal.js'

export interface CliArgs {
  readonly positionals: readonly string[]
  readonly flags: Readonly<Record<string, string | boolean | undefined>>
}

export interface CliContext {
  readonly client: ApiClient
  readonly args: CliArgs
}

export type Command = (cli: CliContext) => Promise<void>

/** Call the daemon; on failure print the error code and message and exit. */
export async function call<M extends ApiMethod>(cli: CliContext, method: M, params: ApiParams<M>): Promise<ApiResult<M>> {
  const result = await cli.client.call(method, params)
  return result.ok ? result.value : fail(`${result.error.message} (${result.error.code})`)
}

export const flag = (cli: CliContext, name: string): string | undefined => {
  const value = cli.args.flags[name]
  return typeof value === 'string' ? value : undefined
}

/** `--project`, or the mounted project that contains the current directory. */
export async function currentProject(cli: CliContext): Promise<string> {
  const explicit = flag(cli, 'project')
  if (explicit !== undefined) return explicit
  const here = await realpath(process.cwd())
  const { mounted } = await call(cli, 'projects.list', {})
  const match = mounted.find((m) => here === m.root || here.startsWith(m.root + sep))
  return match?.id ?? fail('Not inside a Fuzjay project. Use --project <id> or cd into a project.')
}
