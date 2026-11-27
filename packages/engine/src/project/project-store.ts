import { assert, err, ok, type Result } from '@fuzjay/std'
import {
  canonicalJson,
  fuzjayError,
  parseProjectId,
  utf8Decode,
  utf8Encode,
  type FuzjayError,
  type ProjectId,
} from '@fuzjay/protocol'
import {
  aeadOpen,
  aeadSeal,
  deriveProjectSubkeys,
  generateProjectKey,
  unwrapProjectKey,
  wrapProjectKey,
  type ProjectSubkeys,
} from '@fuzjay/crypto'
import * as v from 'valibot'
import type { EnginePorts } from '../ports.js'
import { StorageKeys } from '../storage-layout.js'
import { decodeSealed, encodeSealed, type UnlockedDevice } from '../vault/index.js'

export interface ProjectInfo {
  readonly id: ProjectId
  readonly name: string
  readonly gitRemote: string | null
}

/** All epochs of a project's key that this device can open, newest last. */
export interface ProjectKeyring {
  readonly current: number
  readonly epochs: ReadonlyMap<number, ProjectSubkeys>
}

const metaAd = (id: ProjectId): Uint8Array => utf8Encode(`fuzjay/project-meta/v1/${id}`)
const metaSchema = v.object({ name: v.string(), gitRemote: v.nullable(v.string()) })

export async function createProject(
  ports: EnginePorts,
  unlocked: UnlockedDevice,
  input: { readonly name: string; readonly gitRemote: string | null },
): Promise<ProjectInfo> {
  const id = parseProjectId(ports.random.id())
  assert(id.ok, 'Random.id() must produce a valid project id')
  const key = generateProjectKey(0)
  await ports.storage.put(StorageKeys.projectKey(id.value, 0), encodeSealed(wrapProjectKey(unlocked.rootKey, id.value, key)))
  const meta = utf8Encode(canonicalJson({ name: input.name, gitRemote: input.gitRemote }))
  const sealed = aeadSeal(deriveProjectSubkeys(key).contentKey, meta, metaAd(id.value))
  await ports.storage.put(StorageKeys.projectMeta(id.value), encodeSealed(sealed))
  return { id: id.value, ...input }
}

export async function loadKeyring(
  ports: EnginePorts,
  unlocked: UnlockedDevice,
  id: ProjectId,
): Promise<Result<ProjectKeyring, FuzjayError<'FJ-CRYPTO-002' | 'FJ-VAULT-001' | 'FJ-VAULT-002'>>> {
  const epochs = new Map<number, ProjectSubkeys>()
  for (const key of await ports.storage.list(`projects/${id}/keys/`)) {
    const epoch = Number(/epoch-(\d+)\.wrap$/.exec(key)?.[1] ?? NaN)
    const file = Number.isInteger(epoch) ? await ports.storage.get(key) : null
    const sealed = file === null ? null : decodeSealed(file)
    if (!sealed?.ok) continue
    const pk = unwrapProjectKey(unlocked.rootKey, id, epoch, sealed.value)
    if (!pk.ok) return pk
    epochs.set(epoch, deriveProjectSubkeys(pk.value))
  }
  if (epochs.size === 0) return err(fuzjayError('FJ-VAULT-002', `no keys for project ${id}`))
  return ok({ current: Math.max(...epochs.keys()), epochs })
}

/** Every project in the account that this device can decrypt. */
export async function listProjects(ports: EnginePorts, unlocked: UnlockedDevice): Promise<readonly ProjectInfo[]> {
  const ids = new Set((await ports.storage.list(StorageKeys.projects)).map((k) => k.split('/')[1] ?? ''))
  const found: ProjectInfo[] = []
  for (const raw of ids) {
    const id = parseProjectId(raw)
    if (!id.ok) continue
    const info = await readMeta(ports, unlocked, id.value)
    if (info !== null) found.push(info)
  }
  return found
}

async function readMeta(ports: EnginePorts, unlocked: UnlockedDevice, id: ProjectId): Promise<ProjectInfo | null> {
  const [keyring, file] = await Promise.all([loadKeyring(ports, unlocked, id), ports.storage.get(StorageKeys.projectMeta(id))])
  const sealed = file === null ? null : decodeSealed(file)
  const contentKey = keyring.ok ? keyring.value.epochs.get(0)?.contentKey : undefined
  if (sealed === null || !sealed.ok || contentKey === undefined) return null
  const plain = aeadOpen(contentKey, sealed.value, metaAd(id))
  const meta = plain === null ? null : v.safeParse(metaSchema, JSON.parse(utf8Decode(plain)))
  return meta?.success === true ? { id, ...meta.output } : null
}
