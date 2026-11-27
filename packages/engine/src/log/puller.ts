import { decodeHeadFile, parseDeviceId, type DeviceId } from '@fuzjay/protocol'
import type { PeerService } from '@fuzjay/contracts'
import { verifyHead } from '@fuzjay/crypto'
import type { ChainTip } from '@fuzjay/core'
import { appendEventLog } from '../state/index.js'
import { StorageKeys } from '../storage-layout.js'
import { loadDeviceRegistry, type DeviceRecord } from '../vault/index.js'
import type { ProjectRuntime } from './project-runtime.js'
import { readSegment, type FileSource } from './segment-reader.js'

export interface PullReport {
  readonly added: number
  /** Devices whose data was rejected, with the reason. Their verified prefix is still kept. */
  readonly rejected: readonly { readonly device: string; readonly reason: string }[]
}

/** Live P2P connections by device: their files are read from the device itself (the fast path). */
export type PeerMap = ReadonlyMap<DeviceId, PeerService>

/** Fetch and verify every other device's new segments for this project. */
export async function pull(rt: ProjectRuntime, peers: PeerMap = new Map()): Promise<PullReport> {
  const registry = await loadDeviceRegistry(rt.ports, rt.unlocked)
  const rejected: { device: string; reason: string }[] = []
  let added = 0
  for (const device of await remoteDevices(rt, peers)) {
    const record = registry.get(device)
    const result = record === undefined ? 'unknown device' : await pullPreferringPeer(rt, record, peers.get(device))
    if (typeof result === 'number') added += result
    else rejected.push({ device, reason: result })
  }
  return { added, rejected }
}

/**
 * Devices that may have published in this project: those with logs in storage, plus every connected
 * peer — its logs may not have reached this device's copy of the storage yet (the P2P fast path).
 */
async function remoteDevices(rt: ProjectRuntime, peers: PeerMap): Promise<DeviceId[]> {
  const prefix = StorageKeys.logs(rt.project)
  const dirs = new Set((await rt.ports.storage.list(prefix)).map((k) => k.slice(prefix.length).split('/')[0] ?? ''))
  for (const device of peers.keys()) dirs.add(device)
  return [...dirs].flatMap((d) => {
    const id = parseDeviceId(d)
    return id.ok && id.value !== rt.unlocked.device ? [id.value] : []
  })
}

/** Try the device itself first; if the peer drops or misbehaves, fall back to the durable storage. */
async function pullPreferringPeer(rt: ProjectRuntime, device: DeviceRecord, peer: PeerService | undefined): Promise<number | string> {
  if (peer !== undefined) {
    try {
      return await pullDevice(rt, device, peer)
    } catch {
      rt.ports.logger.info('peer read failed, using storage', { device: device.device })
    }
  }
  return pullDevice(rt, device, rt.ports.storage)
}

/** Returns the number of new events, or why the device's data was rejected. */
async function pullDevice(rt: ProjectRuntime, device: DeviceRecord, source: FileSource): Promise<number | string> {
  const target = await verifiedHeadSeq(rt, device, source)
  if (typeof target !== 'number') return target
  return target === 0 ? 0 : followChain(rt, { device, source }, target)
}

/** The last sequence number `device` has published, if its HEAD is present and authentic. */
async function verifiedHeadSeq(rt: ProjectRuntime, device: DeviceRecord, source: FileSource): Promise<number | string> {
  const bytes = await source.get(StorageKeys.head(rt.project, device.device))
  if (bytes === null) return 0 // nothing published yet (or mid-publish: HEAD is written last)
  const head = decodeHeadFile(bytes)
  if (!head.ok) return 'malformed HEAD'
  return verifyHead(head.value, device.signingKey) ? head.value.head.lastSeq : 'HEAD signature invalid'
}

async function followChain(
  rt: ProjectRuntime,
  { device, source }: { readonly device: DeviceRecord; readonly source: FileSource },
  targetSeq: number,
): Promise<number | string> {
  let known: ChainTip | null = rt.state.remotes[device.device] ?? null
  let added = 0
  for (const key of await segmentKeysAfter(rt, { device: device.device, source }, known?.lastSeq ?? 0)) {
    if ((known?.lastSeq ?? 0) >= targetSeq) break
    const step = await readSegment(rt, { key, prev: known, device, source })
    if (!step.ok) return `${step.error.code} ${step.error.detail ?? ''}`.trim()
    added += (await appendEventLog(rt.ports, rt.project, rt.events, step.value.events)).length
    known = step.value.tip
    rt.state.remotes[device.device] = known
  }
  return added
}

async function segmentKeysAfter(
  rt: ProjectRuntime,
  { device, source }: { readonly device: DeviceId; readonly source: FileSource },
  lastSeq: number,
): Promise<string[]> {
  const firstSeqOf = (key: string): number => Number(/(\d+)\.seg$/.exec(key)?.[1] ?? NaN)
  return (await source.list(StorageKeys.segments(rt.project, device)))
    .filter((k) => firstSeqOf(k) > lastSeq)
    .sort((a, b) => firstSeqOf(a) - firstSeqOf(b))
}
