import type { FileStat, FileSystem } from '@fuzjay/contracts'
import { dirnameOf, isInside, normalizePosixPath } from './posix-path.js'

interface MemoryFile {
  readonly id: string
  data: Uint8Array
  mtimeMs: number
}

interface MemoryFileSystemState {
  readonly files: Map<string, MemoryFile>
  readonly dirs: Set<string>
  nextId: number
}

/**
 * An in-memory file system with POSIX-style absolute paths. Directories may be created
 * explicitly (`mkdirp`) or implicitly by writing a file below them.
 */
export function createMemoryFileSystem(): FileSystem {
  const state: MemoryFileSystemState = { files: new Map(), dirs: new Set(['/']), nextId: 1 }
  return {
    readFile: (path) => readBytes(state, path),
    readFrom: (path, offset, length) => readRange(state, path, offset, length),
    stat: (path) => statFile(state, path),
    list: (dir) => listNames(state, dir),
    writeFileAtomic: (path, data) => writeAtomic(state, path, data),
    appendFile: (path, data) => appendBytes(state, path, data),
    mkdirp: (dir) => {
      addDirectories(state, normalizePosixPath(dir))
      return Promise.resolve()
    },
    remove: (path) => {
      removePath(state, path)
      return Promise.resolve()
    },
  }
}

function readBytes(state: MemoryFileSystemState, path: string): Promise<Uint8Array | null> {
  const file = state.files.get(normalizePosixPath(path))
  return Promise.resolve(file === undefined ? null : file.data.slice())
}

function readRange(
  state: MemoryFileSystemState,
  path: string,
  offset: number,
  length: number | undefined,
): Promise<Uint8Array | null> {
  const file = state.files.get(normalizePosixPath(path))
  if (file === undefined) return Promise.resolve(null)
  const start = Math.min(Math.max(offset, 0), file.data.length)
  const end =
    length === undefined
      ? file.data.length
      : Math.min(start + Math.max(length, 0), file.data.length)
  return Promise.resolve(file.data.slice(start, end))
}

function statFile(state: MemoryFileSystemState, path: string): Promise<FileStat | null> {
  const target = normalizePosixPath(path)
  const file = state.files.get(target)
  if (file !== undefined) return Promise.resolve({ kind: 'file', size: file.data.length, mtimeMs: file.mtimeMs, fileId: file.id })
  return Promise.resolve(state.dirs.has(target) ? { kind: 'directory', size: 0, mtimeMs: 0, fileId: `dir:${target}` } : null)
}

function listNames(state: MemoryFileSystemState, dir: string): Promise<readonly string[]> {
  const base = normalizePosixPath(dir)
  const names = new Set<string>()
  for (const file of state.files.keys()) addEntryName(names, file, base)
  for (const directory of state.dirs) addEntryName(names, directory, base)
  return Promise.resolve([...names].sort())
}

function addEntryName(names: Set<string>, path: string, base: string): void {
  const prefix = base === '/' ? '/' : `${base}/`
  if (!path.startsWith(prefix)) return
  const rest = path.slice(prefix.length)
  if (rest === '') return
  const slash = rest.indexOf('/')
  names.add(slash === -1 ? rest : rest.slice(0, slash))
}

function writeAtomic(
  state: MemoryFileSystemState,
  path: string,
  data: Uint8Array,
): Promise<void> {
  const target = normalizePosixPath(path)
  addDirectories(state, dirnameOf(target))
  state.files.set(target, { id: `memory:${String(state.nextId)}`, data: data.slice(), mtimeMs: Date.now() })
  state.nextId += 1
  return Promise.resolve()
}

function appendBytes(
  state: MemoryFileSystemState,
  path: string,
  data: Uint8Array,
): Promise<void> {
  const target = normalizePosixPath(path)
  const existing = state.files.get(target)
  if (existing === undefined) return writeAtomic(state, target, data)
  existing.data = concatBytes(existing.data, data)
  existing.mtimeMs = Date.now()
  return Promise.resolve()
}

function concatBytes(left: Uint8Array, right: Uint8Array): Uint8Array {
  const joined = new Uint8Array(left.length + right.length)
  joined.set(left)
  joined.set(right, left.length)
  return joined
}

function addDirectories(state: MemoryFileSystemState, dir: string): void {
  let current = dir
  while (!state.dirs.has(current)) {
    state.dirs.add(current)
    if (current === '/') return
    current = dirnameOf(current)
  }
}

function removePath(state: MemoryFileSystemState, path: string): void {
  const target = normalizePosixPath(path)
  for (const key of [...state.files.keys()]) {
    if (isInside(key, target)) state.files.delete(key)
  }
  for (const dir of [...state.dirs]) {
    if (dir !== '/' && isInside(dir, target)) state.dirs.delete(dir)
  }
}
