import { chromium } from '@playwright/test'
import sharp from 'sharp'
const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio', '--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 450 }, reducedMotion: 'reduce' })
  await page.goto(process.env.APP_URL || 'http://localhost:5173/')
  await page.waitForSelector('.felt canvas')
  await page.addStyleTag({ content: '.app > :not(.felt),.app::after,.felt::after{visibility:hidden}' })
  const screengrab = await page.screenshot()
  const stats = await sharp(screengrab).stats()
  if (stats.entropy < 3) throw new Error('Empty backdrop')
  await sharp(screengrab).png({ palette: true, colours: 192 }).toFile('apps/client/public/art/felt.png')
} finally {
  await browser.close()
}
