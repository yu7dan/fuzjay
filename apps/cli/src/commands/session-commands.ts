import { spawn } from 'node:child_process'
import { fail, print, style, table } from '../terminal.js'
import { call, currentProject, type CliContext, type Command } from './command.js'

export const sessions: Command = async (cli) => {
  const projectId = await currentProject(cli)
  const list = await call(cli, 'sessions.list', { projectId })
  if (list.length === 0) {
    print('No sessions in this project yet.')
    return
  }
  table([
    ['SESSION', 'AGENT', 'RECORDS', 'HERE', ''],
    ...list.map((s) => [
      s.nativeId.slice(0, 8),
      s.agent,
      String(s.records),
      s.file === null ? style.dim('not yet') : style.green('yes'),
      s.divergentBranches > 0 ? style.yellow(`${String(s.divergentBranches)} diverged branch(es)`) : '',
    ]),
  ])
  print()
  print(style.dim(`Continue one with: fuzjay resume <session>`))
}

/** Warn (but never block) when the session's agent cannot reach a model on this device. */
async function warnIfAgentNotReady(cli: CliContext, projectId: string, key: string): Promise<void> {
  const list = await call(cli, 'sessions.list', { projectId })
  const session = list.find((s) => s.key === key || s.nativeId === key || s.nativeId.startsWith(key))
  if (session === undefined) return
  const found = (await call(cli, 'agents.access', {})).find((a) => a.agent === session.agent)
  if (found === undefined || found.access.ready) return
  const fix = found.access.fix === undefined ? '' : ` ${found.access.fix}`
  print(style.yellow(`warning: ${found.access.detail}${fix}`))
}

/** Hand the terminal over to the agent, resuming the session natively. */
export const resume: Command = async (cli) => {
  const key = cli.args.positionals[0] ?? fail('Usage: fuzjay resume <session>')
  const projectId = await currentProject(cli)
  await warnIfAgentNotReady(cli, projectId, key)
  const cmd = await call(cli, 'sessions.resume', { projectId, key })
  cli.client.close()
  const child = spawn(cmd.program, [...cmd.args], { cwd: cmd.cwd, env: { ...process.env, ...cmd.env }, stdio: 'inherit', shell: process.platform === 'win32' })
  child.on('exit', (code) => process.exit(code ?? 0))
}
