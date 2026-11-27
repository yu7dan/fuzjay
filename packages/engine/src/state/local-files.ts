import { posix, win32 } from 'node:path'
import { utf8Decode, utf8Encode } from '@fuzjay/protocol'
import type { EnginePorts } from '../ports.js'

/** A path inside the engine's device-local data directory. */
export const localPath = (ports: EnginePorts, ...parts: readonly string[]): string =>
  (ports.platform.os === 'win32' ? win32 : posix).join(ports.dataDir, ...parts)

/** Local state is a cache: anything authoritative can be rebuilt from storage, so a bad file falls back. */
export async function readJsonFile<T>(ports: EnginePorts, path: string, fallback: T): Promise<T> {
  const bytes = await ports.fs.readFile(path)
  if (bytes === null) return fallback
  try {
    return JSON.parse(utf8Decode(bytes)) as T
  } catch {
    ports.logger.warn('unreadable local state, rebuilding', { path })
    return fallback
  }
}

export async function writeJsonFile(ports: EnginePorts, path: string, value: unknown): Promise<void> {
  await ports.fs.writeFileAtomic(path, utf8Encode(`${JSON.stringify(value, null, 2)}\n`))
}
