// Run from the project root with `node scripts/card-backs.mjs`.
// Exports the three 57 x 73 native pixel-art card backs (silk, wave, nebula)
// to apps/client/public/art/ so Vite and the Service Worker bundle them offline.
import sharp from 'sharp'
import { mkdirSync } from 'node:fs'

const OUT_DIR = 'apps/client/public/art'
mkdirSync(OUT_DIR, { recursive: true })

// 57 x 73 native pixel grid matching PlayingCard.tsx (40:51) proportions.
// Front surface: 57 x 71 (rows 0..70, odd x odd -> exact center CX = 28, CY = 35).
// Bottom 2 rows (71..72): subtle warm cardstock lip matching face-up cards.
const W = 57
const H = 73
const FH = 71
const CX = 28
const CY = 35

const PAPER = '#fffcf5'
const PAPER_LIP = '#cfc4b2'
const PAPER_LIP_EDGE = '#ece3d2'

const BAYER2 = [
  [0, 2],
  [3, 1],
]
const bayerVal = (x, y) => (BAYER2[y & 1][x & 1] - 1.5) / 4

function hexToRgba(hex) {
  const h = hex.replace('#', '')
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
    h.length === 8 ? parseInt(h.slice(6, 8), 16) : 255,
  ]
}

function cardInset(y) {
  if (y < 0 || y >= FH) return 99
  const d = Math.min(y, FH - 1 - y)
  if (d === 0) return 3
  if (d === 1) return 2
  if (d === 2 || d === 3) return 1
  return 0
}

function createCard() {
  const buf = Buffer.alloc(W * H * 4)
  const set = (x, y, hex) => {
    const ix = Math.round(x)
    const iy = Math.round(y)
    if (ix < 0 || ix >= W || iy < 0 || iy >= H || !hex) return
    const [r, g, b, a] = hexToRgba(hex)
    const i = (iy * W + ix) * 4
    buf[i] = r
    buf[i + 1] = g
    buf[i + 2] = b
    buf[i + 3] = a
  }
  const hline = (x0, x1, y, hex) => {
    for (let x = x0; x <= x1; x++) set(x, y, hex)
  }
  const vline = (x, y0, y1, hex) => {
    for (let y = y0; y <= y1; y++) set(x, y, hex)
  }
  const inInk = (x, y) => {
    if (x < 3 || x > 53 || y < 3 || y > 67) return false
    if ((x === 3 || x === 53) && (y === 3 || y === 67)) return false
    return true
  }
  const fillInk = (fn) => {
    for (let y = 3; y <= 67; y++) {
      for (let x = 3; x <= 53; x++) {
        if (!inInk(x, y)) continue
        const col = typeof fn === 'function' ? fn(x, y) : fn
        if (col) set(x, y, col)
      }
    }
  }
  const drawFrame = (x0, x1, y0, y1, hex, chamfer = false) => {
    if (!chamfer) {
      hline(x0, x1, y0, hex)
      hline(x0, x1, y1, hex)
      vline(x0, y0, y1, hex)
      vline(x1, y0, y1, hex)
    } else {
      hline(x0 + 2, x1 - 2, y0, hex)
      hline(x0 + 2, x1 - 2, y1, hex)
      vline(x0, y0 + 2, y1 - 2, hex)
      vline(x1, y0 + 2, y1 - 2, hex)
      for (const [cx, cy, dx, dy] of [
        [x0, y0, 1, 1],
        [x1, y0, -1, 1],
        [x0, y1, 1, -1],
        [x1, y1, -1, -1],
      ]) {
        set(cx + dx, cy + dy, hex)
      }
    }
  }
  const addPressedRim = (topHex, botHex) => {
    for (let x = 4; x <= 52; x++) {
      set(x, 3, topHex)
      set(x, 67, botHex)
    }
    for (let y = 4; y <= 66; y++) {
      set(3, y, topHex)
      set(53, y, botHex)
    }
    set(4, 4, topHex)
    set(52, 4, topHex)
    set(4, 66, botHex)
    set(52, 66, botHex)
  }

  // Balatro-style stepped warm-white paper border + 2px 3D bottom lip.
  for (let x = 2; x <= W - 3; x++) set(x, 70, PAPER_LIP)
  for (let x = 2; x <= W - 3; x++) set(x, 71, PAPER_LIP)
  for (let x = 3; x <= W - 4; x++) set(x, 72, PAPER_LIP)
  for (let y = 0; y < FH; y++) {
    const ins = cardInset(y)
    for (let x = ins; x < W - ins; x++) {
      set(x, y, y === FH - 1 ? PAPER_LIP_EDGE : PAPER)
    }
  }

  return { buf, set, fillInk, drawFrame, addPressedRim }
}

// A+ · 绯红丝绸 (silk, default): 5-tone flowing crimson silk ribbons with Bayer dither.
function renderSilk() {
  const c = createCard()
  const s0 = '#701425'
  const s1 = '#941e32'
  const s2 = '#b32a3e'
  const s3 = '#cf4153'
  const s4 = '#e36370'

  c.fillInk((x, y) => {
    const u = (x - CX) / 25
    const v = (y - CY) / 32
    const warp = Math.sin(u * 2.1 + v * 2.7) * 0.48 + Math.cos(u * 2.6 - v * 2.0) * 0.32
    const wave = Math.cos((u * 1.85 - v * 2.05 + warp * 0.72) * Math.PI)
    const glow = (1 - Math.min(1, Math.hypot(u * 0.65, v * 0.65))) * 0.16
    const t = wave * 0.5 + 0.5 + glow + bayerVal(x, y) * 0.045
    if (t > 0.96) return s4
    if (t > 0.76) return s3
    if (t > 0.48) return s2
    if (t > 0.24) return s1
    return s0
  })

  c.addPressedRim('#5e101f', '#82192b')
  return c.buf
}

// B+ · 靛蓝拱浪 (wave): seamless Japanese Seigaiha arches in moonlit indigo with subtle apex glow.
function renderWave() {
  const c = createCard()
  const deep = '#152547'
  const body = '#213a6e'
  const ridge = '#365899'
  const crest = '#557ec2'
  const line = '#d0def2'

  c.fillInk(body)

  const R1 = 6.9
  const R2 = 4.6
  const R3 = 2.3
  for (let y = 6; y <= 64; y++) {
    for (let x = 6; x <= 50; x++) {
      let col = deep
      const baseRow = Math.floor((y - 6) / 7)
      for (let r = baseRow - 1; r <= baseRow + 2; r++) {
        const cy0 = 8 + r * 7
        const shift = r & 1 ? 7 : 0
        const k = Math.round((x - CX - shift) / 14)
        const cx0 = CX + shift + k * 14
        const dx = x - cx0
        const dy = y - cy0
        if (dy > 0) continue
        const dist = Math.hypot(dx, dy)
        if (dist <= R1) {
          if (dist > R1 - 1.08) {
            col = Math.abs(dx) <= 2 && dy <= -5 ? crest : ridge
          } else if (dist > R2) {
            col = body
          } else if (dist > R2 - 1.02) {
            col = ridge
          } else if (dist > R3) {
            col = deep
          } else if (dist > R3 - 1.0) {
            col = ridge
          } else {
            col = body
          }
        }
      }
      c.set(x, y, col)
    }
  }

  c.drawFrame(6, 50, 6, 64, deep, false)
  c.drawFrame(5, 51, 5, 65, line, true)
  return c.buf
}

// F+ · 暗夜星云 (nebula): twilight indigo-violet nebula ribbon with Bayer pixel mist & sparse stars.
function renderNebula() {
  const c = createCard()
  const sky0 = '#1a213b'
  const sky1 = '#263156'
  const sky2 = '#394275'
  const sky3 = '#525794'
  const sky4 = '#6c70ad'
  const starW = '#fcf5de'
  const starB = '#9dc8ed'

  c.fillInk((x, y) => {
    const u = (x - CX) / 24
    const v = (y - CY) / 31
    const w1 = Math.sin(u * 2.6 + v * 2.0) * Math.sin(u * 1.3 - v * 2.4)
    const w2 = Math.cos(u * 2.0 - v * 3.0 + w1 * 1.2)
    const stream = Math.exp(-Math.pow(u * 0.95 + v * 0.62 + w1 * 0.42, 2) * 3.0)
    const t = stream * 0.78 + (w2 * 0.5 + 0.5) * 0.34 + bayerVal(x, y) * 0.065
    if (t > 0.98) return sky4
    if (t > 0.8) return sky3
    if (t > 0.58) return sky2
    if (t > 0.36) return sky1
    return sky0
  })

  for (const [sx, sy] of [
    [14, 16],
    [42, 54],
    [41, 19],
    [15, 51],
  ]) {
    c.set(sx, sy, starW)
    c.set(sx - 1, sy, starB)
    c.set(sx + 1, sy, starB)
    c.set(sx, sy - 1, starB)
    c.set(sx, sy + 1, starB)
  }
  for (const [dx, dy, col] of [
    [25, 11, starW],
    [31, 59, starW],
    [10, 29, starB],
    [46, 41, starB],
    [35, 12, starB],
    [21, 58, starB],
    [21, 28, starW],
    [35, 42, starW],
    [45, 31, starW],
    [11, 39, starW],
    [28, 35, starW],
  ]) {
    c.set(dx, dy, col)
  }

  c.addPressedRim('#12172b', '#212a4a')
  return c.buf
}

const specs = [
  ['silk', renderSilk],
  ['wave', renderWave],
  ['nebula', renderNebula],
]

await Promise.all(
  specs.map(([id, render]) =>
    sharp(render(), { raw: { width: W, height: H, channels: 4 } })
      .png({ palette: true, compressionLevel: 9 })
      .toFile(`${OUT_DIR}/card-back-${id}.png`),
  ),
)
