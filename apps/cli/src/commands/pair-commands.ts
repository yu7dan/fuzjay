import { hostname } from 'node:os'
import { resolve } from 'node:path'
import { AGENT_ENV_KEYS } from '@fuzjay/api'
import { ask, fail, print, style } from '../terminal.js'
import { call, flag, type Command } from './command.js'

const spaced = (sas: string): string => `${sas.slice(0, 3)} ${sas.slice(3)}`

/** On a device that is already set up: let a new device in. */
export const pair: Command = async (cli) => {
  const offer = await call(cli, 'pair.offer', {})
  print(style.bold('On the new device, run:'))
  print()
  print(`    ${style.cyan(`fuzjay join --storage <your storage folder> --pair ${offer.code}`)}`)
  print()
  print(style.dim(`The code works once and expires at ${new Date(offer.expiresAtMs).toLocaleTimeString()}. Waiting…`))
  const request = (await call(cli, 'pair.next', {})) ?? fail('No device used the code in time.')
  print()
  print(`${style.bold(request.deviceName)} (${request.os}) wants to join.`)
  print(`Verification code: ${style.bold(style.cyan(spaced(request.sas)))}`)
  const accept = /^y(es)?$/i.test(await ask('Does the new device show the same code? [y/N] '))
  await call(cli, 'pair.decide', { requestId: request.requestId, accept })
  print(accept ? `${style.green('✓')} Approved. The new device is joining.` : 'Refused. Nothing was shared.')
}

/** On the new device: `fuzjay join --storage <folder> --pair <code>`. */
export async function joinWithPairCode(cli: Parameters<Command>[0], code: string): Promise<void> {
  const storage = flag(cli, 'storage') ?? fail('Choose where the account lives: --storage <folder>.')
  const agentEnv = Object.fromEntries(AGENT_ENV_KEYS.flatMap((k) => (process.env[k] === undefined ? [] : [[k, process.env[k]]])))
  const { sas } = await call(cli, 'pair.prepare', { storagePath: resolve(storage), code, deviceName: flag(cli, 'name') ?? hostname(), agentEnv })
  print(`Verification code: ${style.bold(style.cyan(spaced(sas)))}`)
  print(style.dim('Approve on your other device only if it shows the same code. Waiting…'))
  const joined = await call(cli, 'pair.finish', {})
  print(`${style.green('✓')} This device joined as ${style.bold(joined.device.slice(0, 8))}. Run ${style.cyan('fuzjay projects')} to see your projects.`)
}
