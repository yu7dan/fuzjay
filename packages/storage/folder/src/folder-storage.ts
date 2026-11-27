import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative, sep } from 'node:path'
import type { StorageBackend } from '@fuzjay/contracts'

/**
 * Names cloud drives and editors leave next to real files: conflict copies ("x (conflicted copy)",
 * "x (1)", "x-conflict-…"), iCloud placeholders (".x.icloud"), our own temp files. All ignored:
 * since every device writes only its own keys, a "conflict copy" is never real data.
 */
const NOISE = /(conflicted copy|-conflict-| \(\d+\)(\.[^/]*)?$|\.icloud$|\.fj-tmp-|^\.)/i

/** Path-prefix match: `a/b` covers `a/b` and `a/b/…`, never `a/bc`. */
const underPathPrefix = (prefix: string) => {
  const dir = prefix.replace(/\/+$/, '')
  return (key: string): boolean => dir === '' || key === dir || key.startsWith(`${dir}/`)
}

const isMissing = (e: unknown): boolean => (e as { code?: string }).code === 'ENOENT'

/** A storage backend in any folder: a cloud-drive sync folder, a NAS share or a USB stick. */
export function createFolderStorage(root: string): StorageBackend {
  const pathOf = (key: string): string => join(root, ...key.split('/'))
  return {
    id: `folder:${root}`,
    list: async (prefix) => (await walk(root, root)).filter(underPathPrefix(prefix)),
    get: async (key) => {
      try {
        return new Uint8Array(await readFile(pathOf(key)))
      } catch (e) {
        if (isMissing(e)) return null
        throw e
      }
    },
    put: async (key, data) => {
      const target = pathOf(key)
      const temp = `${target}.fj-tmp-${Math.random().toString(36).slice(2)}`
      await mkdir(dirname(target), { recursive: true })
      await writeFile(temp, data)
      await rename(temp, target)
    },
    delete: async (key) => {
      await rm(pathOf(key), { force: true })
    },
  }
}

async function walk(root: string, dir: string): Promise<string[]> {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch (e) {
    if (isMissing(e)) return []
    throw e
  }
  const keys: string[] = []
  for (const entry of entries) {
    if (NOISE.test(entry.name)) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) keys.push(...(await walk(root, full)))
    else keys.push(relative(root, full).split(sep).join('/'))
  }
  return keys
}
