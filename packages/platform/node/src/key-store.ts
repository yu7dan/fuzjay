import { mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fromBase64Url, toBase64Url, utf8Encode } from '@fuzjay/protocol'
import type { KeyStore } from '@fuzjay/contracts'
import { writeFileAtomic } from './atomic-write.js'

type Entries = Record<string, string>

/**
 * Development and test key store: one JSON file `{ name: base64url }`, written atomically
 * with mode 0o600. Production uses the OS keychain instead.
 */
export function createFileKeyStore(path: string): KeyStore {
  return {
    get: async (name) => {
      const encoded = (await loadEntries(path))[name]
      if (encoded === undefined) return null
      const bytes = fromBase64Url(encoded)
      if (bytes === null) throw new Error(`key store "${path}" holds invalid base64url for "${name}"`)
      return bytes
    },
    set: async (name, value) => {
      const entries = await loadEntries(path)
      entries[name] = toBase64Url(value)
      await saveEntries(path, entries)
    },
    delete: async (name) => {
      const entries = await loadEntries(path)
      if (!(name in entries)) return
      Reflect.deleteProperty(entries, name)
      await saveEntries(path, entries)
    },
  }
}

async function loadEntries(path: string): Promise<Entries> {
  const text = await readTextOrNull(path)
  if (text === null) return {}
  return parseEntries(JSON.parse(text), path)
}

async function readTextOrNull(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null
    throw error instanceof Error ? error : new Error(String(error))
  }
}

function parseEntries(value: unknown, path: string): Entries {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`key store "${path}" must contain a JSON object`)
  }
  const entries: Entries = {}
  for (const [name, encoded] of Object.entries(value)) {
    if (typeof encoded !== 'string') {
      throw new Error(`key store "${path}" has a non-string value for "${name}"`)
    }
    entries[name] = encoded
  }
  return entries
}

async function saveEntries(path: string, entries: Entries): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const text = `${JSON.stringify(entries, null, 2)}\n`
  await writeFileAtomic(path, utf8Encode(text), 0o600)
}
