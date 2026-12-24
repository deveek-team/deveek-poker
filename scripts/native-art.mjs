import { readdirSync } from 'node:fs'
import sharp from 'sharp'

const assets = 'apps/client/public/art/'
const ios = 'apps/client/ios/App/App/Assets.xcassets/'
const android = 'apps/client/android/app/src/main/res/'
const dark = '#084750'
const shrink = (icon, n) =>
  sharp(icon === 'launcher' ? 'release/launcher.png' : assets + 'icon.png').resize(n, n, { kernel: 'nearest' })
const launch = async (path, background = true) => {
  const { width, height } = await sharp(path).metadata()
  const n = Math.round(Math.min(width, height) * 0.3)
  const input = await shrink('icon', n).toBuffer()
  const image = sharp({ create: { width, height, channels: 4, background: background ? dark : '#00000000' } })
  await image
    .composite([{ input, gravity: 'center' }])
    .png()
    .toFile(path)
}
await shrink('launcher', 1024)
  .removeAlpha()
  .png()
  .toFile(ios + 'AppIcon.appiconset/AppIcon-512@2x.png')
for (const file of readdirSync(ios + 'Splash.imageset'))
  if (file.endsWith('.png')) await launch(ios + 'Splash.imageset/' + file)
for (const folder of readdirSync(android)) {
  if ((folder.startsWith('drawable-') && folder !== 'drawable-v24') || folder === 'drawable') {
    await launch(android + folder + '/splash.png')
  }
  if (folder.startsWith('mipmap-') && !folder.includes('anydpi')) {
    for (const file of readdirSync(android + folder)) {
      if (!file.endsWith('.png')) continue
      const path = android + folder + '/' + file
      const { width } = await sharp(path).metadata()
      if (file.includes('foreground')) {
        const input = await shrink('icon', Math.round(width * 0.71)).toBuffer()
        await sharp({ create: { width, height: width, channels: 4, background: '#00000000' } })
          .composite([{ input, gravity: 'center' }])
          .png()
          .toFile(path)
      } else await shrink('launcher', width).png().toFile(path)
    }
  }
}
