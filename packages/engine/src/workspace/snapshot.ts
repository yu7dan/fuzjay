import { posix, win32 } from 'node:path'
import { chunkId } from '@fuzjay/crypto'
import { canonicalJson, utf8Encode, type ChunkId, type WorkspaceSnapshotBody } from '@fuzjay/protocol'
import type { ProjectRuntime } from '../log/index.js'

/** Untracked files Fuzjay will carry; larger work belongs in Git. */
const MAX_FILES = 200
const MAX_FILE_BYTES = 5 * 1024 * 1024

export interface LocalSnapshot {
  readonly body: WorkspaceSnapshotBody
  /** Plaintext for every chunk the snapshot references (to upload only when it is new). */
  readonly contents: ReadonlyMap<ChunkId, Uint8Array>
}

export const nativeJoin = (rt: ProjectRuntime, rel: string): string =>
  (rt.ports.platform.os === 'win32' ? win32 : posix).join(rt.root, ...rel.split('/'))

/** The project's uncommitted work right now, or `null` when the project root is not a Git repository root. */
export async function takeSnapshot(rt: ProjectRuntime): Promise<LocalSnapshot | null> {
  const { git } = rt.ports
  const root = await git.root(rt.root)
  if (root === null || (await rt.ports.platform.realpath(root)) !== rt.root) return null
  const keys = rt.keyring.epochs.get(rt.keyring.current)
  if (keys === undefined) return null
  const contents = new Map<ChunkId, Uint8Array>()
  const add = (bytes: Uint8Array): ChunkId => {
    const id = chunkId(keys.chunkIdKey, bytes)
    contents.set(id, bytes)
    return id
  }
  const state = await git.state(root)
  const diff = await git.diff(root)
  const files: { path: string; chunk: ChunkId }[] = []
  for (const path of (await git.untracked(root)).slice(0, MAX_FILES).sort()) {
    const bytes = await rt.ports.fs.readFile(nativeJoin(rt, path))
    if (bytes !== null && bytes.length <= MAX_FILE_BYTES) files.push({ path, chunk: add(bytes) })
  }
  const patch = diff.length === 0 ? null : add(diff)
  const identity = { head: state.head, patch, files: files.map((f) => [f.path, f.chunk]) }
  const fingerprint = chunkId(keys.chunkIdKey, utf8Encode(canonicalJson(identity)))
  const base = rt.state.workspace?.fingerprint ?? null
  return { body: { head: state.head, branch: state.branch, patch, files, fingerprint, base }, contents }
}
