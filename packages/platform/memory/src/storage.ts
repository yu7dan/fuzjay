import type { StorageBackend } from '@fuzjay/contracts'

let nextStorageId = 1

/**
 * A storage backend that keeps objects in this process. `list` treats the prefix as a
 * directory: `a/b` matches `a/b` and `a/b/c`, never `a/bc`.
 */
export function createMemoryStorage(): StorageBackend {
  const objects = new Map<string, Uint8Array>()
  const id = `memory:${String(nextStorageId)}`
  nextStorageId += 1
  return {
    id,
    list: (prefix) => listKeys(objects, prefix),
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

function listKeys(
  objects: ReadonlyMap<string, Uint8Array>,
  prefix: string,
): Promise<readonly string[]> {
  const keys = [...objects.keys()].filter((key) => isUnderPrefix(key, prefix)).sort()
  return Promise.resolve(keys)
}

function isUnderPrefix(key: string, prefix: string): boolean {
  const base = prefix.replace(/\/+$/, '')
  if (base === '') return true
  return key === base || key.startsWith(`${base}/`)
}
