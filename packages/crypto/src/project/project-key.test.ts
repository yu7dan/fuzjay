import { beforeAll, describe, expect, it } from 'vitest'
import { parseProjectId, type ProjectId } from '@fuzjay/protocol'
import { randomBytes } from '../primitives/index.js'
import { initCrypto } from '../sodium/index.js'
import {
  deriveProjectSubkeys,
  generateProjectKey,
  unwrapProjectKey,
  wrapProjectKey,
} from './project-key.js'

beforeAll(initCrypto)

const PROJECT: ProjectId = projectId('aaaaaaaaaaaaaaaa')
const OTHER_PROJECT: ProjectId = projectId('bbbbbbbbbbbbbbbb')

function projectId(raw: string): ProjectId {
  const parsed = parseProjectId(raw)
  if (!parsed.ok) throw new Error(`invalid test project ID: ${raw}`)
  return parsed.value
}

function rootKey(): Uint8Array {
  return randomBytes(32)
}

function expectDecryptionFailure(result: ReturnType<typeof unwrapProjectKey>): void {
  expect(result.ok).toBe(false)
  if (result.ok) throw new Error('expected unwrapProjectKey to fail')
  expect(result.error.code).toBe('FJ-CRYPTO-002')
}

describe('wrapProjectKey / unwrapProjectKey', () => {
  it('round-trips a project key', () => {
    const root = rootKey()
    const pk = generateProjectKey(0)
    const unwrapped = unwrapProjectKey(root, PROJECT, 0, wrapProjectKey(root, PROJECT, pk))
    expect(unwrapped.ok).toBe(true)
    if (!unwrapped.ok) throw new Error('expected unwrapProjectKey to succeed')
    expect(unwrapped.value.epoch).toBe(0)
    expect(unwrapped.value.key).toEqual(pk.key)
  })

  it('returns FJ-CRYPTO-002 for a wrong epoch', () => {
    const root = rootKey()
    const sealed = wrapProjectKey(root, PROJECT, generateProjectKey(0))
    expectDecryptionFailure(unwrapProjectKey(root, PROJECT, 1, sealed))
  })

  it('returns FJ-CRYPTO-002 for a wrong project', () => {
    const root = rootKey()
    const sealed = wrapProjectKey(root, PROJECT, generateProjectKey(0))
    expectDecryptionFailure(unwrapProjectKey(root, OTHER_PROJECT, 0, sealed))
  })

  it('returns FJ-CRYPTO-002 for a wrong root key', () => {
    const sealed = wrapProjectKey(rootKey(), PROJECT, generateProjectKey(0))
    expectDecryptionFailure(unwrapProjectKey(rootKey(), PROJECT, 0, sealed))
  })
})

describe('deriveProjectSubkeys', () => {
  it('is deterministic for one project key', () => {
    const pk = generateProjectKey(0)
    const first = deriveProjectSubkeys(pk)
    const second = deriveProjectSubkeys(pk)
    expect(first.contentKey).toEqual(second.contentKey)
    expect(first.chunkIdKey).toEqual(second.chunkIdKey)
    expect(first.contentKey).toHaveLength(32)
  })

  it('gives the content key and the chunk-id key different values', () => {
    const subkeys = deriveProjectSubkeys(generateProjectKey(0))
    expect(subkeys.contentKey).not.toEqual(subkeys.chunkIdKey)
  })

  it('gives different subkeys for different epochs', () => {
    const epochZero = deriveProjectSubkeys(generateProjectKey(0))
    const epochOne = deriveProjectSubkeys(generateProjectKey(1))
    expect(epochZero.contentKey).not.toEqual(epochOne.contentKey)
    expect(epochZero.chunkIdKey).not.toEqual(epochOne.chunkIdKey)
  })
})
