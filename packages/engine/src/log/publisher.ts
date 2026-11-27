import {
  canonicalJson,
  decodeHeadFile,
  encodeHeadFile,
  encodeSegmentFile,
  utf8Encode,
  type DecodedEvent,
  type Json,
} from '@fuzjay/protocol'
import { sealSegment, segmentHash, signHead, verifyHead } from '@fuzjay/crypto'
import { nextSegmentHeader, type ChainTip } from '@fuzjay/core'
import { assert } from '@fuzjay/std'
import { StorageKeys } from '../storage-layout.js'
import type { ProjectRuntime } from './project-runtime.js'

const MAX_EVENTS_PER_SEGMENT = 500

/**
 * Publish this device's unpublished events. Where we stopped is read from our own signed HEAD
 * in storage (never from local state), so a lost cache cannot re-publish and fork our chain.
 * Order: segments first, HEAD last; a crash in between leaves orphans readers ignore.
 */
export async function publish(rt: ProjectRuntime): Promise<number> {
  const self = rt.unlocked.device
  let tip = await publishedTip(rt)
  const pending = rt.events
    .filter((e) => e.device === self && e.seq > (tip?.lastSeq ?? 0))
    .sort((a, b) => a.seq - b.seq)
  for (let i = 0; i < pending.length; i += MAX_EVENTS_PER_SEGMENT) {
    tip = await publishSegment(rt, tip, pending.slice(i, i + MAX_EVENTS_PER_SEGMENT))
  }
  const last = pending.at(-1)
  if (tip !== null && last !== undefined) {
    const head = { v: 1 as const, project: rt.project, device: self, lastSeq: tip.lastSeq, segmentHash: tip.hash, hlc: last.hlc }
    await rt.ports.storage.put(StorageKeys.head(rt.project, self), encodeHeadFile(signHead(head, rt.unlocked.keys.signing.secretKey)))
  }
  return pending.length
}

async function publishSegment(rt: ProjectRuntime, prev: ChainTip | null, events: readonly DecodedEvent[]): Promise<ChainTip> {
  const epoch = rt.keyring.current
  const keys = rt.keyring.epochs.get(epoch)
  assert(keys !== undefined, 'current epoch must have keys')
  const header = nextSegmentHeader({ project: rt.project, device: rt.unlocked.device, epoch, prev, events })
  assert(header.ok, 'local events must be contiguous')
  const plaintext = utf8Encode(canonicalJson(events as unknown as Json))
  const file = sealSegment({ header: header.value, plaintext, contentKey: keys.contentKey, signingSecretKey: rt.unlocked.keys.signing.secretKey })
  const bytes = encodeSegmentFile(file)
  await rt.ports.storage.put(StorageKeys.segment(rt.project, rt.unlocked.device, header.value.firstSeq), bytes)
  return { lastSeq: header.value.lastSeq, hash: segmentHash(bytes) }
}

async function publishedTip(rt: ProjectRuntime): Promise<ChainTip | null> {
  const bytes = await rt.ports.storage.get(StorageKeys.head(rt.project, rt.unlocked.device))
  const head = bytes === null ? null : decodeHeadFile(bytes)
  if (!head?.ok) return null
  assert(verifyHead(head.value, rt.unlocked.keys.signing.publicKey), 'our own HEAD has an invalid signature')
  return { lastSeq: head.value.head.lastSeq, hash: head.value.head.segmentHash }
}
