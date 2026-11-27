import { describe, expect, it } from 'vitest'
import { createMemoryStorage } from './storage.js'

describe('createMemoryStorage', () => {
  it('identifies itself as memory:<n> with a distinct number per instance', () => {
    const first = createMemoryStorage()
    const second = createMemoryStorage()
    expect(first.id).toMatch(/^memory:\d+$/)
    expect(second.id).not.toBe(first.id)
  })

  it('copies values on put and get so callers cannot alter stored bytes', async () => {
    const storage = createMemoryStorage()
    const original = Uint8Array.from([1, 2, 3])
    await storage.put('objects/a', original)
    original[0] = 99
    const read = await storage.get('objects/a')
    expect(read).toEqual(Uint8Array.from([1, 2, 3]))
    if (read !== null) read[1] = 99
    expect(await storage.get('objects/a')).toEqual(Uint8Array.from([1, 2, 3]))
  })
})
