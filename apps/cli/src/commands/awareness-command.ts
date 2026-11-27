import { print, style, table } from '../terminal.js'
import { call, type Command } from './command.js'

/** `fuzjay awareness [enable|disable|status]` — let agents know what happened on your other devices. */
export const awareness: Command = async (cli) => {
  const action = cli.args.positionals[0] ?? 'status'
  const status =
    action === 'enable' || action === 'disable'
      ? await call(cli, 'awareness.set', { enabled: action === 'enable' })
      : await call(cli, 'awareness.status', {})
  if (status.agents.length === 0) {
    print('No supported agent is installed on this device.')
    return
  }
  table([
    ['AGENT', 'AWARENESS'],
    ...status.agents.map((a) => [a.name, !a.supported ? style.dim('not supported yet') : a.enabled ? style.green('on') : 'off']),
  ])
  if (action === 'enable') {
    print()
    print(style.dim('Your agents will now be told what happened in the project on your other devices and in other agents.'))
  }
}
