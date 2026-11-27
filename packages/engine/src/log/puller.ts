import { decodeHeadFile, parseDeviceId, type DeviceId } from '@fuzjay/protocol'
import { verifyHead } from '@fuzjay/crypto'
import type { ChainTip } from '@fuzjay/core'
import { appendEventLog } from '../state/index.js'
import { StorageKeys } from '../storage-layout.js'
import { loadDeviceRegistry, type DeviceRecord } from '../vault/index.js'
import type { ProjectRuntime } from './project-runtime.js'
import { readSegment } from './segment-reader.js'

export interface PullReport {
  readonly added: number
  /** Devices whose data was rejected, with the reason. Their verified prefix is still kept. */
  readonly rejected: readonly { readonly device: string; readonly reason: string }[]
}

/** Fetch and verify every other device's new segments for this project. */
export async function pull(rt: ProjectRuntime): Promise<PullReport> {
  const registry = await loadDeviceRegistry(rt.ports, rt.unlocked)
  const rejected: { device: string; reason: string }[] = []
  let added = 0
  for (const device of await remoteDevices(rt)) {
    const record = registry.get(device)
    const result = record === undefined ? 'unknown device' : await pullDevice(rt, record)
    if (typeof result === 'number') added += result
    else rejected.push({ device, reason: result })
  }
  return { added, rejected }
}

async function remoteDevices(rt: ProjectRuntime): Promise<DeviceId[]> {
  const prefix = StorageKeys.logs(rt.project)
  const dirs = new Set((await rt.ports.storage.list(prefix)).map((k) => k.slice(prefix.length).split('/')[0] ?? ''))
  return [...dirs].flatMap((d) => {
    const id = parseDeviceId(d)
    return id.ok && id.value !== rt.unlocked.device ? [id.value] : []
  })
}

/** Returns the number of new events, or why the device's data was rejected. */
async function pullDevice(rt: ProjectRuntime, device: DeviceRecord): Promise<number | string> {
  const target = await verifiedHeadSeq(rt, device)
  return typeof target === 'number' ? followChain(rt, device, target) : target
}

/** The last sequence number `device` has published, if its HEAD is present and authentic. */
async function verifiedHeadSeq(rt: ProjectRuntime, device: DeviceRecord): Promise<number | string> {
  const bytes = await rt.ports.storage.get(StorageKeys.head(rt.project, device.device))
  const head = bytes === null ? null : decodeHeadFile(bytes)
  if (!head?.ok) return 'missing or malformed HEAD'
  return verifyHead(head.value, device.signingKey) ? head.value.head.lastSeq : 'HEAD signature invalid'
}

async function followChain(rt: ProjectRuntime, device: DeviceRecord, targetSeq: number): Promise<number | string> {
  let known: ChainTip | null = rt.state.remotes[device.device] ?? null
  let added = 0
  for (const key of await segmentKeysAfter(rt, device.device, known?.lastSeq ?? 0)) {
    if ((known?.lastSeq ?? 0) >= targetSeq) break
    const step = await readSegment(rt, key, known, device)
    if (!step.ok) return `${step.error.code} ${step.error.detail ?? ''}`.trim()
    added += (await appendEventLog(rt.ports, rt.project, rt.events, step.value.events)).length
    known = step.value.tip
    rt.state.remotes[device.device] = known
  }
  return added
}

async function segmentKeysAfter(rt: ProjectRuntime, device: DeviceId, lastSeq: number): Promise<string[]> {
  const firstSeqOf = (key: string): number => Number(/(\d+)\.seg$/.exec(key)?.[1] ?? NaN)
  return (await rt.ports.storage.list(StorageKeys.segments(rt.project, device)))
    .filter((k) => firstSeqOf(k) > lastSeq)
    .sort((a, b) => firstSeqOf(a) - firstSeqOf(b))
}
