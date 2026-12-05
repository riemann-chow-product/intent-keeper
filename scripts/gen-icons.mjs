/**
 * Generates the app + tray icons without any image dependency.
 * Run: node scripts/gen-icons.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

const CRC_TABLE = new Int32Array(256)
for (let n = 0; n < 256; n++) {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  CRC_TABLE[n] = c
}

function crc32(buf) {
  let c = 0xffffffff
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const name = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])))
  return Buffer.concat([length, name, data, crc])
}

function encodePng(width, height, rgba) {
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

function canvas(size) {
  return { size, data: new Float32Array(size * size * 4) }
}

function blend(c, x, y, [r, g, b], alpha) {
  const i = (y * c.size + x) * 4
  const da = c.data[i + 3]
  const outA = alpha + da * (1 - alpha)
  if (outA <= 0.0001) return
  c.data[i] = (r * alpha + c.data[i] * da * (1 - alpha)) / outA
  c.data[i + 1] = (g * alpha + c.data[i + 1] * da * (1 - alpha)) / outA
  c.data[i + 2] = (b * alpha + c.data[i + 2] * da * (1 - alpha)) / outA
  c.data[i + 3] = outA
}

function paint(c, sdf, colorAt, supersample = 4) {
  const { size } = c
  const steps = supersample
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let hits = 0
      for (let sy = 0; sy < steps; sy++) {
        for (let sx = 0; sx < steps; sx++) {
          const px = x + (sx + 0.5) / steps
          const py = y + (sy + 0.5) / steps
          if (sdf(px, py) <= 0) hits++
        }
      }
      if (!hits) continue
      const sample = colorAt(x, y)
      if (!sample) continue
      blend(c, x, y, sample.rgb, (hits / (steps * steps)) * (sample.a ?? 1))
    }
  }
}

const sdRoundRect = (x, y, cx, cy, hw, hh, r) => {
  const qx = Math.abs(x - cx) - (hw - r)
  const qy = Math.abs(y - cy) - (hh - r)
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r
}

const sdCapsule = (x, y, x1, y1, x2, y2, r) => {
  const dx = x2 - x1
  const dy = y2 - y1
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)) - r
}

function toBuffer(c) {
  const out = Buffer.alloc(c.size * c.size * 4)
  for (let i = 0; i < c.data.length; i += 4) {
    out[i] = Math.round(Math.max(0, Math.min(255, c.data[i])))
    out[i + 1] = Math.round(Math.max(0, Math.min(255, c.data[i + 1])))
    out[i + 2] = Math.round(Math.max(0, Math.min(255, c.data[i + 2])))
    out[i + 3] = Math.round(Math.max(0, Math.min(1, c.data[i + 3])) * 255)
  }
  return out
}

/** Tray glyph: a gate (bounded context + a single threshold). */
function trayIcon(size) {
  const c = canvas(size)
  const s = size / 22
  const cx = size / 2
  const cy = size / 2
  paint(c, (x, y) => Math.abs(sdRoundRect(x, y, cx, cy, 7.6 * s, 7.6 * s, 2.9 * s)) - 0.95 * s, () => ({
    rgb: [0, 0, 0],
    a: 1
  }))
  paint(c, (x, y) => sdCapsule(x, y, cx, cy - 5.2 * s, cx, cy + 5.2 * s, 1.05 * s), () => ({
    rgb: [0, 0, 0],
    a: 1
  }))
  return encodePng(size, size, toBuffer(c))
}

function appIcon(size) {
  const c = canvas(size)
  const s = size / 1024
  const cx = size / 2
  const cy = size / 2

  // body
  paint(
    c,
    (x, y) => sdRoundRect(x, y, cx, cy, 460 * s, 460 * s, 226 * s),
    (x, y) => {
      const t = (x / size) * 0.55 + (y / size) * 0.45
      return {
        rgb: [8 + 14 * (1 - t), 11 + 18 * (1 - t), 14 + 22 * (1 - t)],
        a: 1
      }
    }
  )

  // soft mint glow in the upper left, clipped to the body
  paint(
    c,
    (x, y) =>
      Math.max(
        Math.hypot(x - 330 * s, y - 290 * s) - 430 * s,
        sdRoundRect(x, y, cx, cy, 460 * s, 460 * s, 226 * s)
      ),
    (x, y) => {
      const d = Math.hypot(x - 340 * s, y - 300 * s) / (420 * s)
      return { rgb: [110, 231, 183], a: Math.max(0, 0.16 * (1 - d) ** 2) }
    }
  )

  // inner hairline
  paint(
    c,
    (x, y) => Math.abs(sdRoundRect(x, y, cx, cy, 440 * s, 440 * s, 212 * s)) - 2 * s,
    () => ({ rgb: [255, 255, 255], a: 0.07 })
  )

  // the gate ring
  paint(
    c,
    (x, y) => Math.abs(sdRoundRect(x, y, cx, cy, 292 * s, 292 * s, 98 * s)) - 15 * s,
    () => ({ rgb: [110, 231, 183], a: 1 })
  )

  // the threshold
  paint(
    c,
    (x, y) => sdCapsule(x, y, cx, cy - 148 * s, cx, cy + 148 * s, 13 * s),
    () => ({ rgb: [110, 231, 183], a: 1 })
  )

  return encodePng(size, size, toBuffer(c))
}

mkdirSync(join(ROOT, 'resources'), { recursive: true })
mkdirSync(join(ROOT, 'build'), { recursive: true })

writeFileSync(join(ROOT, 'resources/trayTemplate.png'), trayIcon(22))
writeFileSync(join(ROOT, 'resources/trayTemplate@2x.png'), trayIcon(44))
writeFileSync(join(ROOT, 'build/icon.png'), appIcon(1024))
console.log('icons written')
