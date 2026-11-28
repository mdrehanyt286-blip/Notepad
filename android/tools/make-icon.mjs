import fs from 'node:fs'
import zlib from 'node:zlib'

const size = 192
const table = new Int32Array(256)
for (let n = 0; n < 256; n++) {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  table[n] = c
}
function crc32(buffer) {
  let c = 0xffffffff
  for (const byte of buffer) c = table[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const name = Buffer.from(type)
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])))
  return Buffer.concat([length, name, data, crc])
}
function inside(points, x, y) {
  let hit = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i]
    const [xj, yj] = points[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}
const crown = [
  [0.13, 0.68], [0.23, 0.30], [0.37, 0.49], [0.50, 0.20],
  [0.63, 0.49], [0.77, 0.30], [0.87, 0.68],
]
const gems = [[0.23, 0.30], [0.50, 0.20], [0.77, 0.30]]
const radius = 34

const raw = Buffer.alloc((size * 4 + 1) * size)
for (let y = 0; y < size; y++) {
  const row = y * (size * 4 + 1)
  raw[row] = 0
  for (let x = 0; x < size; x++) {
    const nx = x / size
    const ny = y / size
    const dx = Math.max(radius - x, 0, x - (size - 1 - radius))
    const dy = Math.max(radius - y, 0, y - (size - 1 - radius))
    const dd = dx * dx + dy * dy
    if (dd > radius * radius) continue

    let r = 6 + Math.round(14 * ny)
    let g = 11 + Math.round(24 * ny)
    let b = 26 + Math.round(66 * ny)
    const glow = Math.max(0, 1 - Math.hypot(nx - 0.5, ny - 0.22) * 2.4)
    r += Math.round(12 * glow); g += Math.round(26 * glow); b += Math.round(70 * glow)

    const inCrown = inside(crown, nx, ny) || (nx > 0.17 && nx < 0.83 && ny > 0.66 && ny < 0.75)
    const gem = gems.some(([gx, gy]) => Math.hypot(nx - gx, ny - gy) < 0.028)
    if (inCrown || gem) {
      const t = Math.max(0, Math.min(1, (ny - 0.18) / 0.55))
      r = Math.round(255 - 42 * t)
      g = Math.round(220 - 45 * t)
      b = Math.round(120 - 65 * t)
      if (gem) { r = 255; g = 238; b = 170 }
    }
    if (dd > (radius - 2) * (radius - 2)) { r = Math.round(r * 0.7); g = Math.round(g * 0.7); b = Math.round(b * 0.7) }

    const offset = row + 1 + x * 4
    raw[offset] = r; raw[offset + 1] = g; raw[offset + 2] = b; raw[offset + 3] = 255
  }
}
const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(size, 0)
ihdr.writeUInt32BE(size, 4)
ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
])
const target = new URL('../res/drawable/ic_launcher.png', import.meta.url)
fs.mkdirSync(new URL('../res/drawable/', import.meta.url), { recursive: true })
fs.writeFileSync(target, png)
console.log(`Wrote ${target.pathname} (${png.length} bytes)`)
