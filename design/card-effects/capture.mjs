import { chromium, expect } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import sharp from 'sharp'
import { setPracticeDeck } from '../../tests/practice-deck.ts'
import { signInTestPlayer } from '../../tests/test-token.ts'

const boards = [
  null, '8s 8h 9d Qc 6s', '8s 8h 9d 9c 6s', '8s 8h 9d Qc 8d',
  '8s 9h Td Jc Qs', '8s 9s Ts Qs As', '8s 8h 9d 9c 8d', '8s 8h 9d 8c 8d',
  '8s 9s Ts Js Qs', 'Ts Js Qs Ks As',
]
const dir = '.local/previews/card-effects'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio', '--enable-unsafe-swiftshader'] })
async function capture(rank) {
  if (!boards[rank]) return
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 }, reducedMotion: 'no-preference' })
  page.setDefaultTimeout(8000)
  try {
    const [a, b, c, turn, river] = boards[rank].split(' ')
    await setPracticeDeck(page, ['2s', '3s', '4s', '2d', '2h', '3h', '4h', '3c', '5c', a, b, c, '6c', turn, '7c', river])
    await page.goto(process.env.APP_URL || 'http://127.0.0.1:26891')
    await signInTestPlayer(page, 'test_0001')
    const button = name => page.getByRole('button', { name, exact: true })
    await button('创建房间').click()
    await button('单人模式').click()
    await button('开始游戏').click()
    for (const count of [3, 4, 5]) {
      await page.getByRole('button', { name: /^(过牌|跟注)/ }).click()
      await expect(page.locator('.board .face')).toHaveCount(count, { timeout: 8000 })
    }
    const hits = page.locator(`.board .face[data-hit-rank="${rank}"] .hand-hit[data-phase="loop"]`)
    await expect(hits).toHaveCount([1,2,4,3,5,5,5,4,5,5][rank])
    await page.mouse.move(0, 0)
    await page.evaluate(() => document.fonts.ready)
    await page.getByRole('button', { name: /^(过牌|跟注)/ }).waitFor()
    const board = await page.locator('.board').boundingBox()
    const clip = { x: Math.round(board.x - 32), y: Math.round(board.y - 14),
      width: Math.round(board.width + 64), height: Math.round(board.height + 26) }
    const frames = []
    // Sample the running CSS animations without dropping frames on slower machines.
    for (let i = 0; i < 24; i++) {
      await hits.evaluateAll((nodes, time) => {
        for (const node of nodes) {
          const name = getComputedStyle(node, '::before').animationName
          const animation = node.getAnimations({ subtree: true }).find(a => a.animationName === name)
          animation.pause()
          animation.currentTime = time
        }
      }, 1200 + 50 * i + 25)
      if (i === 12) await page.screenshot({ path: `${dir}/${rank}.png` })
      frames.push(await sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer())
    }
    const { width, height } = clip
    await sharp(Buffer.concat(frames), { raw: { width, height: height * frames.length, channels: 3, pageHeight: height } })
      .gif({ delay: frames.map(() => 50), loop: 0 }).toFile(`${dir}/${rank}.gif`)
    if (rank === 2) {
      await page.setViewportSize({ width: 844, height: 390 })
      await expect(hits).toHaveCount(4)
      await page.screenshot({ path: `${dir}/two-pair-mobile.png` })
    }
    console.log('Captured', rank)
  } finally {
    await page.close()
  }
}
try {
  for (const rank of process.argv.length > 2 ? process.argv.slice(2).map(Number) : boards.keys()) {
    await capture(rank).catch(error => { console.error(rank, error); process.exitCode = 1 })
  }
} finally {
  await browser.close()
}
