import { hostname } from 'node:os'
import { resolve } from 'node:path'
import { AGENT_ENV_KEYS } from '@fuzjay/api'
import { ask, fail, print, style } from '../terminal.js'
import { call, flag, type Command } from './command.js'
import { joinWithPairCode } from './pair-commands.js'

/** Agent locations as this shell sees them; recorded once by the daemon. */
const agentEnv = (): Record<string, string> =>
  Object.fromEntries(AGENT_ENV_KEYS.flatMap((k) => (process.env[k] === undefined ? [] : [[k, process.env[k]]])))

const storageFlag = (value: string | undefined): string =>
  value === undefined ? fail('Choose where to keep the account: --storage <folder> (e.g. a cloud-drive folder).') : resolve(value)

export const init: Command = async (cli) => {
  const storagePath = storageFlag(flag(cli, 'storage'))
  const password = process.env.FUZJAY_PASSWORD ?? (await choosePassword())
  if (password.length < 10) fail('Use at least 10 characters.')
  const created = await call(cli, 'account.create', { storagePath, password, deviceName: flag(cli, 'name') ?? hostname(), agentEnv: agentEnv() })
  print()
  print(`${style.green('✓')} Account created. This device is ${style.bold(created.device.slice(0, 8))}.`)
  print()
  print(style.bold('Recovery code — write it down and keep it somewhere safe:'))
  print()
  print(`    ${style.cyan(created.recoveryCode)}`)
  print()
  print(style.dim('It is shown only once. With it (or your password) any new device can join,'))
  print(style.dim('even when none of your current devices is available.'))
}

async function choosePassword(): Promise<string> {
  const password = await ask('Choose a password: ', true)
  if ((await ask('Repeat it: ', true)) !== password) fail('The passwords do not match.')
  return password
}

/** Non-interactive setups (scripts, provisioning) can pass secrets through the environment. */
const secretFromEnv = (useCode: boolean): string | undefined =>
  useCode ? process.env.FUZJAY_RECOVERY_CODE : process.env.FUZJAY_PASSWORD

export const join: Command = async (cli) => {
  const pairCode = flag(cli, 'pair')
  if (pairCode !== undefined) {
    await joinWithPairCode(cli, pairCode)
    return
  }
  const storagePath = storageFlag(flag(cli, 'storage'))
  const useCode = cli.args.flags['recovery-code'] === true
  const secret = secretFromEnv(useCode) ?? (await ask(useCode ? 'Recovery code: ' : 'Password: ', true))
  const joined = await call(cli, 'account.join', {
    storagePath,
    deviceName: flag(cli, 'name') ?? hostname(),
    agentEnv: agentEnv(),
    ...(useCode ? { recoveryCode: secret } : { password: secret }),
  })
  print(`${style.green('✓')} This device joined as ${style.bold(joined.device.slice(0, 8))}. Run ${style.cyan('fuzjay projects')} to see your projects.`)
}

export const status: Command = async (cli) => {
  const s = await call(cli, 'status', {})
  print(`${style.bold('Fuzjay')} ${style.dim(s.version)}`)
  print(`device    ${s.device === null ? style.yellow('not set up — run fuzjay init or fuzjay join') : s.device.slice(0, 8)}`)
  print(`storage   ${s.storage ?? style.dim('—')}`)
  print(`projects  ${String(s.projects)}`)
  print(`last sync ${s.lastSyncAtMs === null ? style.dim('never') : new Date(s.lastSyncAtMs).toLocaleString()}`)
}
