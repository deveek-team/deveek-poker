// Run from the project root with: node design/table-cues/render.mjs
// Pass optional cue names (e.g. cue-inferno burned-card) to render a subset.
import { mkdirSync } from 'node:fs'
import sharp from 'sharp'

const frames = 24
const tile = 96
const tau = Math.PI * 2
const { sin, cos, round, abs, max, min, hypot, exp, floor, pow } = Math
const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v)
const smooth = t => {
  const u = clamp(t)
  return u * u * (3 - 2 * u)
}
const easeOut = t => 1 - pow(1 - clamp(t), 3)
const envelope = (t, inEnd = 0.16, outStart = 0.68) => {
  if (t <= 0 || t >= 1) return 0
  if (t < inEnd) return smooth(t / inEnd)
  if (t > outStart) return 1 - smooth((t - outStart) / (1 - outStart))
  return 1
}
const repeat = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('')
const elPath = (d, color, opacity = 1) =>
  opacity <= 0.01
    ? ''
    : opacity >= 0.999
      ? `<path d="${d}" fill="${color}"/>`
      : `<path d="${d}" fill="${color}" opacity="${opacity.toFixed(3)}"/>`
const move = (x, y, art, scale = 1) =>
  !art
    ? ''
    : scale === 1
      ? `<g transform="translate(${round(x)} ${round(y)})">${art}</g>`
      : `<g transform="translate(${round(x)} ${round(y)}) scale(${scale.toFixed(3)})">${art}</g>`
const fullPaper = art => (art ? `<g clip-path="url(#paper-full)">${art}</g>` : '')
const pxRect = (x, y, w, h, c, op = 1) =>
  op <= 0.01 || w <= 0 || h <= 0
    ? ''
    : `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" fill="${c}"${op < 0.999 ? ` opacity="${op.toFixed(3)}"` : ''}/>`

function hexRgb(hex) {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]
}
function sdRoundBox(px, py, bx, by, r) {
  const qx = abs(px) - bx + r
  const qy = abs(py) - by + r
  return hypot(max(qx, 0), max(qy, 0)) + min(max(qx, qy), 0) - r
}
function hash(n) {
  const s = sin(n * 127.1 + 311.7) * 43758.5453
  return s - floor(s)
}

// Exact card interior clip matching PlayingCard.tsx (73 x 93, tight [3, 1, 1] corners)
// and design/card-effects/render.mjs (48 x 60 centered at (0, 1)).
const PIXEL_FACE_CLIP_PATH =
  'M-22 -29H22V-28H23V-27H24V29H23V30H22V31H-22V30H-23V29H-24V-27H-23V-28H-22Z'

function inPixelFace(dx, dy) {
  if (dy < -29 || dy >= 31) return false
  const rowFromEdge = min(dy + 29, 30 - dy)
  const inset = rowFromEdge === 0 ? 2 : rowFromEdge === 1 ? 1 : 0
  return dx >= -24 + inset && dx < 24 - inset
}

// Unified 4C pixel accent star matching design/card-effects/render.mjs.
const ACCENT_STAR_STAGES = [
  ['.g.', 'gMg', '.g.'],
  ['..T..', '.gMg.', 'TMHMT', '.gMg.', '..T..'],
  ['..T..', '.gMg.', 'TMWMT', '.gMg.', '..T..'],
  ['...T...', '...M...', '..gMg..', 'TMHWHMT', '..gMg..', '...M...', '...T...'],
]

function accentStarFrame(x, y, stageIdx, mid = '#7ec4ff', hi = '#cfeaff', opacity = 1) {
  const mat = ACCENT_STAR_STAGES[stageIdx]
  if (!mat || opacity <= 0.05) return ''
  const ox = floor(mat[0].length / 2)
  const oy = floor(mat.length / 2)
  const ix = round(x)
  const iy = round(y)
  let out = ''
  for (let r = 0; r < mat.length; r++) {
    const row = mat[r]
    for (let c = 0; c < row.length; c++) {
      const ch = row[c]
      if (ch === '.') continue
      let col = mid
      let op = 1
      if (ch === 'W') col = '#ffffff'
      else if (ch === 'H') col = hi
      else if (ch === 'T') op = 0.62
      else if (ch === 'g') op = 0.32
      out += pxRect(ix + c - ox, iy + r - oy, 1, 1, col, op * opacity)
    }
  }
  return out
}

function pulseStar(x, y, p, start, dur, maxStage, mid, hi) {
  const u = (p - start) / dur
  if (u <= 0 || u >= 1) return ''
  const life = sin(u * Math.PI)
  const stage = min(maxStage, max(0, round(life * (maxStage + 0.35) - 0.15)))
  return accentStarFrame(x, y, stage, mid, hi, clamp(life * 1.25))
}

function doubleSheen(u, color = '#fffef4', op = 0.56) {
  if (u <= 0 || u >= 1 || op <= 0.01) return ''
  const sweep = -54 + u * 124
  return move(sweep, 0, elPath('M-18 -34 H-8 L-29 34 H-39 Z M-2 -34 H3 L-18 34 H-23 Z', color, op))
}

function cardPerimeterGlow(color, innerCol, op = 1) {
  if (op <= 0.02) return ''
  return (
    // Crisp 1px pixel-stepped outer edge trace hugging the 48x60 card border.
    pxRect(-22, -30, 44, 1, color, op)
    + pxRect(-22, 31, 44, 1, color, op)
    + pxRect(-25, -27, 1, 56, color, op)
    + pxRect(24, -27, 1, 56, color, op)
    // Corner stair pixels
    + pxRect(-24, -29, 2, 1, color, op * 0.9)
    + pxRect(22, -29, 2, 1, color, op * 0.9)
    + pxRect(-24, 30, 2, 1, color, op * 0.9)
    + pxRect(22, 30, 2, 1, color, op * 0.9)
    + pxRect(-25, -28, 1, 1, color, op * 0.85)
    + pxRect(24, -28, 1, 1, color, op * 0.85)
    + pxRect(-25, 29, 1, 1, color, op * 0.85)
    + pxRect(24, 29, 1, 1, color, op * 0.85)
    // Subtle 1px inner highlight edge
    + pxRect(-21, -29, 42, 1, innerCol, op * 0.55)
    + pxRect(-21, 30, 42, 1, innerCol, op * 0.45)
    + pxRect(-24, -26, 1, 54, innerCol, op * 0.45)
    + pxRect(23, -26, 1, 54, innerCol, op * 0.45)
  )
}

function pixelMeteor(xHead, yHead, tailLen, dx, dy, headMid, headHi, tailCols, op = 1) {
  if (op <= 0.08) return ''
  let out = `<g opacity="${clamp(op).toFixed(3)}">`
  for (let i = tailLen; i >= 1; i--) {
    const u = 1 - i / tailLen
    const px = xHead + dx * i * 1.4
    const py = yHead + dy * i * 1.4
    const sz = u > 0.72 ? 3 : u > 0.35 ? 2 : 1
    const col = u > 0.76 ? '#ffffff' : u > 0.42 ? tailCols[2] : u > 0.18 ? tailCols[1] : tailCols[0]
    out += pxRect(px - sz / 2, py - sz / 2, sz, sz, col, 0.35 + 0.65 * u)
  }
  out += accentStarFrame(xHead, yHead, op > 0.55 ? 3 : 2, headMid, headHi)
  out += '</g>'
  return out
}

// ---------------------------------------------------------------------------
// 1. cue-inferno.png (burn card combustion: rising liquid metaball inferno)
// ---------------------------------------------------------------------------
function renderInfernoFrame(buf, frameIdx) {
  if (frameIdx >= frames - 1) return
  const p = frameIdx / (frames - 1)
  const t = p * tau * 2.2
  const [cDark, cRed, cOrg, cYel, cCore] = [0x6e1424, 0xe73844, 0xff6a2c, 0xffce39, 0xfff5a1].map(hexRgb)
  const [ash1, ash2] = [0x4c343e, 0x261a24].map(hexRgb)

  // Fire front sweeps steadily from bottom (+31) to top (-34) across p in [0.02, 0.78].
  const frontU = clamp((p - 0.02) / 0.76)
  const frontY = 31 - (frontU * 0.68 + smooth(frontU) * 0.32) * 65
  const power = p < 0.10 ? smooth(p / 0.10) : p > 0.70 ? 1 - smooth((p - 0.70) / 0.30) : 1

  const balls = []
  // Main billowing flame ridge right on the rising burn line
  for (let i = -4; i <= 4; i++) {
    const bx = i * 5.8 + sin(t * 1.1 + i * 1.7) * 1.8
    const localWave = sin(i * 1.35 + t * 0.9) * 3.0
    const by = frontY + localWave
    const r = (6.0 + 2.2 * sin(i * 2.1 + t * 1.4) - abs(i) * 0.25) * (0.58 + 0.52 * power)
    if (r > 0.7) balls.push({ x: bx, y: by, r, weight: 1.24 * power })
    // Tall roaring flame tongues licking high above the char front
    for (let k = 0; k < 3; k++) {
      const f = (p * 2.9 + i * 0.19 + k * 0.33) % 1
      const ty = by - f * (21 + (4 - abs(i)) * 3.0) * power
      const tx = bx + sin(f * tau + i * 2.3) * 2.8
      const tr = (5.4 - abs(i) * 0.26) * pow(1 - f, 0.68) * power
      if (tr > 0.7) balls.push({ x: tx, y: ty, r: tr, weight: (1.02 - 0.18 * f) * power })
    }
  }
  // Side licks clinging to the card's vertical scorched edges while burning
  if (frontU > 0.08 && frontU < 0.88) {
    for (const side of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const f = (p * 3.1 + k * 0.33 + (side > 0 ? 0.17 : 0)) % 1
        const sy = min(30, frontY + 8 - f * 20)
        const sx = side * (24.2 + sin(f * tau + k) * 1.1)
        const sr = 3.2 * pow(1 - f, 0.7) * power
        if (sr > 0.6) balls.push({ x: sx, y: sy, r: sr, weight: 0.9 * power })
      }
    }
  }

  for (let y = 0; y < tile; y++) {
    const dy = y - 48
    for (let x = 0; x < tile; x++) {
      const dx = x - 48
      if (abs(dx) > 33) continue
      let field = 0
      for (let b = 0; b < balls.length; b++) {
        const ball = balls[b]
        const rx = dx - ball.x
        const ry = dy - ball.y
        const d2 = rx * rx + ry * ry
        const r2 = ball.r * ball.r
        if (d2 < r2 * 4.4) field += ball.weight * exp(-d2 / (r2 * 0.82))
      }
      // Hot horizontal char lip directly across the burning card width
      const lipDist = abs(dy - (frontY + sin(dx * 0.18 + t) * 1.7))
      if (abs(dx) <= 24.5 && lipDist < 3.6 && frontU < 0.92 && power > 0.15) {
        field += (1 - lipDist / 3.6) * 0.95 * power
      }
      if (field >= 0.46) {
        const col =
          field >= 1.52 ? cCore
          : field >= 1.05 ? cYel
          : field >= 0.72 ? cOrg
          : field >= 0.56 ? cRed
          : cDark
        const idx = (y * tile + x) * 4
        buf[idx] = col[0]; buf[idx + 1] = col[1]; buf[idx + 2] = col[2]; buf[idx + 3] = 255
      }
    }
  }

  // Rising glowing pixel embers + charcoal ash flecks
  for (let i = 0; i < 16; i++) {
    const start = hash(i * 3.1) * 0.42
    const dur = 0.42 + hash(i * 5.7) * 0.28
    const u = (p - start) / dur
    if (u <= 0 || u >= 1) continue
    const sx = round(48 + (hash(i * 7.3) - 0.5) * 52 + sin(u * tau * 1.5 + i) * 3.2)
    const sy = round(48 + min(26, frontY + 14) - u * (24 + hash(i * 11.1) * 24))
    const life = sin(u * Math.PI)
    const isAsh = i % 4 === 3 && u > 0.35
    const col = isAsh ? (i % 2 ? ash1 : ash2) : u < 0.3 ? cCore : u < 0.65 ? cYel : cOrg
    const sz = life > 0.62 && !isAsh ? 2 : 1
    for (let oy = 0; oy < sz; oy++) {
      for (let ox = 0; ox < sz; ox++) {
        const px = sx + ox
        const py = sy + oy
        if (px < 1 || px >= tile - 1 || py < 1 || py >= tile - 1) continue
        const idx = (py * tile + px) * 4
        if (buf[idx + 3] === 0) {
          buf[idx] = col[0]; buf[idx + 1] = col[1]; buf[idx + 2] = col[2]; buf[idx + 3] = 255
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 2. cue-ember.png (burn seat/portrait fire wreath: outer metaball flames only)
// ---------------------------------------------------------------------------
function renderEmberRimFrame(buf, frameIdx) {
  if (frameIdx >= frames - 1) return
  const p = frameIdx / (frames - 1)
  const t = p * tau * 2.1
  const env = envelope(p, 0.14, 0.66)
  if (env <= 0.02) return
  const [cRed, cOrg, cYel, cCore] = [0xe73844, 0xff6a2c, 0xffce39, 0xfff5a1].map(hexRgb)

  const balls = []
  const addStream = (baseX, startY, riseH, startR, sway, count, off) => {
    for (let k = 0; k < count; k++) {
      const f = (p * 1.65 + off + k / count) % 1
      const y = startY - f * riseH * (0.4 + 0.6 * env)
      const x = baseX + sway * sin(f * tau + off * 9) * (0.25 + 0.75 * f)
      const r = startR * pow(1 - f, 0.72) * env
      if (r > 0.65) balls.push({ x, y, r, weight: (1.05 - 0.18 * f) * env })
    }
  }
  addStream(-15, -27, 15.5, 4.9,  1.8, 3, 0.1)
  addStream( -5, -26.5, 19.0, 5.7, -2.1, 3, 0.42)
  addStream(  5, -26.5, 18.5, 5.6,  2.1, 3, 0.76)
  addStream( 15, -27, 15.0, 4.7, -1.7, 3, 0.25)
  addStream(-24.4, 24, 48, 3.1, -0.4, 4, 0.15)
  addStream( 24.4, 24, 48, 3.1,  0.4, 4, 0.62)
  for (let i = -3; i <= 3; i++) {
    balls.push({
      x: i * 6.6,
      y: 30.4 + 0.7 * sin(t + i * 1.4),
      r: (3.8 - abs(i) * 0.28) * env,
      weight: 0.92 * env,
    })
  }

  for (let y = 0; y < tile; y++) {
    const dy = y - 48
    for (let x = 0; x < tile; x++) {
      const dx = x - 48
      if (inPixelFace(dx, dy)) continue // Keep Joker face 100% clear!
      if (abs(dx) > 31 && dy > -27 && dy < 32) continue
      let field = 0
      for (let b = 0; b < balls.length; b++) {
        const ball = balls[b]
        const rx = dx - ball.x
        const ry = dy - ball.y
        const d2 = rx * rx + ry * ry
        const r2 = ball.r * ball.r
        if (d2 < r2 * 4.2) field += ball.weight * exp(-d2 / (r2 * 0.85))
      }
      const dOut = sdRoundBox(dx, dy - 1.0, 24.2, 30.2, 3.0)
      if (dOut < 2.6) field += (1 - dOut / 2.6) * 0.62 * env
      if (field >= 0.45) {
        const col = field >= 1.52 ? cCore : field >= 1.02 ? cYel : field >= 0.68 ? cOrg : cRed
        const idx = (y * tile + x) * 4
        buf[idx] = col[0]; buf[idx + 1] = col[1]; buf[idx + 2] = col[2]; buf[idx + 3] = 255
      }
    }
  }

  for (let i = 0; i < 8; i++) {
    const f = (p * 1.8 + i * 0.17) % 1
    const sx = round(48 + (-22 + i * 6.3) + sin(f * tau + i * 1.9) * 2.2)
    const sy = round(14 - f * 12)
    const a = sin(f * Math.PI) * env
    if (a > 0.28 && sx >= 1 && sx < tile - 1 && sy >= 1 && sy < tile - 1) {
      const col = f < 0.45 ? cCore : cOrg
      const sz = a > 0.65 ? 2 : 1
      for (let oy = 0; oy < sz; oy++) {
        for (let ox = 0; ox < sz; ox++) {
          const idx = ((sy + oy) * tile + (sx + ox)) * 4
          if (buf[idx + 3] === 0) {
            buf[idx] = col[0]; buf[idx + 1] = col[1]; buf[idx + 2] = col[2]; buf[idx + 3] = 255
          }
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 3. cue-slash.png (cut: diagonal pixel katana slash + perpendicular sparks)
// ---------------------------------------------------------------------------
function drawSlash(p) {
  if (p >= 1) return ''
  const env = envelope(p, 0.12, 0.72)
  const cutU = clamp((p - 0.04) / 0.36)
  const fadeU = clamp((p - 0.34) / 0.54)
  const bladeOp = (1 - smooth(fadeU)) * (cutU > 0 ? 1 : 0)

  let blade = ''
  if (bladeOp > 0.04) {
    // Diagonal slash line from (34, -38) to (-34, 38)
    const steps = 28
    const head = easeOut(cutU) * steps
    const tail = max(0, head - 22 * (1 - fadeU * 0.6))
    for (let i = floor(tail); i <= min(steps, floor(head)); i++) {
      const s = i / steps
      const x = 34 - s * 68
      const y = -38 + s * 76
      const along = (i - tail) / max(1, head - tail)
      const thick = along > 0.72 ? 3 : along > 0.3 ? 2 : 1
      const op = bladeOp * (0.35 + 0.65 * along)
      blade += pxRect(x - thick, y - thick, thick * 2 + 1, thick * 2 + 1, '#d92b4b', op * 0.55)
      blade += pxRect(x - thick + 1, y - thick + 1, thick * 2 - 1, thick * 2 - 1, '#ff7b38', op * 0.85)
      blade += pxRect(x - 1, y - 1, 2, 2, '#fff5b0', op)
      if (along > 0.62) blade += pxRect(x, y, 1, 1, '#ffffff', op)
    }
  }

  // Crisp inner diagonal sheen wash
  const sheen = fullPaper(
    pxRect(-24, -29, 48, 60, '#ff8647', env * 0.14)
    + doubleSheen(clamp((p - 0.08) / 0.55), '#fff3c4', 0.45 * (1 - fadeU)),
  )
  const rim = cardPerimeterGlow('#ff8c47', '#fff2b8', env * 0.82)

  // Sparks bursting perpendicularly off the slash line
  let sparks = ''
  const seeds = [
    [16, -18,  14,  10, 0.14],
    [10, -10, -13, -12, 0.18],
    [ 0,   0,  16,  12, 0.22],
    [-4,   4, -16, -10, 0.24],
    [-14, 16,  15,   9, 0.28],
    [-18, 22, -12, -13, 0.30],
    [22, -26, -10,  -8, 0.12],
    [-22, 26,  12,  10, 0.34],
  ]
  for (let i = 0; i < seeds.length; i++) {
    const [sx, sy, vx, vy, st] = seeds[i]
    const u = (p - st) / 0.52
    if (u <= 0 || u >= 1) continue
    const e = easeOut(u)
    const x = sx + vx * e
    const y = sy + vy * e + 5 * u * u
    const a = sin(u * Math.PI)
    const sz = a > 0.65 ? 2 : 1
    sparks += pxRect(x - sz / 2, y - sz / 2, sz, sz, i % 2 ? '#fff4b8' : '#ff7b38', a)
  }

  const stars =
    pulseStar(27, -30, p, 0.08, 0.46, 3, '#ff9c47', '#fff4b8')
    + pulseStar(-27, 30, p, 0.22, 0.52, 3, '#ff7b38', '#fff4b8')
    + pulseStar(0, 0, p, 0.18, 0.38, 2, '#ffd85e', '#ffffff')

  return sheen + rim + blade + sparks + stars
}

// ---------------------------------------------------------------------------
// 4. cue-warp.png (swap, redraw, draw, stash: arcane cyan-mint twin comet vortex)
// ---------------------------------------------------------------------------
function drawWarp(p) {
  if (p >= 1) return ''
  const env = envelope(p, 0.14, 0.68)
  const t = p * tau * 1.15

  // Subtle translucent faceted cyan-mint prism wash inside the card
  const sheen = fullPaper(
    pxRect(-24, -29, 48, 60, '#2ae8d4', env * 0.18)
    + doubleSheen(clamp((p - 0.04) / 0.66), '#d8fff8', 0.62 * env),
  )
  const rim = cardPerimeterGlow('#4af5d8', '#e6fffb', env * 0.96)

  // Twin orbiting pixel comet trails hugging the card frame (07-orbit DNA!)
  const trail = (angleOffset, colors) => {
    const pt = a => [26.8 * cos(a), 32.8 * sin(a) + 2.0 * cos(a)]
    let out = ''
    const angle = -Math.PI * 0.65 + t + angleOffset
    for (let i = 0; i < 19; i++) {
      const [x, y] = pt(angle - (19 - i) * 0.058)
      const frac = (i + 1) / 19
      const sz = i < 5 ? 1 : i < 12 ? 2 : 3
      const col = i < 7 ? colors[0] : i < 15 ? colors[1] : '#ffffff'
      out += pxRect(x - sz / 2, y - sz / 2, sz, sz, col, clamp(frac * 1.15) * env)
    }
    const [hx, hy] = pt(angle)
    const stage = env > 0.5 ? 3 : env > 0.2 ? 2 : 1
    return out + accentStarFrame(hx, hy, stage, colors[2], colors[3], env)
  }

  // Rising mint stardust motes
  let motes = ''
  const seeds = [
    [-29, 14, 24, 0.08, '#8affeb'],
    [ 29, 10, 26, 0.18, '#66e6ff'],
    [-28, -8, 18, 0.30, '#ffffff'],
    [ 28, -6, 18, 0.24, '#5affe2'],
    [-12, 34, 14, 0.15, '#5affe2'],
    [ 14, 34, 14, 0.32, '#8affeb'],
  ]
  for (const [bx, by, rise, st, col] of seeds) {
    const u = (p - st) / 0.56
    if (u <= 0 || u >= 1) continue
    const x = bx + sin(u * tau + st * 12) * 1.8
    const y = by - easeOut(u) * rise
    const a = sin(u * Math.PI)
    const sz = a > 0.65 ? 2 : 1
    motes += pxRect(x - sz / 2, y - sz / 2, sz, sz, col, a)
  }

  const stars =
    pulseStar(-28, -24, p, 0.06, 0.52, 3, '#5affe2', '#e0fff9')
    + pulseStar(29, -22, p, 0.18, 0.54, 2, '#5ad6ff', '#d8f6ff')
    + pulseStar(-28, 25, p, 0.28, 0.52, 2, '#5ad6ff', '#d8f6ff')
    + pulseStar(28, 24, p, 0.14, 0.56, 3, '#5affe2', '#e0fff9')
    + pulseStar(0, -35, p, 0.22, 0.48, 2, '#8affeb', '#ffffff')

  return (
    sheen
    + rim
    + motes
    + stars
    + trail(0, ['#1fa8b8', '#4ff5d4', '#5affe2', '#e0fff9'])
    + trail(Math.PI, ['#3d7eff', '#52e0ff', '#7ceeff', '#e6fcff'])
  )
}

// ---------------------------------------------------------------------------
// 5. cue-prism.png (paint, wild, copy, stamp: iridescent prism wash + petals/stars)
// ---------------------------------------------------------------------------
function drawPrism(p) {
  if (p >= 1) return ''
  const env = envelope(p, 0.12, 0.68)

  // Translucent diagonal candy-prism ribbon sweeping across the card face
  const sweepX = -70 + smooth(clamp(p / 0.72)) * 150
  const bandCols = ['#ff5ca8', '#ffa43b', '#ffe047', '#45d6ff', '#b270ff']
  let bands = ''
  for (let i = 0; i < bandCols.length; i++) {
    const x0 = sweepX + i * 7
    bands += elPath(`M${round(x0)} -34 H${round(x0 + 8)} L${round(x0 - 20)} 34 H${round(x0 - 28)} Z`, bandCols[i], 0.48 * env)
  }
  const sheen = fullPaper(
    bands + doubleSheen(clamp((p - 0.06) / 0.64), '#ffffff', 0.60 * env),
  )
  const rim = cardPerimeterGlow('#ee8cff', '#fff2ff', env * 0.96)

  // Floating pixel prism petals / crystals bursting around the perimeter
  let crystals = ''
  const specs = [
    [-22, -32, -10, -10, 0.06, '#ff7ac6', '#ffe4f4'],
    [ 22, -31,  11,  -9, 0.12, '#62e0ff', '#e0faff'],
    [-29,  -4, -12,  -4, 0.18, '#c582ff', '#f4e6ff'],
    [ 29,   4,  12,  -6, 0.15, '#ffe066', '#fff9d6'],
    [-24,  28, -10,   9, 0.24, '#62e0ff', '#e0faff'],
    [ 24,  28,  10,   8, 0.20, '#ff7ac6', '#ffe4f4'],
    [  0, -35,   2, -11, 0.10, '#ffe066', '#ffffff'],
    [  0,  36,  -3,   9, 0.26, '#c582ff', '#ffffff'],
  ]
  for (const [sx, sy, dx, dy, st, co, ci] of specs) {
    const u = (p - st) / 0.58
    if (u <= 0 || u >= 1) continue
    const e = easeOut(u)
    const x = sx + dx * e
    const y = sy + dy * e
    const a = sin(u * Math.PI)
    crystals += move(x, y,
      pxRect(-1, -1, 3, 3, co, a * 0.95)
      + pxRect(0, 0, 1, 1, ci, a),
    )
  }

  const stars =
    pulseStar(-28, -22, p, 0.08, 0.54, 3, '#f08cff', '#ffe8ff')
    + pulseStar(29, -18, p, 0.16, 0.52, 3, '#ffe26a', '#fffbe0')
    + pulseStar(-30, 18, p, 0.24, 0.54, 2, '#62e0ff', '#e0faff')
    + pulseStar(29, 22, p, 0.14, 0.56, 3, '#ff7ac6', '#ffe6f4')
    + pulseStar(0, -34, p, 0.10, 0.50, 3, '#ffd95e', '#ffffff')
    + pulseStar(0, 36, p, 0.28, 0.48, 2, '#c582ff', '#ffffff')

  return sheen + rim + crystals + stars
}

// ---------------------------------------------------------------------------
// 6. cue-frost.png (freeze, shield: crystalline pixel ice corners + snowflakes)
// ---------------------------------------------------------------------------
function pixelSnowflake(x, y, size, col, hi, op) {
  if (op <= 0.08) return ''
  if (size <= 1) {
    return move(x, y,
      pxRect(-1, 0, 3, 1, col, op)
      + pxRect(0, -1, 1, 3, col, op)
      + pxRect(0, 0, 1, 1, '#ffffff', op),
    )
  }
  return move(x, y,
    pxRect(-3, 0, 7, 1, col, op)
    + pxRect(0, -3, 1, 7, col, op)
    + pxRect(-2, -2, 1, 1, hi, op * 0.9)
    + pxRect(2, -2, 1, 1, hi, op * 0.9)
    + pxRect(-2, 2, 1, 1, hi, op * 0.9)
    + pxRect(2, 2, 1, 1, hi, op * 0.9)
    + pxRect(-1, 0, 3, 1, hi, op)
    + pxRect(0, -1, 1, 3, hi, op)
    + pxRect(0, 0, 1, 1, '#ffffff', op),
  )
}

function frostCorner(sx, sy, grow, op) {
  if (grow <= 0.08 || op <= 0.05) return ''
  const g = clamp(grow)
  const art =
    // Outer crystalline ice spike stepping around the corner
    elPath('M-3 -3H8V-1H5V1H2V3H0V6H-2V9H-3Z', '#1f64b0', op * 0.92)
    + elPath('M-2 -2H7V-1H4V1H1V3H-1V7H-2Z', '#56d2ff', op)
    + elPath('M-2 -2H5V-1H2V1H-1V5H-2Z', '#bff5ff', op)
    + pxRect(-2, -2, 2, 2, '#ffffff', op)
    // Sharp outer icicle jutting diagonally off the corner
    + (g > 0.45 ? pxRect(-5, -5, 2, 2, '#8eeaff', op * g) + pxRect(-6, -6, 1, 1, '#ffffff', op * g) : '')
  return `<g transform="translate(${sx * 24} ${sy * 30 + 1}) scale(${(sx * g).toFixed(3)} ${(sy * g).toFixed(3)})">${art}</g>`
}

function drawFrost(p) {
  if (p >= 1) return ''
  const env = envelope(p, 0.14, 0.68)
  const grow = easeOut(clamp(p / 0.28))

  const sheen = fullPaper(
    pxRect(-24, -29, 48, 60, '#5ad2ff', env * 0.15)
    + doubleSheen(clamp((p - 0.06) / 0.62), '#e8fbff', 0.56 * env),
  )
  const rim = cardPerimeterGlow('#7ee8ff', '#e8fbff', env * 0.95)
  const corners =
    frostCorner(-1, -1, grow, env)
    + frostCorner(1, -1, grow, env)
    + frostCorner(-1, 1, grow, env)
    + frostCorner(1, 1, grow, env)

  const flakes = [
    [-31, -14, -4, 14, 0.10, 2],
    [ 31,  -8,  5, 16, 0.16, 2],
    [  0, -37,  2,  8, 0.08, 2],
    [-28,  18, -6, 10, 0.24, 1],
    [ 28,  20,  6, 10, 0.22, 1],
    [  0,  37, -2,  6, 0.28, 1],
  ]
  let snow = ''
  for (const [sx, sy, dx, dy, st, sz] of flakes) {
    const u = (p - st) / 0.64
    if (u <= 0 || u >= 1) continue
    const x = sx + dx * easeOut(u) + sin(u * tau) * 1.5
    const y = sy + dy * u
    snow += pixelSnowflake(x, y, sz, '#4ec4ff', '#bff4ff', sin(u * Math.PI))
  }

  const stars =
    pulseStar(-27, -28, p, 0.10, 0.52, 3, '#72e6ff', '#ebfdff')
    + pulseStar(27, 29, p, 0.20, 0.54, 3, '#72e6ff', '#ebfdff')
    + pulseStar(28, -26, p, 0.14, 0.48, 2, '#a8f0ff', '#ffffff')

  return sheen + rim + corners + snow + stars
}

// ---------------------------------------------------------------------------
// 7. cue-astral.png (peek, show: midnight astral scan + constellation stars)
// ---------------------------------------------------------------------------
function drawAstral(p) {
  if (p >= 1) return ''
  const env = envelope(p, 0.12, 0.70)

  // Astral scan beam sweeping top -> bottom across the face
  const scanU = clamp((p - 0.04) / 0.52)
  const scanY = -30 + smooth(scanU) * 62
  const beamOp = scanU > 0 && scanU < 1 ? sin(scanU * Math.PI) : 0
  const beam = beamOp > 0.03
    ? pxRect(-24, scanY - 10, 48, 8, '#3862ff', beamOp * 0.34)
      + pxRect(-24, scanY - 3, 48, 4, '#5ce6ff', beamOp * 0.72)
      + pxRect(-24, scanY, 48, 2, '#ffffff', beamOp * 0.98)
    : ''

  const innerGlints = fullPaper(
    pxRect(-24, -29, 48, 60, '#243c96', env * 0.16)
    + beam
    + pulseStar(12, -16, p, 0.12, 0.52, 2, '#7ec4ff', '#cfeaff')
    + pulseStar(-14, 12, p, 0.24, 0.52, 2, '#ffe48a', '#fff6cc'),
  )
  const rim = cardPerimeterGlow('#6cd4ff', '#e4f8ff', env * 0.92)

  // Pixel astral diamond-eye / crescent crowning top center
  const crownOp = env * (0.76 + 0.24 * sin(p * Math.PI * 2))
  const crown = crownOp > 0.05
    ? move(0, -36,
      elPath('M-8 0H-6V-1H-4V-2H4V-1H6V0H8V1H6V2H4V3H-4V2H-6V1H-8Z', '#1b2b6b', crownOp * 0.92)
      + elPath('M-6 0H-4V-1H4V0H6V1H4V2H-4V1H-6Z', '#5ce2ff', crownOp * 0.95)
      + pxRect(-2, -1, 4, 3, '#1e3585', crownOp)
      + pxRect(-1, 0, 2, 1, '#ffffff', crownOp)
      + accentStarFrame(0, 0, crownOp > 0.55 ? 3 : 2, '#7ec4ff', '#ffffff', crownOp),
    )
    : ''

  const stars =
    pulseStar(-29, -20, p, 0.06, 0.56, 3, '#7ec4ff', '#cfeaff')
    + pulseStar(30, -14, p, 0.14, 0.54, 2, '#ffe48a', '#fff6cc')
    + pulseStar(-30, 14, p, 0.24, 0.54, 2, '#7ec4ff', '#cfeaff')
    + pulseStar(29, 20, p, 0.18, 0.56, 3, '#7ec4ff', '#cfeaff')
    + pulseStar(-14, 36, p, 0.28, 0.48, 1, '#ffe48a', '#fff6cc')
    + pulseStar(14, 36, p, 0.12, 0.48, 2, '#7ec4ff', '#cfeaff')

  return innerGlints + rim + crown + stars
}

// ---------------------------------------------------------------------------
// 8. cue-chain.png (lock, reverse: crimson corner lock brackets + polarity arcs)
// ---------------------------------------------------------------------------
function lockBracket(sx, sy, offset, op) {
  if (op <= 0.04) return ''
  const art =
    elPath('M-3 -3H8V1H1V8H-3Z', '#4d0a1e', op * 0.92)
    + elPath('M-2 -2H7V0H0V7H-2Z', '#ff4778', op)
    + pxRect(-2, -2, 6, 1, '#ffb3c9', op)
    + pxRect(-2, -2, 1, 6, '#ffb3c9', op)
    + pxRect(-2, -2, 2, 2, '#ffffff', op)
  return `<g transform="translate(${round(sx * (25 + offset))} ${round(sy * (31 + offset) + 1)}) scale(${sx} ${sy})">${art}</g>`
}

function drawChain(p) {
  if (p >= 1) return ''
  const env = envelope(p, 0.10, 0.68)
  // Slam brackets inward from +9px to 0px with crisp snap
  const slamU = clamp(p / 0.22)
  const off = (1 - easeOut(slamU)) * 9
  const impactFlash = p >= 0.16 && p <= 0.42 ? sin(((p - 0.16) / 0.26) * Math.PI) : 0

  const sheen = fullPaper(
    pxRect(-24, -29, 48, 60, '#ff3d6e', env * 0.13 + impactFlash * 0.18)
    + doubleSheen(clamp((p - 0.14) / 0.56), '#ffd6e2', 0.46 * env),
  )
  const rim = cardPerimeterGlow('#ff5c8a', '#ffd6e2', env * 0.88)

  const brackets =
    lockBracket(-1, -1, off, env)
    + lockBracket(1, -1, off, env)
    + lockBracket(-1, 1, off, env)
    + lockBracket(1, 1, off, env)

  // Opposing ruby & violet pixel energy arcs orbiting after snap
  const arcU = clamp((p - 0.14) / 0.72)
  let arcs = ''
  if (arcU > 0 && arcU < 1) {
    const arcOp = sin(arcU * Math.PI)
    const pt = a => [27.5 * cos(a), 33.5 * sin(a)]
    for (const [baseA, col1, col2] of [
      [-Math.PI * 0.3 + arcU * Math.PI * 1.4, '#ff4275', '#ffc2d4'],
      [Math.PI * 0.7 + arcU * Math.PI * 1.4, '#a65eff', '#e6ccff'],
    ]) {
      for (let i = 0; i < 12; i++) {
        const [x, y] = pt(baseA - (12 - i) * 0.068)
        const sz = i < 4 ? 1 : i < 9 ? 2 : 3
        arcs += pxRect(x - sz / 2, y - sz / 2, sz, sz, i < 6 ? col1 : col2, ((i + 1) / 12) * arcOp)
      }
    }
  }

  const stars =
    pulseStar(-27, -30, p, 0.16, 0.44, 3, '#ff5c8a', '#ffe0ea')
    + pulseStar(27, -30, p, 0.18, 0.44, 3, '#ff5c8a', '#ffe0ea')
    + pulseStar(-27, 32, p, 0.20, 0.44, 2, '#c87aff', '#f2deff')
    + pulseStar(27, 32, p, 0.22, 0.44, 2, '#c87aff', '#f2deff')

  return sheen + rim + arcs + brackets + stars
}

// ---------------------------------------------------------------------------
// 9. cue-goldburst.png (reward, charge, rush, split, rule: 08-gold meteors & crown)
// ---------------------------------------------------------------------------
function drawGoldBurst(p) {
  if (p >= 1) return ''
  const env = envelope(p, 0.12, 0.68)

  const sheen = fullPaper(
    pxRect(-24, -29, 48, 60, '#ffcf3b', env * 0.14)
    + doubleSheen(clamp((p - 0.04) / 0.62), '#fffef2', 0.62 * env),
  )
  const rim = cardPerimeterGlow('#ffd247', '#fff8cc', env * 0.95)

  // Golden crown rays bursting above the top edge (08-gold signature!)
  const sunPulse = sin(clamp(p / 0.74) * Math.PI)
  const crown = sunPulse > 0.05
    ? pxRect(-1, -44 - round(sunPulse * 2), 3, 9, '#fff7bd', 0.98 * sunPulse)
      + pxRect(-8, -40 - round(sunPulse), 2, 7, '#ffd44d', 0.92 * sunPulse)
      + pxRect( 6, -40 - round(sunPulse), 2, 7, '#ffd44d', 0.92 * sunPulse)
      + pxRect(-14, -36, 2, 5, '#ff9c38', 0.84 * sunPulse)
      + pxRect( 12, -36, 2, 5, '#ff9c38', 0.84 * sunPulse)
      + accentStarFrame(0, -35, 3, '#ffcf40', '#fff4b8', sunPulse)
    : ''

  // Two crisp diagonal golden pixel meteors
  const m1 = clamp((p - 0.04) / 0.68)
  const m2 = clamp((p - 0.20) / 0.68)
  const meteors =
    (m1 > 0 && m1 < 1
      ? pixelMeteor(28 - m1 * 56, -40 + m1 * 16, 13, 1.0, -0.30, '#ffd44d', '#fff4b8', ['#ff6428', '#ffba3b', '#fff5b8'], sin(m1 * Math.PI))
      : '')
    + (m2 > 0 && m2 < 1
      ? pixelMeteor(28 - m2 * 56, 32 + m2 * 10, 12, 1.0, -0.22, '#ffde66', '#fff8cc', ['#ff732e', '#ffd047', '#fff8cc'], sin(m2 * Math.PI))
      : '')

  // Rising golden stardust embers
  let embers = ''
  const sparks = [
    [-29,  18, 28, 0.06, 3],
    [ 29,  14, 28, 0.14, 3],
    [-16, -28, 14, 0.12, 2],
    [ 16, -28, 14, 0.24, 2],
    [-30,  -6, 18, 0.28, 2],
    [ 30,  -4, 18, 0.18, 2],
  ]
  for (const [bx, by, rise, st, sz] of sparks) {
    const u = (p - st) / 0.60
    if (u <= 0 || u >= 1) continue
    const ex = bx + sin(u * tau + st * 9) * 1.8
    const ey = by - easeOut(u) * rise
    const a = sin(u * Math.PI)
    const col = u < 0.35 ? '#fff8c4' : u < 0.7 ? '#ffd24d' : '#ff7b33'
    const s = a > 0.65 ? sz : max(1, sz - 1)
    embers += pxRect(ex - s / 2, ey - s / 2, s, s, col, a)
  }

  const stars =
    pulseStar(-30, 4, p, 0.10, 0.54, 2, '#ffd64d', '#fff4b8')
    + pulseStar(30, 6, p, 0.20, 0.54, 2, '#ffae3d', '#ffe8a8')
    + pulseStar(-12, 36, p, 0.16, 0.52, 2, '#ffe26e', '#fff7cc')
    + pulseStar(12, 36, p, 0.26, 0.52, 3, '#ffd24d', '#fff4b8')

  return sheen + rim + crown + embers + stars + meteors
}

// ---------------------------------------------------------------------------
// 10. burned-card.png (73 x 93 pixel-art charred board card remnant)
// ---------------------------------------------------------------------------
async function writeBurnedCard(outPath) {
  const W = 73
  const H = 93
  const buf = Buffer.alloc(W * H * 4)

  const setPx = (x, y, hex, a = 255) => {
    const ix = round(x)
    const iy = round(y)
    if (ix < 0 || ix >= W || iy < 0 || iy >= H) return
    const [r, g, b] = hexRgb(hex)
    const idx = (iy * W + ix) * 4
    buf[idx] = r; buf[idx + 1] = g; buf[idx + 2] = b; buf[idx + 3] = a
  }

  // Exact [3,1,1] card silhouette test
  function inCard(x, y) {
    if (x < 0 || x >= W || y < 0 || y >= H) return false
    const rx = min(x, W - 1 - x)
    const ry = min(y, H - 1 - y)
    if (ry === 0 && rx < 3) return false
    if (ry === 1 && rx < 1) return false
    if (ry === 2 && rx < 1) return false
    return true
  }

  // Sculpt authentic jagged burnt notches eating into top-right, bottom-left, and left side
  function burntAway(x, y) {
    // Top-right charred bite
    if (x > 49 && y < 25) {
      const d = hypot((x - 73) * 0.92, (y + 1) * 0.95)
      const jag = (hash(floor(x / 2) * 19 + floor(y / 2) * 37) - 0.5) * 4.5
      if (d + jag < 17.5) return true
    }
    // Bottom-left charred bite
    if (x < 22 && y > 69) {
      const d = hypot((x + 1) * 0.95, (y - 93) * 0.92)
      const jag = (hash(floor(x / 2) * 29 + floor(y / 2) * 17) - 0.5) * 4.2
      if (d + jag < 14.5) return true
    }
    // Subtle small burnt nick on upper-left edge
    if (x < 7 && y > 24 && y < 38) {
      const d = hypot(x + 1, (y - 31) * 0.9)
      if (d < 4.2) return true
    }
    // Subtle nick on lower-right edge
    if (x > 66 && y > 56 && y < 68) {
      const d = hypot(W - x, (y - 62) * 0.95)
      if (d < 4.0) return true
    }
    return false
  }

  const mask = new Uint8Array(W * H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (inCard(x, y) && !burntAway(x, y)) mask[y * W + x] = 1
    }
  }

  // Distance to nearest burnt-away pixel (for glowing ember crust along burned tears)
  const burnDist = new Float32Array(W * H).fill(99)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!mask[y * W + x]) continue
      let best = 99
      for (let oy = -7; oy <= 7; oy++) {
        for (let ox = -7; ox <= 7; ox++) {
          const nx = x + ox
          const ny = y + oy
          if (inCard(nx, ny) && burntAway(nx, ny)) {
            const d = hypot(ox, oy)
            if (d < best) best = d
          }
        }
      }
      burnDist[y * W + x] = best
    }
  }

  // Pixelated card interior
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!mask[y * W + x]) continue
      const onEdge =
        x === 0 || x === W - 1 || y === 0 || y === H - 1
        || !mask[y * W + x - 1] || !mask[y * W + x + 1]
        || !mask[(y - 1) * W + x] || !mask[(y + 1) * W + x]
      const bd = burnDist[y * W + x]
      const n = hash(floor(x / 2) * 73 + floor(y / 2) * 151)

      if (onEdge) {
        // Burnt tear rim glows warm ember; intact outer rim is charred charcoal slate
        if (bd <= 1.6) {
          setPx(x, y, n > 0.62 ? 0xff9a3d : n > 0.28 ? 0xc93d24 : 0x5c181d, 255)
        } else {
          setPx(x, y, y >= H - 2 ? 0x100c14 : 0x2a1d26, 255)
        }
        continue
      }

      // Slim 2px scorched cardstock lip at bottom
      if (y >= H - 3) {
        setPx(x, y, 0x120d16, 240)
        continue
      }

      // Inner charred ash gradient + subtle dithered obsidian paper grain
      const distCenter = hypot((x - 36) / 34, (y - 45) / 44)
      let col = distCenter > 0.85 ? 0x1a131c : distCenter > 0.55 ? 0x211822 : 0x271d27
      if ((x + y) % 2 === 0 && n > 0.72) col = 0x2f232e
      else if (n < 0.16) col = 0x17111a

      // Inner recessed frame line (echoing card-back pixel border, faintly scorched)
      if ((x === 4 || x === W - 5) && y >= 4 && y <= H - 6 && bd > 4.5) col = 0x352530
      if ((y === 4 || y === H - 6) && x >= 4 && x <= W - 5 && bd > 4.5) col = 0x352530

      // Heat glow bleeding inward from the burnt tears
      if (bd < 2.6) col = n > 0.55 ? 0x8f2920 : 0x521b20
      else if (bd < 4.8) col = n > 0.5 ? 0x451a22 : 0x311822

      setPx(x, y, col, 242)
    }
  }

  // Handcrafted glowing molten magma veins branching inward from the two main burnt tears
  const veins = [
    // From top-right bite toward center
    [[55, 16], [52, 20], [49, 23], [46, 27], [43, 30], [40, 34]],
    [[50, 22], [45, 22], [41, 24]],
    [[46, 27], [47, 32], [45, 36]],
    // From bottom-left bite upward
    [[16, 77], [19, 73], [22, 69], [26, 66], [29, 62]],
    [[21, 71], [26, 71], [30, 73]],
  ]
  for (const pts of veins) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i]
      const [x1, y1] = pts[i + 1]
      const steps = max(abs(x1 - x0), abs(y1 - y0))
      for (let s = 0; s <= steps; s++) {
        const u = s / max(1, steps)
        const px = round(x0 + (x1 - x0) * u)
        const py = round(y0 + (y1 - y0) * u)
        const heat = 1 - (i + u) / (pts.length - 1)
        if (!mask[py * W + px]) continue
        // Soft warm dark-crimson halo pixel
        for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (mask[(py + oy) * W + (px + ox)] && burnDist[(py + oy) * W + (px + ox)] > 2.2) {
            setPx(px + ox, py + oy, 0x4f1920, 245)
          }
        }
        setPx(px, py, heat > 0.68 ? 0xffa642 : heat > 0.35 ? 0xd94b26 : 0x8a2622, 255)
      }
    }
  }

  // Handcrafted crisp pixel ember-flame sigil in the center (13 x 17 native pixel art!)
  const sigil = [
    '......1......',
    '.....12......',
    '.....231.....',
    '....1232.....',
    '...123421....',
    '..12344321...',
    '..12344321...',
    '.1234554321..',
    '.1234565421..',
    '.1234565431..',
    '.1234554321..',
    '..12344321...',
    '..12344321...',
    '...123321....',
    '....1221.....',
  ]
  const sigPal = {
    '1': 0x421a22,
    '2': 0x732322,
    '3': 0xb53924,
    '4': 0xe8652c,
    '5': 0xffa838,
    '6': 0xffe680,
  }
  const ox = floor((W - sigil[0].length) / 2)
  const oy = floor((H - sigil.length) / 2) - 1
  for (let r = 0; r < sigil.length; r++) {
    for (let c = 0; c < sigil[r].length; c++) {
      const ch = sigil[r][c]
      if (ch === '.') continue
      setPx(ox + c, oy + r, sigPal[ch], 255)
    }
  }

  // A few crisp floating ash specks near the burnt-away corners (inside the 73x93 box)
  const specks = [
    [60, 12, 0x3b262f, 220],
    [65, 9, 0x5c2424, 195],
    [62, 17, 0xff8a38, 220],
    [57, 7, 0x2b1c26, 200],
    [11, 82, 0x452830, 215],
    [8, 86, 0xd94b26, 200],
    [14, 87, 0x2d1d26, 190],
  ]
  for (const [sx, sy, col, a] of specks) setPx(sx, sy, col, a)

  await sharp(buf, { raw: { width: W, height: H, channels: 4 } })
    .png({ palette: true, compressionLevel: 9 })
    .toFile(outPath)
}

async function writeRawSheet(outPath, renderFrame) {
  const width = tile * frames
  const height = tile
  const out = Buffer.alloc(width * height * 4)
  for (let f = 0; f < frames; f++) {
    const frameBuf = Buffer.alloc(tile * tile * 4)
    renderFrame(frameBuf, f)
    for (let ty = 0; ty < tile; ty++) {
      const srcStart = ty * tile * 4
      const dstStart = (ty * width + f * tile) * 4
      frameBuf.copy(out, dstStart, srcStart, srcStart + tile * 4)
    }
  }
  await sharp(out, { raw: { width, height, channels: 4 } })
    .png({ palette: true, compressionLevel: 9 })
    .toFile(outPath)
}

const svgCues = {
  'cue-slash': drawSlash,
  'cue-warp': drawWarp,
  'cue-prism': drawPrism,
  'cue-frost': drawFrost,
  'cue-astral': drawAstral,
  'cue-chain': drawChain,
  'cue-goldburst': drawGoldBurst,
}

const outDir = 'apps/client/public/art/cues'
mkdirSync(outDir, { recursive: true })
const selected = process.argv.length > 2 ? new Set(process.argv.slice(2)) : null

for (const [name, draw] of Object.entries(svgCues)) {
  if (selected && !selected.has(name)) continue
  const tiles = repeat(frames, col =>
    move(48 + tile * col, 48, draw(col / (frames - 1))),
  )
  const svg = `<svg width="${frames * tile}" height="${tile}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges">
    <defs><clipPath id="paper-full"><path d="${PIXEL_FACE_CLIP_PATH}"/></clipPath></defs>
    ${tiles}</svg>`
  await sharp(Buffer.from(svg))
    .png({ palette: true, compressionLevel: 9 })
    .toFile(`${outDir}/${name}.png`)
}

if (!selected || selected.has('cue-inferno')) {
  await writeRawSheet(`${outDir}/cue-inferno.png`, renderInfernoFrame)
}
if (!selected || selected.has('cue-ember')) {
  await writeRawSheet(`${outDir}/cue-ember.png`, renderEmberRimFrame)
}
if (!selected || selected.has('burned-card')) {
  await writeBurnedCard(`${outDir}/burned-card.png`)
}
