import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createFileKeyStore } from './key-store.js'

let root = ''
let path = ''

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'fuzjay-keystore-'))
  path = join(root, 'keys', 'device.json')
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('createFileKeyStore', () => {
  it('returns null when the file or the name is missing', async () => {
    const store = createFileKeyStore(path)
    expect(await store.get('device')).toBeNull()
    await store.set('other', Uint8Array.from([1]))
    expect(await store.get('device')).toBeNull()
  })

  it('round trips values, including through a new store instance', async () => {
    const value = Uint8Array.from([0, 1, 2, 250, 255])
    await createFileKeyStore(path).set('device', value)
    expect(await createFileKeyStore(path).get('device')).toEqual(value)
  })

  it('stores several names and overwrites one', async () => {
    const store = createFileKeyStore(path)
    await store.set('a', Uint8Array.from([1]))
    await store.set('b', Uint8Array.from([2]))
    await store.set('a', Uint8Array.from([3]))
    expect(await store.get('a')).toEqual(Uint8Array.from([3]))
    expect(await store.get('b')).toEqual(Uint8Array.from([2]))
  })

  it('deletes a name and ignores deletes of missing names', async () => {
    const store = createFileKeyStore(path)
    await store.set('device', Uint8Array.from([1]))
    await store.delete('device')
    expect(await store.get('device')).toBeNull()
    await expect(store.delete('missing')).resolves.toBeUndefined()
  })

  it('writes base64url values as JSON', async () => {
    await createFileKeyStore(path).set('device', Uint8Array.from([0xfb, 0xff]))
    const text = await readFile(path, 'utf8')
    expect(JSON.parse(text)).toEqual({ device: '-_8' })
  })

  it.skipIf(process.platform === 'win32')('creates the file with mode 0600', async () => {
    await createFileKeyStore(path).set('device', Uint8Array.from([1]))
    const info = await stat(path)
    expect(info.mode & 0o777).toBe(0o600)
  })

  it('rejects a file that is not a JSON object', async () => {
    await createFileKeyStore(path).set('device', Uint8Array.from([1]))
    await writeFile(path, '[]')
    await expect(createFileKeyStore(path).get('device')).rejects.toThrow()
  })
})
