import { createHash } from 'node:crypto'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import sharp from 'sharp'

// PixelOE Web, Apache-2.0. Cache the same build used to make the approved portrait.
const rev = '64d4fc16ac2dff632b0169cd292760d64485cc1d'
const sha = 'ad2585a151ab60020be272476522fc20e8e39c2c4062bda7b3b7530dc21d0f4b'
async function loadPixelOE() {
  const dir = new URL('../../../../.cache/joker-card/', import.meta.url)
  const file = new URL(rev + '.mjs', dir)
  let code
  try {
    code = await readFile(file)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    const response = await fetch(
      `https://raw.githubusercontent.com/sm079/pixeloe-web/${rev}/app/pixeloe.js`,
      {
        signal: AbortSignal.timeout(20000),
      },
    )
    if (!response.ok) throw Error('PixelOE download failed: HTTP ' + response.status)
    code = Buffer.from(await response.arrayBuffer())
  }
  if (createHash('sha256').update(code).digest('hex') !== sha)
    throw Error('Unexpected PixelOE file: ' + file.pathname)
  await mkdir(dir, { recursive: true })
  await writeFile(file, code, { flag: 'wx' }).catch((e) => {
    if (e.code !== 'EEXIST') throw e
  })
  return import('data:text/javascript;base64,' + code.toString('base64'))
}

export async function converter(usePixelOE) {
  const oe = usePixelOE ? await loadPixelOE() : null
  return async (input, page, width, height) => {
    const source = sharp(input, { page, pages: 1 }).autoOrient().toColourspace('srgb').ensureAlpha()
    const resized = source.clone().resize(width, height, { fit: 'fill', kernel: 'nearest' })
    if (!oe) return resized.raw().toBuffer()
    const { data, info } = await source.raw().toBuffer({ resolveWithObject: true })
    const rgba = oe.resizeBicubicRGBA(data, info.width, info.height, width * 3, height * 3)
    const { result } = await oe.pixelize(oe.fromRGBA(rgba, width * 3, height * 3), {
      pixelSize: 3,
      thickness: 1,
      mode: 'contrast',
      sharpen: 'laplacian',
      sharpenFactor: 0.35,
      colors: 0,
      dither: 'none',
    })
    const pixels = Buffer.from(oe.toRGBA(result))
    // PixelOE works in RGB. Take the silhouette from the same source frame.
    const alpha = await resized.extractChannel(3).raw().toBuffer()
    for (let i = 0; i < alpha.length; i++) pixels[i * 4 + 3] = alpha[i]
    return pixels
  }
}
