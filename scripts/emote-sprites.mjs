import sharp from 'sharp'

// Horizontal pixel sprite sheets inspired by Stardew Valley chickens,
// harmonized with Lulu Poker's #171329 pixel ink palette.
// - bluff:     4 frames x 24x24 (96x24)  — sneaky bandit chicken with poker chip
// - catch:    16 frames x 32x32 (512x32) — white dealer glove lifting the bandit chicken
// - spotlight:16 frames x 32x32 (512x32) — midnight spotlight & flashing beacons catching the bandit chicken
// - allin:    16 frames x 32x32 (512x32) — fiery headband chicken hyping an all-in chip stack
// - rich:     16 frames x 32x32 (512x32) — smug shades & crown chicken in a rain of gold coins
// - cry:      16 frames x 32x32 (512x32) — heartbroken chicken pouring twin waterfall tears into a puddle
// - sweat:    16 frames x 32x32 (512x32) — nervous side-eye chicken under a giant dripping sweatdrop
// - gg:       16 frames x 32x32 (512x32) — rosy happy chicken clapping wings with floating hearts & stars
// - sleep:    16 frames x 32x32 (512x32) — cozy snoozing loaf chicken with inflating snot bubble & floating Zz

const bluffPalette = {
  x: '171329',
  k: '2b2745',
  m: '4d4b69',
  w: 'fffef7',
  c: 'fff0cc',
  t: 'e3be8c',
  d: 'ba8c5d',
  r: 'ee3647',
  p: 'ff7a8a',
  y: 'ffe85c',
  o: 'ff9224',
  n: 'cf5b15',
  i: 'e0f9ff',
  b: '47b6f5',
  a: '1e69b8',
}

// 「偷鸡」 (4 frames, 96x24)
const bluffFrames = [
  [
    '........................',
    '............xx.xx.......',
    '...........xprxprx......',
    '....x.....xprrrrrx......',
    '...xbx...xxrrrrrxx......',
    '..xibx..xwwwcccwwx......',
    '...xx..xwwkkkkkkkwx.....',
    '.....xxxkkmkkkkkkmkx....',
    '...xxkkxkmkwxkkkwxkx....',
    '...xkkxxkkkwxkkkwxkxxx..',
    '...xx..xwkkkkkkkkooyox..',
    '.xxx...xwwcccccxoooonx..',
    'xwwwx..xwwcccccxxrrxx...',
    'xwwcwxxwwcccccttxxxx....',
    '.xwcwwwcccttdttcxabax...',
    '.xxwccctttwwtttcxbybx...',
    '..xwccttwccctdtcxabax...',
    '..xwccttcccttttcxxxx....',
    '...xwcctttttttcxx.......',
    '....xxttdtttttxx........',
    '......xxoxx..xxox.......',
    '.......xox...xnox.......',
    '......xnox....xx........',
    '.......xx...............',
  ],
  [
    '........................',
    '........................',
    '............xx.xx.......',
    '...........xprxprx......',
    '..........xprrrrrx......',
    '...x.....xxrrrrrxx......',
    '..xbx...xwwwcccwwx......',
    '..xibx.xwwkkkkkkkwx.....',
    '...xx.xxkkmkkkkkkmkx....',
    '....xxkxkmxwkkmkxwkx....',
    '....xkkxkkxwkkkkxwkxxx..',
    '.....xxxwkkkkkkkkooyox..',
    '..xxx..xwwcccccxoooonx..',
    '.xwwwx.xwwcccccxxrrxx...',
    '.xwwcwxxwwcccccttxxxx...',
    '..xwcwwwcccttdttcxibax..',
    '..xxwccctttwwtttcxbybx..',
    '...xwccttwccctdtcxabix..',
    '...xwccttcccttttcxxxx...',
    '....xwcctttttttcxx......',
    '.....xxttdtttttxx.......',
    '......xxox..xxoxx.......',
    '......xnox...xox........',
    '.......xx...xnox........',
  ],
  [
    '....x.......xx.xx.......',
    '...xbx.....xprxprx......',
    '..xibx....xprrrrrx......',
    '...xx....xxrrrrrxx......',
    '........xwwwcccwwx......',
    '.......xwwkkkkkkkwx.....',
    '.....xxxkkmkkkkkkmkx....',
    '...xxkkxkmkwxkkkwxkx....',
    '...xkkxxkkkwxkkkwxkxxx..',
    '...xx..xwkkkkkkkkooyox..',
    '.xxx...xwwcccccxoooonx..',
    'xwwwx..xwwcccccxxrrxx...',
    'xwwcwxxwwcccccttxxxx....',
    '.xwcwwwcccttdttcxabax...',
    '.xxwccctttwwtttcxbybx...',
    '..xwccttwccctdtcxabax...',
    '..xwccttcccttttcxxxx....',
    '...xwcctttttttcxx.......',
    '....xxttdtttttxx........',
    '......xxoxx..xxox.......',
    '.......xox...xnox.......',
    '......xnox....xx........',
    '.......xx...............',
    '........................',
  ],
  [
    '........................',
    '........................',
    '.............xx.xx......',
    '............xprxprx.....',
    '...........xprrrrrx.....',
    '....x.....xxrrrrrxx.....',
    '...xbx...xwwwcccwwx.....',
    '...xx...xwwkkkkkkkwx....',
    '......xxxkkmkkkkkkmkx...',
    '....xxkkxkmkwxkkkwxkx...',
    '....xkkxxkkwxxkkwxxkxxx.',
    '.....xx.xwkkkkkkkkooyox.',
    '..xxx...xwwcccccxoooonx.',
    '.xwwwx..xwwcccccxxrrxx..',
    '.xwwcwxxwwcccccttxxxx.y.',
    '..xwcwwwcccttdttcxayax..',
    '..xxwccctttwwtttcxywyx..',
    '...xwccttwccctdtcxayax..',
    '...xwccttcccttttcxxxx...',
    '....xwcctttttttcxx......',
    '.....xxttdtttttxx.......',
    '.......xxox..xxoxx......',
    '.......xnox...xox.......',
    '........xx...xnox.......',
  ],
]

{
  const width = 24 * bluffFrames.length
  const height = 24
  const pixels = Buffer.alloc(width * height * 4)
  bluffFrames.forEach((rows, frameIndex) => {
    if (rows.length !== 24 || rows.some((r) => r.length !== 24)) {
      throw new Error(`Emote sprite bluff frame ${frameIndex} must be 24x24`)
    }
    for (let y = 0; y < 24; y++) {
      for (let x = 0; x < 24; x++) {
        const ch = rows[y][x]
        if (ch === '.') continue
        const hex = bluffPalette[ch]
        if (!hex) throw new Error(`Unknown palette key "${ch}" in bluff frame ${frameIndex}`)
        pixels.writeUInt32BE(parseInt(hex + 'ff', 16), (y * width + frameIndex * 24 + x) * 4)
      }
    }
  })
  await sharp(pixels, { raw: { width, height, channels: 4 } })
    .png()
    .toFile('apps/client/public/art/emote-bluff.png')
}

// 32x32 procedural pixel art engine for 「抓鸡」 (catch) and 「抓现行」 (spotlight)
const W = 32
const H = 32

function hexToRgba(hex, alpha = 255) {
  const n = parseInt(hex.replace('#', ''), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, alpha]
}

export class PixelCanvas {
  constructor(w = W, h = H) {
    this.w = w
    this.h = h
    this.buf = Buffer.alloc(w * h * 4)
  }
  px(x, y, hex, alpha = 255) {
    x = Math.round(x)
    y = Math.round(y)
    if (x < 0 || x >= this.w || y < 0 || y >= this.h) return
    const [sr, sg, sb, sa] = hexToRgba(hex, alpha)
    const o = (y * this.w + x) * 4
    if (sa === 255 || this.buf[o + 3] === 0) {
      this.buf[o] = sr
      this.buf[o + 1] = sg
      this.buf[o + 2] = sb
      this.buf[o + 3] = sa
      return
    }
    const a = sa / 255
    const da = this.buf[o + 3] / 255
    const outA = a + da * (1 - a)
    this.buf[o] = Math.round((sr * a + this.buf[o] * da * (1 - a)) / outA)
    this.buf[o + 1] = Math.round((sg * a + this.buf[o + 1] * da * (1 - a)) / outA)
    this.buf[o + 2] = Math.round((sb * a + this.buf[o + 2] * da * (1 - a)) / outA)
    this.buf[o + 3] = Math.round(outA * 255)
  }
  rect(x, y, w, h, hex, alpha = 255) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, hex, alpha)
  }
  line(x0, y0, x1, y1, hex, alpha = 255) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1)
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1)
    for (let i = 0; i <= steps; i++) {
      this.px(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, hex, alpha)
    }
  }
  circle(cx, cy, r, hex, alpha = 255) {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + 0.15) this.px(x, y, hex, alpha)
      }
    }
  }
  ellipse(cx, cy, rx, ry, hex, alpha = 255) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.02) this.px(x, y, hex, alpha)
      }
    }
  }
  stamp(rows, pal, ox, oy) {
    for (let y = 0; y < rows.length; y++) {
      for (let x = 0; x < rows[y].length; x++) {
        const ch = rows[y][x]
        if (ch !== '.' && pal[ch]) this.px(ox + x, oy + y, pal[ch])
      }
    }
  }
  composite(other, ox = 0, oy = 0, opacity = 1) {
    for (let y = 0; y < other.h; y++) {
      for (let x = 0; x < other.w; x++) {
        const so = (y * other.w + x) * 4
        const sa = Math.round(other.buf[so + 3] * opacity)
        if (!sa) continue
        const tx = Math.round(ox + x)
        const ty = Math.round(oy + y)
        if (tx < 0 || tx >= this.w || ty < 0 || ty >= this.h) continue
        const to = (ty * this.w + tx) * 4
        if (sa === 255 || this.buf[to + 3] === 0) {
          this.buf[to] = other.buf[so]
          this.buf[to + 1] = other.buf[so + 1]
          this.buf[to + 2] = other.buf[so + 2]
          this.buf[to + 3] = sa
        } else {
          const a = sa / 255
          const da = this.buf[to + 3] / 255
          const outA = a + da * (1 - a)
          this.buf[to] = Math.round((other.buf[so] * a + this.buf[to] * da * (1 - a)) / outA)
          this.buf[to + 1] = Math.round((other.buf[so + 1] * a + this.buf[to + 1] * da * (1 - a)) / outA)
          this.buf[to + 2] = Math.round((other.buf[so + 2] * a + this.buf[to + 2] * da * (1 - a)) / outA)
          this.buf[to + 3] = Math.round(outA * 255)
        }
      }
    }
  }
  outline(hex = '#171329') {
    const snap = Buffer.from(this.buf)
    const [r, g, b, a] = hexToRgba(hex, 255)
    const opaque = (x, y) => x >= 0 && x < this.w && y >= 0 && y < this.h && snap[(y * this.w + x) * 4 + 3] > 0
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const o = (y * this.w + x) * 4
        if (snap[o + 3] > 0) continue
        if (opaque(x - 1, y) || opaque(x + 1, y) || opaque(x, y - 1) || opaque(x, y + 1)) {
          this.buf[o] = r
          this.buf[o + 1] = g
          this.buf[o + 2] = b
          this.buf[o + 3] = a
        }
      }
    }
  }
}

export const PAL = {
  x: '#171329',
  k: '#2b2745',
  m: '#4e497a',
  w: '#fffef7',
  c: '#fff1ce',
  t: '#e3be8c',
  d: '#bd8e5c',
  r: '#ee3647',
  p: '#ff8090',
  q: '#a31934',
  y: '#ffe85c',
  o: '#ff9624',
  n: '#cf5b15',
  i: '#dff9ff',
  b: '#47b6f5',
  a: '#1e69b8',
  s: '#dce6f2',
}

const CHICKEN_THEMES = {
  white: { hi: '#fffef7', body: '#fff1ce', shade: '#e3be8c', deep: '#bd8e5c', combHi: '#ff8090', comb: '#ee3647' },
  blue: { hi: '#dff9ff', body: '#73d0ff', shade: '#3696e8', deep: '#1e5fb3', combHi: '#ff8090', comb: '#ee3647' },
  void: { hi: '#5a5078', body: '#342c4c', shade: '#221c36', deep: '#171329', combHi: '#c87cff', comb: '#8638d4' },
  gold: { hi: '#fffef7', body: '#ffe85c', shade: '#f7b52c', deep: '#cf7415', combHi: '#ff8090', comb: '#ee3647' },
  rage: { hi: '#ff9ba3', body: '#ff5263', shade: '#d4263b', deep: '#91162a', combHi: '#ffe85c', comb: '#ff9624' },
  pale: { hi: '#eef8ff', body: '#d3e9f5', shade: '#9dbbd1', deep: '#718fa8', combHi: '#e6a3b5', comb: '#bf6b80' },
}

export function drawStardewChicken(target, ox, oy, opts = {}) {
  const {
    mask = false,
    eye = 'normal',
    beak = 'closed',
    feet = 'stand',
    wing = 'tucked',
    squish = 0,
    blush = false,
    theme = 'white',
    comb = true,
  } = opts
  const th = CHICKEN_THEMES[theme] ?? CHICKEN_THEMES.white
  const layer = new PixelCanvas()
  const fy = oy + 14 + squish
  if (feet === 'stand') {
    layer.rect(ox + 6, fy, 2, 3, '#ff9624')
    layer.px(ox + 5, fy + 2, '#cf5b15')
    layer.rect(ox + 11, fy, 2, 3, '#ff9624')
    layer.px(ox + 10, fy + 2, '#cf5b15')
  } else if (feet === 'walkA') {
    layer.rect(ox + 6, fy, 2, 3, '#ff9624')
    layer.px(ox + 5, fy + 2, '#cf5b15')
    layer.rect(ox + 11, fy - 1, 2, 2, '#ff9624')
    layer.px(ox + 12, fy, '#cf5b15')
  } else if (feet === 'walkB') {
    layer.rect(ox + 6, fy - 1, 2, 2, '#ff9624')
    layer.rect(ox + 11, fy, 2, 3, '#ff9624')
    layer.px(ox + 12, fy + 2, '#cf5b15')
  } else if (feet === 'dangleA') {
    layer.px(ox + 6, fy, '#ff9624'); layer.px(ox + 5, fy + 1, '#ff9624'); layer.px(ox + 4, fy + 2, '#cf5b15')
    layer.px(ox + 12, fy, '#ff9624'); layer.px(ox + 13, fy + 1, '#ff9624'); layer.px(ox + 14, fy + 2, '#cf5b15')
  } else if (feet === 'dangleB') {
    layer.px(ox + 7, fy, '#ff9624'); layer.px(ox + 8, fy + 1, '#ff9624'); layer.px(ox + 7, fy + 2, '#cf5b15')
    layer.px(ox + 11, fy, '#ff9624'); layer.px(ox + 10, fy + 1, '#ff9624'); layer.px(ox + 11, fy + 2, '#cf5b15')
  } else if (feet === 'splay') {
    layer.px(ox + 5, fy, '#ff9624'); layer.px(ox + 4, fy + 1, '#ff9624'); layer.px(ox + 3, fy + 2, '#cf5b15')
    layer.px(ox + 13, fy, '#ff9624'); layer.px(ox + 14, fy + 1, '#ff9624'); layer.px(ox + 15, fy + 2, '#cf5b15')
  } else if (feet === 'tucked') {
    layer.rect(ox + 6, fy - 1, 2, 1, '#cf5b15')
    layer.rect(ox + 11, fy - 1, 2, 1, '#cf5b15')
  } else if (feet === 'none') {
    // Hidden behind prop or seated in tub/pot
  }

  layer.rect(ox + 1, oy + 8 + squish, 4, 4, th.hi)
  layer.px(ox + 0, oy + 9 + squish, th.hi)
  layer.rect(ox + 2, oy + 10 + squish, 3, 2, th.body)

  layer.ellipse(ox + 9, oy + 11 + squish, 6.2 + squish * 0.45, Math.max(2.6, 4.4 - squish * 0.45), th.body)
  layer.ellipse(ox + 8.5, oy + 9.5 + squish, 5, Math.max(1.8, 2.8 - squish * 0.25), th.hi)
  layer.ellipse(ox + 9.5, oy + 13 + squish, 5.2, Math.max(1.4, 2.2 - squish * 0.2), th.shade)
  layer.rect(ox + 7, oy + 14 + squish, 5, 1, th.deep)
  layer.ellipse(ox + 11, oy + 6 + squish, 4.4, Math.max(2.6, 3.8 - squish * 0.25), th.hi)
  layer.rect(ox + 8, oy + 7 + squish, 7, 3, th.body)

  if (comb) {
    layer.rect(ox + 9, oy + 0 + squish, 2, 2, th.combHi)
    layer.rect(ox + 12, oy + 0 + squish, 2, 2, th.combHi)
    layer.rect(ox + 9, oy + 1 + squish, 5, 2, th.comb)
    layer.px(ox + 11, oy + 0 + squish, th.comb)
  }

  if (wing === 'tucked') {
    layer.ellipse(ox + 7.5, oy + 11 + squish, 3, 1.8, th.shade)
    layer.rect(ox + 6, oy + 10 + squish, 3, 1, th.hi)
    layer.rect(ox + 6, oy + 12 + squish, 4, 1, th.deep)
  } else if (wing === 'up') {
    layer.rect(ox + 2, oy + 5 + squish, 4, 3, th.hi)
    layer.rect(ox + 3, oy + 7 + squish, 4, 2, th.shade)
    layer.px(ox + 1, oy + 5 + squish, th.hi)
  } else if (wing === 'down') {
    layer.rect(ox + 3, oy + 12 + squish, 4, 3, th.shade)
    layer.rect(ox + 4, oy + 11 + squish, 3, 2, th.hi)
  } else if (wing === 'clap') {
    layer.rect(ox + 11, oy + 10 + squish, 4, 3, th.hi)
    layer.rect(ox + 11, oy + 12 + squish, 4, 1, th.shade)
  } else if (wing === 'shy') {
    layer.rect(ox + 7, oy + 7 + squish, 3, 4, th.hi)
    layer.rect(ox + 12, oy + 7 + squish, 3, 4, th.hi)
    layer.rect(ox + 8, oy + 10 + squish, 2, 1, th.shade)
    layer.rect(ox + 12, oy + 10 + squish, 2, 1, th.shade)
  }

  if (mask) {
    layer.rect(ox + 7, oy + 5 + squish, 9, 3, '#2b2745')
    layer.rect(ox + 8, oy + 5 + squish, 7, 1, '#4e497a')
    layer.rect(ox + 4, oy + 6 + squish, 3, 2, '#2b2745')
    layer.px(ox + 3, oy + 7 + squish, '#2b2745')
  }

  const ey = oy + 5 + squish
  if (eye === 'shock') {
    layer.rect(ox + 8, ey - 1, 3, 3, '#fffef7'); layer.px(ox + 9, ey, '#171329')
    layer.rect(ox + 12, ey - 1, 3, 3, '#fffef7'); layer.px(ox + 13, ey, '#171329')
  } else if (eye === 'sly' || eye === 'right') {
    layer.rect(ox + 9, ey, 1, 2, '#fffef7'); layer.rect(ox + 10, ey, 1, 2, '#171329')
    layer.rect(ox + 13, ey, 1, 2, '#fffef7'); layer.rect(ox + 14, ey, 1, 2, '#171329')
  } else if (eye === 'left') {
    layer.rect(ox + 9, ey, 1, 2, '#171329'); layer.rect(ox + 10, ey, 1, 2, '#fffef7')
    layer.rect(ox + 13, ey, 1, 2, '#171329'); layer.rect(ox + 14, ey, 1, 2, '#fffef7')
  } else if (eye === 'happy') {
    layer.px(ox + 8, ey + 1, '#171329'); layer.px(ox + 9, ey, '#171329'); layer.px(ox + 10, ey + 1, '#171329')
    layer.px(ox + 12, ey + 1, '#171329'); layer.px(ox + 13, ey, '#171329'); layer.px(ox + 14, ey + 1, '#171329')
  } else if (eye === 'sleep') {
    layer.px(ox + 8, ey, '#171329'); layer.px(ox + 9, ey + 1, '#171329'); layer.px(ox + 10, ey, '#171329')
    layer.px(ox + 12, ey, '#171329'); layer.px(ox + 13, ey + 1, '#171329'); layer.px(ox + 14, ey, '#171329')
  } else if (eye === 'cry') {
    layer.rect(ox + 8, ey, 3, 2, '#171329'); layer.px(ox + 9, ey, '#dff9ff'); layer.px(ox + 10, ey + 1, '#47b6f5')
    layer.rect(ox + 12, ey, 3, 2, '#171329'); layer.px(ox + 13, ey, '#dff9ff'); layer.px(ox + 14, ey + 1, '#47b6f5')
  } else if (eye === 'fire') {
    layer.rect(ox + 8, ey, 3, 2, '#171329'); layer.px(ox + 9, ey, '#ffe85c')
    layer.rect(ox + 12, ey, 3, 2, '#171329'); layer.px(ox + 13, ey, '#ffe85c')
  } else if (eye === 'angry') {
    layer.rect(ox + 8, ey, 3, 2, '#fffef7'); layer.px(ox + 9, ey + 1, '#171329'); layer.px(ox + 8, ey - 1, '#171329'); layer.px(ox + 9, ey, '#171329')
    layer.rect(ox + 12, ey, 3, 2, '#fffef7'); layer.px(ox + 13, ey + 1, '#171329'); layer.px(ox + 14, ey - 1, '#171329'); layer.px(ox + 13, ey, '#171329')
  } else if (eye === 'wink') {
    layer.px(ox + 8, ey, '#171329'); layer.px(ox + 9, ey + 1, '#171329'); layer.px(ox + 8, ey + 2, '#171329')
    layer.rect(ox + 13, ey, 2, 2, '#171329'); layer.px(ox + 13, ey, '#fffef7')
  } else if (eye === 'dizzy') {
    layer.rect(ox + 8, ey - 1, 3, 3, '#fffef7'); layer.px(ox + 8, ey - 1, '#171329'); layer.px(ox + 10, ey, '#171329'); layer.px(ox + 9, ey + 1, '#171329')
    layer.rect(ox + 12, ey - 1, 3, 3, '#fffef7'); layer.px(ox + 14, ey - 1, '#171329'); layer.px(ox + 12, ey, '#171329'); layer.px(ox + 13, ey + 1, '#171329')
  } else if (eye === 'dead') {
    layer.px(ox + 8, ey, '#171329'); layer.px(ox + 10, ey, '#171329'); layer.px(ox + 9, ey + 1, '#171329'); layer.px(ox + 8, ey + 2, '#171329'); layer.px(ox + 10, ey + 2, '#171329')
    layer.px(ox + 12, ey, '#171329'); layer.px(ox + 14, ey, '#171329'); layer.px(ox + 13, ey + 1, '#171329'); layer.px(ox + 12, ey + 2, '#171329'); layer.px(ox + 14, ey + 2, '#171329')
  } else if (eye === 'blank') {
    layer.rect(ox + 8, ey + 1, 3, 1, '#171329')
    layer.rect(ox + 12, ey + 1, 3, 1, '#171329')
  } else if (eye === 'void') {
    layer.rect(ox + 8, ey, 2, 2, '#ee3647'); layer.px(ox + 8, ey, '#ffe85c')
    layer.rect(ox + 12, ey, 2, 2, '#ee3647'); layer.px(ox + 12, ey, '#ffe85c')
  } else if (eye === 'star') {
    layer.rect(ox + 8, ey, 3, 2, '#ffe85c'); layer.px(ox + 9, ey, '#fffef7')
    layer.rect(ox + 12, ey, 3, 2, '#ffe85c'); layer.px(ox + 13, ey, '#fffef7')
  } else if (eye === 'none') {
    // Covered by accessory
  } else {
    layer.rect(ox + 9, ey, 1, 2, '#171329'); layer.rect(ox + 13, ey, 1, 2, '#171329')
  }

  if (blush) {
    layer.rect(ox + 7, ey + 2, 2, 1, '#ff8aa1')
    layer.rect(ox + 13, ey + 2, 2, 1, '#ff8aa1')
  }

  const by = oy + 7 + squish
  if (beak === 'closed') {
    layer.rect(ox + 15, by, 3, 2, '#ff9624')
    layer.px(ox + 16, by, '#ffe85c')
    layer.px(ox + 17, by + 1, '#cf5b15')
    layer.rect(ox + 14, by + 2, 2, 2, '#ee3647')
  } else {
    layer.rect(ox + 15, by - 1, 3, 1, '#ffe85c')
    layer.rect(ox + 15, by, 4, 1, '#ff9624')
    layer.rect(ox + 15, by + 1, 3, 2, '#a31934')
    layer.px(ox + 16, by + 1, '#ee3647')
    layer.rect(ox + 15, by + 3, 3, 1, '#ff9624')
    layer.rect(ox + 14, by + 3, 2, 2, '#ee3647')
  }

  layer.outline('#171329')
  target.composite(layer)
}

const FEATHERS = [
  ['...xx.', '..xwwx', '.xwwcx', 'xwwcx.', '.xtx..'],
  ['.xx...', 'xwwx..', 'xwwcx.', '.xwwcx', '..xtx.'],
  ['..xxxx.', '.xwwwwx', 'xtccwwx', '.xxxxx.'],
]
export const drawFeather = (target, x, y, variant = 0) => target.stamp(FEATHERS[variant % 3], PAL, Math.round(x), Math.round(y))
export const CHIP = ['.xxx.', 'xabax', 'xbybx', 'xabax', '.xxx.']
const GLOVE_OPEN = [
  '....xxxxxxxx....',
  '....xprrrrrx....',
  '....xrrrrrrx....',
  '....xyyyyyyx....',
  '..xxwwwwwwwwxx..',
  '.xwwwwswwswwwwx.',
  '.xwwwwswwswwwwx.',
  'xwwxwwwsswwwxwwx',
  'xwwxwwxwwxwwxwwx',
  'xswxswxswxswxswx',
  '.xx.xx.xx.xx.xx.',
]
const GLOVE_PINCH = [
  '....xxxxxxxx....',
  '....xprrrrrx....',
  '....xrrrrrrx....',
  '....xyyyyyyx....',
  '..xxwwwwwwwwxx..',
  '.xwwwwswwswwwwx.',
  'xwwwxwwwwwwxwwwx',
  'xwwx.xssssx.xwwx',
  '.xswx.xxxx.xswx.',
  '..xswxx..xxswx..',
  '...xxx....xxx...',
]

export function drawSparkle(target, cx, cy, big = true, color = '#ffe85c') {
  target.px(cx, cy, '#fffef7')
  target.px(cx - 1, cy, color)
  target.px(cx + 1, cy, color)
  target.px(cx, cy - 1, color)
  target.px(cx, cy + 1, color)
  if (big) {
    target.px(cx - 2, cy, '#ff9624')
    target.px(cx + 2, cy, '#ff9624')
    target.px(cx, cy - 2, '#ff9624')
    target.px(cx, cy + 2, '#ff9624')
  }
}

// 「抓鸡」 (16 frames, 512x32): White dealer glove reaching down, pinching & lifting the kicking bandit chicken!
const catchFrames = Array.from({ length: 16 }, (_, f) => {
  const c = new PixelCanvas()
  if (f <= 2) {
    drawStardewChicken(c, 7, 14, {
      mask: true,
      eye: f === 2 ? 'shock' : 'sly',
      beak: f === 2 ? 'open' : 'closed',
      feet: f % 2 ? 'walkA' : 'walkB',
    })
    c.stamp(GLOVE_OPEN, PAL, 10, -7 + f * 4)
  } else if (f === 3) {
    drawStardewChicken(c, 7, 14, {
      mask: true,
      eye: 'shock',
      beak: 'open',
      feet: 'splay',
      wing: 'up',
      squish: 1,
    })
    c.stamp(GLOVE_PINCH, PAL, 10, 5)
    drawSparkle(c, 7, 13, true)
    drawSparkle(c, 26, 12, false)
  } else {
    const t = f - 4
    const lift = Math.min(4, t * 2)
    const sway = Math.round(Math.sin(t * 1.15) * 1.8)
    drawStardewChicken(c, 7 + sway, 14 - lift, {
      mask: true,
      eye: 'shock',
      beak: t % 2 === 0 ? 'open' : 'closed',
      feet: t % 2 === 0 ? 'dangleA' : 'dangleB',
      wing: t % 2 === 0 ? 'up' : 'down',
    })
    c.stamp(GLOVE_PINCH, PAL, 10 + Math.round(sway * 0.5), 5 - lift)
    if (t >= 1) drawFeather(c, 1 + Math.round(Math.sin(t) * 1.5), 16 + ((t * 2) % 13), t % 2)
    if (t >= 3) drawFeather(c, 25 - Math.round(Math.cos(t) * 1.5), 14 + (((t - 2) * 2) % 14), (t + 1) % 2)
    if (t % 4 < 2) c.stamp(['.x.', 'xbx', 'xib', '.x.'], PAL, 3, 16 - lift)
  }
  return c
})

// 「抓现行」 (16 frames, 512x32): Midnight spotlight snapping down with flashing red/blue beacons onto the bandit chicken!
const spotlightFrames = Array.from({ length: 16 }, (_, f) => {
  const c = new PixelCanvas()
  for (let y = 1; y < 31; y++) {
    for (let x = 1; x < 31; x++) {
      if ((x <= 2 || x >= 29) && (y <= 2 || y >= 29)) continue
      c.px(x, y, '#171d36')
    }
  }
  if (f <= 2) {
    const sx = 5 + f
    const sil = new PixelCanvas()
    drawStardewChicken(sil, sx, 12, { mask: true, eye: 'sly', feet: f % 2 ? 'walkA' : 'walkB' })
    for (let i = 0; i < W * H; i++) {
      if (sil.buf[i * 4 + 3] > 0) {
        c.buf[i * 4] = 35
        c.buf[i * 4 + 1] = 43
        c.buf[i * 4 + 2] = 74
        c.buf[i * 4 + 3] = 255
      }
    }
    c.rect(sx + 9, 17, 2, 2, '#ffe85c')
    c.rect(sx + 13, 17, 2, 2, '#ffe85c')
    c.stamp(CHIP, PAL, sx + 16, 19)
  } else {
    const t = f - 3
    for (let y = 1; y < 31; y++) {
      const halfW = 3 + y * 0.42
      for (let x = 1; x < 31; x++) {
        if ((x <= 2 || x >= 29) && (y <= 2 || y >= 29)) continue
        if (Math.abs(x - 15.5) <= halfW) {
          c.px(x, y, y < 8 ? '#fff6b8' : '#ffe478', t === 0 ? 180 : 125)
        }
      }
    }
    c.ellipse(15.5, 28, 11, 2.2, '#fff5b8', 170)
    const redSide = Math.floor(t / 2) % 2 === 0
    c.circle(4, 4, 3.2, redSide ? '#ee3647' : '#2a2245', redSide ? 200 : 100)
    c.circle(27, 4, 3.2, !redSide ? '#47b6f5' : '#2a2245', !redSide ? 200 : 100)
    if (redSide) c.px(4, 4, '#fffef7')
    else c.px(27, 4, '#fffef7')

    drawStardewChicken(c, 6 + (t >= 2 && t % 2 === 0 ? 1 : 0), 12 + (t === 0 ? -3 : t === 1 ? -1 : 0), {
      mask: true,
      eye: t < 2 ? 'shock' : t % 4 < 2 ? 'left' : 'right',
      beak: t <= 2 ? 'open' : 'closed',
      feet: t === 0 ? 'dangleA' : 'stand',
      wing: t <= 1 ? 'up' : 'tucked',
    })
    c.stamp(CHIP, PAL, Math.min(25, 21 + Math.floor(t / 2)), t === 0 ? 18 : t === 1 ? 24 : t === 2 ? 22 : 25)
    c.stamp(['.x.', 'xbx', 'xib', '.x.'], PAL, 3, 10 + ((t * 2) % 8))
    if (t <= 1) c.stamp(['xxx', 'xpx', 'xrx', 'xrx', '.x.', 'xxx', 'xrx', '.x.'], PAL, 26, 10)
  }
  c.outline('#171329')
  return c
})

// 「梭哈」 (16 frames, 512x32): Hyped headband chicken leaping behind a chip stack amid flickering pixel flames!
const allinFrames = Array.from({ length: 16 }, (_, f) => {
  const c = new PixelCanvas()
  // Flickering Balatro flames dancing behind the chicken
  const flames = new PixelCanvas()
  const peaks = [
    [4, 13 + Math.round(Math.sin(f * 0.9) * 2.5), 4],
    [10, 9 + Math.round(Math.cos(f * 0.8 + 1) * 2.5), 5],
    [18, 8 + Math.round(Math.sin(f * 0.85 + 2) * 2.5), 5],
    [26, 12 + Math.round(Math.cos(f * 0.95) * 2.5), 4],
  ]
  for (const [cx, topY, halfW] of peaks) {
    for (let y = topY; y <= 29; y++) {
      const t = (y - topY) / Math.max(1, 29 - topY)
      const w = Math.max(1, Math.round(halfW * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.65)))
      const sway = Math.round(Math.sin(f * 0.7 + y * 0.28 + cx) * (1 - t) * 1.3)
      for (let x = cx - w + sway; x <= cx + w + sway; x++) {
        const dist = Math.abs(x - (cx + sway)) / Math.max(1, w)
        const col = t > 0.62 && dist < 0.48 ? '#ffe85c' : t > 0.3 && dist < 0.72 ? '#ff9624' : '#ee3647'
        flames.px(x, y, col)
      }
    }
  }
  flames.outline('#171329')
  c.composite(flames)

  const hop = [0, -1, -2, -2, -1, 0, -1, -2, -2, -1, 0, 1, 0, -1, -2, -1][f]
  const cy = 13 + hop
  drawStardewChicken(c, 4, cy, {
    eye: 'shock',
    beak: f % 4 < 3 ? 'open' : 'closed',
    feet: hop <= -2 ? 'splay' : hop < 0 ? 'dangleA' : 'stand',
    wing: f % 2 === 0 ? 'up' : 'tucked',
    squish: hop > 0 ? 1 : 0,
  })

  // Crisp fiery red warrior headband sitting cleanly ABOVE the hyped eyes (no dark outline blocking eyes)
  const band = new PixelCanvas()
  const by = cy + 2 + (hop > 0 ? 1 : 0)
  band.rect(11, by, 9, 2, '#ee3647')
  band.rect(12, by, 7, 1, '#ff8090')
  band.px(15, by, '#ffe85c')
  const wave1 = Math.round(Math.sin(f * 0.9) * 1.1)
  const wave2 = Math.round(Math.cos(f * 0.9) * 1.1)
  band.rect(8, by + wave1, 3, 1, '#ee3647')
  band.rect(5, by - 1 + wave2, 3, 1, '#ff8090')
  band.rect(7, by + 2 + wave2, 3, 1, '#ee3647')
  band.outline('#171329')
  c.composite(band)
  // Re-stamp blazing golden-white determined eyes cleanly below the headband
  const ey = cy + 5 + (hop > 0 ? 1 : 0)
  c.rect(12, ey, 3, 2, '#fffef7'); c.px(13, ey + 1, '#171329'); c.px(13, ey, '#ff9624')
  c.rect(16, ey, 3, 2, '#fffef7'); c.px(17, ey + 1, '#171329'); c.px(17, ey, '#ff9624')

  // Towering Balatro poker chip stack in front-right
  const stack = new PixelCanvas()
  const stackColors = [
    ['#ee3647', '#ff8090', '#ffe85c'],
    ['#47b6f5', '#dff9ff', '#ffe85c'],
    ['#ffe85c', '#fffef7', '#ff9624'],
    ['#ee3647', '#ff8090', '#fffef7'],
  ]
  const chipBounce = f % 4 === 2 ? -1 : 0
  stackColors.forEach(([main, hi, stripe], idx) => {
    const sy = 27 - idx * 3 + (idx === 3 ? chipBounce : 0)
    stack.rect(22, sy, 8, 2, main)
    stack.rect(23, sy, 6, 1, hi)
    stack.px(25, sy, stripe)
    stack.px(26, sy + 1, stripe)
  })
  stack.outline('#171329')
  c.composite(stack)

  // Rising golden embers
  drawSparkle(c, 3 + (f % 3), 7 - Math.floor((f % 8) * 0.7), f % 4 === 0)
  drawSparkle(c, 28 - (f % 2), 6 - Math.floor(((f + 4) % 8) * 0.6), f % 4 === 2)
  return c
})

// 「赢麻了」 (16 frames, 512x32): Smug shades & gold crown chicken vibing under raining spinning gold coins!
const COIN_FULL = [
  '.xxx.',
  'xyyyx',
  'xywyx',
  'xyoyx',
  '.xxx.',
]
const COIN_SPIN = [
  '.xx.',
  'xywx',
  'xyox',
  'xyox',
  '.xx.',
]
const richFrames = Array.from({ length: 16 }, (_, f) => {
  const c = new PixelCanvas()
  const beat = f % 4 === 0 ? 1 : 0
  const cy = 14 + beat

  // Falling spinning gold coins behind/around the chicken
  const coins = [
    { x: 1, phase: 0 },
    { x: 25, phase: 5 },
    { x: 5, phase: 10 },
    { x: 21, phase: 13 },
  ]
  for (const coin of coins) {
    const t = (f + coin.phase) % 16
    const y = -3 + t * 2
    if (y < 28) {
      c.stamp(t % 3 === 1 ? COIN_SPIN : COIN_FULL, PAL, coin.x, y)
    }
  }

  // Smug bopping chicken
  drawStardewChicken(c, 6, cy, {
    eye: 'none',
    beak: 'closed',
    feet: 'stand',
    wing: f % 8 < 4 ? 'tucked' : 'up',
    squish: beat,
  })

  // Cool black pixel sunglasses with sweeping white lens glint
  const shades = new PixelCanvas()
  shades.rect(13, cy + 4 + beat, 10, 4, '#171329')
  shades.rect(14, cy + 5 + beat, 3, 2, '#2b2745')
  shades.rect(19, cy + 5 + beat, 3, 2, '#2b2745')
  const glint = f % 8
  if (glint >= 1 && glint <= 4) {
    const gx = 13 + glint
    shades.px(gx, cy + 5 + beat, '#fffef7')
    shades.px(gx - 1, cy + 6 + beat, '#dff9ff')
    shades.px(gx + 5, cy + 5 + beat, '#fffef7')
    shades.px(gx + 4, cy + 6 + beat, '#dff9ff')
  }
  c.composite(shades)

  // Mini golden crown with ruby gem seated snugly on top of comb
  const crown = new PixelCanvas()
  const ky = cy - 3 + beat
  crown.px(14, ky, '#ffe85c')
  crown.px(17, ky - 1, '#fffef7')
  crown.px(17, ky, '#ffe85c')
  crown.px(20, ky, '#ffe85c')
  crown.rect(14, ky + 1, 7, 2, '#ffe85c')
  crown.rect(14, ky + 3, 7, 1, '#ff9624')
  crown.px(17, ky + 2, '#ee3647')
  crown.outline('#171329')
  c.composite(crown)

  if (f % 4 < 2) drawSparkle(c, 11, 5, false)
  else drawSparkle(c, 25, 9, false)
  return c
})

// 「破防了」 (16 frames, 512x32): Heartbroken trembling chicken pouring twin cyan waterfall tears into a splashing puddle!
const cryFrames = Array.from({ length: 16 }, (_, f) => {
  const c = new PixelCanvas()
  const shiver = f % 2 === 0 ? 0 : 1
  const cy = 11

  // Shimmering tear puddle at bottom
  const puddle = new PixelCanvas()
  const pulse = Math.sin(f * 0.8) * 0.8
  puddle.ellipse(16, 27.5, 13.5 + pulse, 3.2, '#1e69b8')
  puddle.ellipse(16, 27, 12.2 + pulse, 2.3, '#47b6f5')
  puddle.rect(7 + (f % 3), 26, 4, 1, '#dff9ff')
  puddle.rect(20 - (f % 3), 27, 4, 1, '#dff9ff')
  puddle.outline('#171329')
  c.composite(puddle)

  // Trembling sobbing chicken
  drawStardewChicken(c, 6 + shiver, cy, {
    eye: 'cry',
    beak: f % 4 < 3 ? 'open' : 'closed',
    feet: 'tucked',
    wing: 'down',
    squish: 1,
  })

  // Twin anime waterfall tear streams pouring straight from both eyes to the puddle!
  const streamCols = [14 + shiver, 18 + shiver]
  for (const sx of streamCols) {
    for (let y = cy + 8; y <= 27; y++) {
      const foam = (y - f) % 3 === 0
      c.px(sx, y, foam ? '#fffef7' : '#47b6f5')
      c.px(sx + 1, y, foam ? '#dff9ff' : '#2689dc')
    }
    // Soft blue pool flare at the foot of each waterfall
    c.px(sx - 1, 27, '#dff9ff')
    c.px(sx + 2, 27, '#dff9ff')
    const spH = [1, 2, 3, 2][f % 4]
    c.px(sx - 2, 26 - spH, '#dff9ff')
    c.px(sx + 3, 26 - ((spH + 1) % 4), '#dff9ff')
  }

  // Side splash droplets jumping left & right
  const dropY = 23 - Math.abs(Math.round(Math.sin(f * 0.8) * 3))
  c.stamp(['.x.', 'xix', '.x.'], PAL, 3, dropY)
  c.stamp(['.x.', 'xix', '.x.'], PAL, 26, 23 - Math.abs(Math.round(Math.cos(f * 0.8) * 3)))
  // Little gloomy blue mood lines above comb
  if (f % 4 < 3) {
    c.rect(10, 4 + (f % 2), 1, 3, '#1e69b8')
    c.rect(12, 3 + ((f + 1) % 2), 1, 4, '#47b6f5')
  }
  return c
})

// 「汗流浃背」 (16 frames, 512x32): Nervous side-eye chicken shivering under a giant sliding anime sweatdrop!
const BIG_SWEAT = [
  '...x...',
  '..xix..',
  '.xibbx.',
  'xiibbbx',
  'xibbbbx',
  'xbbbabx',
  '.xbaax.',
  '..xxx..',
]
const sweatFrames = Array.from({ length: 16 }, (_, f) => {
  const c = new PixelCanvas()
  const tense = f >= 9 && f <= 13
  const shiver = f % 2 === 1 && (tense || f === 3 || f === 7) ? 1 : 0
  const eyeMode = f < 4 ? 'left' : f < 8 ? 'right' : f < 10 ? 'left' : f < 14 ? 'shock' : 'right'

  drawStardewChicken(c, 8 + shiver, 12, {
    eye: eyeMode,
    beak: tense ? 'open' : 'closed',
    feet: f % 6 === 5 ? 'walkA' : 'stand',
    wing: tense ? 'up' : 'tucked',
    blush: true,
  })

  // Comic dread blue shadow lines on top-left of forehead
  c.rect(15 + shiver, 15, 1, 2, '#47b6f5')
  c.rect(17 + shiver, 15, 1, 2, '#1e69b8')

  // Giant glossy anime sweatdrop forming high left of temple, sliding cleanly alongside the head, then splashing!
  if (f <= 11) {
    const sy = Math.round(2 + f * 0.72)
    c.stamp(BIG_SWEAT, PAL, 2, sy)
  } else {
    const k = f - 12
    c.stamp(['.x.', 'xix', '.x.'], PAL, Math.max(0, 2 - k), 13 + k * 2)
    c.stamp(['.x.', 'xbx', '.x.'], PAL, 6 + k, 12 + k)
  }

  // Secondary frantic mini sweat drops popping off the right side
  const f2 = (f + 7) % 16
  if (f2 < 10) {
    c.stamp(['.x.', 'xib', 'xbx', '.x.'], PAL, 26 + Math.floor(f2 / 5), 6 + f2)
  }
  // Tiny comic nervous tick near upper right
  if (f % 4 < 2) {
    c.px(25, 4, '#ee3647'); c.px(26, 3, '#ff8090'); c.px(27, 4, '#ee3647')
    c.px(26, 5, '#ee3647')
  }
  return c
})

// 「666」 (16 frames, 512x32): Pure serotonin rosy-cheeked happy chicken clapping wings with bouncing hearts & stars!
export const HEART_PAL = { ...PAL, h: '#ff5c8a', l: '#ffc2d4' }
export const MINI_HEART = [
  '.x.x.',
  'xlhhx',
  'xhhhx',
  '.xhx.',
  '..x..',
]
const ggFrames = Array.from({ length: 16 }, (_, f) => {
  const c = new PixelCanvas()
  const hop = [0, -1, -2, -1][f % 4]
  const cy = 13 + hop
  drawStardewChicken(c, 6, cy, {
    eye: 'happy',
    beak: f % 4 === 2 ? 'open' : 'closed',
    feet: hop <= -2 ? 'splay' : 'stand',
    wing: f % 2 === 0 ? 'clap' : 'up',
    blush: true,
  })

  // Bouncing pink hearts floating gently upward on left & right
  const h1y = 14 - Math.floor(((f) % 16) * 0.75)
  const h1x = 1 + Math.round(Math.sin(f * 0.5) * 1)
  c.stamp(MINI_HEART, HEART_PAL, h1x, h1y)

  const h2t = (f + 8) % 16
  const h2y = 15 - Math.floor(h2t * 0.8)
  const h2x = 25 + Math.round(Math.cos(h2t * 0.5) * 1)
  c.stamp(MINI_HEART, HEART_PAL, h2x, h2y)

  // Sparkling gold stars blooming overhead
  drawSparkle(c, 15, 4 + (f % 4 < 2 ? 0 : 1), f % 4 < 2)
  if (f % 4 >= 2) drawSparkle(c, 22, 6, false, '#ff8090')
  else drawSparkle(c, 9, 6, false, '#ffe85c')
  return c
})

// 「等睡着」 (16 frames, 512x32): Cozy snoozing loaf chicken with rhythmic snot bubble & drifting pixel Zz!
const Z_PAL = { x: '#171329', z: '#a68cff', l: '#e2d6ff' }
const BIG_Z = [
  'xxxxx',
  'xllzx',
  'xxzxx',
  '.xzx.',
  'xzzzx',
  'xxxxx',
]
const SMALL_Z = [
  'xxxxx',
  'xllzx',
  '.xzx.',
  'xzzzx',
  'xxxxx',
]
const sleepFrames = Array.from({ length: 16 }, (_, f) => {
  const c = new PixelCanvas()
  const exhale = f >= 8 ? 1 : 0
  const cy = 14

  // Soft cozy ground shadow under sleeping loaf chicken
  c.ellipse(14, 29, 8.5, 1.5, '#171329', 70)

  drawStardewChicken(c, 5, cy, {
    eye: 'sleep',
    beak: 'closed',
    feet: 'tucked',
    wing: 'tucked',
    squish: exhale,
    blush: true,
  })

  // Rhythmic translucent pearl-cyan snot bubble inflating at beak -> wobbling -> POP!
  const bx = 23
  const by = 21 + exhale
  if (f <= 11) {
    const r = f < 3 ? 1.6 : f < 6 ? 2.4 : f < 9 ? 3.2 : 3.8 + (f % 2 === 0 ? 0.2 : -0.1)
    const bub = new PixelCanvas()
    bub.circle(bx + Math.min(2, Math.floor(r * 0.5)), by, r, '#7cd9ff')
    bub.circle(bx + Math.min(2, Math.floor(r * 0.5)) - 0.3, by - 0.3, Math.max(0.8, r - 0.9), '#dff9ff')
    bub.px(bx + Math.min(2, Math.floor(r * 0.5)) - 1, by - Math.max(1, Math.floor(r * 0.4)), '#fffef7')
    bub.outline('#171329')
    c.composite(bub)
  } else if (f <= 13) {
    // Comic POP burst!
    const d = f === 12 ? 2 : 3
    for (const [dx, dy] of [[-d, -d], [d, -d], [-d, d], [d, d], [0, -d - 1], [d + 1, 0]]) {
      c.px(bx + 2 + dx, by + dy, f === 12 ? '#dff9ff' : '#a68cff')
      c.px(bx + 2 + dx + (dx >= 0 ? 1 : -1), by + dy, '#171329')
    }
  }

  // Drifting lavender pixel Z and z rising gently from top-right of head
  const z1y = 10 - Math.floor(f * 0.55)
  const z1x = 18 + Math.round(Math.sin(f * 0.45) * 1.5)
  c.stamp(BIG_Z, Z_PAL, z1x, z1y)

  const z2t = (f + 8) % 16
  const z2y = 11 - Math.floor(z2t * 0.55)
  const z2x = 12 + Math.round(Math.cos(z2t * 0.45) * 1.2)
  c.stamp(SMALL_Z, Z_PAL, z2x, z2y)
  return c
})

export async function writeStrip(name, frames) {
  const width = W * frames.length
  const pixels = Buffer.alloc(width * H * 4)
  for (let i = 0; i < frames.length; i++) {
    const src = frames[i].buf
    for (let y = 0; y < H; y++) {
      src.copy(pixels, (y * width + i * W) * 4, y * W * 4, (y + 1) * W * 4)
    }
  }
  await sharp(pixels, { raw: { width, height: H, channels: 4 } })
    .png({ palette: true, compressionLevel: 9 })
    .toFile('apps/client/public/art/emote-' + name + '.png')
}

await writeStrip('catch', catchFrames)
await writeStrip('spotlight', spotlightFrames)
await writeStrip('allin', allinFrames)
await writeStrip('rich', richFrames)
await writeStrip('cry', cryFrames)
await writeStrip('sweat', sweatFrames)
await writeStrip('gg', ggFrames)
await writeStrip('sleep', sleepFrames)

const { buildExtraEmotes } = await import('./emote-sprites-pack.mjs')
await buildExtraEmotes({
  PixelCanvas,
  PAL,
  HEART_PAL,
  MINI_HEART,
  CHIP,
  drawStardewChicken,
  drawFeather,
  drawSparkle,
  writeStrip,
})

const { buildCapyEmotes } = await import('./emote-sprites-capy.mjs')
await buildCapyEmotes({
  PixelCanvas,
  HEART_PAL,
  MINI_HEART,
  drawSparkle,
  writeStrip,
})
