import type { Brand } from '@fuzjay/std'
import { opaqueIdParser } from './opaque-id.js'

/** Device ID: derived from the device's public key; globally unique and lexicographically comparable. */
export type DeviceId = Brand<string, 'DeviceId'>

export const parseDeviceId = opaqueIdParser<'DeviceId', 'FJ-PROTO-001'>('FJ-PROTO-001')
