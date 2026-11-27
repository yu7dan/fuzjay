import type { Clock, FileSystem, GitPort, KeyStore, Logger, PlatformInfo, Random, StorageBackend } from '@fuzjay/contracts'
import { deviceIdFor, generateDeviceKeys, initCrypto, openSealedForDevice, randomBytes } from '@fuzjay/crypto'
import { toBase64Url } from '@fuzjay/protocol'
import { beforeAll, describe, expect, it } from 'vitest'
import type { EnginePorts } from '../ports.js'
import { StorageKeys } from '../storage-layout.js'
import type { UnlockedDevice } from '../vault/account.js'
import { loadDeviceRegistry } from '../vault/device-registry.js'
import { completeApplicant, grantApplicant, prepareApplicant } from './pairing.js'

/** Pairing never touches Git. */
const NO_GIT: GitPort = {
  root: () => Promise.resolve(null),
  state: () => Promise.resolve({ head: null, branch: null, remoteUrl: null }),
  diff: () => Promise.resolve(new Uint8Array()),
  untracked: () => Promise.resolve([]),
  canApply: () => Promise.resolve(false),
  apply: () => Promise.resolve(false),
}

const NOW = 1_700_000_000_000

function memoryStorage(): StorageBackend {
  const objects = new Map<string, Uint8Array>()
  return {
    id: 'memory:test',
    list: (prefix) => {
      const base = prefix.replace(/\/+$/, '')
      return Promise.resolve([...objects.keys()].filter((key) => base === '' || key === base || key.startsWith(`${base}/`)).sort())
    },
    get: (key) => Promise.resolve(objects.get(key)?.slice() ?? null),
    put: (key, data) => {
      objects.set(key, data.slice())
      return Promise.resolve()
    },
    delete: (key) => {
      objects.delete(key)
      return Promise.resolve()
    },
  }
}

function memoryKeyStore(): KeyStore {
  const values = new Map<string, Uint8Array>()
  return {
    get: (name) => Promise.resolve(values.get(name)?.slice() ?? null),
    set: (name, value) => {
      values.set(name, value.slice())
      return Promise.resolve()
    },
    delete: (name) => {
      values.delete(name)
      return Promise.resolve()
    },
  }
}

function silentLogger(): Logger {
  const logger: Logger = {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
    child: () => logger,
  }
  return logger
}

const fileSystem: FileSystem = {
  readFile: () => Promise.resolve(null),
  readFrom: () => Promise.resolve(null),
  stat: () => Promise.resolve(null),
  list: () => Promise.resolve([]),
  writeFileAtomic: () => Promise.resolve(),
  appendFile: () => Promise.resolve(),
  mkdirp: () => Promise.resolve(),
  remove: () => Promise.resolve(),
}

const clock: Clock = { nowMs: () => NOW }
const random: Random = { bytes: (length) => new Uint8Array(length), id: () => 'x'.repeat(26) }
const platform: PlatformInfo = { os: 'linux', homeDir: '/home/test', tempDir: '/tmp', realpath: (path) => Promise.resolve(path) }

function makePorts(): EnginePorts {
  return {
    fs: fileSystem,
    git: NO_GIT,
    storage: memoryStorage(),
    keyStore: memoryKeyStore(),
    clock,
    random,
    logger: silentLogger(),
    platform,
    env: {},
    adapters: [],
    dataDir: '/tmp/fuzjay-pairing-test',
  }
}

function makeUnlocked(): UnlockedDevice {
  const keys = generateDeviceKeys()
  return { device: deviceIdFor(keys.signing.publicKey), keys, rootKey: randomBytes(32) }
}

beforeAll(initCrypto)

describe('grantApplicant', () => {
  it('registers a device record the registry accepts and a wrap the applicant can open', async () => {
    const ports = makePorts()
    const approver = makeUnlocked()
    const { keys, applicant } = prepareApplicant('ThinkPad', 'linux')
    const grant = await grantApplicant(ports, approver, applicant)
    if (grant === null) throw new Error('granting a well-formed applicant must succeed')

    const device = deviceIdFor(keys.signing.publicKey)
    const registry = await loadDeviceRegistry(ports, approver)
    expect(registry.get(device)?.name).toBe('ThinkPad')
    expect(registry.get(device)?.os).toBe('linux')

    const wrap = await ports.storage.get(StorageKeys.deviceWrap(device))
    if (wrap === null) throw new Error('the device wrap must be written')
    const opened = openSealedForDevice(wrap, keys.box)
    expect(opened.ok).toBe(true)
    if (opened.ok) expect([...opened.value]).toEqual([...approver.rootKey])
  })

  it('returns null and writes nothing for malformed applicant keys', async () => {
    const ports = makePorts()
    const approver = makeUnlocked()
    const valid = toBase64Url(new Uint8Array(32))
    const malformed = [
      { name: 'short signing key', signingKey: toBase64Url(new Uint8Array(31)), boxKey: valid },
      { name: 'short box key', signingKey: valid, boxKey: toBase64Url(new Uint8Array(31)) },
      { name: 'signing key not base64url', signingKey: 'not base64url!', boxKey: valid },
      { name: 'box key not base64url', signingKey: valid, boxKey: 'not base64url!' },
    ]
    for (const candidate of malformed) {
      expect(await grantApplicant(ports, approver, { ...candidate, os: 'linux' })).toBeNull()
    }
    expect(await ports.storage.list('')).toEqual([])
  })
})

describe('completeApplicant', () => {
  it('unlocks the device with the approver root key', async () => {
    const ports = makePorts()
    const approver = makeUnlocked()
    const { keys, applicant } = prepareApplicant('ThinkPad', 'linux')
    const grant = await grantApplicant(ports, approver, applicant)
    if (grant === null) throw new Error('granting a well-formed applicant must succeed')

    const completed = await completeApplicant(ports, keys, grant)
    if (!completed.ok) throw new Error(completed.error.code)
    expect(completed.value.device).toBe(deviceIdFor(keys.signing.publicKey))
    expect([...completed.value.rootKey]).toEqual([...approver.rootKey])
  })

  it('rejects a grant sealed to another device key with FJ-CRYPTO-002', async () => {
    const ports = makePorts()
    const approver = makeUnlocked()
    const { applicant } = prepareApplicant('ThinkPad', 'linux')
    const grant = await grantApplicant(ports, approver, applicant)
    if (grant === null) throw new Error('granting a well-formed applicant must succeed')

    const stranger = generateDeviceKeys()
    const completed = await completeApplicant(ports, stranger, grant)
    expect(completed.ok).toBe(false)
    if (!completed.ok) expect(completed.error.code).toBe('FJ-CRYPTO-002')
  })
})
