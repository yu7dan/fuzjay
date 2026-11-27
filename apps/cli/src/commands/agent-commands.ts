import { print, style, table } from '../terminal.js'
import { call, type Command } from './command.js'

/** `fuzjay agents` — how each installed agent reaches a model on this device. */
export const agents: Command = async (cli) => {
  const list = await call(cli, 'agents.access', {})
  if (list.length === 0) {
    print('No supported agent is installed on this device.')
    return
  }
  table([
    ['AGENT', 'ACCESS', 'READY', 'FIX'],
    ...list.map((a) => [
      a.name,
      a.access.kind,
      a.access.ready ? style.green('yes') : style.yellow('no'),
      a.access.ready ? '' : (a.access.fix ?? ''),
    ]),
  ])
  print()
  for (const a of list) print(style.dim(`${a.name}: ${a.access.detail}`))
}
