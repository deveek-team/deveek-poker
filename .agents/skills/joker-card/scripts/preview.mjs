import { chromium } from '@playwright/test'
import { createRequire } from 'node:module'
import { readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const dir = process.argv[2]
assert(dir, 'Usage: node preview.mjs CARD_DIRECTORY')
const client = fileURLToPath(new URL('../../../../apps/client/', import.meta.url))
const { preview } = await import(createRequire(join(client, 'package.json')).resolve('vite'))
const body = await readFile(join(dir, 'card.png'))
const server = await preview({
  root: client,
  configFile: false,
  preview: { host: '127.0.0.1', port: 0, open: false },
})
let browser
try {
  browser = await chromium.launch({
    channel: process.env.PW_BUNDLED ? 'chromium' : 'chrome',
    args: ['--mute-audio', '--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' })
  await page.addInitScript(() => {
    localStorage.setItem('poker-session:' + location.origin, JSON.stringify({
      name: 'Preview',
      token: '0'.repeat(64),
    }))
  })
  await page.route('**/identity/session', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ name: 'Preview', joker: 'classic' }) }),
  )
  await page.route('**/art/classic.png', (route) => route.fulfill({ contentType: 'image/png', body }))
  await page.goto(server.resolvedUrls.local[0])
  const joker = page.locator('.main-joker img')
  await joker.waitFor({ state: 'visible', timeout: 10000 })
  assert.deepEqual(
    await joker.evaluate(async (img) => {
      await img.decode()
      return [img.naturalWidth, img.naturalHeight]
    }),
    [213, 285],
  )
  await page.evaluate(() => document.fonts.ready)
  // Wait for the GSAP deal to finish before measuring the fan.
  await page.waitForTimeout(1400)
  for (const [name, width, height] of [
    ['desktop', 1280, 800],
    ['mobile', 844, 390],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(350)
    assert(await joker.isVisible())
    await writeFile(join(dir, name + '.png'), await page.screenshot())
  }
  console.log('Preview saved in', resolve(dir))
} finally {
  await browser?.close()
  await server.close()
}
