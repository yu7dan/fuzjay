import { err, ok, type Result } from '@fuzjay/std'
import { aeadOpen, aeadSeal, chunkId } from '@fuzjay/crypto'
import { concatBytes, fuzjayError, utf8Encode, type ChunkId, type FuzjayError } from '@fuzjay/protocol'
import type { ProjectRuntime } from '../log/index.js'
import { StorageKeys } from '../storage-layout.js'

/**
 * Encrypted, content-addressed blobs for anything too large for an event (code patches, files).
 * The ID is a keyed hash of the plaintext, so identical content is stored once per project and a
 * chunk can be verified after decryption; storage sees neither content nor equality across projects.
 *
 * Layout: version (1) | epoch (u32) | nonce (24) | ciphertext
 */
const VERSION = 1
const NONCE_BYTES = 24
const HEADER_BYTES = 1 + 4

const ad = (id: ChunkId): Uint8Array => utf8Encode(`fuzjay/chunk/v1/${id}`)

export async function putChunk(rt: ProjectRuntime, plaintext: Uint8Array): Promise<ChunkId> {
  const epoch = rt.keyring.current
  const keys = rt.keyring.epochs.get(epoch)
  if (keys === undefined) throw new Error('current epoch has no keys')
  const id = chunkId(keys.chunkIdKey, plaintext)
  const sealed = aeadSeal(keys.contentKey, plaintext, ad(id))
  const header = new Uint8Array(HEADER_BYTES)
  header[0] = VERSION
  new DataView(header.buffer).setUint32(1, epoch)
  await rt.ports.storage.put(StorageKeys.chunk(rt.project, id), concatBytes([header, sealed.nonce, sealed.ciphertext]))
  return id
}

export async function getChunk(
  rt: ProjectRuntime,
  id: ChunkId,
): Promise<Result<Uint8Array, FuzjayError<'FJ-CHUNK-001' | 'FJ-CHUNK-002'>>> {
  const bytes = await rt.ports.storage.get(StorageKeys.chunk(rt.project, id))
  if (bytes === null || bytes.length < HEADER_BYTES + NONCE_BYTES || bytes[0] !== VERSION) {
    return err(fuzjayError('FJ-CHUNK-001', id))
  }
  const epoch = new DataView(bytes.buffer, bytes.byteOffset).getUint32(1)
  const keys = rt.keyring.epochs.get(epoch)
  const sealed = { nonce: bytes.slice(HEADER_BYTES, HEADER_BYTES + NONCE_BYTES), ciphertext: bytes.slice(HEADER_BYTES + NONCE_BYTES) }
  const plaintext = keys === undefined ? null : aeadOpen(keys.contentKey, sealed, ad(id))
  if (plaintext === null || keys === undefined) return err(fuzjayError('FJ-CHUNK-001', id))
  return chunkId(keys.chunkIdKey, plaintext) === id ? ok(plaintext) : err(fuzjayError('FJ-CHUNK-002', id))
}
