import sharp from 'sharp'
import './card-backs.mjs'
import './item-sprites.mjs'
import './emote-sprites.mjs'
import { renderDeck } from '../design/jokers/paint.mjs'
import { mkdirSync } from 'node:fs'
const dir = 'apps/client/public/art'
mkdirSync(dir, { recursive: true })
function canvas(w, h) {
  const data = Buffer.alloc(w * h * 4)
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
  return { draw, save }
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

{
  const master = sharp('design/title.png')
  const { width, height } = await master.metadata()
  await master
    .resize(width * 3, height * 3, { kernel: 'nearest' })
    .png({ palette: true, compressionLevel: 9 })
    .toFile(dir + '/title.png')
}
