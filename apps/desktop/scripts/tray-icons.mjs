// Draw the tally (two halves of a disc) as macOS template PNGs: black + alpha, 1x and 2x.
// States: in sync (joined), syncing (parted), diverged (right half dropped), off (right half pulled away, faint).
import { writeFileSync, mkdirSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets')

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
function png(size, alphaAt) {
  const raw = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    for (let x = 0; x < size; x++) raw[y * (size * 4 + 1) + 1 + x * 4 + 3] = Math.round(alphaAt(x, y) * 255)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

/** Coverage of one pixel by the two halves, supersampled 8×8. Units: 1 = one point (16 points tall icon). */
function tally(state) {
  const r = 6.5, cx = 8, cy = 8, gap = 0.7
  const shift = { sync: [0, 0, 1], syncing: [1.1, 0, 1], diverged: [0, 1.8, 1], off: [1.8, 0, 0.45] }[state]
  const [dx, dy, rightAlpha] = shift
  return (px, py) => {
    const left = px < cx - gap && (px - cx) ** 2 + (py - cy) ** 2 <= r * r
    const qx = px - dx, qy = py - dy
    const right = qx > cx + gap && (qx - cx) ** 2 + (qy - cy) ** 2 <= r * r
    return left ? 1 : right ? rightAlpha : 0
  }
}

function render(state, scale) {
  const size = 16 * scale, inside = tally(state), n = 8
  return png(size, (x, y) => {
    let sum = 0
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) sum += inside((x + (i + 0.5) / n) / scale, (y + (j + 0.5) / n) / scale)
    return sum / (n * n)
  })
}

mkdirSync(OUT, { recursive: true })
for (const state of ['sync', 'syncing', 'diverged', 'off']) {
  writeFileSync(join(OUT, `tray-${state}Template.png`), render(state, 1))
  writeFileSync(join(OUT, `tray-${state}Template@2x.png`), render(state, 2))
}
console.log(`tray icons → ${OUT}`)
