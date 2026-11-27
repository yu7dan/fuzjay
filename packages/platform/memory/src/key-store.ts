import type { KeyStore } from '@fuzjay/contracts'

/** A key store that keeps everything in this process; values are copied in and out. */
export function createMemoryKeyStore(): KeyStore {
  const entries = new Map<string, Uint8Array>()
  return {
    get: (name) => Promise.resolve(entries.get(name)?.slice() ?? null),
    set: (name, value) => {
      entries.set(name, value.slice())
      return Promise.resolve()
    },
    delete: (name) => {
      entries.delete(name)
      return Promise.resolve()
    },
  }
}
