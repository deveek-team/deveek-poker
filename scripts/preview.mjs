import { signInTestPlayer } from '../tests/test-token.ts'
import { chromium } from '@playwright/test'
import sharp from 'sharp'
import { mkdirSync } from 'node:fs'
const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio', '--enable-unsafe-swiftshader'] })
const dir = '.local/previews/'
mkdirSync(dir, { recursive: true })
const page = await browser.newPage()
page.on('pageerror', console.error)
page.on('console', (msg) => {
  if (['error', 'warning'].includes(msg.type())) console.log(msg.text().slice(0, 240))
})
page.setDefaultTimeout(6500)
const snap = async (name, width, height) => {
  await page.setViewportSize({ width, height })
  await page.waitForTimeout(380)
  const pixels = await page.screenshot({ path: dir + name + '.png' })
  console.log(name, Math.round((await sharp(pixels).stats()).entropy * 100) / 100)
}
const button = (name) => page.getByRole('button', { name, exact: true })
try {
  await page.goto(process.env.APP_URL || 'http://localhost:5173/')
  await signInTestPlayer(page, 'test_0001')
  await page.waitForSelector('.home')
  await page.waitForSelector('.emblem')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1800)
  await snap('home', 1440, 900)
  await snap('phone', 844, 390)
  await page.setViewportSize({ width: 1280, height: 800 })
  await button('创建房间').click()
  await snap('create', 1280, 800)
  await button('联机模式').click()
  await page.locator('dialog').getByRole('button', { name: '创建房间' }).click()
  await button('添加陪练').waitFor()
  for (let i = 0; i < 7; i++) await button('添加陪练').click()
  await snap('lobby', 1280, 800)
  await button('开始游戏').click()
  await page.waitForSelector('.game')
  await snap('desktop', 1440, 900)
  await snap('wide', 844, 390)
  await snap('small', 667, 375)
  await snap('mini', 568, 320)
  await snap('tablet', 1024, 768)
} finally {
  await browser.close()
}
