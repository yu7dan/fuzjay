import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative, sep } from 'node:path'

const TEMP_MARKER = '.fj-tmp-'

/** Files this backend writes are encrypted objects, so hidden git metadata is the only noise. */
const isNoise = (name: string): boolean => name === '.git' || name.includes(TEMP_MARKER)

/** Path-prefix match: `a/b` covers `a/b` and `a/b/…`, never `a/bc`. */
const underPathPrefix = (prefix: string) => {
  const dir = prefix.replace(/\/+$/, '')
  return (key: string): boolean => dir === '' || key === dir || key.startsWith(`${dir}/`)
}

const isMissing = (error: unknown): boolean => (error as { code?: string }).code === 'ENOENT'

export const keyPath = (workdir: string, key: string): string => join(workdir, ...key.split('/'))

export async function readObject(workdir: string, key: string): Promise<Uint8Array | null> {
  try {
    return new Uint8Array(await readFile(keyPath(workdir, key)))
  } catch (error) {
    if (isMissing(error)) return null
    throw error
  }
}

export async function listKeys(workdir: string, prefix: string): Promise<string[]> {
  return (await walk(workdir, workdir)).filter(underPathPrefix(prefix))
}

/** Write through a temp file in the same directory, then rename, exactly like folder storage. */
export async function writeObject(workdir: string, key: string, data: Uint8Array): Promise<void> {
  const target = keyPath(workdir, key)
  const temp = `${target}${TEMP_MARKER}${Math.random().toString(36).slice(2)}`
  await mkdir(dirname(target), { recursive: true })
  await writeFile(temp, data)
  await rename(temp, target)
}

export async function removeObject(workdir: string, key: string): Promise<void> {
  await rm(keyPath(workdir, key), { force: true })
}

async function walk(workdir: string, dir: string): Promise<string[]> {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch (error) {
    if (isMissing(error)) return []
    throw error
  }
  const keys: string[] = []
  for (const entry of entries) {
    if (isNoise(entry.name)) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) keys.push(...(await walk(workdir, full)))
    else keys.push(relative(workdir, full).split(sep).join('/'))
  }
  return keys
}
