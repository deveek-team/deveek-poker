import type { FrameLocator } from '@playwright/test'
import { expect, test } from './fixtures'
import { setPracticeDeck } from './practice-deck'

test.use({ trace: 'off' })

// Measure inside the actual game frame, including the rotated portrait path.
async function sample(game: FrameLocator, scene: string, ms: number) {
  const stats = await game.locator('.app').evaluate(async (app, ms) => {
    const gaps: number[] = []
    const fuse = app.querySelector('.hero-cards .fuse-fill')
    let prev = ''
    let moves = 0
    const first = await new Promise<number>(requestAnimationFrame)
    let last = first
    do {
      const now = await new Promise<number>(requestAnimationFrame)
      gaps.push(now - last)
      last = now
      if (fuse?.isConnected) {
        const position = getComputedStyle(fuse).transform
        if (prev && position !== prev) moves++
        prev = position
      }
    } while (last - first < ms)
    gaps.sort((a, b) => a - b)
    const rate = (n: number) => Math.round(n * 1000 / (last - first))
    return {
      rafHz: rate(gaps.length), p95: Math.round(gaps[Math.ceil(gaps.length * .95) - 1]),
      max: Math.round(gaps[gaps.length - 1]), over50ms: gaps.filter(gap => gap > 50).length,
      fuseHz: fuse ? rate(moves) : undefined,
      canvas: !!app.querySelector('.felt canvas'),
    }
  }, ms)
  console.log(scene, JSON.stringify(stats))
  // A fixed Hz threshold would fail on devices that restrict rAF. Compare
  // the visible motion to the callbacks actually available in this window.
  if (scene === 'hero' || scene === 'river' || scene === 'rotated') {
    expect(stats.fuseHz).toBeGreaterThan(stats.rafHz * .7)
  }
}

test('mobile frame pacing through a four-player hand and rotation', async ({ browser }) => {
  test.setTimeout(90_000)
  const page = await browser.newPage({
    viewport: { width: 874, height: 402 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  })
  try {
    await setPracticeDeck(page, ['2s', '3s', '4s', '2d', '2h', '3h', '4h', '3c', '5c', '8s', '8h', '9d', '6c', '9c', '7c', '6s'])
    await page.goto('/?debug=1')
    const game = page.frameLocator('iframe')
    await game.getByLabel('用户名', { exact: true }).fill('test_0874')
    await game.getByLabel('密码', { exact: true }).fill('PokerTest2026!')
    await game.getByLabel('密码', { exact: true }).press('Enter')
    const create = game.getByRole('button', { name: '创建房间', exact: true })
    await expect(create).toBeVisible()
    await expect(game.locator('.debug')).toHaveCount(0)
    await sample(game, 'home', 1500)
    await create.tap()
    await game.getByRole('button', { name: '开始游戏', exact: true }).tap()
    await expect(game.locator('.hero-cards .turn-fuse')).toBeVisible()
    await sample(game, 'deal', 1500)
    await sample(game, 'hero', 1800)
    const call = game.getByRole('button', { name: /^(过牌|跟注)/ })
    await call.tap()
    await sample(game, 'bots+flop', 7200)
    await expect(game.locator('.board .face')).toHaveCount(3)
    for (const count of [4, 5]) {
      await call.tap({ timeout: 15000 })
      await expect(game.locator('.board .face')).toHaveCount(count, { timeout: 12000 })
    }
    await expect(call).toBeVisible({ timeout: 12000 })
    const hits = game.locator('.board .face[data-hit-rank="2"] .hand-hit')
    await expect(hits).toHaveCount(4)
    await sample(game, 'river', 1800)
    await page.setViewportSize({ width: 402, height: 874 })
    await expect(page.locator('.landscape-viewport.is-rotated')).toBeVisible()
    await expect(hits).toHaveCount(4)
    await sample(game, 'rotated', 1800)
  } finally {
    await page.close()
  }
})
