import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import sharp from 'sharp'
import { converter } from './pixel.mjs'
import { isolateLulu } from './lulu.mjs'

const text = { type: 'string' },
  flag = { type: 'boolean' }
const { positionals, values: args } = parseArgs({
  allowPositionals: true,
  options: {
    frame: text,
    x: text,
    y: text,
    zoom: text,
    key: text,
    tolerance: text,
    cover: flag,
    pixeloe: flag,
    lulu: flag,
  },
})
const [input, out] = positionals
assert(
  positionals.length === 2,
  'Usage: node render.mjs INPUT NEW_DIRECTORY [--pixeloe] [--frame 0] [--zoom 1.1]',
)
const meta = await sharp(input).metadata()
const pages = meta.pages ?? 1
const sw = meta.autoOrient.width,
  sh = meta.autoOrient.height
if (args.lulu)
  assert(sw === 300 && sh === 299 && pages === 100, '--lulu is only for the original 300x299, 100-frame GIF')
const frame = Number(args.frame ?? 0)
assert(
  /^\d+$/.test(args.frame ?? '0') && Number.isInteger(frame) && frame < pages,
  `Frame number must be 0..${pages - 1}`,
)
const zoom = Number(args.zoom ?? (args.lulu ? 1.1 : 1)),
  dx = Number(args.x ?? 0),
  dy = Number(args.y ?? 0)
assert(zoom > 0 && [zoom, dx, dy].every(Number.isFinite), 'Invalid --zoom, --x or --y')
assert(!(args.lulu && (args.key || args.cover)), 'Lulu already supplies its own mask')
const tolerance = Number(args.tolerance ?? 40)
if (args.key !== undefined)
  assert(/^[a-f\d]{6}$/i.test(args.key) && tolerance >= 0, 'Use --key RRGGBB and non-negative tolerance')
const key = args.key ? Buffer.from(args.key, 'hex') : null
const W = 213,
  H = 285,
  raw = { width: W, height: H, channels: 4 }
const cover =
  args.cover ||
  (!args.lulu && !key && (!meta.hasAlpha || (await sharp(input, { page: frame, pages: 1 }).stats()).isOpaque))
const fit = Math.min(192 / sw, 255 / sh)
const width = args.lulu ? 192 : Math.max(1, Math.round(sw * fit))
const height = args.lulu ? 192 : Math.max(1, Math.round(sh * fit))
const visibleHeight = args.lulu ? 184 : height
const scale = zoom * (cover ? Math.max(W / width, H / height) : 1)
const asset = (name) => fileURLToPath(new URL('../assets/' + name + '.png', import.meta.url))
const moon = await sharp(asset('moon')).resize(W, H, { kernel: 'nearest' }).ensureAlpha().raw().toBuffer()
const top = await sharp(asset('foreground')).ensureAlpha().raw().toBuffer()
const classic = await sharp(
  fileURLToPath(new URL('../../../../apps/client/public/art/classic.png', import.meta.url)),
)
  .ensureAlpha()
  .raw()
  .toBuffer()
const convert = await converter(args.lulu || args.pixeloe)
const pixels = await convert(input, frame, width, height)
const pose = args.lulu ? isolateLulu(pixels) : pixels
const card = Buffer.from(moon)
// Scale portraits about the bottom centre and full-bleed images about the card centre.
const baseline = cover ? H / 2 : H - 3
const anchorX = args.lulu ? W / 2 - 6 : width / 2
const anchorY = cover ? visibleHeight / 2 : visibleHeight
let visible = 0
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const dest = 4 * (y * W + x)
    const corner = 4 * (Math.floor(y / 3) * 71 + Math.floor(x / 3)) + 3
    if (!classic[corner]) {
      card.writeUInt32BE(0, dest)
      continue
    }
    if (top[dest + 3]) {
      card.writeUInt32BE(top.readUInt32BE(dest), dest)
      continue
    }
    const col = Math.floor(anchorX + (x + 0.5 - W / 2 - dx) / scale)
    const sy = Math.floor(anchorY + (y + 0.5 - baseline - dy) / scale)
    if (col < 0 || sy < 0 || col >= width || sy >= visibleHeight) continue
    const k = 4 * (sy * width + col)
    if (pose[k + 3] < 128) continue
    if (key && Math.hypot(pose[k] - key[0], pose[k + 1] - key[1], pose[k + 2] - key[2]) <= tolerance) continue
    card.writeUInt32BE((pose.readUInt32BE(k) | 255) >>> 0, dest)
    visible++
  }
assert(visible > 0, 'No visible subject. Check the key, crop and placement.')
await mkdir(dirname(resolve(out)), { recursive: true })
await mkdir(out)
const save = (file) => join(out, file)
await sharp(card, { raw }).png().toFile(save('card.png'))
await sharp(card, { raw })
  .resize(W * 2, H * 2, { kernel: 'nearest' })
  .png()
  .toFile(save('preview.png'))
console.log({ out, source: [sw, sh, pages], frame, zoom, cover })
