import sharp from 'sharp'
import { mkdirSync } from 'node:fs'
import { copyFile } from 'node:fs/promises'
import { costumes, drawJoker } from './reference.mjs'
import { JOKERS } from '@deveek/protocol'
import { pathToFileURL } from 'node:url'
const ink = '#2b4149',
  cherry = '#ec393c'
function art() {
  const els = []
  const path = (d, c, s = 'none', w = 1, attr = '') =>
    els.push(
      '<path d="' + d + '" fill="' + c + '" stroke="' + s + '" stroke-width="' + w + '" ' + attr + '/>',
    )
  const box = (x, y, w, h, c) =>
    els.push('<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + c + '"/>')
  const px = (x, y, c) => box(x, y, 1, 1, c)
  const open = (attr) => els.push('<g ' + attr + '>')
  const close = () => els.push('</g>')
  const raster = async () =>
    sharp(
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="71" height="95" shape-rendering="crispEdges">' +
          els.join('') +
          '</svg>',
      ),
    )
      .ensureAlpha()
      .raw()
      .toBuffer()
  return { path, box, px, open, close, raster }
}
// The indexes on the right are rotated with the card.
const alphabet = {
  J: ['...####', '....##.', '....##.', '....##.', '....##.', '##..##.', '##..##.', '.####..'],
  O: ['..###..', '.##.##.', '##...##', '##...##', '##...##', '##...##', '.##.##.', '..###..'],
  K: ['###.###', '.##.##.', '.####..', '.###...', '.####..', '.##.##.', '.##.##.', '###.###'],
  E: ['#######', '.##..##', '.##...#', '.####..', '.##.#..', '.##...#', '.##..##', '#######'],
  R: ['######.', '.##..##', '.##..##', '.#####.', '.####..', '.##.##.', '.##..##', '###.###'],
  0: ['.###.', '##.##', '##.##', '##.##', '##.##', '##.##', '.###.'],
  1: ['..##.', '.###.', '..##.', '..##.', '..##.', '..##.', '.####'],
  2: ['####.', '...##', '...##', '.###.', '##...', '##...', '#####'],
  3: ['####.', '...##', '...##', '.###.', '...##', '...##', '####.'],
  4: ['...##', '..###', '.####', '##.##', '#####', '...##', '...##'],
  5: ['#####', '##...', '##...', '####.', '...##', '...##', '####.'],
  6: ['.####', '##...', '##...', '####.', '##.##', '##.##', '.###.'],
  7: ['#####', '...##', '...##', '..##.', '..##.', '.##..', '.##..'],
  8: ['.###.', '##.##', '##.##', '.###.', '##.##', '##.##', '.###.'],
  9: ['.###.', '##.##', '##.##', '.####', '...##', '...##', '####.'],
}
function glyph(letter, left, top, color, put) {
  alphabet[letter].forEach((line, y) => {
    for (let x = 0; x < line.length; x++) if (line[x] === '#') put(x + left, y + top, color)
  })
}
function drawIndexes(a, spec) {
  for (const reverse of [false, true]) {
    const color =
      spec.style === 'negative'
        ? '#d3dfef'
        : spec.style === 'night'
          ? '#e6ddff'
          : spec.style === 'duo' && reverse
            ? '#fefefa'
            : spec.style === 'foil'
              ? '#59456c'
              : ink
    a.open(reverse ? 'transform="translate(71 95) rotate(180)"' : '')
    Array.from('JOKER').forEach((letter, i) => glyph(letter, 5, 7 + i * 9, color, a.px))
    a.close()
  }
}
function drawExtra(a, spec) {
  const { path, box, open, close } = a
  const mark = spec.extra
  if (!mark || mark === 'cards') return
  const pips = {
    heart: 'M0 4 L-5 -1 V-3 L-4 -4 H-2 L0 -2 L2 -4 H4 L5 -3 V-1 Z',
    diamond: 'M0 -5 L4 0 L0 5 L-4 0 Z',
    club: 'M0 -5 Q4 -5 2 -1 Q6 -2 5 2 Q4 4 1 2 L2 5 H-2 L-1 2 Q-4 4 -5 2 Q-6 -2 -2 -1 Q-4 -5 0 -5 Z',
    spade: 'M0 -5 L4 -1 Q7 4 1 2 L2 5 H-2 L-1 2 Q-7 4 -4 -1 Z',
  }
  if (mark === 'fan') {
    const cards = [
      [20, 79, -63],
      [30, 73, -22],
      [41, 73, 22],
      [51, 79, 63],
    ]
    cards.forEach(([x, y, angle], i) => {
      open('transform="translate(' + x + ' ' + y + ') rotate(' + angle + ')"')
      path('M-4 -6 H4 L5 -5 V6 L4 7 H-4 L-5 6 V-5 Z', '#ffeffc', '#ae8ac8')
      const color = ['#9266ae', '#dc7396', '#5982c0', '#c96b97'][i]
      for (let j = 0; j < 3; j++) box(-1, -4 + j * 3, 2, 2, color)
      close()
    })
  } else {
    const color = mark === 'diamond' || mark === 'heart' ? cherry : mark === 'club' ? '#11745d' : ink
    path(pips[mark], color, 'none', 0, 'transform="translate(35.5 78) scale(.9)"')
  }
}
function raw(width, height) {
  return { raw: { width, height, channels: 4 } }
}
function rgb(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
}
function mix(a, b, t) {
  return a.map((v, i) => Math.round(v * (1 - t) + b[i] * t))
}
const paper = rgb('#fffefa'),
  charcoal = rgb('#293f43')
function background(spec, x, y) {
  if (spec.style === 'duo') return x < 35 ? paper : charcoal
  if (spec.style === 'foil') {
    const u = (x + y * 0.64) / 11,
      v = (x - y * 0.64) / 11
    const h = Math.cos((u + v) * 2 + y * 0.17)
    const p = mix([254, 226, 244], [216, 233, 255], 0.5 + 0.5 * h)
    const nearLine = (t) => Math.abs(t - Math.round(t)) < 0.075
    if (nearLine(u) || nearLine(v)) return mix(p, paper, 0.55)
    return mix(p, [196, 164, 231], ((Math.floor(u) + Math.floor(v)) & 1) * 0.16)
  }
  if (spec.style === 'night' || spec.style === 'negative') {
    const night = spec.style === 'night'
    const z = 0.5 + Math.cos(x * 0.13 + y * 0.038) * 0.27 + Math.sin(x * 0.076 - y * 0.034) * 0.2
    return night ? mix([30, 29, 59], [57, 49, 92], z) : mix([35, 47, 60], [62, 69, 99], z)
  }
  return paper
}
const W = 71,
  H = 95
function inset(y) {
  return [3, 1, 1][Math.min(y, H - 1 - y)] ?? 0
}
async function card(spec) {
  const frame = art()
  drawIndexes(frame, spec)
  drawExtra(frame, spec)
  if (spec.style === 'night') {
    for (const [x, y] of [
      [16, 13],
      [53, 10],
      [62, 32],
      [8, 66],
      [26, 76],
      [47, 80],
      [52, 71],
      [58, 24],
      [15, 78],
      [37, 85],
      [9, 84],
      [61, 16],
      [51, 42],
      [19, 44],
    ]) {
      frame.px(x, y, '#fff0ab')
      if ((x + y) % 3 === 0) {
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ])
          frame.px(x + dx, y + dy, '#ae91cb')
      }
    }
  }
  const figure = drawJoker(spec, W, H)
  const type = await frame.raster()
  const buffer = Buffer.alloc(W * H * 4)
  for (let y = 0; y < H; y++) {
    const margin = inset(y)
    for (let x = margin; x < W - margin; x++) {
      const i = (y * W + x) * 4
      let color = background(spec, x, y)
      const light = x === margin || y === 0 || x < inset(y - 1)
      const dark = x === W - 1 - margin || y === H - 1 || x >= W - inset(y + 1)
      if (light || dark) {
        color =
          spec.style === 'duo'
            ? paper
            : spec.style === 'negative'
              ? [97, 111, 135]
              : spec.style === 'night'
                ? [153, 137, 191]
                : dark
                  ? [195, 206, 203]
                  : [236, 240, 235]
      }
      if (
        spec.style === 'duo' &&
        x > 0 &&
        x < W - 1 &&
        y > 0 &&
        y < H - 1 &&
        (x === W - 2 || y === 1 || y === H - 2)
      )
        color = paper
      const pixel = Array.from(figure.subarray(i, i + 3))
      if (figure[i + 3]) {
        let shaded = pixel
        if (spec.style === 'foil') {
          const shine = Math.pow(Math.cos((y - x * 0.52) * 0.15), 8)
          shaded = mix(pixel, [250, 189, 243], 0.08 + 0.34 * shine)
        }
        color = mix(color, shaded, figure[i + 3] / 255)
      } else if (spec.style === 'negative' || spec.style === 'night') {
        if ([4, -4, W * 4, -W * 4].some((offset) => figure[i + offset + 3] > 127))
          color = spec.style === 'night' ? [130, 120, 185] : [218, 229, 205]
      }
      if (type[i + 3]) color = mix(color, type.subarray(i, i + 3), type[i + 3] / 255)
      buffer.set(color, i)
      buffer[i + 3] = 255
    }
  }
  return buffer
}
function felt(x, y, width, height) {
  const u = x / width - 0.5,
    v = y / height - 0.5
  const warp = Math.sin(17 * u + 3 * Math.sin(6 * v)) + Math.cos(15 * v + Math.cos(u * 8))
  const t =
    0.62 -
    1.08 * (u * u + v * v) +
    0.06 * Math.cos(3 * warp) +
    0.05 * warp +
    0.018 * Math.sin(x * 19.8 + y * 5.1)
  return mix([20, 65, 59], [51, 136, 101], t)
}
function board(cards) {
  const width = 363,
    height = Math.ceil(cards.length / 4) * 121 + 11
  const buf = Buffer.alloc(width * height * 4)
  function put(x, y, color) {
    const i = 4 * (y * width + x)
    buf.set(color, i)
    buf[i + 3] = 255
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) put(x, y, felt(x, y, width, height))
  cards.forEach((pixels, i) => {
    const X = 17 + (i % 4) * 86,
      Y = 13 + Math.floor(i / 4) * 121
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const k = (y * W + x) * 4
        if (!pixels[k + 3]) continue
        put(X + x + 1, Y + y + 5, [18, 52, 46])
        put(X + x, Y + y + 2, [30, 61, 54])
        put(X + x, Y + y, pixels.subarray(k, k + 3))
      }
    }
    const number = String(i + 1).padStart(2, '0')
    for (const dy of [1, 0]) {
      const color = dy ? [12, 45, 40] : [253, 244, 216]
      Array.from(number).forEach((letter, j) => glyph(letter, X + 30 + 6 * j, Y + 103 + dy, color, put))
    }
  })
  return sharp(buf, raw(width, height))
}
const ids = JOKERS.map(({ id }) => id)
const portraits = {
  lulu: new URL('./lulu.png', import.meta.url),
  lion: new URL('./lion.png', import.meta.url),
  captain: new URL('./captain.png', import.meta.url),
  sakura: new URL('./sakura.png', import.meta.url),
  arcade: new URL('./arcade.png', import.meta.url),
  glacier: new URL('./glacier.png', import.meta.url),
  blaze: new URL('./blaze.png', import.meta.url),
  clock: new URL('./clock.png', import.meta.url),
  pond: new URL('./pond.png', import.meta.url),
  mime: new URL('./mime.png', import.meta.url),
  honey: new URL('./honey.png', import.meta.url),
  orbit: new URL('./orbit.png', import.meta.url),
  sundae: new URL('./sundae.png', import.meta.url),
}
export async function renderDeck(out) {
  mkdirSync(out, { recursive: true })
  if (
    new Set(ids).size !== ids.length ||
    ids.length !== Object.keys(costumes).length + Object.keys(portraits).length ||
    ids.some((id) => !Object.hasOwn(costumes, id) && !Object.hasOwn(portraits, id))
  )
    throw Error('Each Joker needs one costume or portrait')
  const cards = await Promise.all(
    ids.map(async (id) => {
      const file = out + '/' + id + '.png'
      if (Object.hasOwn(portraits, id)) {
        // Keep the full portrait in the game. Only the contact sheet uses a 71 × 95 tile.
        await copyFile(portraits[id], file)
        return sharp(file).resize(W, H, { kernel: 'nearest' }).ensureAlpha().raw().toBuffer()
      }
      const pixels = await card(costumes[id])
      await sharp(pixels, raw(W, H)).png().toFile(file)
      return pixels
    }),
  )
  return Object.fromEntries(ids.map((id, i) => [id, cards[i]]))
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cards = Object.values(await renderDeck('apps/client/public/art'))
  mkdirSync('release', { recursive: true })
  await board(cards)
    .resize({ width: 363 * 3, kernel: 'nearest' })
    .png()
    .toFile('release/jokers.png')
  await board(cards).resize({ width: 545, kernel: 'lanczos3' }).png().toFile('release/jokers-small.png')
}
