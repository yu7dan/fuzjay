import { beforeEach, describe, expect, it } from 'vitest'
import { utf8Decode, utf8Encode } from '@fuzjay/protocol'
import type { FileStat, FileSystem } from '@fuzjay/contracts'

/** What a `FileSystem` implementation under test hands to the shared suite. */
export interface FileSystemContractEnv {
  readonly fs: FileSystem
  /** An existing absolute directory that the suite may use freely (each test gets a fresh one). */
  readonly root: string
  /** Joins path segments in the implementation's own syntax (POSIX or Windows). */
  readonly join: (...parts: string[]) => string
}

interface ContractIo {
  readonly fs: FileSystem
  path: (...parts: string[]) => string
  writeText: (file: string, text: string) => Promise<void>
  readText: (file: string) => Promise<string | null>
  statOf: (file: string) => Promise<FileStat>
}

type EnvGetter = () => FileSystemContractEnv

/**
 * The behaviour every `FileSystem` implementation must share. Backend-specific extras
 * (permissions, symlinks, watchers) are tested by the implementation itself.
 */
export function describeFileSystemContract(name: string, make: () => Promise<FileSystemContractEnv>): void {
  describe(`FileSystem contract: ${name}`, () => {
    let env: FileSystemContractEnv
    beforeEach(async () => {
      env = await make()
    })
    describeMissingPaths(() => env)
    describeDirectories(() => env)
    describeWrites(() => env)
    describeReads(() => env)
    describeStat(() => env)
    describeListing(() => env)
    describeRemoval(() => env)
  })
}

function createIo(env: FileSystemContractEnv): ContractIo {
  return {
    fs: env.fs,
    path: (...parts) => env.join(env.root, ...parts),
    writeText: (file, text) => env.fs.writeFileAtomic(file, utf8Encode(text)),
    readText: async (file) => {
      const bytes = await env.fs.readFile(file)
      return bytes === null ? null : utf8Decode(bytes)
    },
    statOf: async (file) => {
      const info = await env.fs.stat(file)
      if (info === null) throw new Error(`expected "${file}" to exist`)
      return info
    },
  }
}

function describeMissingPaths(getEnv: EnvGetter): void {
  it('returns null from readFile, readFrom and stat for a missing file', async () => {
    const io = createIo(getEnv())
    const missing = io.path('missing.txt')
    expect(await io.fs.readFile(missing)).toBeNull()
    expect(await io.fs.readFrom(missing, 0)).toBeNull()
    expect(await io.fs.stat(missing)).toBeNull()
  })

  it('lists a missing directory as empty', async () => {
    const io = createIo(getEnv())
    expect(await io.fs.list(io.path('no-such-dir'))).toEqual([])
  })
}

function describeDirectories(getEnv: EnvGetter): void {
  it('creates nested directories with mkdirp', async () => {
    const io = createIo(getEnv())
    const nested = io.path('a', 'b', 'c')
    await io.fs.mkdirp(nested)
    await io.writeText(io.path('a', 'b', 'c', 'file.txt'), 'hello')
    expect(await io.readText(io.path('a', 'b', 'c', 'file.txt'))).toBe('hello')
    expect(await io.fs.list(io.path('a', 'b'))).toEqual(['c'])
  })

  it('stats directories as well as files', async () => {
    const io = createIo(getEnv())
    await io.fs.mkdirp(io.path('d'))
    await io.writeText(io.path('d', 'f.txt'), 'x')
    expect((await io.fs.stat(io.path('d')))?.kind).toBe('directory')
    expect((await io.fs.stat(io.path('d', 'f.txt')))?.kind).toBe('file')
  })
}

function describeWrites(getEnv: EnvGetter): void {
  it('reads back what writeFileAtomic wrote', async () => {
    const io = createIo(getEnv())
    await io.writeText(io.path('atomic.txt'), 'first')
    expect(await io.readText(io.path('atomic.txt'))).toBe('first')
  })

  it('overwrites an existing file', async () => {
    const io = createIo(getEnv())
    const file = io.path('overwrite.txt')
    await io.writeText(file, 'first version')
    await io.writeText(file, 'second')
    expect(await io.readText(file)).toBe('second')
    expect((await io.statOf(file)).size).toBe(utf8Encode('second').length)
  })
}

function describeReads(getEnv: EnvGetter): void {
  it('creates a missing file on append and appends after that', async () => {
    const io = createIo(getEnv())
    const file = io.path('append.txt')
    await io.fs.appendFile(file, utf8Encode('one'))
    expect(await io.readText(file)).toBe('one')
    await io.fs.appendFile(file, utf8Encode('two'))
    expect(await io.readText(file)).toBe('onetwo')
  })

  it('reads from an offset and respects a length', async () => {
    const io = createIo(getEnv())
    const file = io.path('range.txt')
    await io.writeText(file, '0123456789')
    const tail = await io.fs.readFrom(file, 4)
    const middle = await io.fs.readFrom(file, 4, 3)
    expect(utf8Decode(tail ?? new Uint8Array())).toBe('456789')
    expect(utf8Decode(middle ?? new Uint8Array())).toBe('456')
    expect(await io.fs.readFrom(file, 10)).toEqual(new Uint8Array())
  })
}

function describeStat(getEnv: EnvGetter): void {
  it('reports size and mtimeMs', async () => {
    const io = createIo(getEnv())
    const file = io.path('stat.txt')
    await io.writeText(file, 'hello')
    const first = await io.statOf(file)
    expect(first.size).toBe(5)
    expect(Number.isFinite(first.mtimeMs)).toBe(true)
    await io.fs.appendFile(file, utf8Encode(' world'))
    expect((await io.statOf(file)).size).toBe(11)
  })

  it('keeps fileId stable across appends and changes it after remove and recreate', async () => {
    const io = createIo(getEnv())
    const file = io.path('id.txt')
    await io.writeText(file, 'one')
    const original = await io.statOf(file)
    await io.fs.appendFile(file, utf8Encode('two'))
    expect((await io.statOf(file)).fileId).toBe(original.fileId)
    await io.fs.remove(file)
    await io.writeText(io.path('filler.txt'), 'x')
    await io.writeText(file, 'one')
    expect((await io.statOf(file)).fileId).not.toBe(original.fileId)
  })
}

function describeListing(getEnv: EnvGetter): void {
  it('lists entry names rather than paths', async () => {
    const io = createIo(getEnv())
    const dir = io.path('entries')
    await io.fs.mkdirp(dir)
    await io.writeText(io.path('entries', 'a.txt'), 'a')
    await io.writeText(io.path('entries', 'b.txt'), 'b')
    expect([...(await io.fs.list(dir))].sort()).toEqual(['a.txt', 'b.txt'])
  })
}

function describeRemoval(getEnv: EnvGetter): void {
  it('removes a file', async () => {
    const io = createIo(getEnv())
    const file = io.path('remove-me.txt')
    await io.writeText(file, 'gone soon')
    await io.fs.remove(file)
    expect(await io.fs.readFile(file)).toBeNull()
    expect(await io.fs.stat(file)).toBeNull()
  })

  it('removes a whole directory tree', async () => {
    const io = createIo(getEnv())
    const tree = io.path('tree')
    await io.fs.mkdirp(io.path('tree', 'nested'))
    await io.writeText(io.path('tree', 'nested', 'a.txt'), 'a')
    await io.writeText(io.path('tree', 'b.txt'), 'b')
    await io.fs.remove(tree)
    expect(await io.fs.list(tree)).toEqual([])
    expect(await io.fs.readFile(io.path('tree', 'nested', 'a.txt'))).toBeNull()
    expect(await io.fs.stat(tree)).toBeNull()
  })

  it('does not throw when removing a missing path', async () => {
    const io = createIo(getEnv())
    await expect(io.fs.remove(io.path('missing.txt'))).resolves.toBeUndefined()
    await expect(io.fs.remove(io.path('missing', 'dir'))).resolves.toBeUndefined()
  })
}
