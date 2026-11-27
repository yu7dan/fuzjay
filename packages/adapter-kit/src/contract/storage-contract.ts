import { beforeEach, describe, expect, it } from 'vitest'
import { utf8Decode, utf8Encode } from '@fuzjay/protocol'
import type { StorageBackend } from '@fuzjay/contracts'

const SEGMENT_KEY = 'projects/p1/logs/d1/seg/000000000001.seg'
const HEAD_KEY = 'projects/p1/head/HEAD'
const OTHER_PROJECT_KEY = 'projects/p2/logs/d2/seg/000000000002.seg'

interface ContractIo {
  readonly backend: StorageBackend
  putText: (key: string, text: string) => Promise<void>
  getText: (key: string) => Promise<string | null>
  listSorted: (prefix: string) => Promise<string[]>
}

type BackendGetter = () => StorageBackend

/**
 * The behaviour every `StorageBackend` must share. Keys are `/`-separated at every depth;
 * `list` treats its argument as a directory prefix: `a/b/c` is under `a/b`, `a/bc` is not.
 */
export function describeStorageContract(name: string, make: () => Promise<StorageBackend>): void {
  describe(`StorageBackend contract: ${name}`, () => {
    let backend: StorageBackend
    beforeEach(async () => {
      backend = await make()
    })
    describeObjects(() => backend)
    describeListing(() => backend)
    describeNestedKeys(() => backend)
    describeDeletes(() => backend)
  })
}

function createIo(backend: StorageBackend): ContractIo {
  return {
    backend,
    putText: (key, text) => backend.put(key, utf8Encode(text)),
    getText: async (key) => {
      const bytes = await backend.get(key)
      return bytes === null ? null : utf8Decode(bytes)
    },
    listSorted: async (prefix) => [...(await backend.list(prefix))].sort(),
  }
}

function describeObjects(getBackend: BackendGetter): void {
  it('has a non-empty identifier', () => {
    const io = createIo(getBackend())
    expect(typeof io.backend.id).toBe('string')
    expect(io.backend.id.length).toBeGreaterThan(0)
  })

  it('returns null for a missing key', async () => {
    const io = createIo(getBackend())
    expect(await io.backend.get('projects/none/logs/x.seg')).toBeNull()
  })

  it('stores and reads back an object', async () => {
    const io = createIo(getBackend())
    await io.putText(SEGMENT_KEY, 'payload')
    expect(await io.getText(SEGMENT_KEY)).toBe('payload')
  })

  it('preserves arbitrary bytes', async () => {
    const io = createIo(getBackend())
    const bytes = Uint8Array.from([0, 1, 2, 250, 251, 255])
    await io.backend.put('chunks/ff', bytes)
    expect(await io.backend.get('chunks/ff')).toEqual(bytes)
  })

  it('overwrites an existing object', async () => {
    const io = createIo(getBackend())
    await io.putText(HEAD_KEY, 'old head')
    await io.putText(HEAD_KEY, 'new head')
    expect(await io.getText(HEAD_KEY)).toBe('new head')
  })
}

function describeListing(getBackend: BackendGetter): void {
  it('lists full keys recursively under the prefix', async () => {
    const io = createIo(getBackend())
    await io.putText(SEGMENT_KEY, 'a')
    await io.putText(HEAD_KEY, 'b')
    await io.putText(OTHER_PROJECT_KEY, 'c')
    expect(await io.listSorted('projects/p1')).toEqual([HEAD_KEY, SEGMENT_KEY])
    expect(await io.listSorted('projects')).toEqual([HEAD_KEY, SEGMENT_KEY, OTHER_PROJECT_KEY])
    expect(await io.listSorted('projects/p1/logs/d1/seg')).toEqual([SEGMENT_KEY])
  })

  it('does not list keys that merely share the prefix characters', async () => {
    const io = createIo(getBackend())
    await io.putText('projects/p1/head/HEAD', 'a')
    await io.putText('projects/p10/head/HEAD', 'b')
    expect(await io.listSorted('projects/p1')).toEqual(['projects/p1/head/HEAD'])
  })

  it('lists an empty result for a prefix with no keys', async () => {
    const io = createIo(getBackend())
    expect(await io.backend.list('no/such/prefix')).toEqual([])
  })
}

function describeNestedKeys(getBackend: BackendGetter): void {
  it('stores keys with deeply nested segments', async () => {
    const io = createIo(getBackend())
    await io.putText(SEGMENT_KEY, 'segment')
    expect(await io.getText(SEGMENT_KEY)).toBe('segment')
    expect(await io.listSorted('')).toContain(SEGMENT_KEY)
  })
}

function describeDeletes(getBackend: BackendGetter): void {
  it('deletes an object', async () => {
    const io = createIo(getBackend())
    await io.putText(SEGMENT_KEY, 'a')
    await io.backend.delete(SEGMENT_KEY)
    expect(await io.backend.get(SEGMENT_KEY)).toBeNull()
    expect(await io.backend.list('projects/p1')).toEqual([])
  })

  it('does not throw when deleting a missing key', async () => {
    const io = createIo(getBackend())
    await expect(io.backend.delete('projects/none/logs/x.seg')).resolves.toBeUndefined()
  })
}
