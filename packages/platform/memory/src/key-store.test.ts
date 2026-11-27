import { describe, expect, it } from 'vitest'
import { createMemoryKeyStore } from './key-store.js'

const VALUE = Uint8Array.from([1, 2, 3, 4])

describe('createMemoryKeyStore', () => {
  it('returns null for a name that was never set', async () => {
    expect(await createMemoryKeyStore().get('missing')).toBeNull()
  })

  it('round trips a value and overwrites it', async () => {
    const store = createMemoryKeyStore()
    await store.set('device', VALUE)
    expect(await store.get('device')).toEqual(VALUE)
    await store.set('device', Uint8Array.from([9]))
    expect(await store.get('device')).toEqual(Uint8Array.from([9]))
  })

  it('deletes a name and ignores deletes of missing names', async () => {
    const store = createMemoryKeyStore()
    await store.set('device', VALUE)
    await store.delete('device')
    expect(await store.get('device')).toBeNull()
    await expect(store.delete('missing')).resolves.toBeUndefined()
  })

  it('copies values so callers cannot alter stored bytes', async () => {
    const store = createMemoryKeyStore()
    const input = Uint8Array.from(VALUE)
    await store.set('device', input)
    input[0] = 99
    const read = await store.get('device')
    expect(read).toEqual(VALUE)
    if (read !== null) read[1] = 99
    expect(await store.get('device')).toEqual(VALUE)
  })
})
