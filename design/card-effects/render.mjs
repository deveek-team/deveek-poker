// Run from the project root with node design/card-effects/render.mjs.
// Pass optional effect names (e.g. 05-fire 10-pearl) to render a subset.
import sharp from 'sharp'

const frames = 24
const tile = 96
const tau = Math.PI * 2
const { sin, cos, round, abs, max, min, hypot, exp } = Math
const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v)
const repeat = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('')
const elPath = (d, color, opacity = 1) =>
  opacity >= 0.999
    ? `<path d="${d}" fill="${color}"/>`
    : `<path d="${d}" fill="${color}" opacity="${opacity.toFixed(3)}"/>`
const move = (x, y, art, scale = 1) =>
  scale === 1
    ? `<g transform="translate(${round(x)} ${round(y)})">${art}</g>`
    : `<g transform="translate(${round(x)} ${round(y)}) scale(${scale.toFixed(3)})">${art}</g>`
const fullPaper = art => `<g clip-path="url(#paper-full)">${art}</g>`
const pxRect = (x, y, w, h, c, op = 1) =>
  `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" fill="${c}"${op < 0.999 ? ` opacity="${op.toFixed(3)}"` : ''}/>`

function hexRgb(hex) {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]
}
function sdRoundBox(px, py, bx, by, r) {
  const qx = abs(px) - bx + r
  const qy = abs(py) - by + r
  return hypot(max(qx, 0), max(qy, 0)) + min(max(qx, qy), 0) - r
}

function star(x, y, r, color = '#ffffff', core = '#fffff4') {
  if (r < 1.1) return ''
  if (r < 2.2) return pxRect(x - 1, y - 1, 2, 2, core)
  const s = r / 6
  return move(
    x, y,
    elPath('M-1-6H1V-2H2V-1H6V1H2V2H1V6H-1V2H-2V1H-6V-1H-2V-2H-1Z', color)
    + elPath('M-1-3H1V-1H3V1H1V3H-1V1H-3V-1H-1Z', core),
    s,
  )
}

function cornerStars(t, cTR = '#ffffff', cBL = '#ffffff', maxR = 5.4) {
  const r1 = 1.6 + (maxR - 1.6) * Math.pow(0.5 + 0.5 * sin(t), 1.2)
  const r2 = 1.6 + (maxR - 1.6) * Math.pow(0.5 - 0.5 * sin(t), 1.2)
  return star(23, -27, r1, cTR, '#ffffff') + star(-23, 29, r2, cBL, '#ffffff')
}

function doubleSheen(phase, color = '#fffef4', op = 0.68) {
  const sweep = -52 + phase * 114
  return move(sweep, 0, elPath('M-18 -34 H-7 L-28 34 H-39 Z M-1 -34 H4 L-17 34 H-22 Z', color, op))
}

function singleSheen(phase, color = '#ffffff', op = 0.55) {
  const sweep = -52 + phase * 114
  return move(sweep, 0, elPath('M-14 -34 H-5 L-26 34 H-35 Z', color, op))
}

function diagBands(phase, colors, bandW = 13) {
  const period = colors.length * bandW
  const shift = phase * period
  let out = ''
  for (let k = -2; k <= colors.length + 5; k++) {
    const x0 = -75 + k * bandW + (shift % period)
    const col = colors[((k % colors.length) + colors.length) % colors.length]
    out += elPath(`M${round(x0)} -34 H${round(x0 + bandW + 1)} L${round(x0 + bandW - 34)} 34 H${round(x0 - 35)} Z`, col)
  }
  return out
}

function twinkleStars(t, list) {
  let out = ''
  for (const [x, y, maxR, off, col] of list) {
    const k = 0.5 + 0.5 * sin(t + off * tau)
    const r = maxR * Math.pow(k, 1.4)
    if (r >= 1.8) out += star(x, y, r, col, '#fffef5')
    else if (r >= 0.85) out += pxRect(x - 1, y - 1, 2, 2, col, k)
  }
  return out
}

// 0 · 高牌：银辉高牌（纯银白角星 + 淡银斜扫光）
function silver(phase) {
  const t = phase * tau
  const pulse = 0.5 + 0.5 * cos(t)
  const rim = elPath('M-24 -28.5 H24 V30.3 H-24 Z', '#e4f2ff', 0.16)
  const sweep = singleSheen(phase, '#c8eaff', 0.62)
  const sMain = star(22, -26, 3.4 + 2.4 * pulse, '#8fd4ff', '#ffffff')
  const sSub = star(15, -33, 1.5 + 1.3 * (1 - pulse), '#d6f0ff', '#ffffff')
  return fullPaper(rim + sweep) + sMain + sSub
}

// 1、2 · 一对 / 两对：清透银箔（满铺马卡龙三角棱面 + 单道斜扫光 + 对角星）
function foil(phase) {
  const t = phase * tau
  const pal = ['#84eaef', '#9cc8ff', '#d6c2ff', '#ffd4e2', '#fff0ad', '#9cf7de']
  const bg = pxRect(-25, -30, 50, 62, '#f0f7ff', 0.35)
  const facets = repeat(6, row => repeat(5, col => {
    const idx = row * 3 + col
    const half = side => elPath(
      side ? 'M0 12V0H12Z' : 'M0 12H12V0Z',
      pal[(idx + side) % 6],
      0.34 + 0.24 * cos(t + idx * 0.84 + side * 1.9),
    )
    return move(col * 12 - 30, row * 12 - 34, half(0) + half(1))
  }))
  const sweep = singleSheen(phase, '#ffffff', 0.72)
  return fullPaper(bg + facets + sweep) + cornerStars(t, '#8af6ff', '#ffc2e2', 4.6)
}

// 3 · 三条：丝绸流彩（满面丝滑斜向糖果彩虹 + 柔和扫光 + 牌周微星）
function rainbow(phase) {
  const t = phase * tau
  const bands = diagBands(phase, ['#ff9ca8', '#ffc080', '#fff08c', '#9ef5b4', '#8ce8ff', '#c7aaff'], 13)
  const sheen = singleSheen(phase, '#ffffff', 0.48)
  const outStars = twinkleStars(t, [
    [-30, -12, 2.4, 0.12, '#ffb5c8'],
    [ 31,  -6, 2.6, 0.48, '#96f2ff'],
    [-30,  12, 2.2, 0.76, '#fff099'],
    [ 31,  18, 2.4, 0.28, '#cfaeff'],
  ])
  return fullPaper(bands + sheen) + outStars + cornerStars(t, '#ffffff', '#ffffff', 5.4)
}

// 4 · 顺子：霓虹薄荷错位（满面薄荷青底色 + 青/粉扫描线 + 紧致不串牌色差切分）
function glitch(phase) {
  const t = phase * tau
  const bg = pxRect(-25, -30, 50, 62, '#c8faef')
  const toneBands =
    pxRect(-25, -30, 50, 18, '#dcfff7', 0.65)
    + pxRect(-25,  10, 50, 22, '#96ebd9', 0.62)
    + pxRect(-25,  22, 50, 10, '#6edec8', 0.65)
  const sheen = singleSheen(phase, '#ffffff', 0.52)

  const y1 = -26 + ((phase * 64) % 60)
  const y2 = -26 + (((phase + 0.48) * 64) % 60)
  const y3 = -26 + (((phase + 0.80) * 64) % 60)
  const bars =
    pxRect(-24, y1, 48, 3, '#38e8ff', 0.65)
    + pxRect(-24, y1 + 3, 48, 1, '#ffffff', 0.75)
    + pxRect(-24, y2, 48, 3, '#ff5c9e', 0.55)
    + pxRect(-24, y3, 48, 2, '#38e8ff', 0.50)

  const pulse = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * sin(t * 2), 2)
  const shift = round(1.5 + 2.0 * pulse)
  const ySlide = round(sin(t * 2) * 5)
  const slices =
    pxRect(-24 - shift, -22 + ySlide, shift, 22, '#ff4791', 0.88 * pulse)
    + pxRect(-24 - max(1, shift - 1), 8 - ySlide, max(1, shift - 1), 16, '#38efff', 0.82 * pulse)
    + pxRect( 24, -14 - ySlide, shift, 24, '#38efff', 0.88 * pulse)
    + pxRect( 24,  13 + ySlide, max(1, shift - 1), 14, '#ff4791', 0.82 * pulse)
    + pxRect(-18, -30, 16, 2, '#38efff', 0.72 * pulse)
    + pxRect(  4,  31, 16, 2, '#ff4791', 0.72 * pulse)

  let bits = ''
  const bitSeeds = [
    [-16, -32, 0.05, '#38efff', 5, 2],
    [  8, -34, 0.40, '#ff4d94', 6, 2],
    [ -8,  34, 0.70, '#38efff', 6, 2],
    [ 14,  32, 0.22, '#ff4d94', 5, 2],
  ]
  for (const [bx, by, off, col, w, h] of bitSeeds) {
    const f = (phase + off) % 1
    const k = sin(f * Math.PI)
    if (k > 0.2) bits += pxRect(bx + round(sin(f * tau) * 3), by, w, h, col, k * 0.92)
  }
  return fullPaper(bg + toneBands + sheen + bars) + slices + bits + cornerStars(t, '#4df5ff', '#ff5c9e', 5.0)
}

// 5 · 同花：深蓝星夜（深蓝星云 + 柔和银河星尘带 + 纯净星芒，星星避开左上点数）
function starry(phase) {
  const t = phase * tau
  const bg = pxRect(-25, -30, 50, 62, '#131630')
  const nebula = diagBands(phase, ['#131630', '#1a1f45', '#252c60', '#313a78', '#252c60', '#1a1f45'], 14)
  const milkyWay =
    elPath('M-26 18 L18 -30 H28 L-26 30 Z', '#6b88e8', 0.16)
    + elPath('M-26 24 L26 -30 H32 L-16 32 Z', '#9ec4ff', 0.12)
  const softGlow = doubleSheen(phase, '#9ec4ff', 0.15)

  // Clean twinkling stars inside safe zones (top-right North Star + sparkling cosmos, zero overlap with top-left rank!)
  const northStar = star(13, -18, 2.8 + 1.8 * (0.5 + 0.5 * sin(t)), '#b8e4ff', '#ffffff')
  const inStars = twinkleStars(t, [
    [  3, -21, 2.2, 0.45, '#bfe6ff'],
    [ 17, -12, 1.6, 0.25, '#fff5bd'],
    [ 16,  -2, 2.6, 0.72, '#fff5bd'],
    [-16,   9, 3.2, 0.25, '#ffffff'],
    [-11,  21, 2.6, 0.60, '#a8d8ff'],
    [ 14,  17, 3.2, 0.88, '#fff4c2'],
    [  1,  23, 2.0, 0.18, '#d8e8ff'],
    [ 18,  24, 1.8, 0.52, '#ffffff'],
    [ -6,  14, 1.4, 0.80, '#c8e4ff'],
    [  9,  -9, 1.5, 0.32, '#fff8d4'],
  ])
  const outStars = twinkleStars(t, [
    [-31, -14, 2.4, 0.18, '#a6d2ff'],
    [ 31,  -8, 2.8, 0.54, '#fff2b0'],
    [-30,  12, 2.4, 0.82, '#c8b8ff'],
    [ 31,  18, 2.6, 0.34, '#a6d2ff'],
    [ -6, -35, 2.2, 0.68, '#ffffff'],
    [  8,  36, 2.2, 0.06, '#fff2b0'],
  ])
  return fullPaper(bg + nebula + milkyWay + softGlow + northStar + inStars)
    + outStars
    + cornerStars(t, '#ffffff', '#b8e0ff', 5.6)
}

// 6 · 葫芦：樱霞落樱（珍珠粉金斜彩 + 双斜扫光 + 飘落像素樱花瓣）
function sakuraPetal(x, y, angle, colOuter, colInner, op = 1) {
  if (op <= 0.15) return ''
  const flip = sin(angle) >= 0
  const d = flip ? 'M-2-1H1V0H2V2H0V3H-1V1H-2Z' : 'M-1-2H2V0H1V2H-1V1H-2V-1H-1Z'
  const hi = flip ? pxRect(-1, 0, 1, 1, colInner) : pxRect(0, -1, 1, 1, colInner)
  return move(x, y, `<g opacity="${clamp(op).toFixed(3)}">${elPath(d, colOuter)}${hi}</g>`)
}

function sakuraFlower(x, y, scale, op = 1) {
  if (op <= 0.2) return ''
  return move(
    x, y,
    `<g opacity="${clamp(op).toFixed(3)}">`
    + elPath('M-1-3H1V-1H3V1H2V2H1V3H-1V2H-2V1H-3V-1H-1Z', '#ff9ec2')
    + elPath('M-1-2H1V-1H2V1H1V2H-1V1H-2V-1H-1Z', '#ffd9e8')
    + pxRect(-1, -1, 2, 2, '#fff08a')
    + '</g>',
    scale,
  )
}

function pearl(phase) {
  const t = phase * tau
  const bands = diagBands(phase, ['#ffeedd', '#ffd1c7', '#ffa8bc', '#e3a6f0', '#ffc4d4', '#ffe0cc'], 13)
  const sheen = doubleSheen(phase, '#fffdf5', 0.68)

  const petalConfigs = [
    [-22, -38, 22, 16, 0.05, '#ff8cb8', '#fff0f6'],
    [  4, -39, 24, 18, 0.42, '#ffb0ce', '#ffffff'],
    [ 22, -26, 12, 34, 0.75, '#ff78ad', '#ffe6f0'],
    [-29,  -8, 12, 34, 0.25, '#ffa6c9', '#fff5f9'],
    [-14,  28, 24, 12, 0.60, '#ff8cb8', '#fff0f6'],
    [  8,  26, 20, 12, 0.90, '#ffb8d4', '#ffffff'],
  ]
  let petals = ''
  for (const [sx, sy, dx, dy, off, co, ci] of petalConfigs) {
    const f = (phase + off) % 1
    const px = sx + dx * f + sin(f * tau + off * 9) * 2.2
    const py = sy + dy * f + cos(f * tau + off * 7) * 1.4
    petals += sakuraPetal(px, py, f * tau * 2 + off * 5, co, ci, sin(f * Math.PI) * 0.96)
  }

  const bloom1 = sakuraFlower(0, -33, 0.85 + 0.15 * sin(t), 0.95)
  const bloom2 = sakuraFlower(16, 33, 0.68 + 0.12 * cos(t), 0.88)
  const outStars = twinkleStars(t, [
    [-31, -14, 2.4, 0.18, '#ffd4e2'],
    [ 31,  -6, 2.6, 0.52, '#ffe588'],
    [-30,  16, 2.2, 0.82, '#ffbfd4'],
    [ 31,  18, 2.6, 0.34, '#ffe588'],
  ])
  return fullPaper(bands + sheen) + bloom1 + bloom2 + petals + outStars + cornerStars(t, '#ffffff', '#ffbad2', 5.4)
}

// 7 · 四条：余烬黑炎（暗黑曜熔岩底 + 纯平涂液态火焰 + 交替对角星）
function drawRasterStar(buf, cx, cy, r, colHex, coreHex = 0xffffff) {
  const ix = round(cx)
  const iy = round(cy)
  if (r < 1.2) return
  const col = hexRgb(colHex)
  const core = hexRgb(coreHex)
  const put = (x, y, rgb) => {
    if (x < 0 || x >= tile || y < 0 || y >= tile) return
    const idx = (y * tile + x) * 4
    buf[idx] = rgb[0]; buf[idx + 1] = rgb[1]; buf[idx + 2] = rgb[2]; buf[idx + 3] = 255
  }
  const arm = round(r)
  for (let d = -arm; d <= arm; d++) {
    put(ix + d, iy, abs(d) <= max(1, arm - 2) ? core : col)
    put(ix, iy + d, abs(d) <= max(1, arm - 2) ? core : col)
  }
  if (arm >= 3) {
    for (const [ox, oy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      put(ix + ox, iy + oy, arm >= 5 ? core : col)
    }
    if (arm >= 5) {
      for (const [ox, oy] of [[2, 1], [-2, 1], [2, -1], [-2, -1], [1, 2], [-1, 2], [1, -2], [-1, -2]]) {
        put(ix + ox, iy + oy, col)
      }
    }
  }
}

function renderObsidianFireFrame(buf, phase) {
  const t = phase * tau
  const [cRed, cOrg, cYel, cCore] = [0xe73844, 0xff6a2c, 0xffce39, 0xfff5a1].map(hexRgb)
  const balls = []
  const addRisingStream = (baseX, startY, riseH, startR, swayAmp, count, phaseOff) => {
    for (let k = 0; k < count; k++) {
      const f = (phase + phaseOff + k / count) % 1
      const y = startY - f * riseH
      const x = baseX + swayAmp * sin(f * tau + phaseOff * 9) * (0.25 + 0.75 * f)
      const r = startR * Math.pow(1 - f, 0.74) * (0.65 + 0.55 * sin(min(1, f * 3.2) * Math.PI * 0.5))
      if (r > 0.6) balls.push({ x, y, r, weight: 1.0 - 0.15 * f })
    }
  }
  addRisingStream(-14.5, -26.8, 15.0, 4.8,  2.0, 3, 0.10)
  addRisingStream( -4.8, -26.4, 18.5, 5.8, -2.4, 3, 0.45)
  addRisingStream(  5.2, -26.4, 18.0, 5.6,  2.3, 3, 0.78)
  addRisingStream( 14.8, -26.8, 14.5, 4.6, -1.9, 3, 0.28)
  addRisingStream(-24.2,  24.0, 48.0, 3.0, -0.4, 4, 0.18)
  addRisingStream( 24.2,  24.0, 48.0, 3.0,  0.4, 4, 0.64)
  for (let i = -3; i <= 3; i++) {
    const bx = i * 6.5
    const by = 30.2 + 0.7 * sin(t + i * 1.4)
    const br = (3.7 - abs(i) * 0.3) * (0.93 + 0.09 * cos(t + i * 2.0))
    balls.push({ x: bx, y: by, r: br, weight: 0.9 })
  }

  const sweep = -52 + phase * 114
  for (let y = 0; y < tile; y++) {
    const dy = y - 48
    for (let x = 0; x < tile; x++) {
      const dx = x - 48
      const dp = sdRoundBox(dx, dy - 0.9, 24.0, 29.4, 3.0)
      const idx = (y * tile + x) * 4

      if (dp <= 0) {
        const w1 = 2.8 * sin(dx * 0.14 + t) + 1.0 * cos(dx * 0.22 - t)
        const w2 = 2.4 * sin(dx * 0.17 - t + 1.5)
        let col
        if (dy + w2 > 22) col = hexRgb(0xffb838)
        else if (dy + w1 > 13) col = hexRgb(0xe84a27)
        else if (dy + w2 > 2) col = hexRgb(0x9c1b30)
        else if (dy + w1 > -11) col = hexRgb(0x4d1328)
        else col = hexRgb(0x260d1c)

        const dLine = dx + dy * 0.45 - sweep
        if ((dLine >= -16 && dLine <= -8) || (dLine >= -2 && dLine <= 2)) {
          col = [min(255, col[0] + 38), min(255, col[1] + 22), min(255, col[2] + 16)]
        }
        buf[idx] = col[0]; buf[idx + 1] = col[1]; buf[idx + 2] = col[2]; buf[idx + 3] = 255
        continue
      }

      if (abs(dx) > 28.8 && dy > -27 && dy < 32) continue

      let field = 0
      for (let b = 0; b < balls.length; b++) {
        const ball = balls[b]
        const rx = dx - ball.x
        const ry = dy - ball.y
        const d2 = rx * rx + ry * ry
        const r2 = ball.r * ball.r
        if (d2 < r2 * 4.2) field += ball.weight * exp(-d2 / (r2 * 0.85))
      }
      const dOut = sdRoundBox(dx, dy - 1.5, 24.2, 30.2, 3.1)
      if (dOut < 2.8) {
        const sideF = abs(dx) > 23.2 && dy > -26 && dy < 28 ? 0.36 : 0.7
        field += (1 - dOut / 2.8) * sideF
      }
      if (dy > -26 && dy < 31 && abs(dx) > 25.8) {
        field *= clamp((28.8 - abs(dx)) / 3.0)
      }

      if (field >= 0.44) {
        const col = field >= 1.55 ? cCore : field >= 1.05 ? cYel : field >= 0.68 ? cOrg : cRed
        buf[idx] = col[0]; buf[idx + 1] = col[1]; buf[idx + 2] = col[2]; buf[idx + 3] = 255
      }
    }
  }

  const [sp1, sp2] = [0xfff5a1, 0xff8a30].map(hexRgb)
  for (let i = 0; i < 4; i++) {
    const f = (phase + i * 0.25 + 0.1) % 1
    const sx = round(48 + (-15 + i * 10) + sin(f * tau + i * 1.7) * 2.0)
    const sy = round(14 - f * 11)
    const life = sin(f * Math.PI)
    if (life > 0.25 && sx >= 1 && sx < tile - 1 && sy >= 1 && sy < tile - 1) {
      const col = f < 0.5 ? sp1 : sp2
      const sz = life > 0.65 ? 2 : 1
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

  drawRasterStar(buf, 48 + 23, 48 - 27, 1.8 + 3.4 * Math.pow(0.5 + 0.5 * sin(t), 1.2), 0xffe478, 0xffffff)
  drawRasterStar(buf, 48 - 23, 48 + 29, 1.8 + 3.2 * Math.pow(0.5 - 0.5 * sin(t), 1.2), 0xffb347, 0xffffff)
}

async function writeFireSheet(outPath) {
  const width = tile * frames
  const height = tile * 2
  const out = Buffer.alloc(width * height * 4)
  for (let f = 0; f < frames; f++) {
    const frameBuf = Buffer.alloc(tile * tile * 4)
    renderObsidianFireFrame(frameBuf, f / frames)
    for (let row = 0; row < 2; row++) {
      const yOff = row * tile
      for (let ty = 0; ty < tile; ty++) {
        const srcStart = ty * tile * 4
        const dstStart = ((yOff + ty) * width + f * tile) * 4
        frameBuf.copy(out, dstStart, srcStart, srcStart + tile * 4)
      }
    }
  }
  await sharp(out, { raw: { width, height, channels: 4 } })
    .png({ palette: true, compressionLevel: 9 })
    .toFile(outPath)
}

// 8 · 同花顺：星穹双彗（全填充深靛蓝星穹云波 + 紧致橙青双彗星轨道）
function orbit(phase) {
  const t = phase * tau
  const bg = pxRect(-25, -30, 50, 62, '#222162')
  const bands = diagBands(phase, ['#1f225e', '#2d3282', '#3d4ea8', '#3375bd', '#4c46a8', '#2a2773'], 14)
  let waveD = 'M-26 34'
  for (let x = -26; x <= 26; x += 2) {
    const y = 16 + 2.8 * sin(x * 0.11 + t) + 2.0 * cos(x * 0.08)
    waveD += `L${x} ${round(y)}`
  }
  const lowWave = elPath(waveD + 'L26 34Z', '#18184a', 0.52)
  const sheen = doubleSheen(phase, '#b0eeff', 0.26)
  const inGlints = twinkleStars(t, [
    [ 14, -18, 2.6, 0.20, '#9cf8ff'],
    [ 15,  14, 2.4, 0.65, '#ffe878'],
    [-14,  18, 2.2, 0.42, '#b8f4ff'],
    [  2, -22, 1.8, 0.85, '#ffffff'],
  ])

  const trail = (angle, colors) => {
    const pt = a => [26.8 * cos(a), 33.2 * sin(a) + 2.5 * cos(a)]
    let tail = ''
    for (let i = 0; i < 17; i++) {
      const [x, y] = pt(angle - (17 - i) * 0.056)
      const sz = i < 6 ? 1 : i < 12 ? 2 : 3
      const col = i < 8 ? colors[0] : colors[1]
      tail += pxRect(x - sz / 2, y - sz / 2, sz, sz, col, (i + 2) / 19)
    }
    const [hx, hy] = pt(angle)
    return tail + star(hx, hy, 5.8, colors[2], '#ffffff')
  }

  const outStars = twinkleStars(t, [
    [-29, -22, 2.2, 0.15, '#fff6a8'],
    [ 29, -20, 2.4, 0.55, '#9cf8ff'],
    [-29,  22, 2.2, 0.82, '#9cf8ff'],
    [ 29,  24, 2.4, 0.35, '#fff6a8'],
    [  0, -37, 2.2, 0.65, '#ffffff'],
    [  0,  38, 2.2, 0.08, '#fff6a8'],
  ])
  return fullPaper(bg + bands + lowWave + sheen + inGlints)
    + outStars
    + trail(t, ['#ff5c3d', '#ffb538', '#fff078'])
    + trail(t + Math.PI, ['#5e6bff', '#38dcff', '#c2ffff'])
}

// 9 · 皇家同花顺：炽金流星（满面炽金流彩 + 斜落金色流星雨 + 圣光金冠星芒）
function pixelMeteor(xHead, yHead, tailLen, dx, dy, headCol, tailCols, op = 1) {
  if (op <= 0.1) return ''
  let out = `<g opacity="${clamp(op).toFixed(3)}">`
  for (let i = tailLen; i >= 1; i--) {
    const u = 1 - i / tailLen
    const px = xHead + dx * i * 1.45
    const py = yHead + dy * i * 1.45
    const sz = u > 0.72 ? 3 : u > 0.35 ? 2 : 1
    const col = u > 0.76 ? '#ffffff' : u > 0.42 ? tailCols[2] : u > 0.18 ? tailCols[1] : tailCols[0]
    if (u > 0.35) out += pxRect(px - sz / 2, py - sz / 2 + 1, sz, sz, '#d9481c', 0.45 * u)
    out += pxRect(px - sz / 2, py - sz / 2, sz, sz, col, 0.35 + 0.65 * u)
  }
  out += star(xHead, yHead, 4.8 * (0.68 + 0.32 * op), headCol, '#ffffff')
  out += '</g>'
  return out
}

function gold(phase) {
  const t = phase * tau
  const bands = diagBands(phase, ['#fff5c4', '#ffe06e', '#ffb84d', '#ff8c3d', '#ffb54a', '#ffe37a'], 13)
  const sheen = doubleSheen(phase, '#fffef2', 0.68)

  const sunPulse = 0.5 + 0.5 * sin(t)
  const topCrownGlow =
    pxRect(-1, -42 - round(sunPulse), 2, 7, '#fff7bd', 0.92)
    + pxRect(-7, -38, 2, 5, '#ffd44d', 0.85)
    + pxRect( 5, -38, 2, 5, '#ffd44d', 0.85)
    + pxRect(-13, -34, 2, 3, '#ff9c38', 0.72)
    + pxRect( 11, -34, 2, 3, '#ff9c38', 0.72)
    + star(0, -34, 4.0 + 1.8 * sunPulse, '#ffd54f', '#ffffff')

  const m1 = (phase + 0.08) % 1
  const m2 = (phase + 0.58) % 1
  const m3 = (phase + 0.32) % 1
  const meteors =
    pixelMeteor(26 - m1 * 54, -43 + m1 * 16, 12, 1.0, -0.30, '#ffe670', ['#ff6428', '#ffba3b', '#fff5b8'], sin(m1 * Math.PI))
    + pixelMeteor(28 - m2 * 56, 33 + m2 * 12, 11, 1.0, -0.22, '#fff099', ['#ff732e', '#ffd047', '#fff8cc'], sin(m2 * Math.PI))
    + pixelMeteor(32 - m3 * 44, -32 + m3 * 24, 9, 1.0, -0.55, '#ffe878', ['#ff6a2c', '#ffc842', '#fff7c2'], sin(m3 * Math.PI) * 0.92)

  let embers = ''
  const sparks = [
    [-29,  16, 28, 0.05, 3],
    [ 29,  12, 28, 0.40, 3],
    [-16, -29, 14, 0.22, 2],
    [ 16, -29, 14, 0.85, 2],
    [-30,  -8, 18, 0.72, 2],
    [ 30,  -4, 18, 0.18, 2],
  ]
  for (const [bx, by, rise, off, sz] of sparks) {
    const f = (phase + off) % 1
    const ex = bx + sin(f * tau + off * 8) * 1.6
    const ey = by - f * rise
    const a = sin(f * Math.PI)
    if (a > 0.22) {
      const col = f < 0.35 ? '#fff8c4' : f < 0.7 ? '#ffd24d' : '#ff7b33'
      const s = a > 0.65 ? sz : max(1, sz - 1)
      embers += pxRect(ex - s / 2, ey - s / 2, s, s, col, a)
    }
  }

  const outStars = twinkleStars(t, [
    [-31,   4, 3.2, 0.30, '#ffe066'],
    [ 31,   6, 3.2, 0.78, '#ffaa38'],
    [-12,  36, 2.8, 0.12, '#fff099'],
    [ 12,  36, 3.0, 0.55, '#ffd24d'],
    [  0,  38, 2.4, 0.88, '#ffffff'],
  ])
  return fullPaper(bands + sheen)
    + topCrownGlow
    + embers
    + outStars
    + meteors
    + cornerStars(t, '#ffffff', '#ffe066', 6.0)
}

const svgEffects = {
  '01-silver': silver,
  '02-foil': foil,
  '03-rainbow': rainbow,
  '04-starry': starry,
  '06-glitch': glitch,
  '07-orbit': orbit,
  '08-gold': gold,
  '10-pearl': pearl,
}
const selected = process.argv.length > 2 ? new Set(process.argv.slice(2)) : null

for (const [name, draw] of Object.entries(svgEffects)) {
  if (selected && !selected.has(name)) continue
  // The DOM supplies the paper, rank and suit. The PNG is a transparent layer between them.
  const tiles = repeat(frames * 2, i => {
    const col = i % frames
    const row = i < frames ? 0 : 1
    return move(48 + tile * col, 48 + tile * row, draw(col / frames))
  })
  const svg = `<svg width="${frames * tile}" height="${tile * 2}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges">
    <defs><clipPath id="paper-full"><rect x="-24" y="-28.5" width="48" height="58.8" rx="3"/></clipPath></defs>
    ${tiles}</svg>`
  await sharp(Buffer.from(svg))
    .png({ palette: true, compressionLevel: 9 })
    .toFile('apps/client/public/art/effects/' + name + '.png')
}

if (!selected || selected.has('05-fire')) {
  await writeFireSheet('apps/client/public/art/effects/05-fire.png')
}
