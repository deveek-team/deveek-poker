import type { Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { test, expect, login } from './fixtures'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog')

async function createRoom(page: Page) {
  await page.goto('/')
  await login(page)
  await button(page, '创建房间').click()
  await button(page, '联机模式').click()
  await dialog(page).getByRole('button', { name: '创建房间' }).click()
  await expect(button(page, '添加陪练')).toBeVisible()
  return await page.locator('.room-heading b').innerText()
}

async function joinRoom(page: Page, code: string, name: string) {
  await page.goto('/')
  await login(page, name)
  await button(page, '加入房间').click()
  await page.getByLabel('房间号', { exact: true }).fill(code)
  await dialog(page).getByRole('button', { name: '加入房间' }).click()
}

test('online actions lock immediately with tactile feedback and slow pulse under high RTT', async ({ browser, page }) => {
  const guest = await browser.newPage({ viewport: { width: 844, height: 390 } })
  let delayMs = 0
  let delayedFrames = 0
  await page.routeWebSocket(/\/[a-zA-Z0-9_-]+\/[0-9]{6}/, (ws) => {
    const server = ws.connectToServer()
    ws.onMessage((message) => {
      if (delayMs > 0) {
        delayedFrames++
        setTimeout(() => server.send(message), delayMs)
      } else {
        server.send(message)
      }
    })
    server.onMessage((message) => ws.send(message))
  })

  try {
    const code = await createRoom(page)
    await joinRoom(guest, code, '延迟测试')
    await expect(page.locator('.entry')).toHaveCount(2)
    await button(page, '开始游戏').click()
    await expect(button(page, '跟注 10')).toBeVisible()

    const played: string[] = []
    await page.exposeFunction('__recordSfx', (src: string) => played.push(src))
    await page.evaluate(() => {
      type Track = { _src: string | string[]; play: (...args: unknown[]) => unknown }
      const howler = (window as typeof window & { Howler?: { _howls: Track[] } }).Howler
      const wrap = (howl: Track) => {
        const orig = howl.play.bind(howl)
        howl.play = (...args: unknown[]) => {
          const src = Array.isArray(howl._src) ? howl._src[0] : howl._src
          void (window as unknown as { __recordSfx: (s: string) => void }).__recordSfx(src)
          return orig(...args)
        }
      }
      for (const h of howler?._howls ?? []) wrap(h)
    })

    // Simulate 700ms SG round-trip latency on outgoing moves.
    delayMs = 700
    delayedFrames = 0
    const callBtn = button(page, '跟注 10')
    const foldBtn = button(page, '弃牌')
    const raiseBtn = button(page, '加注')

    await callBtn.click()

    // Immediate frame: clicked button locks in pressed blue state; siblings disable; fuse pauses; tactile sound fires.
    await expect(callBtn).toBeDisabled()
    await expect(callBtn).toHaveAttribute('data-pending', 'true')
    await expect(foldBtn).toBeDisabled()
    await expect(foldBtn).not.toHaveAttribute('data-pending', 'true')
    await expect(raiseBtn).toBeDisabled()
    await expect(page.locator('.hero-cards > .turn-fuse')).toHaveClass(/paused/)
    await expect(page.locator('.hero-cards > .turn-fuse .fuse-pixels')).toBeHidden()
    expect(delayedFrames).toBe(1)
    await expect.poll(() => played.includes('/sounds/button.wav')).toBe(true)

    // Still waiting after 450ms: slow-network cue activates cleanly without changing label or layout.
    await expect(callBtn).toHaveAttribute('data-slow', 'true', { timeout: 1000 })
    mkdirSync('.local/previews/pending', { recursive: true })
    await page.screenshot({ path: '.local/previews/pending/desktop-pending.png' })

    // Once delayed server snapshot arrives, turn passes to guest with zero error toast.
    await expect(button(guest, '过牌')).toBeVisible({ timeout: 3000 })
    await expect(page.getByRole('alert')).toHaveCount(0)

    // Verify phone landscape + reduced motion + showHand pending lock.
    await page.setViewportSize({ width: 844, height: 390 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const showBtn = button(page, '亮牌')
    await showBtn.click()
    await expect(showBtn).toBeDisabled()
    await expect(showBtn).toHaveAttribute('data-pending', 'true')
    await page.screenshot({ path: '.local/previews/pending/phone-showhand-pending.png' })
    await expect(button(page, '已亮牌')).toBeDisabled({ timeout: 3000 })
    await expect(page.getByRole('alert')).toHaveCount(0)
  } finally {
    await guest.close()
  }
})

test('compressed MP3 background music uses long-lived HTTP cache headers and removes legacy WAVs', async ({ request }) => {
  for (const path of ['/sounds/table-music.mp3', '/sounds/all-in-music-v2.mp3', '/sounds/all-in-music.mp3']) {
    const res = await request.get(path)
    expect(res.status(), path).toBe(200)
    expect(res.headers()['cache-control'], path).toContain('max-age=86400')
  }
  for (const legacy of ['/sounds/table-music.wav', '/sounds/all-in-music-v2.wav', '/sounds/all-in-music.wav']) {
    const res = await request.get(legacy)
    expect(res.status(), legacy).toBe(404)
  }
})
