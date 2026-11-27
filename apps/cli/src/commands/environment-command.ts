import { print, style, table } from '../terminal.js'
import { call, currentProject, type Command } from './command.js'

/** `fuzjay env` — what the current project needs and what this device has. */
export const env: Command = async (cli) => {
  const plan = await call(cli, 'project.environment', { projectId: await currentProject(cli) })
  table([
    ['NAME', 'WANTED', 'FOUND', 'OK'],
    ...plan.requirements.map((r) => [
      r.name,
      r.wanted ?? '',
      r.found ?? style.dim('missing'),
      r.ok ? style.green('yes') : style.yellow('no'),
    ]),
  ])
  const missing = plan.requirements.filter((r) => !r.ok)
  if (missing.length > 0) {
    print()
    print(style.bold('Install what is missing:'))
    for (const r of missing) print(`  ${r.name}: ${r.install ?? 'install it and put it on your PATH'}`)
  }
}
