import { err, ok, type Result } from '@fuzjay/std'
import { fuzjayError, utf8Encode, type FuzjayError, type ProjectId } from '@fuzjay/protocol'
import { AEAD_KEY_BYTES, aeadOpen, aeadSeal, randomBytes, type Sealed } from '../primitives/index.js'
import { lib } from '../sodium/index.js'

/**
 * Each project has its own key, versioned by epoch. Revoking a device starts a new epoch, so
 * everything written afterwards is unreadable to the revoked device.
 * Guests receive one project's epoch key, never the account root key.
 */
export interface ProjectKey {
  readonly epoch: number
  readonly key: Uint8Array
}

/** Purpose-specific keys derived from a project key, so one key is never used for two jobs. */
export interface ProjectSubkeys {
  /** Encrypts segment bodies and chunks. */
  readonly contentKey: Uint8Array
  /** Keys chunk content addresses, so storage cannot match plaintexts across projects. */
  readonly chunkIdKey: Uint8Array
}

const KDF_CONTEXT = 'fjproj01'
const enum Subkey {
  Content = 1,
  ChunkId = 2,
}

const wrapAd = (project: ProjectId, epoch: number): Uint8Array =>
  utf8Encode(`fuzjay/project-key/v1/${project}/${String(epoch)}`)

export const generateProjectKey = (epoch: number): ProjectKey => ({ epoch, key: randomBytes(AEAD_KEY_BYTES) })

/** Wrapping binds the key to its project and epoch: a wrapped key cannot be replayed under another. */
export const wrapProjectKey = (rootKey: Uint8Array, project: ProjectId, pk: ProjectKey): Sealed =>
  aeadSeal(rootKey, pk.key, wrapAd(project, pk.epoch))

export function unwrapProjectKey(
  rootKey: Uint8Array,
  project: ProjectId,
  epoch: number,
  sealed: Sealed,
): Result<ProjectKey, FuzjayError<'FJ-CRYPTO-002'>> {
  const key = aeadOpen(rootKey, sealed, wrapAd(project, epoch))
  return key === null ? err(fuzjayError('FJ-CRYPTO-002', `project key epoch ${String(epoch)}`)) : ok({ epoch, key })
}

export function deriveProjectSubkeys(pk: ProjectKey): ProjectSubkeys {
  const s = lib()
  return {
    contentKey: s.crypto_kdf_derive_from_key(AEAD_KEY_BYTES, Subkey.Content, KDF_CONTEXT, pk.key),
    chunkIdKey: s.crypto_kdf_derive_from_key(AEAD_KEY_BYTES, Subkey.ChunkId, KDF_CONTEXT, pk.key),
  }
}
