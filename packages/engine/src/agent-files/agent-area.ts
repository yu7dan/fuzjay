import { posix, win32 } from 'node:path'
import { chunkId } from '@fuzjay/crypto'
import { utf8Decode, utf8Encode, type ChunkId } from '@fuzjay/protocol'
import type { ProjectRuntime } from '../log/index.js'
import type { SessionView } from '../sessions/session-context.js'

/** Agent notes are small text; anything larger is not what this feature is for. */
const MAX_FILE_BYTES = 1024 * 1024

export interface AreaFile {
  /** Portable content (paths written as `{project}` / `{home}`), identical on every device. */
  readonly portable: Uint8Array
  readonly id: ChunkId
}

export const fileKey = (agent: string, path: string): string => `${agent}/${path}`

export function areaPath(rt: ProjectRuntime, dir: string, rel: string): string {
  return (rt.ports.platform.os === 'win32' ? win32 : posix).join(dir, ...rel.split('/'))
}

export function portableId(rt: ProjectRuntime, portable: Uint8Array): ChunkId {
  const keys = rt.keyring.epochs.get(rt.keyring.current)
  if (keys === undefined) throw new Error('current epoch has no keys')
  return chunkId(keys.chunkIdKey, portable)
}

/** The files in an agent's per-project folder (flat), keyed by name, in portable form. */
export async function readArea(rt: ProjectRuntime, view: SessionView, dir: string): Promise<Map<string, AreaFile>> {
  const files = new Map<string, AreaFile>()
  for (const name of await rt.ports.fs.list(dir)) {
    const stat = await rt.ports.fs.stat(areaPath(rt, dir, name))
    if (stat?.kind !== 'file' || stat.size > MAX_FILE_BYTES) continue
    const bytes = await rt.ports.fs.readFile(areaPath(rt, dir, name))
    if (bytes === null) continue
    const portable = utf8Encode(view.mapper.toPortableText(utf8Decode(bytes)))
    files.set(name, { portable, id: portableId(rt, portable) })
  }
  return files
}
