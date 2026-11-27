import { utf8Decode, utf8Encode } from '@fuzjay/protocol'

/** The two halves of a QUIC stream as the iroh binding exposes them. */
export interface FrameWriter {
  write(buf: number[]): Promise<number>
  finish(): Promise<void>
}
export interface FrameReader {
  readExact(size: number): Promise<number[]>
}

/** A peer cannot make us allocate more than this for one message. */
const MAX_FRAME_BYTES = 16 * 1024 * 1024

/** One JSON message, prefixed with its byte length (u32, big endian). */
export async function writeFrame(stream: FrameWriter, message: unknown): Promise<void> {
  const body = utf8Encode(JSON.stringify(message))
  const header = new Uint8Array(4)
  new DataView(header.buffer).setUint32(0, body.length)
  await stream.write(Array.from(header))
  await stream.write(Array.from(body))
}

export async function readFrame(stream: FrameReader): Promise<unknown> {
  const header = Uint8Array.from(await stream.readExact(4))
  const length = new DataView(header.buffer).getUint32(0)
  if (length > MAX_FRAME_BYTES) throw new Error(`frame too large: ${String(length)} bytes`)
  return JSON.parse(utf8Decode(Uint8Array.from(await stream.readExact(length))))
}
