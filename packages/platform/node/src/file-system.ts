import { appendFile, mkdir, open, readFile, readdir, rm, stat } from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import type { FileStat, FileSystem } from '@fuzjay/contracts'
import { writeFileAtomic } from './atomic-write.js'

/** The real disk behind the `FileSystem` port. Missing files are `null`; other errors propagate. */
export function createNodeFileSystem(): FileSystem {
  return {
    readFile: (path) => nullOnMissing(() => readFile(path)),
    readFrom: (path, offset, length) => readRange(path, offset, length),
    stat: (path) => statFile(path),
    list: (dir) => listNames(dir),
    writeFileAtomic: (path, data) => writeFileAtomic(path, data),
    appendFile: (path, data) => appendFile(path, data),
    mkdirp: async (dir) => {
      await mkdir(dir, { recursive: true })
    },
    remove: async (path) => {
      await rm(path, { recursive: true, force: true })
    },
  }
}

async function nullOnMissing<T>(operation: () => Promise<T>): Promise<T | null> {
  try {
    return await operation()
  } catch (error) {
    if (isMissing(error)) return null
    rethrow(error)
  }
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

function rethrow(error: unknown): never {
  throw error instanceof Error ? error : new Error(String(error))
}

async function readRange(
  path: string,
  offset: number,
  length: number | undefined,
): Promise<Uint8Array | null> {
  return nullOnMissing(async () => {
    const handle = await open(path, 'r')
    try {
      return await readHandle(handle, offset, length)
    } finally {
      await handle.close()
    }
  })
}

async function readHandle(
  handle: FileHandle,
  offset: number,
  length: number | undefined,
): Promise<Uint8Array> {
  const { size } = await handle.stat()
  const start = Math.min(Math.max(offset, 0), size)
  const end = length === undefined ? size : Math.min(start + Math.max(length, 0), size)
  const buffer = new Uint8Array(end - start)
  if (buffer.length === 0) return buffer
  const { bytesRead } = await handle.read(buffer, 0, buffer.length, start)
  return buffer.subarray(0, bytesRead)
}

async function statFile(path: string): Promise<FileStat | null> {
  return nullOnMissing(async () => {
    const info = await stat(path)
    const kind = info.isDirectory() ? 'directory' : 'file'
    return { kind, size: info.size, mtimeMs: info.mtimeMs, fileId: `${String(info.dev)}:${String(info.ino)}` }
  })
}

async function listNames(dir: string): Promise<readonly string[]> {
  return (await nullOnMissing(() => readdir(dir))) ?? []
}
