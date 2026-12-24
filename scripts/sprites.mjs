import sharp from 'sharp'
import './item-sprites.mjs'
import { renderDeck } from '../design/jokers/paint.mjs'
import { mkdirSync } from 'node:fs'
const dir = 'apps/client/public/art'
mkdirSync(dir, { recursive: true })
const ink = '#170f27'
function canvas(w, h) {
  const data = Buffer.alloc(w * h * 4)
  const colors = new Map()
  function pixel(x, y, c) {
    if (x < 0 || x >= w || y < 0 || y >= h) return
    if (!colors.has(c)) colors.set(c, parseInt(c.slice(1) + 'ff', 16))
    data.writeUInt32BE(colors.get(c), 4 * (Math.floor(y) * w + Math.floor(x)))
  }
  function outline(r, c) {
    const old = Buffer.from(data)
    for (let i = 0; i < w; i++)
      for (let j = 0; j < h; j++) {
        if (old[(j * w + i) * 4 + 3]) continue
        loop: for (let x = -r; x <= r; x++)
          for (let y = -r; y <= r; y++)
            if (x * x + y * y <= r * r + 1 && i + x >= 0 && i + x < w && old[((j + y) * w + i + x) * 4 + 3]) {
              pixel(i, j, c)
              break loop
            }
      }
  }
  const draw = (src, x, y) => {
    for (let j = 0; j < src.h; j++)
      for (let i = 0; i < src.w; i++) {
        const n = src.data.readUInt32BE((j * src.w + i) * 4)
        if (n && x + i >= 0 && x + i < w && j + y >= 0 && j + y < h)
          data.writeUInt32BE(n, ((y + j) * w + x + i) * 4)
      }
  }
  const save = (file, scale, bg) => {
    let img = sharp(data, { raw: { width: w, height: h, channels: 4 } })
    if (bg) img = img.flatten({ background: bg })
    return img
      .resize(w * scale, h * scale, { kernel: 'nearest' })
      .png()
      .toFile(file)
  }
  return { pixel, outline, draw, save }
}
{
  const { classic } = await renderDeck(dir)
  const img = { w: 71, h: 95, data: classic }
  const app = canvas(125, 125)
  app.draw(img, 27, 15)
  await app.save(dir + '/icon.png', 4)
  await app.save('release/launcher.png', 10, '#084750')
  for (const [name, size] of [
    ['touch', 180],
    ['web-192', 192],
    ['web-512', 512],
  ]) {
    await sharp('release/launcher.png')
      .resize(size, size, { kernel: 'nearest' })
      .toFile(dir + '/' + name + '.png')
  }
}

// Hand-lettered arcade title. The centre rises slightly over the foot of the cards.
const letters = {
  L: [
    '11100000',
    '11100000',
    '11100000',
    '11100000',
    '11100000',
    '11100000',
    '11100000',
    '11100000',
    '11100000',
    '11111111',
    '11111111',
  ],
  E: [
    '11111111',
    '11111111',
    '11100000',
    '11100000',
    '11111110',
    '11111110',
    '11100000',
    '11100000',
    '11100000',
    '11111111',
    '11111111',
  ],
  U: [
    '111000111',
    '111000111',
    '111000111',
    '111000111',
    '111000111',
    '111000111',
    '111000111',
    '111000111',
    '111000111',
    '111111111',
    '011111110',
  ],
  K: [
    '111000111',
    '111000111',
    '111001110',
    '111011100',
    '111111000',
    '111111100',
    '111011100',
    '111001110',
    '111000111',
    '111000111',
    '111000111',
  ],
  P: [
    '111111110',
    '111111111',
    '111000111',
    '111000111',
    '111000111',
    '111111111',
    '111111110',
    '111000000',
    '111000000',
    '111000000',
    '111000000',
  ],
  O: [
    '011111110',
    '111111111',
    '111000111',
    '111000111',
    '111000111',
    '111000111',
    '111000111',
    '111000111',
    '111000111',
    '111111111',
    '011111110',
  ],
  R: [
    '111111110',
    '111111111',
    '111000111',
    '111000111',
    '111000111',
    '111111110',
    '111111100',
    '111001110',
    '111000111',
    '111000111',
    '111000111',
  ],
}
const word = 'LULU POKER'
const width = [...word].reduce((s, l) => s + (l === ' ' ? 11 : letters[l][0].length * 2 + 4), 0)
const logo = canvas(width + 12, 55)
for (const layer of [3, 2, 1, 0]) {
  let x = 7
  for (const [index, ch] of [...word].entries()) {
    if (ch === ' ') {
      x += 11
      continue
    }
    const rows = letters[ch]
    const hi = index < word.indexOf(' ')
    const fill = hi
      ? ['#ffffff', '#fff8dc', '#ffe2af', '#f8b785']
      : ['#ffffa1', '#ffdf3c', '#ffb51d', '#ff7e12']
    for (let y = 0; y < 33; y++)
      for (let i = 0; i < rows[0].length * 2; i++) {
        if (rows[Math.floor(y / 3)][Math.floor(i / 2)] !== '1') continue
        const local = letterInk(i, y)
        function letterInk(u, v) {
          return (
            rows[Math.floor((v - 1) / 3)]?.[Math.floor(u / 2)] !== '1' ||
            rows[Math.floor(v / 3)][Math.floor((u - 1) / 2)] !== '1'
          )
        }
        const color = local ? fill[0] : y < 17 ? fill[1] : y < 30 ? fill[2] : fill[3]
        const d = (x + i - width / 2 - 4) / (width / 2)
        const px = x + i - Math.round(d * (y - 16) * 0.08)
        const py = 4 + y + Math.round(7 * d * d)
        logo.pixel(
          px,
          py + [0, 2, 5, 8][layer],
          layer === 0 ? color : layer === 1 ? '#ed5234' : layer === 2 ? '#ad2533' : '#631533',
        )
      }
    x += rows[0].length * 2 + 4
  }
  if (layer === 3) logo.outline(2, ink)
  if (layer === 2) logo.outline(2, ink)
  if (layer === 1) logo.outline(2, ink)
}
await logo.save(dir + '/title.png', 3)
