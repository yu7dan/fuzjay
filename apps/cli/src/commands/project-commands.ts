import { basename, resolve } from 'node:path'
import { fail, print, style, table } from '../terminal.js'
import { call, flag, type Command } from './command.js'

export const projects: Command = async (cli) => {
  const { mounted, available } = await call(cli, 'projects.list', {})
  if (mounted.length + available.length === 0) {
    print(`No projects yet. Add one with ${style.cyan('fuzjay add [path]')}.`)
    return
  }
  if (mounted.length > 0) table([['ID', 'NAME', 'ON THIS DEVICE'], ...mounted.map((m) => [m.id.slice(0, 8), m.name, m.root])])
  if (available.length > 0) {
    print()
    print(style.bold('Available to put on this device:'))
    table(available.map((p) => [p.id.slice(0, 8), p.name, style.dim(`fuzjay mount ${p.id} <path>`)]))
  }
}

export const add: Command = async (cli) => {
  const root = resolve(cli.args.positionals[0] ?? '.')
  const added = await call(cli, 'projects.add', { root, name: flag(cli, 'name') ?? basename(root) })
  print(`${style.green('✓')} ${style.bold(added.name)} is now synced from ${added.root}`)
}

export const mount: Command = async (cli) => {
  const [id, path] = cli.args.positionals
  if (id === undefined) fail('Usage: fuzjay mount <project-id> [path]')
  const { available } = await call(cli, 'projects.list', {})
  const full = available.find((p) => p.id.startsWith(id ?? ''))?.id ?? id ?? ''
  const mounted = await call(cli, 'projects.mount', { id: full, root: resolve(path ?? '.') })
  print(`${style.green('✓')} ${style.bold(mounted.name)} will be kept at ${mounted.root}. Run ${style.cyan('fuzjay sync')}.`)
}

export const sync: Command = async (cli) => {
  const projectId = flag(cli, 'project')
  const summaries = await call(cli, 'sync.now', projectId === undefined ? {} : { projectId })
  for (const s of summaries) {
    const parts = [`sent ${String(s.captured)}`, `received ${String(s.pulled)}`, `restored ${String(s.created + s.appended)}`]
    if (s.busy > 0) parts.push(style.yellow(`${String(s.busy)} in use, will retry`))
    if (s.diverged > 0) parts.push(style.yellow(`${String(s.diverged)} diverged`))
    print(`${style.green('✓')} ${s.projectId.slice(0, 8)}  ${parts.join(' · ')}`)
    for (const r of s.rejected) print(`  ${style.red('rejected')} device ${r.device.slice(0, 8)}: ${r.reason}`)
  }
  if (summaries.length === 0) print('Nothing to sync yet.')
}
