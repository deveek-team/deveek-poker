// Run from the project root with `node scripts/card-backs.mjs`.
// Exports the three 73 x 93 native pixel-art card backs (silk, wave, nebula)
// to apps/client/public/art/ so Vite and the Service Worker bundle them offline.
// Uses the unified Option D pixel card chassis (73 x 93, tight [3, 1, 1] pixel corners,
// soft slate outline #28354a, 2px cardstock lip) paired with the original three back motifs.
import sharp from 'sharp'
import { mkdirSync } from 'node:fs'

const OUT_DIR = 'apps/client/public/art'
mkdirSync(OUT_DIR, { recursive: true })

// 73 x 93 native pixel grid matching PlayingCard.tsx (40:51) proportions and Joker texel density.
// Flat card face occupies y = 0..89 (90px tall), bottom 2px cardstock lip occupies y = 89..91
// strictly enclosed inside the 1px soft slate outer ink outline (#28354a).
const W = 73
const H = 93
const FACE_H = 90
const CX = 36
const CY = 44.5

const OUTLINE = '#28354a'
const PAPER = '#fffbf2'
const PAPER_HI = '#ffffff'
const PAPER_SHADE = '#ede5d5'
const LIP_TOP = '#d8cebc'
const LIP_BOT = '#bdb29d'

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

// Tight Balatro-style pixel rounded corner [3, 1, 1] matching PlayingCard.tsx.
function cornerInset(d) {
  if (d === 0) return 3
  if (d === 1 || d === 2) return 1
  return 0
}

function outerInset(y) {
  if (y < 0 || y >= H) return 99
  return cornerInset(Math.min(y, H - 1 - y))
}

function faceInset(y) {
  if (y < 0 || y >= FACE_H) return 99
  return cornerInset(Math.min(y, FACE_H - 1 - y))
}

function insideOuter(x, y) {
  const ins = outerInset(y)
  return x >= ins && x < W - ins
}

function insideFace(x, y) {
  const ins = faceInset(y)
  return x >= ins && x < W - ins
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

  // Paint unified 73 x 93 Option D pixel cardstock chassis (exact match to PlayingCard.tsx).
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!insideOuter(x, y)) continue
      const isEdge =
        !insideOuter(x - 1, y) ||
        !insideOuter(x + 1, y) ||
        !insideOuter(x, y - 1) ||
        !insideOuter(x, y + 1)
      if (isEdge) {
        set(x, y, OUTLINE)
        continue
      }
      if (insideFace(x, y)) {
        const topOrLeft = !insideFace(x, y - 1) || !insideFace(x - 1, y)
        const botOrRight = !insideFace(x, y + 1) || !insideFace(x + 1, y)
        if (topOrLeft && !botOrRight) set(x, y, PAPER_HI)
        else if (botOrRight) set(x, y, PAPER_SHADE)
        else set(x, y, PAPER)
      } else {
        const isLowestLip = !insideOuter(x, y + 2)
        set(x, y, isLowestLip ? LIP_BOT : LIP_TOP)
      }
    }
  }

  // Inner ink field: x = 5..67 (63px wide), y = 5..84 (80px tall).
  const IX0 = 5
  const IX1 = 67
  const IY0 = 5
  const IY1 = 84
  const inInk = (x, y) => {
    if (x < IX0 || x > IX1 || y < IY0 || y > IY1) return false
    if ((x === IX0 || x === IX1) && (y === IY0 || y === IY1)) return false
    return true
  }
  const fillInk = (fn) => {
    for (let y = IY0; y <= IY1; y++) {
      for (let x = IX0; x <= IX1; x++) {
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
    hline(IX0 + 1, IX1 - 1, IY0, topHex)
    hline(IX0 + 1, IX1 - 1, IY1, botHex)
    vline(IX0, IY0 + 1, IY1 - 1, topHex)
    vline(IX1, IY0 + 1, IY1 - 1, botHex)
    set(IX0 + 1, IY0 + 1, topHex)
    set(IX1 - 1, IY0 + 1, topHex)
    set(IX0 + 1, IY1 - 1, botHex)
    set(IX1 - 1, IY1 - 1, botHex)
  }

  return { buf, set, fillInk, drawFrame, addPressedRim, IX0, IX1, IY0, IY1 }
}

// 1 · 绯红丝绸 (silk, default): original 5-tone flowing crimson silk ribbons with Bayer dither.
function renderSilk() {
  const c = createCard()
  const s0 = '#701425'
  const s1 = '#941e32'
  const s2 = '#b32a3e'
  const s3 = '#cf4153'
  const s4 = '#e36370'

  c.fillInk((x, y) => {
    const u = (x - CX) / 31
    const v = (y - CY) / 39.5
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

// 2 · 靛蓝拱浪 (wave): original seamless Japanese Seigaiha arches in moonlit indigo with apex glow.
function renderWave() {
  const c = createCard()
  const deep = '#152547'
  const body = '#213a6e'
  const ridge = '#365899'
  const crest = '#557ec2'
  const line = '#d0def2'

  c.fillInk(body)

  const R1 = 8.4
  const R2 = 5.6
  const R3 = 2.8
  for (let y = 8; y <= 81; y++) {
    for (let x = 8; x <= 64; x++) {
      let col = deep
      const baseRow = Math.floor((y - 8) / 8)
      for (let r = baseRow - 1; r <= baseRow + 2; r++) {
        const cy0 = 10 + r * 8
        const shift = r & 1 ? 8 : 0
        const k = Math.round((x - CX - shift) / 16)
        const cx0 = CX + shift + k * 16
        const dx = x - cx0
        const dy = y - cy0
        if (dy > 0) continue
        const dist = Math.hypot(dx, dy)
        if (dist <= R1) {
          if (dist > R1 - 1.08) {
            col = Math.abs(dx) <= 2 && dy <= -6 ? crest : ridge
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

  c.drawFrame(8, 64, 8, 81, deep, false)
  c.drawFrame(7, 65, 7, 82, line, true)
  return c.buf
}

// 3 · 暗夜星云 (nebula): original twilight indigo-violet nebula ribbon with Bayer pixel mist & sparse stars.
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
    const u = (x - CX) / 30
    const v = (y - CY) / 38.5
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
    [18, 20],
    [54, 69],
    [53, 24],
    [19, 65],
  ]) {
    c.set(sx, sy, starW)
    c.set(sx - 1, sy, starB)
    c.set(sx + 1, sy, starB)
    c.set(sx, sy - 1, starB)
    c.set(sx, sy + 1, starB)
  }
  for (const [dx, dy, col] of [
    [32, 14, starW],
    [40, 75, starW],
    [13, 37, starB],
    [59, 52, starB],
    [45, 15, starB],
    [27, 74, starB],
    [27, 36, starW],
    [45, 53, starW],
    [58, 39, starW],
    [14, 50, starW],
    [36, 45, starW],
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
