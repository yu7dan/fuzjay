import { andThen, assert, err, ok, type Result } from '@fuzjay/std'
import { fuzjayError, type FuzjayError } from '../errors/index.js'
import { parseDeviceId, type DeviceId } from '../ids/index.js'

/**
 * Wire format for hybrid logical clock (HLC) timestamps.
 * Physical milliseconds + logical counter + device ID form a total order;
 * advancement rules live in the @fuzjay/core clock module.
 */
export interface HlcTimestamp {
  readonly wallMs: number
  readonly counter: number
  readonly device: DeviceId
}

const WALL_HEX_WIDTH = 12
const COUNTER_HEX_WIDTH = 4
const ENCODED_PATTERN = /^([0-9a-f]{12})\.([0-9a-f]{4})\.(.+)$/

/** Limits implied by the encoding width: 48-bit physical milliseconds (good until year 10889), 16-bit logical counter. */
export const HLC_MAX_WALL_MS = 16 ** WALL_HEX_WIDTH - 1
export const HLC_MAX_COUNTER = 16 ** COUNTER_HEX_WIDTH - 1

/** Whether the timestamp fits the range expressible by the fixed-width encoding. */
export function isEncodableHlc(t: HlcTimestamp): boolean {
  const wallOk = Number.isSafeInteger(t.wallMs) && t.wallMs >= 0 && t.wallMs <= HLC_MAX_WALL_MS
  const counterOk = Number.isInteger(t.counter) && t.counter >= 0 && t.counter <= HLC_MAX_COUNTER
  return wallOk && counterOk
}

/**
 * Encode to a fixed-width string. Fixed width guarantees that lexicographic string order
 * equals the timestamp total order, so the result can be used directly as a storage sort key.
 *
 * An out-of-range timestamp can only come from a programmer bug (normal advancement never
 * overflows), so this uses an assertion rather than `Result`.
 */
export function encodeHlc(t: HlcTimestamp): string {
  assert(isEncodableHlc(t), `timestamp out of encoding range: wallMs=${String(t.wallMs)} counter=${String(t.counter)}`)
  const wall = t.wallMs.toString(16).padStart(WALL_HEX_WIDTH, '0')
  const counter = t.counter.toString(16).padStart(COUNTER_HEX_WIDTH, '0')
  return `${wall}.${counter}.${t.device}`
}

export function decodeHlc(
  encoded: string,
): Result<HlcTimestamp, FuzjayError<'FJ-HLC-003' | 'FJ-PROTO-001'>> {
  const match = ENCODED_PATTERN.exec(encoded)
  if (match === null) return err(fuzjayError('FJ-HLC-003', encoded))
  const [, wallHex = '', counterHex = '', rawDevice = ''] = match
  return andThen(parseDeviceId(rawDevice), (device) =>
    ok({ wallMs: parseInt(wallHex, 16), counter: parseInt(counterHex, 16), device }),
  )
}
