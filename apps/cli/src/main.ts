import { parseArgs } from 'node:util'
import { add, mount, projects, sync } from './commands/project-commands.js'
import { init, join, status } from './commands/account-commands.js'
import { agents } from './commands/agent-commands.js'
import type { Command } from './commands/command.js'
import { awareness } from './commands/awareness-command.js'
import { env } from './commands/environment-command.js'
import { pair } from './commands/pair-commands.js'
import { resume, sessions } from './commands/session-commands.js'
import { connectDaemon, startDaemon, stopDaemon } from './daemon-link.js'
import { fail, print, style } from './terminal.js'

const COMMANDS: Readonly<Record<string, Command>> = { init, join, pair, awareness, status, projects, add, mount, sync, sessions, resume, agents, env }

const HELP = `${style.bold('fuzjay')} — continue your AI-agent work on any machine

${style.bold('Set up')}
  fuzjay init --storage <folder>        create your account in a synced folder (first device)
  fuzjay join --storage <folder>        add this device with your password
       [--recovery-code]                 …or with your recovery code
       [--pair <code>]                   …or with a code from \`fuzjay pair\` on another device
  fuzjay pair                           let a new device in (shows a one-time code)

${style.bold('Projects')}
  fuzjay add [path] [--name <name>]     start syncing a project folder
  fuzjay projects                       list projects
  fuzjay mount <id> [path]              put an existing project on this device
  fuzjay sync [--project <id>]          sync now (the daemon also syncs every 15 s)
  fuzjay env                            what the project needs and what this device has

${style.bold('Sessions')}
  fuzjay sessions                       sessions of the project you are in
  fuzjay resume <session>               continue a session here, in its own agent

${style.bold('Agents')}
  fuzjay agents                         how each agent reaches a model on this device

${style.bold('Awareness')}
  fuzjay awareness enable | disable     tell your agents what happened on your other devices
  fuzjay awareness                      show which agents have it on

${style.bold('Other')}
  fuzjay status                         device and sync status
  fuzjay daemon start | stop            control the background service (starts automatically)
`

async function daemonCommand(action: string | undefined): Promise<void> {
  if (action === 'stop') {
    print((await stopDaemon()) ? `${style.green('✓')} daemon stopped` : 'The daemon was not running.')
    return
  }
  startDaemon()
  print(`${style.green('✓')} daemon starting`)
}

export async function main(argv: readonly string[]): Promise<void> {
  const { positionals, values } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    strict: false,
    options: { pair: { type: 'string' }, storage: { type: 'string' }, name: { type: 'string' }, project: { type: 'string' }, 'recovery-code': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
  })
  const [name, ...rest] = positionals
  if (name === undefined || name === 'help' || values.help === true) {
    print(HELP)
    return
  }
  if (name === 'daemon') {
    await daemonCommand(rest[0])
    return
  }
  const command = COMMANDS[name] ?? fail(`Unknown command "${name}". Run fuzjay help.`)
  const client = (await connectDaemon()) ?? fail('Could not start or reach the Fuzjay daemon.')
  try {
    await command({ client, args: { positionals: rest, flags: values } })
  } finally {
    if (name !== 'resume') client.close()
  }
}
