import { err, ok, type Result } from '@fuzjay/std'
import { fuzjayError, toBase64Url, type DeviceId, type FuzjayError, type OsKind } from '@fuzjay/protocol'
import { deviceIdFor, mac, verifyMac } from '@fuzjay/crypto'
import * as v from 'valibot'
import { base64UrlSchema, decodeJson, encodeJson } from './vault-codec.js'

/** A device's public identity in the registry (`devices/<id>.json`). */
export interface DeviceRecord {
  readonly device: DeviceId
  readonly name: string
  readonly os: OsKind
  readonly signingKey: Uint8Array
  readonly boxKey: Uint8Array
  readonly createdAtMs: number
}

const recordSchema = v.object({
  v: v.literal(1),
  record: v.object({
    device: v.string(),
    name: v.string(),
    os: v.picklist(['darwin', 'win32', 'linux']),
    signingKey: base64UrlSchema,
    boxKey: base64UrlSchema,
    createdAtMs: v.number(),
  }),
  mac: base64UrlSchema,
})

const recordJson = (r: DeviceRecord) => ({
  device: r.device,
  name: r.name,
  os: r.os,
  signingKey: toBase64Url(r.signingKey),
  boxKey: toBase64Url(r.boxKey),
  createdAtMs: r.createdAtMs,
})

/** The MAC proves an account member wrote the record: storage cannot inject a device. */
export function encodeDeviceRecord(record: DeviceRecord, registryKey: Uint8Array): Uint8Array {
  const body = recordJson(record)
  return encodeJson({ v: 1, record: body, mac: toBase64Url(mac(registryKey, encodeJson(body))) })
}

export function decodeDeviceRecord(
  bytes: Uint8Array,
  registryKey: Uint8Array,
): Result<DeviceRecord, FuzjayError<'FJ-VAULT-001' | 'FJ-VAULT-004'>> {
  const parsed = decodeJson(bytes, recordSchema, 'device record')
  if (!parsed.ok) return parsed
  const r = parsed.value.record
  const record: DeviceRecord = { ...r, device: deviceIdFor(r.signingKey) }
  const authentic = record.device === r.device && verifyMac(registryKey, encodeJson(recordJson(record)), parsed.value.mac)
  return authentic ? ok(record) : err(fuzjayError('FJ-VAULT-004', r.device))
}
