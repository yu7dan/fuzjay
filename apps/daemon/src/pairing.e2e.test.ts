import { join } from 'node:path'
import type { PairGrant, PairRequest, PeerAddress, Transport } from '@fuzjay/contracts'
import type { PairRequestInfo } from '@fuzjay/api'
import { deviceIdFor, minimalKdf, randomBytes } from '@fuzjay/crypto'
import {
  completeApplicant,
  createAccount,
  deviceAuth,
  encodePairCode,
  ownFilesService,
  type EnginePorts,
  type UnlockedDevice,
} from '@fuzjay/engine'
import { createManualClock } from '@fuzjay/platform-memory'
import { createConsoleLogger } from '@fuzjay/platform-node'
import { toHex, type OsKind } from '@fuzjay/protocol'
import type {
  createIrohTransport as CreateIrohTransport,
  generateEndpointSecret as GenerateEndpointSecret,
} from '@fuzjay/transport-iroh'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Applicant, PairingApprover } from './pairing/index.js'
import { createWorld, makeDir, PASSWORD, type World } from './sync-faults-harness.js'
import { createNodePorts } from './wiring/index.js'

/**
 * Pairing over the real iroh transport: the approving device shows six digits, a human compares
 * them with the new device, and only then does the new device receive the account root key.
 */

interface IrohModule {
  readonly createIrohTransport: typeof CreateIrohTransport
  readonly generateEndpointSecret: typeof GenerateEndpointSecret
}

interface PairingModule {
  startApplicant(input: { readonly code: string; readonly deviceName: string; readonly os: OsKind }): Promise<Applicant | string>
  readonly PairingApprover: new (ports: EnginePorts, unlocked: UnlockedDevice) => PairingApprover
}

interface Modules {
  readonly iroh: IrohModule
  readonly pairing: PairingModule
}

/** The native iroh module cannot load on every machine: skip the whole suite there. */
async function loadModules(): Promise<Modules | null> {
  try {
    await import('@number0/iroh')
    const iroh = await import('@fuzjay/transport-iroh')
    const pairing = await import('./pairing/index.js')
    return { iroh, pairing }
  } catch {
    return null
  }
}

const modules = await loadModules()
const loaded = modules !== null

function requireModules(): Modules {
  if (modules === null) throw new Error('iroh is unavailable')
  return modules
}

interface Account {
  readonly ports: EnginePorts
  readonly unlocked: UnlockedDevice
}

interface Decision {
  readonly info: PairRequestInfo | null
  readonly grant: PairGrant | null
}

interface Accepted {
  readonly info: PairRequestInfo
  readonly grant: PairGrant
}

let world: World | null = null
let a: Account
let bPorts: EnginePorts
let address: PeerAddress
let transport: Transport | null = null
let approver: PairingApprover | null = null
const applicants: Applicant[] = []

const requireApprover = (): PairingApprover => {
  if (approver === null) throw new Error('the approver is not ready')
  return approver
}

function handlePair(request: PairRequest): Promise<PairGrant | null> {
  const current = approver
  return current === null ? Promise.resolve(null) : current.handle(request)
}

const portsFor = (base: string, name: string, storageRoot: string): EnginePorts =>
  createNodePorts({
    dataDir: join(base, name, 'fuzjay'),
    storageRoot,
    env: {},
    logger: createConsoleLogger({ level: 'error' }),
  })

/** Swap the approver answering on the shared transport, so one test can use a clock it drives. */
async function useApprover<T>(replacement: PairingApprover, body: () => Promise<T>): Promise<T> {
  const previous = approver
  approver = replacement
  try {
    return await body()
  } finally {
    approver = previous
  }
}

function codeFor(target: PairingApprover): string {
  const offer = target.createOffer()
  return encodePairCode({ address, token: offer.token, expiresAtMs: offer.expiresAtMs })
}

async function makeApplicant(code: string, deviceName: string): Promise<Applicant> {
  const result = await requireModules().pairing.startApplicant({ code, deviceName, os: 'linux' })
  if (typeof result === 'string') throw new Error(result)
  applicants.push(result)
  return result
}

const ask = (applicant: Applicant): Promise<PairGrant | null> =>
  applicant.transport.pair(applicant.code.address, applicant.code.token, applicant.applicant)

async function requestAndDecide(target: PairingApprover, applicant: Applicant, accept: boolean): Promise<Decision> {
  const pairing = ask(applicant)
  const info = await target.next(20_000)
  if (info !== null) expect(target.decide(info.requestId, accept)).toBe(true)
  return { info, grant: await pairing }
}

async function pairAndAccept(target: PairingApprover, applicant: Applicant): Promise<Accepted> {
  const { info, grant } = await requestAndDecide(target, applicant, true)
  if (info === null || grant === null) throw new Error('an accepted pairing must surface its request and deliver a grant')
  expect(info.sas).toBe(applicant.sas)
  return { info, grant }
}

beforeAll(async () => {
  world = await createWorld('pairing')
  const base = world.base
  const aPorts = portsFor(base, 'A', world.storageRoot)
  const created = await createAccount(aPorts, { password: PASSWORD, deviceName: 'Mac mini', kdf: minimalKdf() })
  if (!created.ok) throw new Error(created.error.code)
  a = { ports: aPorts, unlocked: created.value.unlocked }
  bPorts = portsFor(base, 'B', await makeDir(base, 'B', 'Fuzjay'))

  const { iroh, pairing } = requireModules()
  approver = new pairing.PairingApprover(a.ports, a.unlocked)
  transport = iroh.createIrohTransport({ auth: deviceAuth(a.ports, a.unlocked), secretKey: iroh.generateEndpointSecret() })
  address = await transport.start({
    serve: ownFilesService(a.ports, a.unlocked),
    onNotice: () => undefined,
    onPair: (request) => handlePair(request),
  })
}, 120_000)

afterAll(async () => {
  await Promise.all(applicants.map((applicant) => applicant.transport.stop()))
  await transport?.stop()
  await world?.cleanup()
}, 60_000)

describe.skipIf(!loaded)('pairing over iroh', () => {
  it('a. approves a new device and hands it the account root key', async () => {
    const applicant = await makeApplicant(codeFor(requireApprover()), 'ThinkPad')
    expect(applicant.sas).toMatch(/^[0-9]{6}$/)
    const { info, grant } = await pairAndAccept(requireApprover(), applicant)
    expect(info.deviceName).toBe('ThinkPad')
    expect(info.os).toBe('linux')

    const completed = await completeApplicant(bPorts, applicant.keys, grant)
    if (!completed.ok) throw new Error(completed.error.code)
    expect(completed.value.device).toBe(deviceIdFor(applicant.keys.signing.publicKey))
    expect([...completed.value.rootKey]).toEqual([...a.unlocked.rootKey])
    // Device B is now an authenticated entry in A's registry, with its sealed root key.
    expect(await a.ports.storage.get(`devices/${completed.value.device}.json`)).not.toBeNull()
    expect(await a.ports.storage.get(`vault/device-${completed.value.device}.wrap`)).not.toBeNull()
  }, 60_000)

  it('b. refuses the request and writes nothing about the applicant', async () => {
    const applicant = await makeApplicant(codeFor(requireApprover()), 'Refused')
    const { info, grant } = await requestAndDecide(requireApprover(), applicant, false)
    if (info === null) throw new Error('the approver did not surface the request')
    expect(info.sas).toBe(applicant.sas)
    expect(grant).toBeNull()

    const device = deviceIdFor(applicant.keys.signing.publicKey)
    expect(await a.ports.storage.get(`devices/${device}.json`)).toBeNull()
    expect(await a.ports.storage.get(`vault/device-${device}.wrap`)).toBeNull()
  }, 60_000)

  it('c. refuses a reused code without asking the human again', async () => {
    const code = codeFor(requireApprover())
    const first = await makeApplicant(code, 'First')
    await pairAndAccept(requireApprover(), first)

    const second = await makeApplicant(code, 'Second')
    expect(await ask(second)).toBeNull()
    expect(await requireApprover().next(300)).toBeNull()
  }, 60_000)

  it('d. refuses a request whose offer has expired', async () => {
    const clock = createManualClock(Date.now())
    const { PairingApprover } = requireModules().pairing
    const expired = new PairingApprover({ ...a.ports, clock }, a.unlocked)
    await useApprover(expired, async () => {
      const code = codeFor(expired)
      clock.advance(11 * 60_000)
      const applicant = await makeApplicant(code, 'Late')
      expect(await ask(applicant)).toBeNull()
      expect(await expired.next(300)).toBeNull()
    })
  }, 60_000)

  it('e. refuses a well-formed code carrying a random token', async () => {
    const code = encodePairCode({ address, token: toHex(randomBytes(16)), expiresAtMs: Date.now() + 60_000 })
    const applicant = await makeApplicant(code, 'Guesser')
    expect(await ask(applicant)).toBeNull()
    expect(await requireApprover().next(300)).toBeNull()
  }, 60_000)

  it('f. shows a different SAS when an attacker uses the code first', async () => {
    const code = codeFor(requireApprover())
    const legitimate = await makeApplicant(code, 'Legitimate')
    const attacker = await makeApplicant(code, 'Attacker')

    const pairing = ask(attacker)
    const info = await requireApprover().next(20_000)
    if (info === null) throw new Error('the approver did not surface the attacker request')
    expect(info.sas).toBe(attacker.sas)
    expect(info.sas).not.toBe(legitimate.sas)
    expect(requireApprover().decide(info.requestId, false)).toBe(true)
    expect(await pairing).toBeNull()
  }, 60_000)
})
