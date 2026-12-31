import type { Page } from '@playwright/test'
import { test, expect, login } from './fixtures'
import {createServer} from 'node:http'
import {once} from 'node:events'
import type {AddressInfo} from 'node:net'
import { HAND_NAMES, JOKER_SKILLS, MAX_SEATS, SKILL_JOKERS, SUIT_GLYPH, type SkillJoker } from '@deveek/protocol'
import { BOT_PROFILES } from '@deveek/poker-engine/command'
import { scoreCards, scoreCategory } from '../packages/poker-engine/src/cards'
import { setPracticeDeck } from './practice-deck'
import { previewRankings } from '../apps/client/src/ranking-preview'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog')
async function openSoloDialog(page: Page) {
  await button(page, '创建房间').click()
  await expect(button(page, '单人模式')).toHaveAttribute('aria-pressed', 'true')
}
async function openOnlineDialog(page: Page) {
  await button(page, '创建房间').click()
  await button(page, '联机模式').click()
}
async function startPractice(page: Page) {
  await openSoloDialog(page)
  await dialog(page).getByRole('button', { name: '开始游戏', exact: true }).click()
}
async function enableBoardPeek(page: Page) {
  await button(page, '高级功能').click()
  const group = dialog(page).getByRole('group', { name: '偷看公共牌' })
  await expect(group.getByRole('button', { name: '关闭' })).toHaveAttribute('aria-pressed', 'true')
  await group.getByRole('button', { name: '开启' }).click()
}
async function create(page: Page, stack?: string, options?: { allowBoardPeek?: boolean }) {
  await page.goto('/')
  await login(page)
  await openOnlineDialog(page)
  if (stack) await button(page, stack).click()
  if (options?.allowBoardPeek) await enableBoardPeek(page)
  await dialog(page).getByRole('button', { name: '创建房间' }).click()
  await expect(button(page, '添加陪练')).toBeVisible()
  return await page.locator('.room-heading b').innerText()
}
async function join(page: Page, code: string, name = '青柠') {
  await page.goto('/')
  await login(page, name)
  await button(page, '加入房间').click()
  await page.getByLabel('房间号', { exact: true }).fill(code)
  await dialog(page).getByRole('button', { name: '加入房间' }).click()
}
test('seat profiles show settled results and bot style without duplicating the table', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await login(page)
  await openSoloDialog(page)
  await button(page, '高级功能').click()
  await button(page, '手动').click()
  await button(page, '减少人数').click()
  await button(page, '减少人数').click()
  await button(page, '开始游戏').click()
  const profile = page.locator('.seat-dialog')
  await page.locator('.seat .avatar').click()
  await expect(profile.locator('.seat-summary p')).toBeVisible()
  await expect(profile.locator('.seat-rates, .seat-session')).toHaveCount(0)
  await button(page, '关闭').click()
  await button(page, '弃牌').click()
  await expect(button(page, '下一手')).toBeVisible()
  for (const [width, height] of [[1440, 900], [1100, 580], [844, 390], [568, 320]]) {
    await page.setViewportSize({ width, height })
    for (const self of [true, false]) {
      const seat = self ? '.my-profile' : '.seat'
      const portrait = page.locator(seat + ' .avatar')
      const before = await portrait.boundingBox()
      await portrait.click()
      await expect(profile.locator('.seat-session > span')).toHaveText(['本桌 1 手', self ? '盈亏 -10' : '盈亏 +10'])
      await expect(profile.locator('.seat-rates > span')).toHaveText(['近 1 手', '主动入池 0%', '翻前加注 0%'])
      await expect(profile.locator('.seat-balance')).toHaveCount(self ? 1 : 0)
      await expect(profile.locator(self ? '.chat-compose' : '.throw-menu')).toBeVisible()
      if (!self) {
        const tools = profile.locator('.throw-menu button')
        await expect(tools).toHaveCount(8)
        const rows = await tools.evaluateAll(items => items.map(item => item.getBoundingClientRect().top))
        expect(rows.slice(0, 4)).toEqual(Array(4).fill(rows[0]))
        expect(rows.slice(4)).toEqual(Array(4).fill(rows[4]))
        expect(rows[4]).toBeGreaterThan(rows[0])
      }
      await expect(profile.locator('.card, .wager, .chip-breakdown')).toHaveCount(0)
      await expect(profile).not.toContainText(/牌桌气场|鱿鱼游戏|本轮已押|本手投入|最近行动|本手输赢/)
      await profile.screenshot({ path: `.local/previews/seats/${self ? 'self' : 'opponent'}-${width}.png` })
      expect(await profile.locator('.panel').evaluate(el =>
        el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true)
      await button(page, '关闭').click()
      expect(await portrait.boundingBox()).toEqual(before)
    }
  }
})

test('live standings, hand review and home leaderboard agree', async ({ browser, page }) => {
  const guest = await browser.newPage({ viewport: { width: 812, height: 375 } })
  try {
    const code = await create(page)
    await page.getByLabel('下一手间隔').selectOption('0')
    await join(guest, code, '回看玩家')
    await expect(page.locator('.room-settings')).toContainText('手动')
    await button(page, '开始游戏').click()
    await button(guest, '牌局记录').click()
    const own = dialog(guest).locator('tr.is-me')
    await expect(own.locator('td')).toHaveText(['0', '980', '20', '0'])
    await button(page, '弃牌').click()
    await expect(own.locator('td')).toHaveText(['1', '1,010', '+10', '+10'])
    await guest.screenshot({ path: test.info().outputPath('live.png') })
    await button(guest, '关闭').click()
    await button(page, '下一手').click()
    await button(guest, '跟注 10').click()
    await button(page, '过牌').click()
    await button(page, '弃牌').click()
    await button(guest, '牌局记录').click()
    await expect(dialog(guest)).toContainText('主池 40')
    await guest.screenshot({ path: test.info().outputPath('hands.png') })
    await dialog(guest).getByRole('button', { name: /第 1 手/ }).click()
    await expect(dialog(guest)).toContainText('主池 20')
    await guest.getByText('行动回顾').click()
    await expect(dialog(guest).locator('.log-move').filter({ hasText: '回看玩家' }).first().locator('span, b'))
      .toHaveText(['回看玩家', '大盲', '20'])
    await button(page, '下一手').click()
    await button(page, '弃牌').click()
    await expect(dialog(guest).getByRole('button', { name: /第 3 手/ })).toBeVisible()
    await expect(dialog(guest).getByLabel('第 1 手详情').locator('details')).toHaveAttribute('open', '')
    await button(guest, '关闭').click()
    await button(guest, '离开房间').click()
    await button(guest, '离开').click()
    await expect(button(guest, '历史盈亏榜')).toBeInViewport()
    await guest.screenshot({ path: test.info().outputPath('home.png') })
    await button(guest, '历史盈亏榜').click()
    await expect(dialog(guest)).not.toContainText('test_')
    await expect(own).toContainText('回看玩家')
    await expect(own.locator('td').last()).toHaveText('+40')
    await own.click()
    const detail = guest.getByRole('region', { name: '回看玩家的战绩' })
    await expect(detail.locator('dl > div').filter({ hasText: '不摊牌获胜' })).toHaveText('不摊牌获胜3')
    await expect(detail.locator('dl > div').filter({ hasText: '最长连胜' })).toHaveText('最长连胜3')
    await expect(detail.locator('dl > div').filter({ hasText: '单手最大净赢' })).toHaveText('单手最大净赢+20')
    await expect(detail.locator('dl > div').filter({ hasText: '摊牌次数' })).toHaveText('摊牌次数0')
    await guest.screenshot({ path: test.info().outputPath('rank.png') })
  } finally {
    await guest.close()
  }
})
test('floating tools stay open across turns and standings keep departed players on rejoin', async ({ browser, page }) => {
  const guest = await browser.newPage({ viewport: { width: 844, height: 390 } })
  const panel = (p: Page) => p.locator('dialog.tool-panel[open]:not(:modal)')
  const geometry = () => guest.locator('.rail, .my-profile .avatar, .inhand .card').evaluateAll((nodes) =>
    nodes.map((node) => {
      const { x, y, width, height } = node.getBoundingClientRect()
      return [x, y, width, height]
    }),
  )
  try {
    for (const p of [page, guest]) await p.emulateMedia({ reducedMotion: 'reduce' })
    const code = await create(page)
    await page.getByLabel('下一手间隔').selectOption('0')
    await join(guest, code, 'test_0738')
    await expect(guest.locator('.room-settings')).toContainText('手动')
    await button(page, '开始游戏').click()
    await expect(guest.locator('.inhand .card')).toHaveCount(2)
    const initial = await geometry()

    await button(guest, '牌局记录').click()
    await panel(guest).getByRole('button', { name: '行动记录' }).click()
    await button(page, '跟注 10').click()
    await expect(button(guest, '过牌')).toBeVisible()
    await expect(panel(guest)).toContainText('跟注')
    expect(await geometry()).toEqual(initial)
    await button(guest, '过牌').click()
    await expect(guest.locator('.board .card')).toHaveCount(3)

    await button(page, '聊天记录').click()
    const draft = panel(page).getByLabel('牌桌聊天输入')
    await draft.fill('等我看完这一手')
    await button(guest, '更多').click()
    await button(guest, '牌型速查').click()
    const rank = panel(guest).getByRole('button', { name: /皇家同花顺/ })
    await rank.click()
    await button(guest, '过牌').click()
    await expect(button(page, '过牌')).toBeVisible()
    await expect(draft).toBeFocused()
    await expect(draft).toHaveValue('等我看完这一手')
    await button(page, '过牌').click()
    await expect(button(guest, '弃牌')).toBeVisible()
    await expect(rank).toHaveAttribute('aria-expanded', 'true')
    await button(guest, '弃牌').click()
    await expect(guest.locator('.my-profile.folded .avatar')).toHaveCSS('filter', /grayscale/)
    await expect(guest.locator('.inhand')).toHaveCSS('filter', 'none')
    await expect(guest.locator('.inhand')).toHaveCSS('opacity', '1')
    expect(await geometry()).toEqual(initial)

    await button(page, '牌局记录').click()
    await panel(page).getByRole('button', { name: '实时盈亏' }).click()
    const row = panel(page).getByRole('row').filter({ hasText: 'test_0738' })
    await expect(row.locator('td').last()).toHaveText('-20')
    await button(guest, '离开房间').click()
    await button(guest, '离开').click()
    await expect(row).toContainText('已离桌')
    await expect(row.locator('td').last()).toHaveText('-20')
    await button(guest, '重返房间 ' + code).click()
    await expect(guest.locator('.hero-seat .balance')).toHaveText('980')
    await expect(row).not.toContainText('已离桌')
    await expect(row).toHaveCount(1)
    await expect(row.locator('td').last()).toHaveText('-20')
  } finally {
    await guest.close()
  }
})
test('settlement after hand pauses automatic dealing until the host resumes', async ({ browser, page }) => {
  const guest = await browser.newPage({ viewport: { width: 844, height: 390 } })
  const settlement = (p: Page) => p.getByRole('dialog', { name: '本局结算', exact: true })
  const guestName = 'test_0739'
  try {
    const code = await create(page)
    await join(guest, code, guestName)
    await expect(page.locator('.roster')).toContainText(guestName)
    await button(page, '开始游戏').click()
    await expect(guest.locator('.game')).toHaveAttribute('data-hand', '1')
    await expect(button(guest, '结算')).toHaveCount(0)
    await button(page, '结算').click()
    await button(page, '取消结算').click()
    await button(page, '结算').click()
    await expect(button(page, '取消结算')).toBeVisible()
    for (const p of [page, guest]) await expect(settlement(p)).toBeHidden()

    await button(page, '弃牌').click()
    for (const p of [page, guest]) {
      const totals = settlement(p).getByRole('table', { name: '总盈亏', exact: true })
      await expect(totals).toBeVisible()
      const rows = totals.locator('tbody tr')
      await expect(rows).toHaveCount(2)
      await expect(rows.filter({ hasText: guestName }).locator('td').last()).toHaveText('+10')
      await expect(rows.filter({ hasNotText: guestName }).locator('td').last()).toHaveText('-10')
      await settlement(p).getByRole('button', { name: '关闭', exact: true }).click()
      await expect(settlement(p)).toBeHidden()
      if (p === guest) await button(p, '更多').click()
      await button(p, '查看结算').click()
      await expect(totals).toBeVisible()
    }
    await expect(button(guest, '继续游戏')).toHaveCount(0)
    // Hold past the server's default three-second automatic deal interval.
    await page.waitForTimeout(4200)
    await expect(page.locator('.game')).toHaveAttribute('data-hand', '1')
    await settlement(page).getByRole('button', { name: '继续游戏', exact: true }).click()
    for (const p of [page, guest]) {
      await expect(settlement(p)).toBeHidden()
      await expect(p.locator('.game')).toHaveAttribute('data-hand', '2', { timeout: 8000 })
    }
    await expect(button(guest, '跟注 10')).toBeVisible()
  } finally {
    await guest.close()
  }
})
test('avatar throws unlock concurrent multi-player throws and trigger portrait hit reactions', async ({ browser, page }) => {
  const guest = await browser.newPage({ viewport: { width: 812, height: 375 } })
  try {
    const code = await create(page)
    await join(guest, code, '飞花')
    for (const player of [page, guest]) await expect(player.locator('.entry.own')).toContainText('1,000')
    await button(page, '开始游戏').click()
    await page.locator('.seat .avatar').click()
    await expect(page.locator('.throw-strip button')).toHaveText(['筹码', '炸弹', '狗屎', '鲜花', '雪球', '鸡蛋', '番茄', '爱心'])
    await expect.poll(() => page.locator('.throw-strip img').evaluateAll(
      els => els.every(el => (el as HTMLImageElement).naturalWidth > 0),
    )).toBe(true)
    await button(page, '炸弹').click()
    await expect(page.locator('.seat[data-charred]')).toBeVisible()
    await expect(guest.locator('.my-profile[data-charred]')).toBeVisible()
    // Guest can IMMEDIATELY throw back while bomb is still active (unlocked single-throw lock!).
    await guest.locator('.seat .avatar').click()
    await expect(guest.locator('.throw-strip button:enabled')).toHaveCount(8)
    await expect(button(guest, '爱心')).toBeInViewport()
    await button(guest, '雪球').click()
    await expect(page.locator('.throw-effect[data-item="snow"]')).toBeVisible()
    await expect(page.locator('.my-profile[data-hit-item="snow"]')).toBeVisible()
    await button(page, '跟注 10').click()
    await expect(button(guest, '过牌')).toBeVisible()
    await expect(page.locator('.my-profile .chip-stack')).toHaveAttribute('data-amount', '980')
  } finally {
    await guest.close()
  }
})
test('player emotes show pixel speech bubbles on joker cards across screens and expire cleanly', async ({ browser, page }) => {
  const guest = await browser.newPage({ viewport: { width: 812, height: 375 } })
  try {
    const code = await create(page)
    await join(guest, code, '青禾')
    await button(page, '开始游戏').click()
    await expect(page.locator('.game')).toBeVisible()
    await expect(guest.locator('.game')).toBeVisible()

    // Send "偷鸡" via the top-right emote button popover (all 51 pixel emotes, category tabs + quick chat input).
    await button(page, '发送表情').click()
    await expect(page.locator('.emote-popover .emote-grid button')).toHaveCount(51)
    await expect(page.locator('.emote-popover .emote-tabs button')).toHaveText(['全部', '牌桌', '上头', '开心', '萌鸡', '水豚'])
    await expect.poll(() => page.locator('.emote-popover img').evaluateAll(
      els => els.map(el => [(el as HTMLImageElement).naturalWidth, (el as HTMLImageElement).naturalHeight]),
    )).toEqual([
      [96, 24],
      ...Array.from({ length: 50 }, () => [512, 32]),
    ])
    await expect.poll(() => page.locator('.emote-popover .emote-sprite').evaluateAll(
      els => els.every((el) => {
        const b = el.getBoundingClientRect()
        return b.width > 0 && Math.abs(b.width - b.height) < 0.5
      }),
    )).toBe(true)
    // Emote grid shows cleanly 2 rows (8 tiles) and scrolls down for additional rows.
    const twoRowMetrics = async (grid: ReturnType<typeof page.locator>) =>
      grid.evaluate((el) => {
        const g = el.getBoundingClientRect()
        const tiles = Array.from(el.querySelectorAll('button')).map((b) => b.getBoundingClientRect())
        return {
          scrollable: el.scrollHeight > el.clientHeight,
          row2BottomDelta: tiles[7].bottom - g.bottom,
          row3TopDelta: tiles[8].top - g.bottom,
          row1TopDelta: tiles[0].top - g.top,
        }
      })
    const desktopGrid = await twoRowMetrics(page.locator('.emote-popover .emote-grid'))
    expect(desktopGrid.scrollable).toBe(true)
    expect(desktopGrid.row1TopDelta).toBeGreaterThanOrEqual(-0.5)
    expect(desktopGrid.row2BottomDelta).toBeLessThanOrEqual(0.5)
    expect(desktopGrid.row3TopDelta).toBeGreaterThanOrEqual(-0.5)

    // Scrolling down reveals more emotes, and switching category tabs resets scroll to top.
    await page.locator('.emote-popover .emote-grid').evaluate((el) => { el.scrollTop = 200 })
    await page.locator('.emote-popover .emote-tabs').getByRole('tab', { name: '萌鸡' }).click()
    await expect(page.locator('.emote-popover .emote-grid button')).toHaveCount(11)
    await expect.poll(() => page.locator('.emote-popover .emote-grid').evaluate((el) => el.scrollTop)).toBe(0)
    await page.locator('.emote-popover .emote-tabs').getByRole('tab', { name: '水豚' }).click()
    await expect(page.locator('.emote-popover .emote-grid button')).toHaveCount(12)
    await page.locator('.emote-popover .emote-tabs').getByRole('tab', { name: '全部' }).click()
    await expect(page.locator('.emote-popover .emote-grid button')).toHaveCount(51)
    await page.locator('.emote-popover').getByRole('button', { name: '偷鸡' }).click()
    await expect(page.locator('.emote-popover')).toHaveCount(0)
    await expect(page.locator('.my-profile .emote-bubble[data-emote="bluff"]')).toBeVisible()
    await expect(page.locator('.my-profile .emote-bubble[data-emote="bluff"]')).toHaveText('')
    await expect(guest.locator('.seat .emote-bubble[data-emote="bluff"]')).toBeVisible()

    // Guest concurrently responds with "抓鸡" via clicking their own Joker portrait modal.
    await guest.locator('.my-profile .avatar').click()
    await expect(dialog(guest).locator('.emote-menu')).toBeVisible()
    const mobileGrid = await twoRowMetrics(dialog(guest).locator('.emote-grid'))
    expect(mobileGrid.scrollable).toBe(true)
    expect(mobileGrid.row1TopDelta).toBeGreaterThanOrEqual(-0.5)
    expect(mobileGrid.row2BottomDelta).toBeLessThanOrEqual(0.5)
    expect(mobileGrid.row3TopDelta).toBeGreaterThanOrEqual(-0.5)
    await dialog(guest).getByRole('button', { name: '抓鸡' }).click()
    await expect(guest.locator('.my-profile .emote-bubble[data-emote="catch"]')).toBeVisible()
    await expect(page.locator('.seat .emote-bubble[data-emote="catch"]')).toBeVisible()
    // Bubbles auto-size to each animation's native frame size (bluff 24x24 < catch 32x32).
    const [bluffW, catchW] = await Promise.all([
      page.locator('.my-profile .emote-bubble-body').evaluate((el) => (el as HTMLElement).offsetWidth),
      page.locator('.seat .emote-bubble-body').evaluate((el) => (el as HTMLElement).offsetWidth),
    ])
    expect(bluffW).toBeLessThan(catchW)
    // Both bubbles are visible on both screens at the same time and stay within viewport bounds.
    await expect(page.locator('.emote-bubble')).toHaveCount(2)
    await expect(guest.locator('.emote-bubble')).toHaveCount(2)
    for (const view of [page, guest]) {
      const clipped = await view.locator('.emote-bubble').evaluateAll((els) =>
        els.filter((el) => {
          const b = el.getBoundingClientRect()
          return b.left < -0.5 || b.top < -0.5 || b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5
        }).length,
      )
      expect(clipped).toBe(0)
    }

    // Send a text chat bubble via the quick-chat input and verify it pops on both screens in the same bubble style.
    await button(page, '发送表情').click()
    await page.locator('.emote-popover input').fill('这把肯定偷鸡！')
    await page.locator('.emote-popover button[type="submit"]').click()
    await expect(page.locator('.emote-popover')).toHaveCount(0)
    await expect(page.locator('.my-profile .emote-bubble[data-kind="text"]')).toHaveText('这把肯定偷鸡！')
    await expect(guest.locator('.seat .emote-bubble[data-kind="text"]')).toHaveText('这把肯定偷鸡！')

    // Guest sees unread badge on the top-right table chat history button, opens history, and replies from inside it.
    await expect(guest.locator('.chat-history-tool .chat-badge')).toHaveText('2')
    await button(guest, '聊天记录').click()
    await expect(guest.locator('.chat-history-tool .chat-badge')).toHaveCount(0)
    const chatDialog = dialog(guest)
    await expect(chatDialog.locator('.chat-row')).toHaveCount(3)
    await expect(chatDialog).toContainText('这把肯定偷鸡！')
    await chatDialog.locator('input').fill('抓到现行了哈哈')
    await chatDialog.locator('button[type="submit"]').click()
    await expect(chatDialog.locator('.chat-row')).toHaveCount(4)
    await expect(page.locator('.seat .emote-bubble[data-kind="text"]')).toHaveText('抓到现行了哈哈')
    await button(guest, '关闭').click()

    // Bubbles automatically expire without blocking play.
    await expect(page.locator('.emote-bubble')).toHaveCount(0, { timeout: 6000 })
    await expect(guest.locator('.emote-bubble')).toHaveCount(0, { timeout: 6000 })

    // Still readable with motion disabled (.still), and test sending a new Capybara emote "小丑豚了".
    await button(page, '游戏设置').click()
    await page.getByLabel('动态效果').uncheck()
    await button(page, '关闭').click()
    await expect(page.locator('.app.still')).toBeVisible()
    await button(page, '发送表情').click()
    await page.locator('.emote-popover .emote-tabs').getByRole('tab', { name: '水豚' }).click()
    await page.locator('.emote-popover').getByRole('button', { name: '小丑豚了' }).click()
    await expect(page.locator('.my-profile .emote-bubble[data-emote="capy-jester"]')).toBeVisible()
    await expect(page.locator('.my-profile .emote-bubble[data-emote="capy-jester"]')).toHaveCSS('opacity', '1')
  } finally {
    await guest.close()
  }
})
test('landscape only on mobile web rotates portrait by default, supports upright IME input, and keeps cards across rotations', async ({ browser }) => {
  const portrait = { width: 390, height: 844 }
  const landscape = { width: 844, height: 390 }
  const page = await browser.newPage({ viewport: portrait, isMobile: true, hasTouch: true })
  try {
    await setPracticeDeck(page, ['2s', '3s', '4s', 'As', '2h', '3h', '4h', 'Kd', '5c', 'Ah', '8d', '9c', '6c', 'Kc', '7c', '2d'])
    await page.goto('/?room=123456')
    await expect(page.getByText('请横屏使用')).toHaveCount(0)
    await expect(page.locator('.landscape-viewport.is-rotated')).toBeVisible()
    const game = page.frameLocator('iframe')
    await expect(game.locator('.login')).toHaveCSS('width', '844px')

    const tapRotated = async (target: ReturnType<typeof game.locator>) => {
      await expect(target).toBeVisible()
      const { x, y } = await target.evaluate((el) => {
        const box = el.getBoundingClientRect()
        return { x: innerHeight - box.top - box.height / 2, y: box.left + box.width / 2 }
      })
      await page.touchscreen.tap(x, y)
    }

    // Tapping an input in rotated portrait opens the upright IME overlay above the keyboard.
    await tapRotated(game.getByLabel('用户名'))
    const imeOverlay = page.locator('.ime-overlay')
    const imeField = page.locator('.ime-field')
    await expect(imeOverlay).toBeVisible()
    await expect(imeField).toBeFocused()
    await imeField.fill('test_0891')
    await expect(game.getByLabel('用户名')).toHaveValue('test_0891')

    // Moving to the next form field keeps the upright input bar open and switches to password.
    await page.getByRole('button', { name: '下一项' }).tap()
    await expect(imeField).toHaveAttribute('type', 'password')
    await imeField.fill('PokerTest2026!')
    await expect(game.getByLabel('密码', { exact: true })).toHaveValue('PokerTest2026!')
    await page.getByRole('button', { name: '确认' }).tap()
    await expect(imeOverlay).toBeHidden()

    await expect(game.getByLabel('房间号')).toHaveValue('123456')
    await tapRotated(game.getByRole('button', { name: '关闭', exact: true }))
    await tapRotated(game.getByRole('button', { name: '创建房间', exact: true }))
    await tapRotated(game.getByRole('button', { name: '开始游戏', exact: true }))
    await expect(game.locator('.game')).toBeVisible()
    await expect(game.locator('.inhand .face')).toHaveCount(2)
    await tapRotated(game.getByRole('button', { name: '跟注 20', exact: true }))
    await expect(game.locator('.board .face:visible')).toHaveCount(3, { timeout: 10000 })

    // Repeated portrait <-> landscape rotations keep the same table and never lose board or hole cards.
    for (let i = 0; i < 3; i++) {
      await page.setViewportSize(landscape)
      await expect(page.locator('.landscape-viewport')).not.toHaveClass(/is-rotated/)
      await expect(page.locator('iframe')).toHaveCSS('transform', 'none')
      await expect(game.locator('.board .face:visible')).toHaveCount(3)
      await expect(game.locator('.inhand .face:visible')).toHaveCount(2)
      await page.setViewportSize(portrait)
      await expect(page.locator('.landscape-viewport.is-rotated')).toBeVisible()
      await expect(game.locator('.app')).toHaveCSS('width', '844px')
      await expect(game.locator('.board .face:visible')).toHaveCount(3)
      await expect(game.locator('.inhand .face:visible')).toHaveCount(2)
    }

    // In physical landscape, tapping an input edits inline without opening the portrait IME overlay.
    await page.setViewportSize(landscape)
    await game.getByRole('button', { name: '下注', exact: true }).tap()
    const raiseInput = game.getByLabel('下注金额')
    await raiseInput.tap()
    await expect(imeOverlay).toBeHidden()
    await expect(raiseInput).toBeFocused()
  } finally {
    await page.close()
  }
})
test('username ownership, sitting out and returning from home survive reload', async ({ browser, page }) => {
  const guest = await browser.newPage({ viewport: { width: 812, height: 375 } })
  try {
    const code = await create(page)
    const name = await page.locator('.entry.own .identity strong').innerText()
    await guest.goto('/')
    await login(guest, name, '错误密码')
    await expect(guest.getByRole('alert')).toContainText('密码错误')
    await join(guest, code, '新朋友')
    await button(guest, '暂时离开座位').click()
    await expect(page.locator('.roster')).toContainText('暂离')
    await expect(button(page, '开始游戏')).toBeDisabled()
    await guest.locator('.room-tools').getByRole('button', { name: '回到座位' }).click()
    await button(page, '开始游戏').click()
    await expect(guest.locator('.game')).toBeVisible()
    for (const [width, height] of [[568, 320], [812, 375], [932, 430]]) {
      await guest.setViewportSize({ width, height })
      expect(await guest.evaluate(() =>
        document.querySelector('.tools')!.getBoundingClientRect().left -
        document.querySelector('.room-tools')!.getBoundingClientRect().right,
      )).toBeGreaterThan(0)
    }
    await button(page, '暂时离开座位').click()
    await button(page, '确认暂离').click()
    await expect(page.locator('.actions').getByText('已暂离', { exact: true })).toBeVisible()
    await expect(guest.locator('.hero-seat .balance')).toContainText('1,010')
    await button(guest, '离开房间').click()
    await button(guest, '离开').click()
    await expect(button(guest, '重返房间 ' + code)).toBeVisible()
    await guest.reload()
    await button(guest, '重返房间 ' + code).click()
    await expect(guest.locator('.hero-seat .balance')).toContainText('1,010')
    await page.locator('.actions').getByRole('button', { name: '回到座位' }).click()
    await expect(page.locator('.next-hand')).toContainText('后开始下一手')
  } finally {
    await guest.close()
  }
})
test('online players request chips and the host reviews them without interrupting play', async ({ browser, page }) => {
  await page.setViewportSize({ width: 568, height: 320 })
  const guest = await browser.newPage({ viewport: { width: 812, height: 375 } })
  try {
    const code = await create(page, '2,000')
    await join(guest, code, '小满')
    await expect(guest.locator('.my-chips img')).toBeVisible()
    const request = async () => {
      await button(guest, '补充筹码').click()
      await button(guest, '申请补码').click()
      await expect(page.locator('.my-chips .rebuy-badge')).toHaveText('1')
      await expect(page.getByRole('alert')).toContainText('小满 申请补码 +2,000')
      await button(page, '补充筹码').click()
    }
    await request()
    await expect(dialog(page)).toContainText('小满')
    await expect(guest.locator('.entry.own')).toContainText('2,000')
    await button(page, '拒绝 小满').click()
    await expect(guest.getByRole('alert')).toContainText('拒绝')
    await button(page, '关闭').click()
    await request()
    await button(page, '通过 小满').click()
    await expect(guest.locator('.entry.own')).toContainText('4,000')
    await expect(page.locator('.rebuy-badge')).toHaveCount(0)
    await button(page, '关闭').click()
    await page.getByLabel('下一手间隔').selectOption({ label: '手动' })
    await button(page, '开始游戏').click()
    await expect(button(page, '跟注 10')).toBeVisible()
    await guest.locator('.my-profile .avatar').click()
    await expect(dialog(guest).locator('.seat-detail')).toBeVisible()
    await button(guest, '关闭').click()
    await expect(button(guest, '补充筹码')).toHaveCount(1)
    await expect(guest.locator('.my-profile .my-chips .chip-stack image').first()).toBeVisible()
    await request()
    await button(page, '通过 小满').click()
    await expect(guest.getByRole('alert')).toContainText('本手结束后到账')
    await expect(guest.locator('.my-profile .balance')).toHaveText('3,980')
    await button(page, '关闭').click()
    await button(page, '弃牌').click()
    await expect(guest.getByRole('alert')).toContainText('已到账')
    await expect(guest.locator('.my-profile .balance')).toHaveText('6,010')
  } finally {
    await guest.close()
  }
})
test('a busted player can request a refill from the zero balance', async ({ browser, page }) => {
  const guest = await browser.newPage({ viewport: { width: 568, height: 320 } })
  try {
    const code = await create(page, '2,000')
    const hostName = await page.locator('.entry.own .identity strong').innerText()
    await page.getByLabel('下一手间隔').selectOption({ label: '手动' })
    await join(guest, code, '补码玩家')
    await button(page, '开始游戏').click()
    let first = page, second = guest
    for (;;) {
      await button(first, '加注').click()
      await button(first, '全下').click()
      await button(first, '全下 2,000').click()
      await button(second, '全下 1,980').click()
      await expect(page.locator('.actions.after')).toBeVisible()
      await expect(page.locator('.game[data-settling]')).toHaveCount(0, { timeout: 12000 })
      if (await page.locator('.my-profile .balance').innerText() !== '2,000') break
      // A split pot leaves both players funded. The button rotates on the next deal.
      await button(page, '下一手').click()
      ;[first, second] = [second, first]
    }
    const loser = await page.locator('.my-profile .balance').innerText() === '0' ? page : guest
    await expect(loser.locator('.my-profile .balance')).toHaveText('0')
    await expect(loser.locator('.actions')).not.toContainText('申请补码')
    await expect(loser.locator('.my-profile .chip-stack image')).toHaveCount(0)
    await loser.locator('.my-profile .balance').click()
    await button(loser, '申请补码').click()
    if (loser !== page) await button(page, '补充筹码').click()
    await button(page, '通过 ' + (loser === page ? hostName : '补码玩家')).click()
    await button(page, '关闭').click()
    await expect(loser.locator('.my-profile .balance')).toHaveText('2,000')
    await expect(button(page, '下一手')).toBeEnabled()
  } finally {
    await guest.close()
  }
})
test('seat stacks and chip flights match blinds, calls, refunds and awards', async ({ browser, page }) => {
  const guest = await browser.newPage()
  try {
    const payouts: string[] = []
    for (const player of [page, guest]) {
      player.on('request', request => {
        const cue = new URL(request.url()).pathname.match(/^\/sounds\/(win|chip)\.wav$/)
        if (cue && request.resourceType() !== 'fetch') payouts.push((player === guest ? 'guest-' : 'host-') + cue[1])
      })
    }
    const code = await create(page, '2,000')
    await join(guest, code, '筹码测试')
    const flights = await page.evaluateHandle(() => {
      const transfers: Record<string, number[]> = {}
      new MutationObserver(records => {
        for (const record of records) for (const el of record.addedNodes) {
          if (!(el instanceof HTMLElement) || !el.dataset.transfer) continue
          const values = transfers[el.dataset.transfer] ??= []
          values.push(Number(el.dataset.value))
        }
      }).observe(document.body, { childList: true, subtree: true })
      return transfers
    })
    await button(page, '开始游戏').click()
    await expect(button(page, '跟注 10')).toBeVisible()
    await expect.poll(() => flights.jsonValue()).toEqual({ wager: [5, 5, 5, 5, 5, 5] })
    const stack = page.locator('.my-profile .chip-stack')
    await expect(stack.locator('image')).toHaveCount(13)
    await expect(stack.locator('image[data-value="5"]')).toHaveCount(3)
    await button(page, '跟注 10').click()
    await expect(stack.locator('image')).toHaveCount(11)
    await expect.poll(() => flights.jsonValue()).toEqual({ wager: Array(8).fill(5) })
    await button(guest, '过牌').click()
    await button(guest, '下注').click()
    await button(guest, '下注至 20').click()
    await button(page, '弃牌').click()
    await expect.poll(() => flights.jsonValue()).toEqual({
      wager: Array(12).fill(5), refund: Array(4).fill(5), award: [25, 5, 5, 5],
    })
    await expect(page.locator('.flying-chip')).toHaveCount(0)
    await expect(page.locator('.seat .chip-stack')).toHaveAttribute('data-amount', '2020')
    await expect.poll(() => payouts.slice().sort()).toEqual(['guest-chip', 'guest-win', 'host-chip'])
  } finally {
    await guest.close()
  }
})
test('players gift chips in the lobby, during a hand, and after settlement', async ({ browser, page }) => {
  await page.setViewportSize({ width: 568, height: 320 })
  const second = await browser.newPage({ viewport: { width: 844, height: 390 } })
  const change = (p: Page, amount: string) => p.locator('.chip-delta').filter({ hasText: amount })
  try {
    const code = await create(page, '2,000')
    await page.getByLabel('下一手间隔').selectOption('0')
    await join(second, code)
    const hostName = await page.locator('.entry.own .identity strong').innerText()

    await button(page, '赠送筹码给 青柠').click()
    await expect(dialog(page)).toContainText('青柠')
    await page.getByLabel('筹码数量').fill('2000')
    await expect(button(page, '确认赠送')).toBeDisabled()
    await page.getByLabel('筹码数量').fill('300')
    await button(page, '确认赠送').click()
    await expect(page.locator('.lobby .flying-chip').first()).toBeAttached()
    await Promise.all([page, second].flatMap((p) => [
      expect(change(p, '−300')).toBeVisible(),
      expect(change(p, '+300')).toBeVisible(),
    ]))
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(second.getByRole('alert')).toHaveCount(0)
    await expect(page.locator('.entry.own')).toContainText('1,700')
    await expect(second.locator('.entry.own')).toContainText('2,300')

    await button(page, '开始游戏').click()
    await expect(button(page, '跟注 10')).toBeVisible()
    await expect(page.locator('.chip-delta')).toHaveCount(0)
    await button(page, '查看 青柠').click()
    await button(page, '赠送筹码').click()
    await expect(dialog(page).getByRole('progressbar')).toHaveCount(0)
    await expect(page.locator('.hero-cards .turn-fuse')).toBeHidden()
    await page.getByLabel('筹码数量').fill('50')
    await button(page, '确认赠送').click()
    await Promise.all([
      expect(change(page, '−50')).toBeVisible(),
      expect(change(second, '+50')).toBeVisible(),
    ])
    await expect(page.locator('.my-profile .balance')).toHaveText('1,640')
    await expect(second.locator('.my-profile .balance')).toHaveText('2,330')
    await expect(page.locator('.pot')).toHaveText('30')
    await expect(button(page, '跟注 10')).toBeVisible()
    await button(page, '弃牌').click()
    await expect(second.locator('.my-profile')).toHaveClass(/won/)
    await expect(button(second, '查看 青柠')).toHaveAccessibleDescription(/本手赢得/)
    await Promise.all([
      expect(change(second, '−10')).toBeVisible(),
      expect(change(second, '+10')).toBeVisible(),
    ])
    await expect(second.locator('.chip-delta')).toHaveCount(0)
    await button(second, '查看 ' + hostName).click()
    await button(second, '赠送筹码').click()
    await second.getByLabel('筹码数量').fill('100')
    await button(second, '确认赠送').click()
    await expect(page.locator('.game .flying-chip').first()).toBeAttached()
    await Promise.all([
      expect(change(page, '+100')).toBeVisible(),
      expect(change(second, '−100')).toBeVisible(),
    ])
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(page.locator('.my-profile .balance')).toHaveText('1,740')
    await expect(second.locator('.my-profile .balance')).toHaveText('2,260')
  } finally {
    await second.close()
  }
})
async function checkLiveEffects(player: Page, street: number) {
  await expect(player.locator('.board .face:visible')).toHaveCount(street, { timeout: 10000 })
  const rank = Number(await player.locator('.face[data-hand-rank]').first().getAttribute('data-hand-rank'))
  await expect(player.locator('.my-state')).not.toContainText(HAND_NAMES[rank])
  const effect = [null, '02-foil', '02-foil', '03-rainbow', '06-glitch',
    '04-starry', '10-pearl', '05-fire', '07-orbit', '08-gold'][rank]
  const count = [0, 2, 4, 3, 5, 5, 5, 4, 5, 5][rank]
  await expect(player.locator('.felt')).toHaveAttribute('data-rank', String(rank || -1))
  if (!effect) {
    await expect(player.locator('.hand-hit')).toHaveCount(0)
    await expect(player.locator('.face[data-hit-rank]')).toHaveCount(0)
    return rank
  }
  const hits = player.locator(`.face[data-hand-rank="${rank}"] .hand-hit[data-phase="loop"][data-effect="${effect}"]`)
  await expect(hits).toHaveCount(count)
  await expect(player.locator('.hand-hit')).toHaveCount(count)
  await expect(player.locator('.seat .hand-hit')).toHaveCount(0)
  const first = hits.first()
  await expect(first).toBeVisible()
  if (rank === 2) {
    const delays = await hits.evaluateAll(nodes => nodes.map(node => getComputedStyle(node, '::before').animationDelay))
    expect(delays).toEqual(['0s', '0s', '0s', '0s'])
  }
  const dimensions = await first.evaluate(async (node) => {
    const url = getComputedStyle(node, '::before').backgroundImage
    const image = new Image()
    image.src = url.slice(5, -2)
    await image.decode()
    return [image.naturalWidth, image.naturalHeight]
  })
  expect(dimensions).toEqual([2304, 192])
  const frame = () => first.evaluate((node) => {
    const style = getComputedStyle(node, '::before')
    return style.backgroundPosition + style.boxShadow
  })
  const start = await frame()
  await expect.poll(frame).not.toBe(start)
  return rank
}

test('showing both cards works out of turn and after a fold, only for this hand', async ({ browser, page }) => {
  const guest = await browser.newPage({ viewport: { width: 568, height: 320 } })
  try {
    await join(guest, await create(page), '春风')
    await expect(page.locator('.roster')).toContainText('春风')
    await button(page, '开始游戏').click()
    await expect(button(page, '跟注 10')).toBeVisible()
    await expect(guest.locator('.inhand .card')).toHaveCount(2)
    const cards = await guest.locator('.inhand .card').evaluateAll(nodes => nodes.map(n => n.ariaLabel))
    await expect(page.locator('.reveal')).toHaveCount(0)
    await button(guest, '亮牌').click()
    await expect(button(guest, '已亮牌')).toBeDisabled()
    await expect(page.locator('.reveal .card')).toHaveCount(2)
    expect(await page.locator('.reveal .card').evaluateAll(nodes => nodes.map(n => n.ariaLabel))).toEqual(cards)
    await expect(guest.locator('.reveal')).toHaveCount(0)
    await expect(button(page, '跟注 10')).toBeEnabled()
    await button(page, '弃牌').click()
    for (const p of [page, guest]) {
      await expect(p.getByRole('timer')).toHaveText('3 秒')
      await expect(button(p, '下一手')).toHaveCount(0)
    }
    await button(page, '亮牌').click()
    await expect(guest.locator('.reveal .card')).toHaveCount(2)
    for (const p of [page, guest]) {
      await expect(p.locator('.game')).toHaveAttribute('data-hand', '2', { timeout: 8000 })
      await expect(button(p, '亮牌')).toBeEnabled()
      await expect(p.locator('.reveal')).toHaveCount(0)
    }
  } finally {
    await guest.close()
  }
})
// Random online deals can end with high card. Derive the expected effect from the
// five public winning cards, independently of the animation being checked.
async function winningRank(page: Page) {
  const best = page.locator('.game .best-card')
  await expect(best).toHaveCount(5)
  const labels = await best.evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')!))
  return scoreCategory(scoreCards(labels.map(label => {
    const suit = Object.keys(SUIT_GLYPH).find(key => SUIT_GLYPH[key] === label.at(-1))
    if (!suit) throw new Error('Unexpected showdown card ' + label)
    return label.slice(0, -1).replace('10', 'T') + suit
  })))
}

test('two guests, raise, call, reconnect, showdown and next hand', async ({ browser, page }) => {
  const second = await browser.newPage({ viewport: { width: 844, height: 390 } })
  const errors: string[] = []
  for (const p of [page, second]) {
    await p.emulateMedia({ reducedMotion: 'no-preference' })
    await watchBackgroundMusic(p)
  }
  for (const p of [page, second]) p.on('pageerror', (e) => errors.push(e.message))
  const code = await create(page)
  await join(second, code, '晨光')
  await page.getByLabel('下一手间隔').selectOption('0')
  await expect(second.locator('.room-settings')).toContainText('手动')
  await expect(second.getByLabel('下一手间隔')).toHaveCount(0)
  await expect(second.locator('.entry.own')).toContainText('经典小丑')
  await expect(page.locator('.roster')).toContainText('晨光')
  await button(page, '开始游戏').click()
  const hole = page.locator('.inhand .card')
  await expect(hole).toHaveCount(2)
  const own = await hole.evaluateAll((nodes) => nodes.map((n) => n.ariaLabel))
  await expect(second.locator('.seat .face')).toHaveCount(0)
  await expect(second.locator('.seat .opp-backs .opp-mini-back')).toHaveCount(2)
  await button(page, '加注').click()
  const amount = page.getByLabel('加注金额')
  await amount.fill('39')
  await expect(amount).toHaveAttribute('aria-invalid', 'true')
  await expect(button(page, '加注至 39')).toBeDisabled()
  await expect(page.locator('#raise-amount-help')).toContainText('40–1,000')
  await amount.fill('80')
  await expect(page.locator('#raise-amount-help')).toContainText('本次投入 70')
  await button(page, '加注至 80').click()
  await button(second, '跟注 60').click()
  await expect(page.locator('.board .card')).toHaveCount(3)
  const flop = await Promise.all([checkLiveEffects(page, 3), checkLiveEffects(second, 3)])
  for (const [index, p] of [page, second].entries()) {
    const rank = flop[index]
    const root = p.locator('html')
    await checkRankMusic(p, rank)
    await expect(root).toHaveAttribute('data-music-state', rank === 0 ? 'playing' : 'paused')
  }
  await page.reload()
  await expect(hole).toHaveCount(2, { timeout: 10000 })
  expect(await hole.evaluateAll((nodes) => nodes.map((n) => n.ariaLabel))).toEqual(own)
  expect(await checkLiveEffects(page, 3)).toBe(flop[0])
  for (let n = 0; n < 3; n++) {
    await button(second, '过牌').click()
    await button(page, '过牌').click()
    if (n === 2) {
      const lastCheck = page.locator('.game[data-settling] .my-profile [data-action="check"]')
      await expect(lastCheck).toBeVisible()
      await expect(page.locator('.game .won, .game .best-card')).toHaveCount(0)
      await expect(button(page, '下一手')).toBeEnabled()
      const effectVisible = await page.evaluate(() => new Promise<boolean>((resolve, reject) => {
        let start = 0
        let first: boolean | undefined
        function sample(now: number) {
          if (!document.querySelector('.game[data-settling]')) {
            start ||= now
            const hit = document.querySelector('.best-card .hand-hit[data-phase="loop"]')
            const visible = !!hit && getComputedStyle(hit).opacity === '1'
            first ??= visible
            if (first !== visible) return reject(new Error('Showdown effect changed during settlement'))
            if (now - start >= 2500) return resolve(first)
          }
          requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      }))
      expect(effectVisible).toBe((await winningRank(page)) > 0)
    }
    if (n < 2) {
      await Promise.all([checkLiveEffects(page, 4 + n), checkLiveEffects(second, 4 + n)])
      await page.screenshot({ path: test.info().outputPath('host-' + (4 + n) + '.png') })
      await second.screenshot({ path: test.info().outputPath('guest-' + (4 + n) + '.png') })
    }
  }
  const winnerRank = await winningRank(second)
  const winningEffects = async (p: Page) => {
    await expect(p.locator('.best-card')).toHaveCount(5)
    const cards = p.locator('.best-card:has(.hand-hit[data-phase="loop"])')
    if (winnerRank === 0) await expect(p.locator('.hand-hit, .face[data-hit-rank]')).toHaveCount(0)
    else await expect(cards.first()).toHaveAttribute('data-hit-rank', String(winnerRank))
    await expect(p.locator('.face:not(.best-card) .hand-hit')).toHaveCount(0)
    return cards.evaluateAll((nodes) => nodes.map((node) =>
      node.getAttribute('aria-label') + ':' + node.getAttribute('data-hit-rank')).sort())
  }
  expect(await winningEffects(page)).toEqual(await winningEffects(second))
  await expect(second.locator('.felt')).toHaveAttribute('data-rank', String(winnerRank || -1))
  await checkRankMusic(second, winnerRank)
  await expect(second.locator('.table-score .info-pill')).toHaveCount(0)
  await expect(second.locator('.seat .reveal .card')).toHaveCount(2)
  await second.locator('.seat').click()
  await expect(second.locator('.seat-dialog .card')).toHaveCount(0)
  await expect(second.locator('.seat-rates > span')).toHaveText(['近 1 手', '主动入池 100%', '翻前加注 100%'])
  await button(second, '关闭').click()
  await expect(page.locator('.pot')).toContainText('160')
  await button(page, '牌局记录').click()
  await expect(dialog(page)).toContainText('主池')
  await button(page, '关闭').click()
  await button(page, '下一手').click()
  await expect(button(second, '跟注 10')).toBeVisible()
  await button(second, '弃牌').click()
  await expect(page.locator('.my-profile')).toHaveClass(/won/)
  await expect(page.locator('.game .best-card')).toHaveCount(0)
  await button(page, '返回房间').click()
  await expect(page.locator('main.game')).toHaveCount(0)
  await expect(page.locator('main.lobby')).toHaveCount(1)
  await expect(button(page, '返回房间')).toHaveCount(0)
  await expect(button(page, '开始游戏')).toBeVisible()
  await expect(second.locator('main.game')).toHaveCount(0)
  await expect(second.locator('main.lobby')).toHaveCount(1)
  await button(page, '离开房间').click()
  await button(page, '离开').click()
  await expect(button(second, '添加陪练')).toBeVisible()
  await button(second, '添加陪练').click()
  await expect(second.locator('.roster .entry')).toHaveCount(2)
  await second.close()
  expect(errors).toEqual([])
})
test('practice mode disallows rebuy, removes busted bots from seats on next hand, and sweeps to victory with full restart', async ({ page }) => {
  // 3-player practice: deal order from dealer (seat 0 = hero) is [bot1, bot2, hero].
  // Hero gets As Ah, Bot1 gets Ks Kd (calls all-in and busts!), Bot2 gets 7c 2d (folds and survives to Hand 2).
  await setPracticeDeck(page, ['Ks', '7c', 'As', 'Kd', '2d', 'Ah', '5c', '3d', '8h', '9s', '6c', '4d', 'Tc', 'Jd'])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/')
  await login(page)
  await openSoloDialog(page)
  await button(page, '减少人数').click()
  await expect(dialog(page)).toContainText('不可补码')
  await button(page, '开始游戏').click()

  // Practice mode has NO rebuy button on player's balance.
  await expect(button(page, '补充筹码')).toHaveCount(0)
  await expect(page.locator('.my-profile .balance')).toHaveText('1,000')
  await expect(page.locator('.seat')).toHaveCount(2)
  await expect(page.locator('.seat .opp-backs')).toHaveCount(2)

  // Hand 1: Hero shoves all-in with AA -> Bot1 (KK) calls and busts; Bot2 (72o) folds.
  await button(page, '加注').click()
  await button(page, '全下').click()
  await button(page, '全下 1,000').click()

  await expect(page.locator('.table-callout[data-kind="eliminated"]')).toContainText('淘汰出局', { timeout: 8000 })
  await expect(page.locator('.table-callout[data-kind="eliminated"]')).toContainText('离桌 · 剩余 1 位陪练')
  await expect(page.locator('.seat.eliminated')).toHaveCount(1)
  await expect(page.locator('.seat.eliminated .last.is-eliminated')).toHaveText('已淘汰')
  await expect(page.locator('.seat.eliminated .balance')).toHaveText('0')
  await expect(button(page, '补码')).toHaveCount(0)

  // Hand 2 starts automatically: busted Bot1 is removed from the table, leaving Hero + Bot2 heads-up!
  await expect(page.locator('.game')).toHaveAttribute('data-hand', '2', { timeout: 16000 })
  await expect(page.locator('.seat')).toHaveCount(1)
  await expect(page.locator('.seat.eliminated')).toHaveCount(0)
  await expect(page.locator('.seat .opp-backs')).toHaveCount(1)

  // Live standings in 牌局记录 still keeps the eliminated bot with 已淘汰 badge.
  await button(page, '牌局记录').click()
  await expect(dialog(page)).toContainText('已淘汰')
  await button(page, '关闭').click()

  // Leave cleanly.
  await button(page, '离开房间').click()
  await button(page, '离开').click()
})

test('8-player practice removes busted bot to shrink 8->7 seats and 3-player full sweep celebrates all defeated rivals and restarts full table', async ({ page }) => {
  // Part A: True 8-player table (Hero + 7 bots).
  // Deal order from dealer (seat 0 = hero): [bot1..bot7, hero].
  // Bot1 (SB) gets Ks Kd; Bots 2..7 get offsuit trash and fold; Hero (BTN) gets As Ah and busts Bot1 on Hand 1.
  await setPracticeDeck(page, [
    'Ks', '7c', '7d', '7h', '8c', '8d', '9c', 'As',
    'Kd', '2d', '2h', '2s', '3h', '3s', '4h', 'Ah',
    '6c', '5s', '4d', '9h',
    '6d', 'Jc',
    '6h', '5d',
  ])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await login(page)
  await openSoloDialog(page)
  for (let i = 0; i < 4; i++) await button(page, '增加人数').click() // 4 -> 8 players
  await expect(dialog(page)).toContainText('8 人')
  await button(page, '开始游戏').click()
  await expect(page.locator('.seat')).toHaveCount(7)

  // Wait for hero's turn after bots 3..7 fold, then shove AA -> Bot1 calls with KK and busts!
  await expect(button(page, '加注')).toBeEnabled({ timeout: 15000 })
  await button(page, '加注').click()
  await button(page, '全下').click()
  await button(page, '全下 1,000').click()

  await expect(page.locator('.table-callout[data-kind="eliminated"]')).toContainText('离桌 · 剩余 6 位陪练', { timeout: 10000 })
  await expect(page.locator('.seat.eliminated')).toHaveCount(1)

  // Hand 2 automatically starts with only 7 players total (Hero + 6 remaining bots, zero dead seats)!
  await expect(page.locator('.game')).toHaveAttribute('data-hand', '2', { timeout: 16000 })
  await expect(page.locator('.seat')).toHaveCount(6)
  await expect(page.locator('.seat.eliminated')).toHaveCount(0)

  // Verify shrunken 7-player table fits cleanly across desktop, medium, and phone landscape viewports.
  for (const [width, height] of [[1440, 900], [1100, 580], [844, 390], [568, 320]] as const) {
    await page.setViewportSize({ width, height })
    const overflow = await page.evaluate(() => ({
      x: document.documentElement.scrollWidth - innerWidth,
      y: document.documentElement.scrollHeight - innerHeight,
    }))
    expect(overflow.x, `${width}x${height} x`).toBeLessThanOrEqual(1)
    expect(overflow.y, `${width}x${height} y`).toBeLessThanOrEqual(1)
  }

  await page.setViewportSize({ width: 1280, height: 720 })
  await button(page, '离开房间').click()
  await button(page, '离开').click()

  // Part B: Full multi-hand sweep (3 players -> 2 players -> Victory with all 2 rivals -> restart restores 3 players).
  const deck1 = ['Ks', '7c', 'As', 'Kd', '2d', 'Ah', '5c', '3d', '8h', '9s', '6c', '4d', 'Tc', 'Jd']
  const deck2 = ['As', 'Ks', 'Ah', 'Kd', '5c', '3d', '8h', '9s', '6c', '4d', 'Tc', 'Jd']
  await page.evaluate(
    ([d1, d2]) => {
      const suits = ['s', 'h', 'd', 'c']
      const ranks = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A']
      const full = suits.flatMap((s) => ranks.map((r) => r + s))
      const planFor = (want: string[]) => {
        const order = [...want, ...full.filter((c) => !want.includes(c))]
        const deck = full.slice()
        const picks: number[] = []
        for (let n = deck.length - 1; n > 0; n--) {
          const i = deck.indexOf(order[n])
          picks.push(i)
          ;[deck[n], deck[i]] = [deck[i], deck[n]]
        }
        return picks
      }
      const plans = [planFor(d1), planFor(d2)]
      let handIdx = 0
      const w = window as unknown as { __origRand?: typeof crypto.getRandomValues }
      const original = w.__origRand ?? crypto.getRandomValues.bind(crypto)
      w.__origRand = original
      crypto.getRandomValues = <T extends ArrayBufferView>(target: T): T => {
        if (target instanceof Uint8Array && target.length === 72 && handIdx < plans.length) {
          target.fill(0)
          target.set(plans[handIdx++])
          return target
        }
        return original(target)
      }
    },
    [deck1, deck2] as const,
  )
  await openSoloDialog(page)
  await button(page, '减少人数').click() // 3 players (Hero + 2 bots)
  await button(page, '开始游戏').click()
  await expect(page.locator('.seat')).toHaveCount(2)

  // Hand 1: shove AA, Bot1 busts, Bot2 survives.
  await button(page, '加注').click()
  await button(page, '全下').click()
  await button(page, '全下 1,000').click()
  await expect(page.locator('.table-callout[data-kind="eliminated"]')).toContainText('剩余 1 位陪练', { timeout: 8000 })

  // Hand 2: Bot1 has left the table -> only 1 opponent seat (heads-up)!
  await expect(page.locator('.game')).toHaveAttribute('data-hand', '2', { timeout: 16000 })
  await expect(page.locator('.seat')).toHaveCount(1)
  await expect(page.locator('.seat.eliminated')).toHaveCount(0)

  // Hand 2: Hero shoves or calls all-in with AA vs Bot2's KK -> Full Sweep Victory!
  const raiseBtn = button(page, '加注')
  const callBtn = page.getByRole('button', { name: /^(跟注|全下) / })
  await expect(raiseBtn.or(callBtn).first()).toBeVisible({ timeout: 8000 })
  if (await raiseBtn.isEnabled().catch(() => false)) {
    await raiseBtn.click()
    await button(page, '全下').click()
    await page.getByRole('button', { name: /^全下 / }).click()
  } else {
    await callBtn.click()
  }

  // Victory overlay counts ALL 2 eliminated bots (including Bot1 who already left after Hand 1)!
  const overlay = page.locator('.practice-outcome.is-victory')
  await expect(overlay).toBeVisible({ timeout: 14000 })
  await expect(overlay).toContainText('清台胜利！')
  await expect(overlay).toContainText('你赢光了全部 2 位陪练的筹码')
  await expect(overlay).toContainText('3,000')
  await expect(overlay).toContainText('2 位')
  await expect(overlay.locator('.outcome-defeated .outcome-rival')).toHaveCount(2)

  // Clicking 重开一局 restores the original 3-player table (2 opponent seats), NOT 2-player heads-up!
  await overlay.getByRole('button', { name: '重开一局' }).click()
  await expect(overlay).toHaveCount(0)
  await expect(page.locator('.game')).toHaveAttribute('data-hand', '1')
  await expect(page.locator('.seat')).toHaveCount(2)
})

test('practice victory celebration triggers after winning all bots chips and restarts with fresh random bots', async ({ page }) => {
  // 2-player practice: order from dealer (hero seat 0) is [bot, hero].
  // Bot gets Ks Kd, Hero gets As Ah -> Hero shoves all-in, Bot calls and loses all 1,000 chips -> Victory!
  await setPracticeDeck(page, ['Ks', 'As', 'Kd', 'Ah', '5c', '2d', '8c', '9h', '6c', '4s', '3c', 'Td'])
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await login(page)
  await openSoloDialog(page)
  await button(page, '减少人数').click()
  await button(page, '减少人数').click()
  await button(page, '开始游戏').click()

  const firstBotName = await page.locator('.seat .player-name').textContent()
  expect(firstBotName).toBe('黑桃七')

  await button(page, '加注').click()
  await button(page, '全下').click()
  await button(page, '全下 1,000').click()

  // During all-in runout, victory overlay and restart button must NOT spoil the result early!
  await page.locator('.game[data-settling]').waitFor({ state: 'visible' })
  await expect(page.locator('.practice-outcome')).toHaveCount(0)
  await expect(button(page, '重开一局')).toHaveCount(0)

  // Once settled, victory celebration launches with Royal Gold felt and champion plaque!
  const overlay = page.locator('.practice-outcome.is-victory')
  await expect(overlay).toBeVisible({ timeout: 14000 })
  await expect(page.locator('.felt')).toHaveAttribute('data-rank', '9')
  await expect(overlay).toContainText('清台胜利！')
  await expect(overlay).toContainText('2,000')
  await expect(overlay).toContainText('1 位')

  // Verify the victory card fits cleanly inside desktop and compact phone landscape viewports.
  for (const [width, height] of [[1440, 900], [844, 390], [568, 320]] as const) {
    await page.setViewportSize({ width, height })
    const fit = await overlay.locator('.outcome-card').evaluate((card) => {
      const r = card.getBoundingClientRect()
      return {
        fitsX: r.left >= -1 && r.right <= innerWidth + 1,
        fitsY: r.top >= -1 && r.bottom <= innerHeight + 1,
        noOverflow: card.scrollHeight <= card.clientHeight + 2,
      }
    })
    expect(fit, `${width}x${height}`).toEqual({ fitsX: true, fitsY: true, noOverflow: true })
  }

  // Dismiss overlay via 查看牌桌 -> bottom bar still shows 返回大厅 & 重开一局 (no 补码 / 练习设置).
  await page.setViewportSize({ width: 1280, height: 720 })
  await button(page, '查看牌桌').click()
  await expect(overlay).toHaveCount(0)
  await expect(button(page, '重开一局')).toBeVisible()
  await expect(button(page, '返回大厅')).toBeVisible()
  await expect(button(page, '补码')).toHaveCount(0)
  await expect(button(page, '练习设置')).toHaveCount(0)

  // Switch RNG before restarting -> 重开一局 starts a brand-new Hand 1 with a freshly rolled random bot!
  await page.evaluate(() => { Math.random = () => 0 })
  await button(page, '重开一局').click()
  await expect(page.locator('.game')).toHaveAttribute('data-hand', '1')
  await expect(page.locator('.seat .player-name')).toHaveText('薄荷汽水')
  await expect(page.locator('.my-profile .balance')).toHaveText('990')
  await expect(page.locator('.seat .balance')).toHaveText('980')
})

test('practice defeat shows loss overlay without rebuy, returns home with manual rejoin, and supports random restart', async ({ page }) => {
  await setPracticeDeck(page, ['As', '7d', 'Ah', '2c', '5c', 'Ad', '8d', '9c', '6c', 'Kd', '3c', 'Ac'])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const code = await create(page)
  await button(page, '离开房间').click()
  await button(page, '离开').click()
  await openSoloDialog(page)
  await button(page, '减少人数').click()
  await button(page, '减少人数').click()
  await button(page, '开始游戏').click()
  await button(page, '加注').click()
  await button(page, '全下').click()
  await button(page, '全下 1,000').click()

  // Defeat overlay appears with no rebuy option.
  const defeat = page.locator('.practice-outcome.is-defeat')
  await expect(defeat).toBeVisible()
  await expect(defeat).toContainText('筹码已输光')
  await expect(button(page, '补充筹码')).toHaveCount(0)
  await expect(button(page, '补码')).toHaveCount(0)
  await expect(button(page, '返回房间')).toHaveCount(0)

  // Dismiss defeat overlay to verify bottom action bar buttons across all desktop/phone viewports.
  await button(page, '查看牌桌').click()
  await expect(defeat).toHaveCount(0)
  await expect(button(page, '重开一局')).toBeVisible()
  for (const [width, height, font, maxWidth] of [
    [1440, 900, 16, 152],
    [844, 390, 14, 145],
    [740, 360, 14, 134],
    [568, 320, 14, 116],
  ]) {
    await page.setViewportSize({ width, height })
    const result = button(page, '返回大厅')
    await expect(result).toHaveCSS('font-size', font + 'px')
    const box = (await result.boundingBox())!
    expect(box.width).toBeLessThanOrEqual(maxWidth)
    if (height === 900) expect(box).toMatchObject({ width: 152, height: 44 })
    const issues = await page.locator('.tools .tool, .room-tools .tool, .actions.after button').evaluateAll(nodes =>
      nodes.filter(node => {
        const rect = node.getBoundingClientRect()
        const x = rect.left + rect.width / 2
        const y = rect.top + rect.height / 2
        return (node.matches('.actions.after button') && node.scrollWidth > node.clientWidth + 1) ||
          [-21, 21].some(offset => !node.contains(document.elementFromPoint(x, y + offset)) ||
            !node.contains(document.elementFromPoint(x + offset, y)))
      }).map(node => node.getAttribute('aria-label') || node.textContent)
    )
    expect(issues, width + 'x' + height).toEqual([])
  }
  await button(page, '返回大厅').click()
  await expect(button(page, '创建房间')).toBeVisible()
  await expect(page.locator('.lobby')).toHaveCount(0)
  await button(page, '重返房间 ' + code).click()
  await expect(page.locator('.room-heading b')).toHaveText(code)
})

test('busted all-in hides defeat overlay during runout and restarts cleanly on 重开一局', async ({ page }) => {
  await setPracticeDeck(page, ['As', '7d', 'Ah', '2c', '5c', 'Ad', '8d', '9c', '6c', 'Kd', '3c', 'Ac'])
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await login(page)
  await openSoloDialog(page)
  await button(page, '减少人数').click()
  await button(page, '减少人数').click()
  await button(page, '开始游戏').click()
  await button(page, '加注').click()
  await button(page, '全下').click()
  await button(page, '全下 1,000').click()
  await page.locator('.game[data-settling]').waitFor({ state: 'visible' })
  await expect(page.locator('.actions.waiting')).toHaveText('已全下')
  await expect(page.locator('.practice-outcome')).toHaveCount(0)
  await expect(button(page, '重开一局')).toHaveCount(0)
  await expect(page.locator('.next-hand')).toHaveCount(0)

  const defeat = page.locator('.practice-outcome.is-defeat')
  await expect(defeat).toBeVisible({ timeout: 14000 })
  await page.evaluate(() => { Math.random = () => 0 })
  await defeat.getByRole('button', { name: '重开一局' }).click()
  await expect(defeat).toHaveCount(0)
  await expect(page.locator('.game')).toHaveAttribute('data-hand', '1')
  await expect(page.locator('.seat .player-name')).toHaveText('薄荷汽水')
  await expect(page.locator('.my-profile .balance')).toHaveText('990')
})

test('settings and leaderboard share the pixel window frame across landscape sizes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const rows = previewRankings('test_0917')
  await page.route('**/leaderboard', (route) => route.fulfill({ json: rows }))
  await page.goto('/')
  await login(page, 'test_0917')
  await expect(button(page, '历史盈亏榜')).toBeVisible()
  for (const [width, height] of [[1440, 900], [1100, 580], [844, 390], [568, 320]]) {
    await page.setViewportSize({ width, height })
    for (const [name, file] of [['游戏设置', 'settings'], ['历史盈亏榜', 'leaderboard']]) {
      await button(page, name).click()
      const modal = page.getByRole('dialog', { name })
      await expect(modal).toBeInViewport({ ratio: 0.99 })
      await expect(modal.locator('.panel')).toHaveCSS('border-top-width', '0px')
      expect(await modal.evaluate(el => getComputedStyle(el, '::after').clipPath)).toMatch(/^polygon/)
      if (name === '历史盈亏榜') {
        await expect(modal.locator('tr.is-me')).toContainText('+8,297')
        const alignment = await modal.locator('.ranking-table').evaluate(table => {
          const center = (rect: DOMRect) => rect.left + rect.width / 2
          const axis = center(table.querySelector('thead th')!.getBoundingClientRect())
          return [...table.querySelectorAll('[data-rank]')].map(cell => {
            const number = cell.querySelector('span')!.getBoundingClientRect()
            const cup = cell.querySelector('svg')?.getBoundingClientRect()
            return Math.abs(center(number) - axis) < 0.5 &&
              (!cup || (cup.left >= cell.getBoundingClientRect().left && cup.right < number.left))
          })
        })
        expect(alignment).toEqual(rows.map(() => true))
      } else {
        await expect(modal.locator('.endpoint input')).toBeVisible()
      }
      const content = modal.locator(name === '历史盈亏榜' ? '.records-scroll' : '.panel')
      expect(await content.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
      await page.screenshot({ path: `.local/previews/windows/${file}-${width}.png` })
      if (name === '历史盈亏榜') {
        const mine = modal.locator('tr.is-me')
        await expect(mine.locator('.avatar')).toBeVisible()
        await mine.click()
        const detail = modal.getByRole('region', { name: 'test_0917的战绩' })
        await expect(detail.getByText('摊牌牌型')).toBeInViewport()
        await expect(detail.locator('[data-tier="8"]')).toHaveText('同花顺1')
        await expect(mine.getByRole('button')).toHaveAttribute('aria-expanded', 'true')
        expect(await content.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
        await page.screenshot({ path: `.local/previews/windows/leaderboard-details-${width}.png` })
        const last = modal.locator('.ranking-row').last()
        await last.click()
        await expect(detail).not.toBeVisible()
        await expect(modal.getByText('个人纪录')).toBeInViewport()
        await last.getByRole('button').press('Enter')
        await expect(modal.locator('.ranking-details')).toHaveCount(0)
        await content.evaluate(el => { el.scrollTop = el.scrollHeight })
        await expect(modal.getByRole('columnheader', { name: '累计盈亏' })).toBeInViewport()
        await expect(modal.locator('tbody tr').last()).toBeInViewport()
      }
      await page.keyboard.press('Escape')
      await expect(modal).not.toBeVisible()
    }
  }
})

test('practice session, settings and keyboard dismissal', async ({ page }) => {
  await page.goto('/')
  await login(page)
  await expect(button(page, '创建房间')).toBeVisible()
  await expect(button(page, '单人练习')).toHaveCount(0)
  for (const [width, height, expectedTitle, expectedBody] of [
    [1440, 900, '24px', '16px'],
    [1100, 580, '20px', '16px'],
    [844, 390, '18px', '14px'],
  ] as const) {
    await page.setViewportSize({ width, height })
    await button(page, '游戏设置').click()
    const modal = dialog(page)
    await expect(modal).toBeVisible()
    const sizes = await modal.evaluate((el) => {
      const fs = (sel: string) => getComputedStyle(el.querySelector(sel)!).fontSize
      const iconW = (sel: string) => Math.round(el.querySelector(sel)!.getBoundingClientRect().width)
      return {
        title: fs('.modal-title h2'),
        volumeLabel: fs('.volume-setting'),
        volumeValue: fs('.volume-setting .volume-value'),
        switchLabel: fs('.settings-switches .setting'),
        packLabel: fs('.settings-pack'),
        packSelect: fs('.settings-pack select'),
        serverLabel: fs('.endpoint .subhead'),
        serverInput: fs('.endpoint input'),
        icons: [
          iconW('.volume-setting svg'),
          iconW('.settings-switches .setting svg'),
          iconW('.settings-pack svg'),
          iconW('.endpoint .subhead svg'),
        ],
      }
    })
    expect(sizes.title, `${width}x${height} title`).toBe(expectedTitle)
    for (const [key, val] of Object.entries(sizes)) {
      if (key === 'title' || key === 'icons') continue
      expect(val, `${width}x${height} ${key}`).toBe(expectedBody)
    }
    expect(new Set(sizes.icons).size, `${width}x${height} icon widths`).toBe(1)
    await page.keyboard.press('Escape')
    await expect(modal).not.toBeVisible()
  }
  await page.setViewportSize({ width: 844, height: 390 })
  await button(page, '游戏设置').click()
  await page.getByRole('switch', { name: '动态效果' }).click()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).not.toBeVisible()
  await startPractice(page)
  await expect(page.locator('.local-game')).toHaveText('单人练习')
  await expect(page.locator('.code')).toHaveCount(0)
  await expect(page.locator('.seat')).toHaveCount(3)
  await button(page, '弃牌').click()
  await expect(page.getByRole('timer')).toBeVisible({ timeout: 30000 })
  await button(page, '练习设置').click()
  await expect(page.locator('.entry')).toHaveCount(4)
  await page.getByRole('button', { name: /^移除 / }).first().click()
  await expect(page.locator('.entry')).toHaveCount(3)
})

test('practice chooses the seat count and redraws opponents for a new room', async ({ page }) => {
  await page.goto('/')
  await login(page)
  const names = page.locator('.seat .player-name')
  for (const [roll, opponent] of [[0.999, '黑桃七'], [0, '薄荷汽水']] as const) {
    await page.evaluate((roll) => { Math.random = () => roll }, roll)
    await openSoloDialog(page)
    const fewer = button(page, '减少人数')
    await fewer.click()
    await fewer.click()
    await expect(fewer).toBeDisabled()
    await expect(dialog(page)).toContainText('你和 1 位随机陪练')
    await button(page, '开始游戏').click()
    await expect(names).toHaveText([opponent])
    await button(page, '弃牌').click()
    await expect(page.locator('.game')).toHaveAttribute('data-hand', '2', { timeout: 8000 })
    await expect(names).toHaveText([opponent])
    await button(page, '离开房间').click()
    await button(page, '离开').click()
  }

  await openSoloDialog(page)
  const more = button(page, '增加人数')
  for (let i = 4; i < MAX_SEATS; i++) await more.click()
  await expect(more).toBeDisabled()
  await button(page, '开始游戏').click()
  await expect(names).toHaveCount(MAX_SEATS - 1)
  expect((await names.allTextContents()).sort()).toEqual(
    BOT_PROFILES.slice(1, MAX_SEATS).map((p) => p.name).sort(),
  )
  const avatars = await page.locator('.seat img.avatar').evaluateAll((nodes) =>
    nodes.map((n) => n.getAttribute('src')?.match(/^\/art\/([a-z]+)\.png$/)?.[1]),
  )
  expect(new Set(avatars).size).toBe(MAX_SEATS - 1)
  for (const id of avatars) expect(SKILL_JOKERS).toContain(id)
})

test('modal controls do not select adjacent labels on rapid clicks while keeping text areas selectable', async ({ page }) => {
  await page.goto('/')
  await login(page)
  await openSoloDialog(page)
  const modal = dialog(page)
  await expect(modal).toBeVisible()

  const more = modal.getByRole('button', { name: '增加人数' })
  const box = await more.boundingBox()
  expect(box).not.toBeNull()
  const cx = box!.x + box!.width / 2
  const cy = box!.y + box!.height / 2

  await page.mouse.click(cx, cy, { clickCount: 2 })
  await page.mouse.click(cx, cy, { clickCount: 3 })
  expect(await page.evaluate(() => {
    const sel = window.getSelection()
    return { text: sel?.toString() ?? '', collapsed: sel ? sel.isCollapsed : true }
  })).toEqual({ text: '', collapsed: true })

  const label = modal.locator('.field-row > span').nth(1)
  const labelBox = await label.boundingBox()
  expect(labelBox).not.toBeNull()
  await page.mouse.move(labelBox!.x - 4, labelBox!.y + labelBox!.height / 2)
  await page.mouse.down()
  await page.mouse.move(labelBox!.x + labelBox!.width + 4, labelBox!.y + labelBox!.height / 2)
  await page.mouse.up()
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('')

  await modal.locator('.modal-title .tool').click()
  await page.locator('footer .version').click()
  await expect(modal).toBeVisible()
  expect(await modal.locator('.release-list').evaluate((el) => getComputedStyle(el).userSelect)).toBe('text')

  await modal.locator('.modal-title .tool').click()
  await button(page, '加入房间').click()
  await expect(modal).toBeVisible()
  expect(await modal.locator('input').evaluate((el) => getComputedStyle(el).userSelect)).toBe('text')
})

async function dealPracticeHand(page: Page, flopCard: string) {
  const prefix = ['2s', '3s', '4s', 'As', '2h', '3h', '4h', 'Kd', '5c', flopCard, '8d', '9c', '6c', 'Ad', '7c', 'Ac']
  await setPracticeDeck(page, prefix)
}

test('preflop pocket pair activates foil and rank music immediately, and showdown switches BGM, felt, and cards to winner', async ({ page }) => {
  await watchBackgroundMusic(page)
  // 2-player practice: order from dealer left is [bot (seat 1), hero (seat 0)].
  // Bot gets 6d 3d (checks preflop vs limp, makes Flush on river); Hero gets As Ah (pocket pair preflop!).
  // Board: 2d 7d 9c | 4s | Td -> Bot wins at showdown with Flush (rank 5), Hero has Pair (rank 1).
  await setPracticeDeck(page, ['6d', 'As', '3d', 'Ah', '5c', '2d', '7d', '9c', '6c', '4s', '8c', 'Td'])
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await login(page)
  await openSoloDialog(page)
  await button(page, '减少人数').click()
  await button(page, '减少人数').click()
  await button(page, '开始游戏').click()

  // Immediately on preflop deal, pocket pair triggers foil, felt rank 1, and rank-1 BGM!
  await expect(page.locator('.inhand .face[data-hit-rank="1"] .hand-hit[data-effect="02-foil"]')).toHaveCount(2)
  await expect(page.locator('.felt')).toHaveAttribute('data-rank', '1')
  await checkRankMusic(page, 1)

  // Call or check through all streets until showdown completes (never folding or going all-in).
  const action = page.locator('.actions.moves button.blue')
  while (await page.locator('.best-card').count() < 5) {
    if (await action.isVisible()) await action.click()
    await page.waitForTimeout(150)
  }

  // At showdown, cards, felt, and BGM all switch immediately to the winner's Flush (rank 5).
  await expect(page.locator('.game[data-settling]')).toHaveCount(0, { timeout: 12000 })
  await expect(page.locator('.best-card')).toHaveCount(5, { timeout: 10000 })
  await expect(page.locator('.seat .reveal .face[data-hit-rank="5"] .hand-hit[data-effect="04-starry"]')).toHaveCount(2)
  await expect(page.locator('.board .face[data-hit-rank="5"] .hand-hit[data-effect="04-starry"]')).toHaveCount(3)
  await expect(page.locator('.inhand .hand-hit')).toHaveCount(0)
  await expect(page.locator('.felt')).toHaveAttribute('data-rank', '5')
  await checkRankMusic(page, 5)
})

test('flopped flush starts the flush theme from its first beat', async ({ page }) => {
  await watchBackgroundMusic(page)
  await setPracticeDeck(page, ['2s', '3s', '4s', 'As', '2h', '3h', '4h', 'Ks', '5c', 'Js', '8s', '6s'])
  await page.goto('/')
  await login(page)
  await startPractice(page)
  await button(page, '跟注 20').click()
  expect(await checkLiveEffects(page, 3)).toBe(5)
  await checkRankMusic(page, 5)
  expect(Number(await page.locator('html').getAttribute('data-rank-music-loop-end'))).toBeCloseTo(64 * 60 / 174, 1)
})

test('two pair uses the same synchronized foil on both pairs', async ({ page }) => {
  await watchBackgroundMusic(page)
  await setPracticeDeck(page, ['2s', '3s', '4s', 'As', '2h', '3h', '4h', 'Kd', '5c', 'Ah', '8d', '9c', '6c', 'Kc'])
  await page.goto('/')
  await login(page)
  await startPractice(page)
  await button(page, '跟注 20').click()
  expect(await checkLiveEffects(page, 3)).toBe(1)
  await checkRankMusic(page, 1)
  await button(page, '过牌').click()
  expect(await checkLiveEffects(page, 4)).toBe(2)
  await checkRankMusic(page, 2)
})

test('high card stays plain without card effects before the first pair on the turn', async ({ page }) => {
  await dealPracticeHand(page, 'Jh')
  await watchBackgroundMusic(page)
  const cues: string[] = []
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (path.startsWith('/sounds/hand-')) cues.push(path)
  })
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.goto('/')
  await login(page)
  await startPractice(page)
  await button(page, '跟注 20').click()
  expect(await checkLiveEffects(page, 3)).toBe(0)
  await expect(page.locator('.face[data-hit-rank="0"]')).toHaveCount(0)
  await checkRankMusic(page, 0)
  await expect(page.locator('html')).toHaveAttribute('data-music-starts', '1')
  await page.screenshot({ path: test.info().outputPath('high-card.png') })
  await button(page, '过牌').click()
  expect(await checkLiveEffects(page, 4)).toBe(1)
  await expect(page.locator('.inhand .hand-hit[data-effect="02-foil"]')).toBeVisible()
  await checkRankMusic(page, 1)
  expect(cues).toEqual(['/sounds/hand-1.wav'])
  await page.screenshot({ path: test.info().outputPath('first-pair.png') })
})

test('made hands animate their contributing cards and play a different cue when they improve', async ({ page }) => {
  await dealPracticeHand(page, 'Ah')
  await watchBackgroundMusic(page)
  const cues: string[] = []
  page.on('request', (request) => {
    const cue = new URL(request.url()).pathname.match(/^\/sounds\/(hand-\d+)\.wav$/)?.[1]
    if (cue) cues.push(cue)
  })
  await page.goto('/')
  await login(page)
  await startPractice(page)
  await expect(page.locator('.inhand .card')).toHaveCount(2)
  await expect(page.locator('.card[data-hit-rank]')).toHaveCount(0)
  const phases = await page.locator('.inhand .face[aria-label="A♠"]').evaluateHandle((card) => {
    const log: string[] = []
    new MutationObserver(() => log.push(card.getAttribute('data-stage') ?? 'plain'))
      .observe(card, { attributes: true, attributeFilter: ['data-stage'] })
    return log
  })
  const firstFrame = await page.evaluateHandle(() => {
    const started: Record<number, boolean> = {}
    type Track = { _src: string; playing(): boolean }
    const howler = (window as typeof window & { Howler: { _howls: Track[] } }).Howler
    const board = document.querySelector('.board')!
    // Observe the actual flip, independently of React's rank update.
    new MutationObserver(() => {
      const faces = board.querySelectorAll('.face')
      for (const [index, rank] of [[0, 1], [3, 3], [4, 7]]) {
        const face = faces[index]
        if (rank in started || !face || getComputedStyle(face).visibility !== 'visible') continue
        const hit = face.querySelector('.hand-hit')
        started[rank] = !!hit && getComputedStyle(hit).visibility === 'visible' &&
          getComputedStyle(hit).opacity === '1' && getComputedStyle(hit, '::before').animationName === 'hand-loop' &&
          howler._howls.some(t => t._src === `/sounds/rank-music-v2-${rank}.mp3` && t.playing())
      }
    }).observe(board, { subtree: true, attributes: true, attributeFilter: ['style'] })
    return started
  })
  await button(page, '跟注 20').click()

  for (const [rank, count] of [[1, 2], [3, 3], [7, 4]]) {
    if (rank === 7) {
      await page.waitForFunction(() => document.querySelector('.river-slot .back')?.checkVisibility({ visibilityProperty: true }), null, { timeout: 10000 })
      await expect(page.locator('.river-slot .face')).toBeHidden()
      await expect(page.locator('.felt')).toHaveAttribute('data-rank', '3')
      await checkRankMusic(page, 3)
      await expect(page.locator('.river-slot .face')).toBeVisible()
      await expect(page.locator('.river-slot .back')).toBeHidden()
    }
    await expect(page.locator('.board .face:visible')).toHaveCount(rank === 1 ? 3 : rank === 3 ? 4 : 5, { timeout: 10000 })
    const made = page.locator(`.card[data-hit-rank="${rank}"]`)
    await expect(made.locator('.hand-hit')).toHaveCount(count)
    await expect(made.locator('[data-phase="loop"]')).toHaveCount(count)
    await checkRankMusic(page, rank)
    expect(await firstFrame.evaluate((started, rank) => started[rank], rank)).toBe(true)
    await expect(page.locator('.inhand .hand-hit')).toBeVisible()
    expect(await phases.evaluate((log) => log.splice(0))).toEqual(rank === 1 ? ['loop'] : ['plain', 'loop'])
    await expect(made.locator('.hand-hit').first()).toHaveAttribute('data-effect',
      rank === 1 ? '02-foil' : rank === 3 ? '03-rainbow' : '05-fire')
    await page.screenshot({ path: test.info().outputPath('hand-' + rank + '.png') })
    if (rank === 7) {
      await page.setViewportSize({ width: 844, height: 390 })
      await page.screenshot({ path: test.info().outputPath('mobile-quads.png') })
    }
    await expect(page.locator('.card[data-hand-rank]')).toHaveCount(5)
    await expect(page.getByRole('img', { name: 'K♦', exact: true })).not.toHaveAttribute('data-hit-rank')
    if (rank < 7) await button(page, '过牌').click()
  }
  await expect.poll(() => cues).toEqual(['hand-1', 'hand-3', 'hand-7'])
  await button(page, '更多').click()
  await button(page, '游戏设置').click()
  await page.getByRole('switch', { name: '动态效果' }).click()
  await expect(page.locator('.hand-hit')).toHaveCount(0)
  await expect(page.locator('.card[data-hit-rank="7"]')).toHaveCount(4)
})

test('the felt follows confirmed hands and returns to default on the next deal', async ({ page }) => {
  await dealPracticeHand(page, 'Ah')
  await page.goto('/')
  await login(page)
  await startPractice(page)
  const felt = page.locator('.felt')
  await expect(felt).toHaveAttribute('data-rank', '-1')
  await button(page, '跟注 20').click()
  for (const rank of ['1', '3', '7']) {
    await expect(felt).toHaveAttribute('data-rank', rank, { timeout: 12000 })
    await page.getByRole('button', { name: /^(过牌|跟注)/ }).click()
  }
  await expect(page.getByRole('timer')).toBeVisible({ timeout: 20000 })
  await expect(felt).toHaveAttribute('data-rank', '7')
  await expect(page.locator('.game')).toHaveAttribute('data-hand', '2', { timeout: 8000 })
  await expect(page.locator('.board .face')).toHaveCount(0)
  const nextHole = await page.locator('.inhand .face').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')?.slice(0, -1)))
  const pocketPair = nextHole.length === 2 && nextHole[0] === nextHole[1]
  await expect(felt).toHaveAttribute('data-rank', pocketPair ? '1' : '-1')
})

async function checkRankMusic(page: Page, rank: number) {
  const root = page.locator('html')
  if (rank === 0) {
    await expect(root).toHaveAttribute('data-music-state', 'playing')
    await expect(root).not.toHaveAttribute('data-rank-music-state', 'playing')
    return
  }
  await expect.poll(() => page.evaluate(() => {
    type Track = { _src: string; playing(): boolean }
    const tracks = (window as typeof window & { Howler: { _howls: Track[] } }).Howler._howls
    return tracks.filter(t => t._src.includes('/rank-music-') && t.playing()).map(t => t._src)
  })).toEqual([`/sounds/rank-music-v2-${rank}.mp3`])
  await expect(root).toHaveAttribute('data-rank-music-state', 'playing')
  await expect(root).toHaveAttribute('data-rank-music-offset', '0')
}

async function watchBackgroundMusic(page: Page) {
  await page.addInitScript(() => {
    const source = AudioBufferSourceNode.prototype
    const start = source.start
    const stop = source.stop
    const names = new WeakMap<AudioBufferSourceNode, string>()
    const prefix = (node: AudioBufferSourceNode) => {
      const cached = names.get(node)
      if (cached) return cached
      if (!node.loop) return
      type Track = { _src: string | string[]; _sounds: { _node?: { bufferSource?: AudioBufferSourceNode } }[] }
      const howls = (window as typeof window & { Howler?: { _howls: Track[] } }).Howler?._howls ?? []
      const match = howls.find((howl) => howl._sounds.some((s) => s._node?.bufferSource === node))
      const src = Array.isArray(match?._src) ? match._src[0] : match?._src
      const name =
        src === '/sounds/table-music.mp3' || src === '/sounds/table-music.wav' ? 'music'
        : src === '/sounds/all-in-music.mp3' || src === '/sounds/all-in-music-v2.mp3'
          || src === '/sounds/all-in-music.wav' || src === '/sounds/all-in-music-v2.wav' ? 'allInMusic'
        : src?.includes('/rank-music-') ? 'rankMusic'
        : undefined
      if (name === 'allInMusic') document.documentElement.dataset.allInMusicSrc = src
      if (name) names.set(node, name)
      return name
    }
    const latest = new Map<string, AudioBufferSourceNode>()
    source.start = function (when?, offset?, duration?) {
      start.call(this, when, offset, duration)
      const name = prefix(this)
      if (name) {
        const data = document.documentElement.dataset
        latest.set(name, this)
        const previous = Number(data[`${name}Starts`])
        data[`${name}Starts`] = String((previous || 0) + 1)
        data[`${name}State`] = 'playing'
        data[`${name}Offset`] = String(offset ?? 0)
        data[`${name}LoopEnd`] = String(this.loopEnd)
        if (name === 'allInMusic') data.allInMusicDuration = String(this.buffer?.duration)
        if (name === 'music') {
          const started = this.context.currentTime
          Object.defineProperty(document.documentElement, 'musicElapsed', {
            configurable: true,
            get: () => this.context.currentTime - started,
          })
        }
      }
    }
    source.stop = function (when?) {
      const name = prefix(this)
      if (name && latest.get(name) === this) {
        document.documentElement.dataset[`${name}State`] = 'paused'
      }
      stop.call(this, when)
    }
  })
}
test('master volume updates live and persists across mute and reload', async ({ page }) => {
  const slider = page.getByRole('slider', { name: '总音量' })
  const sound = page.getByRole('switch', { name: '游戏声音' })
  const gain = () => page.evaluate(() =>
    (window as typeof window & { Howler: { masterGain: GainNode } }).Howler.masterGain.gain.value
  )
  await page.goto('/')
  await login(page)
  await expect(button(page, '加入房间')).toBeVisible()
  await button(page, '游戏设置').click()
  await expect(slider).toHaveValue('100')
  await slider.fill('35')
  await expect.poll(gain).toBeCloseTo(0.35)
  await slider.fill('0')
  await expect(sound).not.toBeChecked()
  await expect.poll(gain).toBe(0)
  await sound.check()
  await expect(slider).toHaveValue('35')
  await expect.poll(gain).toBeCloseTo(0.35)
  await page.reload()
  await button(page, '游戏设置').click()
  await expect(slider).toHaveValue('35')
  await expect.poll(gain).toBeCloseTo(0.35)
})
test('control sounds and music have independent live levels and persist across reload', async ({ page }) => {
  const level = (name: string) => page.evaluate((name) => {
    type Track = { _src: string; volume(id: number): number; _sounds: { _id: number }[] }
    const tracks = (window as typeof window & { Howler: { _howls: Track[] } }).Howler._howls
    const track = tracks.find(t => t._src === '/sounds/' + name + '.mp3' || t._src === '/sounds/' + name + '.wav')
    return track?._sounds[0] && track.volume(track._sounds[0]._id)
  }, name)
  const effects = page.getByRole('slider', { name: '音效音量' })
  const music = page.getByRole('slider', { name: '音乐音量' })
  await page.goto('/')
  await login(page)
  await expect(page.locator('.profile')).toBeVisible()
  await button(page, '游戏设置').click()
  await expect.poll(() => level('table-music')).toBeCloseTo(0.15)
  const buttonLevel = await level('button')
  expect(buttonLevel).toBeGreaterThan(0)
  const starts = await page.evaluateHandle(() => {
    const count = { effects: 0 }
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (!this.loop && this.buffer && this.buffer.length > 1) count.effects++
      start.apply(this, args)
    }
    return count
  })
  await button(page, '保存地址').hover()
  await button(page, '关闭').hover()
  expect(await starts.jsonValue()).toEqual({ effects: 0 })
  await effects.fill('0')
  await expect.poll(() => level('button')).toBe(0)
  await expect.poll(() => level('table-music')).toBeCloseTo(0.15)
  await button(page, '关闭').click()
  await button(page, '游戏设置').click()
  await music.fill('0')
  expect(await starts.jsonValue()).toEqual({ effects: 0 })
  await effects.fill('40')
  await button(page, '关闭').click()
  await expect.poll(() => starts.evaluate(s => s.effects)).toBeGreaterThan(0)
  await button(page, '游戏设置').click()
  await expect.poll(() => level('button')).toBeCloseTo(buttonLevel! * 0.4)
  await expect.poll(() => level('table-music')).toBe(0)
  await music.fill('60')
  await page.reload()
  await expect(page.locator('.profile')).toBeVisible()
  await button(page, '游戏设置').click()
  await expect(effects).toHaveValue('40')
  await expect(music).toHaveValue('60')
  await expect.poll(() => level('button')).toBeCloseTo(buttonLevel! * 0.4)
  await expect.poll(() => level('table-music')).toBeCloseTo(0.15 * 0.6)
})
test('login settings persist and background music continues into the lobby', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await watchBackgroundMusic(page)
  await page.goto('/')
  const root = page.locator('html')
  const title = page.locator('.login .wordmark')
  await expect(title).toBeVisible()
  expect(await title.evaluate(el => el.getBoundingClientRect().right <
    document.querySelector('.login .tools')!.getBoundingClientRect().left)).toBe(true)
  await button(page, '游戏设置').click()
  await expect(root).toHaveAttribute('data-music-state', 'playing')
  await page.getByRole('slider', { name: '音乐音量' }).fill('42')
  await page.getByRole('switch', { name: '动态效果' }).uncheck()
  await button(page, '关闭').click()
  await button(page, '静音').click()
  await expect(root).toHaveAttribute('data-music-state', 'paused')
  await page.reload()
  await button(page, '开启声音').click()
  await expect(root).toHaveAttribute('data-music-state', 'playing')
  await login(page)
  await expect(page.locator('.profile')).toBeVisible()
  await expect(root).toHaveAttribute('data-music-starts', '1')
  await button(page, '游戏设置').click()
  await expect(page.getByRole('slider', { name: '音乐音量' })).toHaveValue('42')
  await expect(page.getByRole('switch', { name: '动态效果' })).not.toBeChecked()
})

test('background music starts on login and keeps its place across screens and toggles', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await watchBackgroundMusic(page)
  await setPracticeDeck(page, ['2s', '3s', '4s', 'As', '2h', '3h', '4h', 'Kd'])
  await page.addInitScript(() => {
    if (!localStorage.getItem('poker-prefs')) {
      localStorage.setItem('poker-prefs', JSON.stringify({ sound: true, crt: true, motion: true }))
    }
  })
  const root = page.locator('html')
  const music = page.getByRole('switch', { name: '背景音乐' })
  const pack = page.getByRole('combobox', { name: '配乐版本' })
  await page.goto('/')
  await page.getByLabel('用户名', { exact: true }).click()
  await expect(root).toHaveAttribute('data-music-state', 'playing')
  await login(page)
  await expect(page.locator('.profile')).toBeVisible()
  for (const p of [page, await page.context().browser()!.newPage()]) {
    try {
      const muted = await p.evaluate(async () => {
        const ctx = new AudioContext()
        const output = ctx.destination
        const muted = output instanceof GainNode && output.gain.value === 0
        void ctx.close()
        return muted
      })
      expect(muted).toBe(true)
    } finally {
      if (p !== page) await p.close()
    }
  }
  await expect(button(page, '游戏设置')).toBeVisible()
  await expect(root).toHaveAttribute('data-music-starts', '1')
  await button(page, '游戏设置').click()
  await expect(music).toBeChecked()
  await expect(root).toHaveAttribute('data-music-state', 'playing')
  expect(Number(await root.getAttribute('data-music-loop-end'))).toBeCloseTo(96, 1)
  await page.waitForFunction(() => (document.documentElement as HTMLElement & { musicElapsed: number }).musicElapsed > 0.05)
  await music.uncheck()
  await expect(root).toHaveAttribute('data-music-state', 'paused')
  await expect(page.getByRole('switch', { name: '游戏声音' })).toBeChecked()
  await music.check()
  await expect(root).toHaveAttribute('data-music-state', 'playing')
  expect(Number(await root.getAttribute('data-music-offset'))).toBeGreaterThan(0)
  await button(page, '关闭').click()
  await startPractice(page)
  await expect(page.locator('.inhand .card')).toHaveCount(2)
  await expect(root).toHaveAttribute('data-music-starts', '2')
  await button(page, '静音').click()
  await expect(root).toHaveAttribute('data-music-state', 'paused')
  await button(page, '开启声音').click()
  await expect(root).toHaveAttribute('data-music-starts', '3')
  await button(page, '更多').click()
  await button(page, '游戏设置').click()
  await expect(pack).toHaveValue('v2')
  await pack.selectOption('classic')
  await expect(root).toHaveAttribute('data-music-state', 'playing')
  await expect(root).toHaveAttribute('data-music-starts', '3')
  await music.uncheck()
  await page.reload()
  await button(page, '游戏设置').click()
  await expect(music).not.toBeChecked()
  await expect(pack).toHaveValue('classic')
  expect(await root.getAttribute('data-music-starts')).toBeNull()
  await music.check()
  await expect(root).toHaveAttribute('data-music-state', 'playing')
})
test('cached practice starts offline, settles and accepts a second hand',async({page,context,browserName})=>{
  test.setTimeout(60_000)
  const sockets:string[]=[]
  page.on('websocket',socket=>sockets.push(socket.url()))
  const origin=createServer(async (req,res)=>{
    const served=await fetch('http://127.0.0.1:26580'+req.url, { method: req.method, body: req.method === 'POST' ? await new Response(req as any).text() : undefined })
    res.writeHead(served.status,{'content-type':served.headers.get('content-type')||'text/plain','cache-control':'no-store'})
    res.end(Buffer.from(await served.arrayBuffer()))
  })
  origin.listen(0,'127.0.0.1')
  await once(origin,'listening')
  const url='http://127.0.0.1:'+(origin.address() as AddressInfo).port
  try{
    await page.goto(url)
    await login(page)
    await expect(page.locator('.profile')).toBeVisible()
    await page.evaluate(async()=>{ await navigator.serviceWorker.ready })
    await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller))
  }finally{
    origin.closeAllConnections()
    await new Promise<void>(done=>origin.close(()=>done()))
  }
  if(browserName==='chromium')await context.setOffline(true)
  try{
    await page.reload({waitUntil:'domcontentloaded'})
    await openSoloDialog(page)
    await expect(button(page, '1,000')).toHaveAttribute('aria-pressed', 'true')
    await dialog(page).getByRole('button', { name: '开始游戏', exact: true }).click()
    await expect(page.locator('.inhand .card')).toHaveCount(2)
    await button(page,'弃牌').click()
    await expect(page.getByRole('timer')).toBeVisible({timeout:35000})
    await expect(page.locator('.game')).toHaveAttribute('data-hand', '2', { timeout: 8000 })
    expect(sockets).toEqual([])
    const cachePaths=await page.evaluate(async()=> {
      const names=await caches.keys()
      const cache=await caches.open(names.find(name=>name.startsWith('deveek-static-'))!)
      return (await cache.keys()).map(r=>new URL(r.url).pathname)
    })
    expect(cachePaths).toContain('/index.html')
    expect(cachePaths).toContain('/sounds/table-music.mp3')
    expect(cachePaths).toContain('/sounds/all-in-music.mp3')
    expect(cachePaths).toContain('/sounds/all-in-music-v2.mp3')
    expect(cachePaths).not.toContain('/sounds/moonlight-music.wav')
    expect(cachePaths).not.toContain('/sounds/neon-music.wav')
    expect(cachePaths).not.toContain('/sounds/rank-music-0.mp3')
    for (let i = 1; i < 10; i++) {
      expect(cachePaths).toContain(`/sounds/rank-music-${i}.mp3`)
      expect(cachePaths).toContain(`/sounds/rank-music-v2-${i}.mp3`)
    }
    expect(cachePaths).toContain('/sounds/hand-0.wav')
    expect(cachePaths).not.toContain('/sounds/hover.wav')
    for (const name of ['button', 'tick', 'toggle', 'win', 'flip', 'joker', 'toss', 'splat', 'pop', 'boom', 'chip', 'call', 'bet', 'raise', 'fold', 'allin']) {
      expect(cachePaths).toContain('/sounds/' + name + '.wav')
    }
    expect(cachePaths.filter((path) => path.startsWith('/art/effects/'))).toHaveLength(8)
    expect(cachePaths).not.toContain('/art/effects/01-silver.png')
    expect(cachePaths).toContain('/fonts/QiuYeYuanTi-16.woff2')
    expect(cachePaths).toContain('/fonts/Jersey10.woff2')
    expect(cachePaths.every(p=>/^\/(assets\/|art\/|sounds\/|fonts\/|app.webmanifest|index.html)/.test(p))).toBe(true)
    const loaded = await page.evaluate(async () => {
      const labels = await document.fonts.load('16px "QiuYeYuanTi 16"', '本轮下注')
      const amounts = await document.fonts.load('16px "Jersey 10"', '12,980')
      return [labels.length, amounts.length]
    })
    expect(loaded).toEqual([1, 1])
  }finally{await context.setOffline(false)}
})
test('invalid code is recoverable', async ({ page }) => {
  await join(page, '000000')
  await expect(page.getByText('找不到房间，请核对房间号')).toBeVisible()
  await expect(dialog(page)).toBeVisible()
})
test('a separately hosted client can use the server configured in settings', async ({ page }) => {
  await page.goto('http://localhost:26580/')
  await button(page, '服务器设置').click()
  await page.getByLabel('服务器', { exact: true }).fill('http://127.0.0.1:26580')
  await Promise.all([page.waitForEvent('load'), button(page, '保存地址').click()])
  await login(page)
  await expect(page.getByText('已连接', { exact: true })).toBeVisible()
  await openOnlineDialog(page)
  await dialog(page).getByRole('button', { name: '创建房间' }).click()
  await expect(page.locator('.room-heading b')).toHaveText(/^\d{6}$/)
})
test('compact table groups tools and keeps the five-seat phone layout stable', async ({ page }) => {
  await page.setViewportSize({ width: 702, height: 402 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await login(page)
  await openSoloDialog(page)
  await button(page, '增加人数').click()
  await button(page, '开始游戏').click()
  await expect(page.locator('.seat')).toHaveCount(4)
  await page.evaluate(() => document.fonts.ready)
  const geometry = () => page.locator('.rail,.portrait,.inhand,.board-slot').evaluateAll(nodes =>
    nodes.map(node => {
      const { x, y, width, height } = node.getBoundingClientRect()
      return [x, y, width, height]
    }),
  )
  const initial = await geometry()
  const hand = (await page.locator('.inhand').boundingBox())!
  const card = (await page.locator('.board-slot').first().boundingBox())!
  expect(Math.abs(hand.x + hand.width / 2 - 351)).toBeLessThan(1)
  expect(hand.width / 2).toBeGreaterThan(card.width * 0.85)
  for (const name of ['更多', '亮牌', '查看本轮下注']) {
    const box = (await button(page, name).boundingBox())!
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
  }
  const menu = page.getByRole('group', { name: '牌桌工具' })
  await expect(button(page, '游戏设置')).toBeHidden()
  await button(page, '更多').click()
  await expect(menu.getByRole('button')).toHaveCount(4)
  expect(await geometry()).toEqual(initial)
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await button(page, '更多').click()
  await button(page, '游戏设置').click()
  await expect(menu).toBeHidden()
  await button(page, '关闭').click()
  await button(page, '查看本轮下注').click()
  await expect(page.getByRole('dialog', { name: '本轮下注' })).toBeVisible()
  await button(page, '关闭').click()
  expect(await geometry()).toEqual(initial)
  await button(page, '更多').click()
  await page.setViewportSize({ width: 1100, height: 580 })
  await expect(button(page, '更多')).toHaveCount(0)
  await expect(button(page, '游戏设置')).toBeVisible()
  await page.setViewportSize({ width: 702, height: 402 })
  await expect(button(page, '更多')).toBeVisible()
  await expect(menu).toBeHidden()
  expect(await geometry()).toEqual(initial)
})
test('eight seats fit on desktop and landscape phones', async ({ page }) => {
  await create(page)
  for (let i = 0; i < MAX_SEATS - 1; i++) await button(page, '添加陪练').click()
  await expect(page.locator('.entry')).toHaveCount(MAX_SEATS)
  await expect(button(page, '添加陪练')).toBeDisabled()
  for (const [width, height] of [[844, 390], [667, 375]]) {
    await page.setViewportSize({ width, height })
    await expect(page.locator('.entry').last()).toBeInViewport({ ratio: 1 })
    await expect(page.locator('.identity > span').evaluateAll((labels) =>
      labels.every((label) => label.scrollWidth <= label.clientWidth),
    )).resolves.toBe(true)
  }
  await button(page, '开始游戏').click()
  await expect(page.locator('.seat')).toHaveCount(MAX_SEATS - 1)
  await expect(page.locator('.game')).toHaveAttribute('data-hand', '1')
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [844, 390],
    [702, 402],
    [667, 375],
    [568, 320],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(100)
    const outside = await page.evaluate(() => {
      const els = Array.from(
        document.querySelectorAll('.seat,.hero-seat,.actions,.tools,.room-tools,.community'),
      )
      const boxes = els.map((el) => el.getBoundingClientRect())
      const issues: string[] = []
      boxes.forEach((b, i) => {
        if (b.left < 0 || b.top < 0 || b.bottom > innerHeight || b.right > innerWidth)
          issues.push(els[i].className + ' clipped')
        for (let j = 0; j < i; j++) {
          const c = boxes[j]
          if (
            Math.min(c.right, b.right) - Math.max(c.left, b.left) > 1 &&
            Math.min(c.bottom, b.bottom) - Math.max(c.top, b.top) > 1
          )
            issues.push(els[i].className + ' vs ' + els[j].className)
        }
      })
      return issues
    })
    expect.soft(outside, width + 'x' + height).toEqual([])
  }
})
test('pixel backdrop renders and responds to motion setting', async ({ page }) => {
  await page.goto('/')
  await login(page)
  await page.waitForSelector('.felt canvas')
  await page.waitForTimeout(400)
  const region = { x: 0, y: 120, width: 100, height: 160 }
  const a = await page.screenshot({ clip: region })
  await page.waitForTimeout(520)
  const b = await page.screenshot({ clip: region })
  expect(a.equals(b)).toBe(false)
  await button(page, '游戏设置').click()
  await page.getByRole('switch', { name: '动态效果' }).click()
  await button(page, '关闭').click()
  await page.waitForTimeout(400)
  const c = await page.screenshot({ clip: region })
  await page.waitForTimeout(520)
  expect((await page.screenshot({ clip: region })).equals(c)).toBe(true)
})

test('skill room drafts private choices before dealing and keeps selections for the next hand', async ({ browser, page }) => {
  const guest = await browser.newPage({ viewport: { width: 844, height: 390 } })
  try {
    await page.setViewportSize({ width: 568, height: 320 })
    await page.goto('/')
    await button(page, '选择小丑').click()
    await button(page, '红蓝戏法').click()
    await login(page, 'test_8924')
    await expect(page.locator('.profile img')).toHaveAttribute('src', '/art/scarlet.png')
    await openOnlineDialog(page)
    await button(page, '超级模式').click()
    await button(page, '高级功能').click()
    await expect(button(page, '3 秒')).toHaveAttribute('aria-pressed', 'true')
    await button(page, '5 秒').click()
    await dialog(page).getByRole('button', { name: '创建房间' }).click()
    const code = await page.locator('.room-heading b').innerText()
    await join(guest, code, '落雪')
    await expect(page.locator('.roster')).toContainText('落雪')
    await expect(page.locator('.room-settings')).toContainText('超级模式')
    await button(page, '开始游戏').click()
    const choices = (p: Page) => p.getByRole('dialog', { name: '选择本局小丑' }).locator('.joker-draft button')
    await expect(choices(page)).toHaveCount(3)
    await expect(choices(guest)).toHaveCount(3)
    await expect(guest.locator('.joker-draft-note .timer')).toBeVisible()
    const list = page.locator('.joker-draft')
    const timer = page.locator('.joker-draft-note .timer')
    const timerBefore = await timer.boundingBox()
    await list.evaluate((el) => { el.scrollTop = el.scrollHeight })
    expect(await timer.boundingBox()).toEqual(timerBefore)
    expect(await list.evaluate((el) => el.scrollWidth)).toBe(await list.evaluate((el) => el.clientWidth))
    const hostOffer = await choices(page).evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')))
    expect(new Set(hostOffer).size).toBe(3)
    expect(hostOffer).not.toContain('选择 经典小丑')
    await page.reload()
    await expect(choices(page)).toHaveCount(3)
    expect(await choices(page).evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')))).toEqual(hostOffer)
    const hostPortrait = await choices(page).last().locator('img').getAttribute('src')
    const guestPortrait = await choices(guest).first().locator('img').getAttribute('src')
    await choices(page).last().click()
    await expect(page.getByRole('dialog', { name: '选择本局小丑' })).toHaveCount(0)
    await expect(page.locator('.lobby-actions')).toContainText('等待 1 位玩家选择小丑')
    await expect(page.locator('.inhand .card')).toHaveCount(0)
    await choices(guest).first().click()
    await expect(page.locator('.my-profile .avatar')).toHaveAttribute('src', hostPortrait!)
    await expect(guest.locator('.my-profile .avatar')).toHaveAttribute('src', guestPortrait!)
    await expect(page.locator('.inhand .card')).toHaveCount(2)
    await button(page, '弃牌').click()
    await expect(guest.getByRole('timer')).toHaveText('5 秒')
    await expect(button(guest, '跟注 10')).toBeVisible({ timeout: 8000 })
    await expect(page.getByRole('dialog', { name: '选择本局小丑' })).toHaveCount(0)
    await expect(page.locator('.my-profile .avatar')).toHaveAttribute('src', hostPortrait!)

    const id = hostPortrait!.split('/').at(-1)!.replace('.png', '') as SkillJoker
    await button(guest, '跟注 10').click()
    if (id !== 'heart' && id !== 'honey') {
      await button(page, '过牌').click()
      if (id === 'arcade') {
        // Arcade requires postflop (we already invested BB = 20 >= big, so ready immediately on flop!)
      }
    }
    await button(page, '发动 · ' + JOKER_SKILLS[id].name).click()
    if (id === 'lulu') {
      await page.locator('.joker-hole-options button').first().click()
      await button(page, '下注至 20').click()
      await button(guest, '亮牌跟注 20').click()
      await guest.locator('.joker-hole-options button').last().click()
      // Special skill reveals no longer flip a partial single card on the opponent seat; all results live in the Effect Log Panel.
      await expect(page.locator('.seat .reveal .card')).toHaveCount(0)
    } else if (id === 'glacier' || id === 'duo') {
      await button(page, id === 'glacier' ? '冰封并下注' : '加戏并下注').click()
      await button(page, '下注至 20').click()
      if (id === 'glacier') await expect(button(guest, '加注')).toBeDisabled()
      else await expect(button(guest, '不可平跟')).toBeDisabled()
    } else if (id === 'captain') {
      await page.getByRole('button', { name: /^套牢 .* 并下注$/ }).click()
      await button(page, '下注至 20').click()
      await expect(button(guest, '不可弃牌')).toBeDisabled()
    } else if (id === 'scarlet') {
      await page.locator('.joker-hole-options button').first().click()
      await page.locator('.joker-hole-options button').first().click()
    } else if (id === 'sundae' || id === 'honey' || id === 'blaze' || id === 'prism') {
      await page.locator('.joker-hole-options button').first().click()
    } else if (id === 'diamond') {
      await page.locator('.joker-rank-btns button').first().click()
    } else if (id === 'gold') {
      await page.locator('.joker-options button').first().click()
    } else if (id === 'mask' || id === 'mime' || id === 'mint') {
      await page.getByRole('button', { name: /^指定 .* 发动$/ }).click()
    } else if (id === 'lion') {
      await button(page, '发动并过牌').click()
      await expect(button(guest, '不可过牌')).toBeDisabled()
    } else {
      await button(page, '确认发动').click()
      if (id === 'moon') {
        await expect(page.locator('.joker-pending-card .card')).toHaveCount(3)
        await page.locator('.joker-options button').first().click()
      }
    }
    // Legacy floating .joker-feedback banner is gone; Super Mode defaults to Effect Log Panel OPEN automatically.
    await expect(page.locator('.joker-feedback')).toHaveCount(0)
    await expect(guest.locator('.joker-feedback')).toHaveCount(0)
    await expect(button(page, '触发日志')).toHaveAttribute('aria-pressed', 'true')
    await expect(button(guest, '触发日志')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.ef-log-panel')).toBeVisible()
    await expect(guest.locator('.ef-log-panel')).toBeVisible()
    await expect(guest.locator('.ef-log-panel')).toContainText(JOKER_SKILLS[id].name)
    if (['heart', 'orbit', 'mime', 'honey', 'diamond', 'gold', 'moon', 'mint', 'sundae'].includes(id)) {
      await expect(page.locator('.ef-log-panel')).toContainText('仅自己可见')
      if (id !== 'sundae') await expect(guest.locator('.ef-log-panel')).not.toContainText('仅自己可见')
    }
    // Players can still toggle the log panel closed and back open cleanly.
    await button(page, '触发日志').click()
    await expect(button(page, '触发日志')).toHaveAttribute('aria-pressed', 'false')
    await expect(page.locator('.ef-log-panel')).toHaveCount(0)
    await button(page, '触发日志').click()
    await expect(button(page, '触发日志')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.ef-log-panel')).toBeVisible()
  } finally {
    await guest.close()
  }
})

test('each poker move animates the acting Joker and plays its own sound', async ({ browser, page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 844, height: 390 })
  const guest = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' })
  const sounds = new Set<string>()
  page.on('request', (request) => {
    const file = new URL(request.url()).pathname.match(/^\/sounds\/(\w+)\.wav$/)
    if (file && ['xhr', 'media'].includes(request.resourceType())) sounds.add(file[1])
  })
  const effect = (seat: number) => page.locator(`[data-seat="${seat}"] .joker-art`)
  const expectMove = async (seat: number, move: string) => {
    await expect(effect(seat)).toHaveAttribute('data-action', move)
    if (['check', 'bet', 'raise', 'call', 'allin', 'fold'].includes(move)) {
      const paint = effect(seat).locator('canvas.joker-paint')
      await expect(paint).toBeVisible()
      expect(await paint.evaluate((el: HTMLCanvasElement) =>
        el.getContext('2d')!.getImageData(80, 80, 1, 1).data[3],
      )).toBeGreaterThan(0)
    }
    await expect.poll(() => sounds.has(move)).toBe(true)
  }
  try {
    const code = await create(page)
    await join(guest, code, '长风')
    await expect(page.locator('.entry')).toHaveCount(2)
    await button(page, '开始游戏').click()
    await button(page, '加注').click()
    await page.getByLabel('加注金额').fill('300')
    await button(page, '加注至 300').click()
    await expectMove(0, 'raise')
    await button(guest, '跟注 280').click()
    await expectMove(1, 'call')
    // Investing over 1/4 of the starting stack no longer triggers a burning effect.
    await expect(page.locator('.joker-heat')).toHaveCount(0)
    await expect(guest.locator('.joker-heat')).toHaveCount(0)
    await button(guest, '过牌').click()
    await expectMove(1, 'check')
    const checkPaint = effect(1).locator('canvas.joker-paint')
    const checkFirst = await checkPaint.evaluate((el: HTMLCanvasElement) => el.toDataURL())
    await expect.poll(async () => (await checkPaint.evaluate((el: HTMLCanvasElement) => el.toDataURL())) !== checkFirst).toBe(true)
    await button(page, '下注').click()
    await button(page, '下注至 20').click()
    await expectMove(0, 'bet')
    await button(guest, '加注').click()
    await button(guest, '全下').click()
    await button(guest, '全下 700').click()
    await expectMove(1, 'allin')
    if (test.info().project.use.browserName === 'chromium') {
      await page.waitForTimeout(300)
      await Promise.all([
        page.screenshot({ path: 'release/previews/joker-allin.png' }),
        guest.screenshot({ path: 'release/previews/joker-allin-desktop.png' }),
      ])
    }
    // Flames keep moving after the 1s ignition.
    await page.waitForTimeout(1050)
    const fire = effect(1).locator('.joker-paint')
    await expect(fire).toBeVisible()
    const frame = () => fire.evaluate((el: HTMLCanvasElement) => el.toDataURL())
    const first = await frame()
    await expect.poll(async () => (await frame()) !== first).toBe(true)
    await page.reload()
    await expect(effect(1).locator('[data-fire="burn"]')).toBeVisible()
    await button(page, '弃牌').click()
    await expectMove(0, 'fold')
    const fold = guest.locator('.joker-art[data-action="fold"] canvas')
    await expect(fold).toBeVisible()
    // Compare two strips along the top edge. Ignore isolated particles above the card.
    expect(await fold.evaluate(async (canvas: HTMLCanvasElement) => {
      const ctx = canvas.getContext('2d')!
      const edge = (x: number) => {
        const pixels = ctx.getImageData(x, 0, 12, 60).data
        for (let y = 0; y < 60; y++) {
          let opaque = 0
          for (let dx = 0; dx < 12; dx++) if (pixels[(y * 12 + dx) * 4 + 3] > 250) opaque++
          if (opaque > 6) return y
        }
        return -1
      }
      while (!canvas.hidden && canvas.isConnected) {
        if (edge(57) !== edge(92)) return false
        await new Promise(requestAnimationFrame)
      }
      return true
    })).toBe(true)
    await expect(page.locator('.player.won')).toBeVisible()
    await expect(page.locator('.joker-paint:visible')).toHaveCount(0)
    await expect(effect(0).locator('.avatar')).toHaveCSS('opacity', '0.68')
    await page.reload()
    await expect(page.locator('.player.won')).toBeVisible()
    await expect(page.locator('.joker-art[data-action]')).toHaveCount(0)
  } finally {
    await guest.close()
  }
})

test('one action fuse burns down and follows the active seat', async ({ browser, page }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.clock.install()
  const guest = await browser.newPage({ viewport: { width: 568, height: 320 }, reducedMotion: 'reduce' })
  const clock = (p: Page) => p.getByRole('progressbar', { name: '剩余行动时间' })
  let warningRequests = 0
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/sounds/turn.wav' && request.resourceType() !== 'fetch') warningRequests++
  })
  try {
    const code = await create(page)
    await join(guest, code, '云朵')
    await expect(page.locator('.entry')).toHaveCount(2)
    await button(page, '开始游戏').click()

    await expect(clock(page)).toHaveCount(1)
    await expect(clock(guest)).toHaveCount(1)
    for (const view of [page, guest]) {
      const dealer = view.locator('.portrait > .dealer-seal')
      await expect(dealer).toHaveCount(1)
      await expect(view.locator('[data-seat="0"] .dealer-seal')).toHaveAccessibleName('庄家')
      expect(await dealer.evaluate(el => {
        const marker = el.getBoundingClientRect()
        const portrait = el.parentElement!.getBoundingClientRect()
        return marker.top <= portrait.top && marker.right >= portrait.right
      })).toBe(true)
    }
    await expect(page.locator('.rail')).not.toContainText(/小盲|大盲/)
    await expect(page.locator('.hero-cards > .turn-fuse')).toBeVisible()
    await expect(guest.locator('[data-seat="0"] .seat-hand > .turn-fuse')).toBeVisible()
    await expect(clock(page)).toHaveText('')
    await expect(page.locator('.fuse-pixels')).toBeAttached()
    const gaps = await clock(page).evaluate((bar) => {
      const { top, bottom } = bar.getBoundingClientRect()
      return {
        above: top - document.querySelector('.board')!.getBoundingClientRect().bottom,
        below: document.querySelector('.my-profile .portrait')!.getBoundingClientRect().top - bottom,
      }
    })
    expect(gaps.above).toBeGreaterThanOrEqual(6)
    expect(gaps.below).toBeGreaterThanOrEqual(8)
    await expect(guest.locator('.fuse-pixels')).toBeHidden()
    await expect(clock(page)).not.toHaveClass(/urgent/)
    await page.clock.fastForward(18_000)
    await expect(clock(page)).not.toHaveClass(/urgent/)
    expect(warningRequests).toBe(0)
    await page.clock.fastForward(4_000)
    await expect(clock(page)).toHaveClass(/urgent/)
    await expect.poll(() => warningRequests).toBe(1)
    await page.clock.fastForward(4_000)
    expect(Number(await clock(page).getAttribute('aria-valuenow'))).toBeLessThan(17)
    await button(page, '加注').click()
    await expect(clock(page)).toHaveCount(1)
    await expect(page.locator('.hero-cards > .turn-fuse')).toBeVisible()
    await button(page, '取消加注').click()

    await button(page, '跟注 10').click()
    await expect(page.locator('[data-seat="1"] .seat-hand > .turn-fuse')).toBeVisible()
    await expect(guest.locator('.hero-cards > .turn-fuse')).toBeVisible()
    for (const p of [page, guest]) {
      await expect(clock(p)).toHaveCount(1)
      expect(Number(await clock(p).getAttribute('aria-valuenow'))).toBeGreaterThan(90)
    }
    await button(guest, '弃牌').click()
    await expect(page.locator('.player.won')).toBeVisible()
    await expect(clock(page)).toHaveCount(0)
    await expect(page.locator('.won .portrait')).toHaveCSS('outline-color', 'rgb(109, 250, 200)')
  } finally {
    await guest.close()
  }
})

test('an all-in reveals the board before settling and shows each pot', async ({ browser, page }) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await watchBackgroundMusic(page)
  const root = page.locator('html')
  const second = await browser.newPage({ reducedMotion: 'reduce' })
  const third = await browser.newPage()
  try {
    const code = await create(page, '2,000')
    await expect(root).toHaveAttribute('data-music-state', 'playing')
    await join(second, code, '星河')
    await join(third, code, '白夜')
    await button(page, '赠送筹码给 星河').click()
    await page.getByLabel('筹码数量').fill('1100')
    await button(page, '确认赠送').click()
    await button(page, '开始游戏').click()
    for (const [p, amount] of [[page, '900'], [second, '3,100']] as const) {
      await button(p, '加注').click()
      await button(p, '全下').click()
      await button(p, `全下 ${amount}`).click()
      await expect(root).toHaveAttribute('data-all-in-music-starts', '1')
    }
    expect(Number(await root.getAttribute('data-all-in-music-loop-end'))).toBeCloseTo(64 * 60 / 174, 2)
    await expect(root).toHaveAttribute('data-music-state', 'paused')
    await button(page, '更多').click()
    await button(page, '游戏设置').click()
    await page.getByRole('combobox', { name: '配乐版本' }).selectOption('classic')
    await button(page, '关闭').click()
    await expect(root).toHaveAttribute('data-all-in-music-starts', '2')
    // WebKit and Chromium retain different amounts of MP3 padding.
    await expect(root).toHaveAttribute('data-all-in-music-src', '/sounds/all-in-music.mp3')
    const decoded = Number(await root.getAttribute('data-all-in-music-duration'))
    expect(Math.abs(decoded - 12)).toBeLessThan(0.1)
    expect(Number(await root.getAttribute('data-all-in-music-loop-end'))).toBeCloseTo(decoded, 3)
    for (const player of [page, second, third]) {
      await expect(player.locator('.felt')).toHaveAttribute('data-rank', 'all-in')
    }
    const frames = await page.locator('.board-slot').evaluateAll(slots =>
      slots.map(slot => slot.getBoundingClientRect().toJSON()))
    expect(frames).toHaveLength(5)
    await expect(page.locator('.board .vacant')).toHaveCount(0)
    await expect(page.locator('.board .board-card[data-state="hidden"] .back:visible')).toHaveCount(5)
    await button(third, '全下 1,980').click()
    await page.locator('.game[data-settling]').waitFor({ state: 'visible' })
    const early = await page.locator('.game').evaluate((game) => ({
      result: Boolean(game.querySelector('.pot-results, .best-card, .won')),
      equities: game.querySelectorAll('.runout-equity').length,
      nextHand: Boolean(game.querySelector('.next-hand')),
      payout: Boolean(game.querySelector('.flying-chip[data-transfer="award"]')),
      burning: game.querySelectorAll('.joker-heat[data-heat="allin"]').length,
      water: game.querySelectorAll('.joker-water').length,
      music: document.documentElement.dataset.allInMusicState,
      felt: document.querySelector<HTMLElement>('.felt')?.dataset.rank,
    }))
    expect(early).toEqual({ result: false, equities: 3, nextHand: false, payout: false, burning: 3, water: 0, music: 'playing', felt: 'all-in' })
    await expect(page.locator('.joker-paint[data-fire]:visible')).toHaveCount(3)
    await expect(page.locator('.river-slot .face')).toBeHidden()
    await expect(second.locator('.river-slot .face')).toBeVisible()
    await expect(second.locator('.river-slot .back')).toBeHidden()
    await expect(second.locator('.board .back:visible')).toHaveCount(0)
    const winnerRank = await winningRank(second)
    const { stages, marks } = await page.evaluate(({ frames, winnerRank }) => new Promise<{ stages: string[]; marks: number[] }>((resolve, reject) => {
      const seen = new Set<string>()
      const start = performance.now()
      const marks: number[] = []
      function sample() {
        const slots = document.querySelectorAll('.game[data-settling] .board-slot')
        const elapsed = (performance.now() - start) / 1000
        if (!slots.length) {
          const hit = document.querySelector('.best-card .hand-hit[data-phase="loop"]')
          if (!!hit !== (winnerRank > 0)) {
            return reject(new Error('Unexpected effect on first showdown frame'))
          }
          return resolve({ stages: [...seen], marks: [...marks, elapsed] })
        }
        const visible = (el: Element | null) => Boolean(el && getComputedStyle(el).visibility === 'visible')
        const cards = Array.from(slots, slot => visible(slot.querySelector('.face')) ? 'F'
          : visible(slot.querySelector('.back')) ? 'B' : '-').join('')
        if (!seen.has(cards) && ['FFFBB', 'FFFFB', 'FFFFF'].includes(cards)) marks.push(elapsed)
        seen.add(cards)
        for (const [i, slot] of Array.from(slots).entries()) {
          const rect = slot.getBoundingClientRect()
          if (Math.abs(rect.x - frames[i].x) > 10 || Math.abs(rect.y - frames[i].y) > 10) {
            return reject(new Error('Moved slot ' + i + ' at ' + elapsed))
          }
        }
        requestAnimationFrame(sample)
      }
      sample()
    }), { frames, winnerRank })
    expect(stages).toEqual(expect.arrayContaining(['BBBBB', 'FFFBB', 'FFFFB', 'FFFFF']))
    expect(marks).toHaveLength(4)
    // Flop completes ~1.7-2.2s, Turn reveals ~4.2-4.7s, River reveals ~7.2-7.8s, Settlement at ~9.0s.
    expect(marks[0]).toBeGreaterThan(1.1)
    expect(marks[0]).toBeLessThan(2.6)
    expect(marks[1]).toBeGreaterThan(3.6)
    expect(marks[1]).toBeLessThan(5.2)
    expect(marks[2]).toBeGreaterThan(6.5)
    expect(marks[2]).toBeLessThan(8.3)
    expect(Math.abs(marks[3] - 9)).toBeLessThan(0.85)
    expect(stages.some(s => s.endsWith('BB') && s !== 'BBBBB' && s !== 'FFFBB')).toBe(true)
    await expect(page.locator('.next-hand')).toContainText(/^([1-3] 秒后开始下一手|等待玩家加入或补码)$/)
    for (const p of [page, second]) {
      const pots = p.getByRole('group', { name: '底池结算' })
      await expect(pots.locator('.pot-result').first()).toContainText('主池 2,700')
      await expect(pots.locator('.pot-result').last()).toContainText('边池 1 2,200')
      await expect(p.locator('.game .best-card')).toHaveCount(5)
      if (winnerRank === 0) await expect(p.locator('.hand-hit, .face[data-hit-rank]')).toHaveCount(0)
      else {
        await expect(p.locator('.best-card[data-hit-rank]').first()).toHaveAttribute('data-hit-rank', String(winnerRank))
        if (p === page) await expect(p.locator('.best-card .hand-hit[data-phase="loop"]').first()).toBeVisible()
      }
      // During All-In showdown, cards switch to winner's effect while felt and BGM stay on All-In.
      await expect(p.locator('.felt')).toHaveAttribute('data-rank', 'all-in')
      await expect(p.locator('.card[data-hand-rank]')).toHaveCount(5)
      await expect(p.locator('.reveal .card[data-hand-rank]')).toHaveCount(0)
    }
    await expect(page.locator('.board .back:visible')).toHaveCount(0)
    await expect(root).toHaveAttribute('data-all-in-music-state', 'playing')
    await expect(page.locator('.won .joker-water')).toHaveCount(0)
    expect(await page.locator('.player .joker-water').count()).toBe(await page.locator('.player:not(.won)').count())
    await expect(second.locator('.joker-water')).toHaveCount(0)
    await expect(page.locator('.joker-paint[data-fire]:visible')).toHaveCount(0)
    const winner = page.locator('.pot-result').last().getByRole('button').first()
    await winner.click()
    await expect(winner).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.game .best-card')).toHaveCount(5)
    const [topSeat, score, hero, results, actions] = await Promise.all(
      ['.north .seat', '.table-score', '.hero-seat', '.pot-results', '.actions'].map((selector) =>
        page.locator(selector).first().boundingBox(),
      ),
    )
    expect(topSeat!.y + topSeat!.height).toBeLessThanOrEqual(score!.y + 1)
    expect(hero!.y + hero!.height).toBeLessThanOrEqual(results!.y + 1)
    expect(results!.y + results!.height).toBeLessThanOrEqual(actions!.y + 1)
    await expect(second.locator('.flying-chip')).toHaveCount(0)
  } finally {
    await Promise.all([second.close(), third.close()])
  }
})

test('practice GTO advisor shows preflop and postflop advice, pauses timer, and stays absent online', async ({ page }) => {
  // 2-player practice: seat 0 (hero) gets BTN/SB on hand 1 -> order from dealer left is [bot, hero].
  // Deal order: bot card 1, hero card 1, bot card 2, hero card 2, burn, flop(3), burn, turn, burn, river.
  await setPracticeDeck(page, ['7d', 'As', '2c', 'Ah', '9h', 'Kd', '8c', '4s', '5c', '3d', '6h', 'Tc'])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await login(page)

  // Start 2-player practice so Hero acts first preflop with AA.
  await openSoloDialog(page)
  await button(page, '减少人数').click()
  await button(page, '减少人数').click()
  await button(page, '开始游戏').click()

  const gtoBtn = page.getByRole('button', { name: '查看 GTO 标准答案' })
  await expect(gtoBtn).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('gto-table-desktop.png') })

  await gtoBtn.click()
  const modal = dialog(page)
  await expect(modal).toBeVisible()
  await expect(modal).toContainText('AA')
  await expect(modal).toContainText('翻前 GTO')
  await expect(modal).toContainText('已暂停计时')
  await expect(modal).toContainText('加注至 50')
  await expect(modal).toContainText('100%')
  // Fuse timer is paused while the GTO modal is open.
  await expect(page.locator('.hero-cards > .turn-fuse .fuse-fill')).toBeHidden()
  await page.screenshot({ path: test.info().outputPath('gto-modal-desktop.png') })

  // Check mobile landscape viewports (844x390 and 568x320) have zero horizontal overflow.
  for (const [width, height, shot] of [
    [844, 390, 'gto-modal-phone.png'],
    [568, 320, 'gto-modal-compact.png'],
  ] as const) {
    await page.setViewportSize({ width, height })
    const overflow = await modal.locator('.panel').evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(overflow, `${width}x${height} modal horizontal overflow`).toBeLessThanOrEqual(1)
    await page.screenshot({ path: test.info().outputPath(shot) })
  }

  // Apply recommended preflop raise: should close modal, open raise panel and prefill 50.
  await page.setViewportSize({ width: 1440, height: 900 })
  await modal.getByRole('button', { name: /填入推荐 · 加注至 50/ }).click()
  await expect(modal).toHaveCount(0)
  await expect(page.getByLabel('加注金额')).toHaveValue('50')

  // Cancel raise and limp to see the flop (bot checks in BB with 72o).
  await button(page, '取消加注').click()
  await button(page, '跟注 10').click()

  // Wait for flop and Hero's turn on the flop.
  await expect(page.locator('.board .board-card[data-state="revealed"]')).toHaveCount(3, { timeout: 10000 })
  await expect(gtoBtn).toBeVisible({ timeout: 10000 })
  await gtoBtn.click()
  await expect(modal).toContainText('翻后近似 GTO')
  await expect(modal).toContainText('BB')
  await expect(modal).toContainText('估算胜率')
  await page.screenshot({ path: test.info().outputPath('gto-postflop-desktop.png') })
  await button(page, '关闭').click()
  await expect(modal).toHaveCount(0)

  // Verify phone landscape action bar with GTO trigger has no button clipping or overlap.
  await page.setViewportSize({ width: 568, height: 320 })
  await page.screenshot({ path: test.info().outputPath('gto-table-compact.png') })
  const barIssues = await page.locator('.actions.moves button').evaluateAll((nodes) =>
    nodes
      .filter((node) => node.scrollWidth > node.clientWidth + 1)
      .map((node) => node.textContent?.trim()),
  )
  expect(barIssues).toEqual([])

  // Leave practice and verify GTO button NEVER appears in online rooms.
  await page.setViewportSize({ width: 1440, height: 900 })
  await button(page, '离开房间').click()
  await button(page, '离开').click()
  await openOnlineDialog(page)
  await dialog(page).getByRole('button', { name: '创建房间' }).click()
  await button(page, '添加陪练').click()
  await button(page, '开始游戏').click()
  await expect(button(page, '弃牌')).toBeVisible({ timeout: 10000 })
  await expect(gtoBtn).toHaveCount(0)
})

test('effect log keeps empty hands compact and private results readable at minimum width', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await login(page)
  await openSoloDialog(page)
  await enableBoardPeek(page)
  await button(page, '手动').click()
  await button(page, '减少人数').click()
  await button(page, '减少人数').click()
  await button(page, '开始游戏').click()
  await button(page, '触发日志').click()
  const log = page.getByRole('log', { name: '特殊效果触发记录' })
  const panel = page.locator('.ef-log-panel')
  const grip = panel.getByRole('separator')
  await expect(log).toContainText('尚未触发特殊效果')
  await expect(panel).toHaveCSS('border-top-width', '0px')
  await expect(panel).toHaveText(/^[^第]*第 1 手[^第]*$/)
  const empty = await panel.boundingBox()
  expect(empty!.height).toBeLessThan(160)
  await page.screenshot({ path: '.local/previews/effect-log/empty.png' })

  await grip.press('ArrowDown')
  await button(page, '收起触发日志').click()
  await button(page, '触发日志').click()
  expect((await panel.boundingBox())!.height).toBeGreaterThan(empty!.height)
  await button(page, '恢复触发日志默认大小').click()
  await button(page, '弃牌').click()
  await button(page, '偷看第 1 张未开公共牌').click()
  const entry = log.locator('[data-private="true"]')
  await expect(entry).toContainText('仅自己可见')
  await expect(entry).toContainText('查看了第 1 张公共牌')
  expect((await panel.boundingBox())!.height).toBeGreaterThan(empty!.height)

  await page.setViewportSize({ width: 568, height: 320 })
  await grip.press('Shift+ArrowRight')
  await expect(panel).toHaveCSS('width', '180px')
  await expect(button(page, '收起触发日志')).toBeInViewport()
  expect(await log.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await page.screenshot({ path: '.local/previews/effect-log/private-568.png' })
})

test('direct board-card peek, 7-2 bounty claim, and cross-hand auras render cleanly', async ({ page }) => {
  // Hand 1 (2-player practice, hero seat 0 = BTN/SB, bot seat 1 = BB):
  // Deal order: bot, hero, bot, hero, burn, flop(3), burn, turn, burn, river.
  // Hand 1: Hero has 7s 2d, Bot has 3c 8h -> Hero raises big, Bot folds -> Hero clicks 亮 7-2 领赏 and clicks an unrevealed board card directly!
  await setPracticeDeck(page, [
    '3c', '7s', '8h', '2d', '4d', 'Ah', 'Qh', 'Jh', '5c', 'Th', '6d', '9h',
  ])
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/')
  await login(page)

  // Verify unified Create Room dialog collapses advanced settings by default and defaults 7-2 bounty to 3 BB.
  await openSoloDialog(page)
  await expect(dialog(page).getByRole('button', { name: '3 BB' })).toHaveCount(0)
  await enableBoardPeek(page)
  await expect(dialog(page).getByRole('button', { name: '3 BB' })).toHaveAttribute('aria-pressed', 'true')
  await button(page, '减少人数').click()
  await button(page, '减少人数').click()
  await button(page, '开始游戏').click()

  // Preflop: 5 straight face-down cards are on the open felt (no empty vacant boxes), opponent holds 2 mini card backs.
  await expect(page.locator('.board .vacant')).toHaveCount(0)
  await expect(page.locator('.board .board-card[data-state="hidden"]')).toHaveCount(5)
  await expect(page.locator('.seat .opp-backs')).toHaveCount(1)
  // Live player cannot click unrevealed board cards during active play.
  await expect(page.locator('.board-peek-trigger')).toHaveCount(0)

  // Hero holds 7s 2d -> raise huge to force bot fold with 83o.
  await button(page, '加注').click()
  await button(page, '全下').click()
  await button(page, '全下 1,000').click()

  // Wait for fold settlement -> 亮 7-2 领赏 visible, old 偷看余牌 button gone, unrevealed cards directly clickable!
  const claimBtn = page.getByRole('button', { name: '亮 7-2 领赏' })
  await expect(claimBtn).toBeVisible({ timeout: 8000 })
  await expect(page.getByRole('button', { name: '偷看余牌' })).toHaveCount(0)

  await claimBtn.click()
  await expect(page.locator('.table-callout[data-kind="bounty"]')).toContainText('7-2 赏金')
  await expect(page.locator('.table-callout[data-kind="bounty"]')).toContainText('+60')
  // Hero is now chip leader -> Balatro Gold Foil appears on Hero's portrait (no crown, no streak seal)!
  await expect(page.locator('.my-profile .joker-foil[data-tier="leader"]')).toBeVisible()
  await expect(page.locator('.aura-crown')).toHaveCount(0)
  await expect(page.locator('.streak-seal')).toHaveCount(0)

  // Click the 1st unrevealed board card directly -> opens cleanly (no peek frame/badge) for 1 second then auto-flips back!
  const firstPeek = page.getByRole('button', { name: '偷看第 1 张未开公共牌' })
  await expect(firstPeek).toBeVisible()
  const peekStart = Date.now()
  await firstPeek.click()
  await expect(page.locator('.board-card[data-slot="0"]')).toHaveAttribute('data-state', 'peeked')
  await expect(page.locator('.board-card[data-slot="0"] .board-peek-badge')).toHaveCount(0)
  await expect(page.locator('.board-card[data-slot="1"]')).toHaveAttribute('data-state', 'hidden')
  await expect(page.locator('.board-card[data-slot="0"]')).toHaveAttribute('data-state', 'hidden', { timeout: 2200 })
  expect(Date.now() - peekStart).toBeGreaterThanOrEqual(800)
})

test('spectator board peek locks side bets, stays private, auto-flips back in 1s, and stays face-up on auto-reveal', async ({ browser, page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const p2 = await browser.newPage({ viewport: { width: 844, height: 390 } })
  const p3 = await browser.newPage({ viewport: { width: 844, height: 390 } })
  try {
    const code = await create(page, undefined, { allowBoardPeek: true })
    await join(p2, code, '明月')
    await join(p3, code, '清风')
    await button(page, '开始游戏').click()

    // Seat 0 (host / page) acts first preflop -> cannot peek while live.
    await expect(page.locator('.board-peek-trigger')).toHaveCount(0)
    await button(page, '弃牌').click()

    // Now folded spectator: only side-bet button shows before peeking; no folded clutter text or peek buttons.
    await expect(page.getByRole('button', { name: /外围对赌/ })).toBeVisible()
    await expect(page.locator('.actions.waiting')).not.toContainText('本手已弃牌')
    await expect(page.locator('.peek-bar')).toHaveCount(0)

    await page.getByRole('button', { name: '偷看第 1 张未开公共牌' }).click()
    await page.getByRole('button', { name: '偷看第 4 张未开公共牌' }).click()
    await expect(page.locator('.board-card[data-slot="0"]')).toHaveAttribute('data-state', 'peeked')
    await expect(page.locator('.board-card[data-slot="3"]')).toHaveAttribute('data-state', 'peeked')
    // Private only to host: p2 and p3 still see 5 face-down cards!
    await expect(p2.locator('.board-card[data-state="peeked"]')).toHaveCount(0)
    await expect(p3.locator('.board-card[data-state="peeked"]')).toHaveCount(0)
    // Side-betting is now locked out -> bottom waiting row is completely clean and empty!
    await expect(page.getByRole('button', { name: /外围对赌/ })).toHaveCount(0)
    await expect(page.locator('.actions.waiting')).toHaveText('')

    // Within 1s, p2 calls and p3 checks -> Flop auto-reveals!
    await button(p2, '跟注 10').click()
    await button(p3, '过牌').click()
    // Slot 0 was already face-up from peek -> MUST remain continuously visible without flipping back!
    await expect(page.locator('.board-card[data-slot="0"]')).toHaveAttribute('data-state', 'revealed')
    await expect(page.locator('.board-card[data-slot="0"] .face')).toBeVisible()
    await expect(page.locator('.board-card[data-slot="0"] .back')).toBeHidden()
    // Meanwhile slot 3 (turn, still unrevealed) auto-flips back to hidden after 1s!
    await expect(page.locator('.board-card[data-slot="3"]')).toHaveAttribute('data-state', 'hidden', { timeout: 2200 })
  } finally {
    await Promise.all([p2.close(), p3.close()])
  }
})

test('eliminated player clicks opponent cards directly to request peek and instant-flip after always', async ({ browser, page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const p2 = await browser.newPage({ viewport: { width: 844, height: 390 } })
  const p3 = await browser.newPage({ viewport: { width: 844, height: 390 } })
  try {
    const code = await create(page)
    // Verify Create Room defaults 7-2 bounty to 3 BB and Lobby lets host adjust it.
    await expect(page.getByLabel('7-2 赏金')).toHaveValue('3')
    await page.getByLabel('7-2 赏金').selectOption('0')
    await expect(page.getByLabel('7-2 赏金')).toHaveValue('0')

    await join(p2, code, '明月')
    await join(p3, code, '清风')
    await button(page, '开始游戏').click()

    // Seat 0 (host / page) acts first preflop in 3-player hand -> folds immediately.
    await button(page, '弃牌').click()
    // Bottom bar has NO peek buttons or folded text; click opponent hole cards directly instead!
    await expect(page.locator('.peek-bar')).toHaveCount(0)
    await expect(page.locator('.actions.waiting')).not.toContainText('本手已弃牌')
    const peekP2 = page.getByRole('button', { name: '申请查看 明月 的手牌', exact: true })
    const peekP3 = page.getByRole('button', { name: '申请查看 清风 的手牌', exact: true })
    await expect(peekP2).toBeVisible()
    await expect(peekP3).toBeVisible()
    await expect(page.locator('.board-peek-trigger')).toHaveCount(0)
    // Peekable opponent card backs keep their clean pixel silhouette without extra border or blue glow.
    await expect(peekP2.locator('.opp-mini-back').first()).toHaveCSS('border-top-width', '0px')
    await expect(peekP2.locator('.opp-mini-back').first()).toHaveCSS('box-shadow', 'none')
    await expect(peekP2.locator('.opp-mini-back').first()).toHaveAttribute('data-card-back', 'silk')

    await peekP2.click()
    await peekP3.click()
    await expect(page.locator('.seat .opp-backs[data-peek-state="pending"]')).toHaveCount(2)
    await expect(page.locator('.seat .opp-backs[data-peek-state="pending"]').first()).not.toContainText('待同意')

    // Both p2 and p3 receive floating non-blocking peek request cards with 3 options.
    await expect(p2.locator('.peek-toast')).toContainText('申请查看你的手牌')
    await expect(p3.locator('.peek-toast')).toContainText('申请查看你的手牌')
    // p2 clicks 拒绝; p3 clicks 总是.
    await p2.locator('.peek-toast').getByRole('button', { name: '拒绝' }).click()
    await p3.locator('.peek-toast').getByRole('button', { name: '总是' }).click()

    // Host sees 清风's 2 cards cleanly without 观牌 badge, and 明月's cards show rejected state cleanly!
    await expect(page.locator('.seat .reveal.is-peeked .face')).toHaveCount(2)
    await expect(page.locator('.seat .reveal.is-peeked .peek-tag')).toHaveCount(0)
    await expect(page.locator('.seat .opp-backs[data-peek-state="rejected"]')).toContainText('已拒')
    // Bottom waiting bar stays completely empty after peeking!
    await expect(page.locator('.actions.waiting')).toHaveText('')
    // Strict privacy: 明月 must NOT see 清风's cards!
    await expect(p2.locator('.seat .reveal')).toHaveCount(0)

    // End hand 1 (p2 folds -> p3 wins) and wait for hand 2.
    await button(p2, '弃牌').click()
    await expect(page.locator('.game')).toHaveAttribute('data-hand', '2', { timeout: 10000 })

    // In hand 2, before host folds, 清风's cards are hidden again!
    await expect(page.locator('.seat .reveal')).toHaveCount(0)
    // Fold host's turn in hand 2 (act whoever is first until host can fold).
    for (const actor of [p2, p3, page]) {
      const callBtn = actor.getByRole('button', { name: /^(跟注 |过牌)/ })
      if (actor !== page && await callBtn.isVisible({ timeout: 500 }).catch(() => false)) {
        await callBtn.click()
      }
    }
    await button(page, '弃牌').click()
    // Because 清风 chose 总是, clicking 清风's face-down cards directly flips them open with ZERO popup on p3!
    const instantPeek = page.getByRole('button', { name: '直接查看 清风 的手牌', exact: true })
    await expect(instantPeek).toBeVisible()
    await instantPeek.click()
    await expect(page.locator('.seat .reveal.is-peeked .face')).toHaveCount(2)
    await expect(p3.locator('.peek-toast')).toHaveCount(0)
    await expect(p2.locator('.seat .reveal')).toHaveCount(0)
    await expect(page.locator('.actions.waiting')).toHaveText('')
  } finally {
    await Promise.all([p2.close(), p3.close()])
  }
})

test('squid game stacks squid chips, settles on last zero-squid player, repays debt on rebuy, and supports side betting', async ({ browser, page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const p2 = await browser.newPage({ viewport: { width: 844, height: 390 } })
  const p3 = await browser.newPage({ viewport: { width: 844, height: 390 } })
  const p4 = await browser.newPage({ viewport: { width: 844, height: 390 } })
  try {
    // Create room -> verify Squid Game is ON by default!
    const code = await create(page)
    await expect(page.getByLabel('鱿鱼游戏')).toHaveValue('on')
    await page.getByLabel('7-2 赏金').selectOption('0')
    await join(p2, code, '二号')
    await join(p3, code, '三号')
    await join(p4, code, '四号')
    await button(page, '开始游戏').click()

    // Hand 1: 4 players (0,1,2,3). Dealer=0 -> UTG is seat 3 (四号), then seat 0 (page).
    // Four folds, then Host folds -> both eliminated and can side-bet against each other!
    await button(p4, '弃牌').click()
    await button(page, '弃牌').click()

    // Host opens 外围对赌 modal and bets 60 on 二号.
    await page.getByRole('button', { name: /外围对赌/ }).click()
    const sbModal = dialog(page)
    await expect(sbModal).toBeVisible()
    await sbModal.getByRole('radio', { name: '二号' }).click()
    await sbModal.getByLabel('外围下注金额').fill('60')
    await sbModal.getByRole('button', { name: /押注 60/ }).click()
    await expect(page.locator('.actions.waiting .sidebet-trigger')).toContainText('已押 二号 60')
    await expect(page.locator('.seat .opp-backs.can-peek')).toHaveCount(0)

    // p4 bets 40 on 三号.
    await p4.getByRole('button', { name: /外围对赌/ }).click()
    const p4Modal = dialog(p4)
    await p4Modal.getByRole('radio', { name: '三号' }).click()
    await p4Modal.getByLabel('外围下注金额').fill('40')
    await p4Modal.getByRole('button', { name: /押注 40/ }).click()

    // Live side-bet pool pill and round-bets button live in .table-score above the board without 当前注额 or .street!
    await expect(page.locator('.street, .current-bet')).toHaveCount(0)
    await expect(page.locator('.table-score .sidebet-live-pill')).toContainText('100')
    const hudParity = await page.locator('.table-score .info-pill').evaluateAll((els) =>
      els.map((el) => {
        const s = getComputedStyle(el)
        const r = el.getBoundingClientRect()
        return { h: Math.round(r.height), fs: s.fontSize, bottom: r.bottom }
      }),
    )
    expect(hudParity).toHaveLength(2)
    expect(new Set(hudParity.map((x) => x.h)).size).toBe(1)
    expect(new Set(hudParity.map((x) => x.fs)).size).toBe(1)
    const boardTop = (await page.locator('.board').boundingBox())!.y
    expect(hudParity.every((x) => x.bottom <= boardTop + 1)).toBe(true)

    // Verify west (desktop) and east (mobile) text bubbles float above portrait without covering hole cards or clipping.
    await button(p2, '发送表情').click()
    await p2.locator('.emote-popover input').fill('咖啡都凉了～')
    await p2.locator('.emote-popover button[type="submit"]').click()
    await expect(page.locator('.west .emote-bubble[data-kind="text"]')).toHaveText('咖啡都凉了～')
    await expect(p3.locator('.east .emote-bubble[data-kind="text"]')).toHaveText('咖啡都凉了～')
    for (const [view, zone] of [[page, '.west'], [p3, '.east']] as const) {
      const check = await view.locator(zone + ' .seat').evaluate((seat) => {
        const bubble = seat.querySelector('.emote-bubble-body')!.getBoundingClientRect()
        const cards = seat.querySelector('.opp-backs')!.getBoundingClientRect()
        const overlap =
          Math.min(bubble.right, cards.right) - Math.max(bubble.left, cards.left) > 1 &&
          Math.min(bubble.bottom, cards.bottom) - Math.max(bubble.top, cards.top) > 1
        const clipped =
          bubble.left < -0.5 || bubble.top < -0.5 || bubble.right > innerWidth + 0.5 || bubble.bottom > innerHeight + 0.5
        return { overlap, clipped }
      })
      expect(check, zone).toEqual({ overlap: false, clipped: false })
    }

    // 二号 bets on flop and 三号 folds -> 二号 wins both the hand (+1 squid!) AND Host wins the 100 side-bet pool (+40 net)!
    await button(p2, '跟注 10').click()
    await button(p3, '过牌').click()
    await button(p2, '下注').click()
    await button(p2, '下注至 20').click()
    await button(p3, '弃牌').click()

    await expect(page.locator('.table-callout[data-kind="sidebet"]')).toContainText('+40', { timeout: 8000 })
    // 二号 now displays unified pixel squid chip stack right before regular chip stack (no separate squid number)!
    const squidStack = page.locator('.seat .balance .squid-stack[data-squids="1"]').first()
    await expect(squidStack).toBeVisible()
    const orderOk = await page.locator('.seat .balance:has(.squid-stack)').first().evaluate((bal) => {
      const children = Array.from(bal.children)
      const squidIdx = children.findIndex((el) => el.classList.contains('squid-stack'))
      const chipIdx = children.findIndex((el) => el.classList.contains('chip-stack') && !el.classList.contains('squid-stack'))
      return squidIdx >= 0 && chipIdx > squidIdx
    })
    expect(orderOk).toBe(true)
  } finally {
    await Promise.all([p2.close(), p3.close(), p4.close()])
  }
})

test('all-in river kill shows live equity updates, dramatic banner, and tilt/crown auras across viewports', async ({ page }) => {
  // 2-player practice, hero seat 0 (BTN/SB) gets Ks Kd, bot seat 1 (BB) gets As Ad.
  // Flop: 2c 5h 9d | Turn: 3s (KK has 2 outs!) | River: Kh -> 绝境河杀!
  await setPracticeDeck(page, ['As', 'Ks', 'Ad', 'Kd', '4c', '2c', '5h', '9d', '6c', '3s', '7c', 'Kh'])
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/')
  await login(page)

  await openSoloDialog(page)
  await button(page, '减少人数').click()
  await button(page, '减少人数').click()
  await button(page, '开始游戏').click()

  await button(page, '加注').click()
  await button(page, '全下').click()
  await button(page, '全下 1,000').click()

  // Bot holds AA and calls all-in -> settling runout starts with live equity badges!
  await page.locator('.game[data-settling]').waitFor({ state: 'visible', timeout: 8000 })
  await expect(page.locator('.runout-equity')).toHaveCount(2)
  // Leader gold foil and tilt aura must NOT spoil outcome during runout!
  await expect(page.locator('.joker-foil')).toHaveCount(0)
  await expect(page.locator('.aura-tilt')).toHaveCount(0)
  // Wait for turn equity with 2 outs to appear mid-runout, then river-kill settlement!
  await expect(page.locator('.my-profile .runout-equity')).toContainText('2张', { timeout: 9000 })
  await expect(page.locator('.table-callout[data-kind="riverKill"]')).toContainText('绝境河杀', { timeout: 8000 })
  await expect(page.locator('.my-profile .joker-foil[data-tier="leader"]')).toBeVisible()
  await expect(page.locator('.seat .aura-tilt')).toBeVisible()
})

test('leader gold foil tracks check, bet, raise, call, all-in, and fold animations without detaching', async ({ browser, page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 1280, height: 720 })
  const guest = await browser.newPage({ viewport: { width: 844, height: 390 }, reducedMotion: 'no-preference' })
  try {
    const code = await create(page)
    await page.getByLabel('下一手间隔').selectOption('0')
    await join(guest, code, '流金')
    await expect(page.locator('.entry')).toHaveCount(2)
    await button(page, '开始游戏').click()

    // Hand 1: host raises and guest folds -> host (seat 0) becomes chip leader with gold foil.
    await button(page, '加注').click()
    await page.getByLabel('加注金额').fill('60')
    await button(page, '加注至 60').click()
    await button(guest, '弃牌').click()
    await expect(page.locator('.my-profile .joker-foil[data-tier="leader"]')).toBeVisible()

    // Hand 2: seat 0 (BB) is chip leader on both desktop (host) and mobile landscape (guest).
    await button(page, '下一手').click()
    const leaderArt = page.locator('[data-seat="0"] .joker-art')
    const leaderFoil = leaderArt.locator('.joker-foil[data-tier="leader"]')
    await expect(leaderFoil).toBeVisible()
    await expect(guest.locator('[data-seat="0"] .joker-art .joker-foil[data-tier="leader"]')).toBeVisible()

    const expectTrackedTransform = async (view: Page, move: string) => {
      const art = view.locator('[data-seat="0"] .joker-art')
      await expect(art).toHaveAttribute('data-action', move)
      // Observe live non-identity CSS transform on the foil tracker synced to the painted card.
      await expect.poll(() => art.evaluate((el) => {
        const track = el.querySelector<HTMLElement>('.foil-track-front')
        return track ? getComputedStyle(track).transform : 'none'
      }), { intervals: [16, 25, 35, 50], timeout: 1500 }).not.toBe('none')
    }

    // 1. Check: painted double-tap knocks sync the gold foil tracker to the card transform.
    await button(guest, '跟注 10').click()
    await button(page, '过牌').click()
    await Promise.all([
      expectTrackedTransform(page, 'check'),
      expectTrackedTransform(guest, 'check'),
    ])

    // 2. Bet on flop
    await button(page, '下注').click()
    await button(page, '下注至 20').click()
    await Promise.all([
      expectTrackedTransform(page, 'bet'),
      expectTrackedTransform(guest, 'bet'),
    ])

    // 3. Raise after guest raises
    await button(guest, '加注').click()
    await guest.getByLabel('加注金额').fill('60')
    await button(guest, '加注至 60').click()
    await button(page, '加注').click()
    await page.getByLabel('加注金额').fill('120')
    await button(page, '加注至 120').click()
    await Promise.all([
      expectTrackedTransform(page, 'raise'),
      expectTrackedTransform(guest, 'raise'),
    ])

    // 4. Call after guest re-raises
    await button(guest, '加注').click()
    await guest.getByLabel('加注金额').fill('200')
    await button(guest, '加注至 200').click()
    await button(page, '跟注 80').click()
    await expectTrackedTransform(page, 'call')

    // 5. All-in on turn (host acts first postflop)
    await button(page, '下注').click()
    await button(page, '全下').click()
    await page.locator('.actions button[data-poker-move]:has-text("全下")').click()
    await expectTrackedTransform(page, 'allin')
    // After 1s ignite ends, steady burn resets transform back to idle while staying aligned.
    await expect.poll(() => leaderArt.evaluate((el) => {
      const track = el.querySelector<HTMLElement>('.foil-track-front')
      return track ? getComputedStyle(track).transform : ''
    }), { timeout: 2500 }).toBe('none')

    // Guest folds -> host remains chip leader for Hand 3 to verify Fold tracking.
    await button(guest, '弃牌').click()
    await expect(button(page, '下一手')).toBeVisible()
    await button(page, '下一手').click()
    // Hand 3: host (seat 0) is BTN/SB and acts first preflop -> Fold!
    await button(page, '弃牌').click()
    await expectTrackedTransform(page, 'fold')
    // After fold finishes, transform cleans up to none.
    await expect.poll(() => leaderArt.evaluate((el) => {
      const track = el.querySelector<HTMLElement>('.foil-track-front')
      return track ? getComputedStyle(track).transform : ''
    }), { timeout: 2500 }).toBe('none')
  } finally {
    await guest.close()
  }
})

test('action and board-reveal SFX use reduced base levels and respect effects volume live', async ({ browser, page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 1280, height: 720 })
  const guest = await browser.newPage({ viewport: { width: 844, height: 390 }, reducedMotion: 'no-preference' })
  const howlVolume = (name: string) => page.evaluate((n) => {
    type SoundObj = { _id: number; _volume: number }
    type Track = { _src: string | string[]; _volume: number; _sounds: SoundObj[] }
    const howls = (window as typeof window & { Howler: { _howls: Track[] } }).Howler._howls
    const track = howls.find((t) => (Array.isArray(t._src) ? t._src[0] : t._src) === `/sounds/${n}.wav`)
    if (!track) return null
    return {
      group: track._volume,
      sounds: track._sounds.map((s) => s._volume),
    }
  }, name)
  const revealHowls = () => page.evaluate(() => {
    type SoundObj = { _volume: number }
    type Track = { _src: string | string[]; _volume: number; _sounds: SoundObj[] }
    const howls = (window as typeof window & { Howler: { _howls: Track[] } }).Howler._howls
    return howls
      .map((t) => ({
        src: Array.isArray(t._src) ? t._src[0] : t._src,
        group: t._volume,
        sounds: t._sounds.map((s) => s._volume),
      }))
      .filter((t) => /^\/sounds\/(reveal-[\w-]+|flip|pop)\.wav$/.test(t.src))
  })

  try {
    const code = await create(page)
    await page.getByLabel('下一手间隔').selectOption('0')
    await join(guest, code, '调音')
    await expect(page.locator('.entry')).toHaveCount(2)

    // Lower SFX volume to 40% BEFORE playing any poker actions or board reveals.
    await button(page, '游戏设置').click()
    await page.getByRole('slider', { name: '音效音量' }).fill('40')
    await button(page, '关闭').click()

    await button(page, '开始游戏').click()
    // Trigger raise -> call -> flop reveal -> check -> bet -> allin -> fold.
    await button(page, '加注').click()
    await page.getByLabel('加注金额').fill('60')
    await button(page, '加注至 60').click()
    await button(guest, '跟注 40').click()
    // Wait for the 1s street gap + flop reveal animation to actually play its reveal cues.
    await expect.poll(async () => (await revealHowls()).length, { timeout: 6000 }).toBeGreaterThan(0)
    await expect.poll(async () => (await revealHowls()).every((r) => r.sounds.length > 0), { timeout: 6000 }).toBe(true)
    await button(guest, '过牌').click()
    await button(page, '下注').click()
    await button(page, '下注至 20').click()
    await button(guest, '加注').click()
    await button(guest, '全下').click()
    await guest.locator('.actions button[data-poker-move]:has-text("全下")').click()
    await button(page, '弃牌').click()

    const expectedBase: Record<string, number> = {
      chip: 0.22,
      deal: 0.3,
      check: 0.1725,
      fold: 0.17625,
      call: 0.18,
      bet: 0.1875,
      raise: 0.18375,
      allin: 0.1875,
    }
    for (const [name, base] of Object.entries(expectedBase)) {
      await expect.poll(async () => (await howlVolume(name))?.group).toBeCloseTo(base * 0.4, 3)
      const info = (await howlVolume(name))!
      expect(info.sounds.length).toBeGreaterThan(0)
      for (const sVol of info.sounds) expect(sVol).toBeCloseTo(base * 0.4, 3)
    }

    // Verify flop board reveal cues were loaded & scaled by 40% (never exceeding 0.2 * 0.4).
    await expect.poll(async () => (await revealHowls()).length).toBeGreaterThan(0)
    const reveals40 = await revealHowls()
    for (const r of reveals40) {
      expect(r.group).toBeGreaterThan(0)
      expect(r.group).toBeLessThanOrEqual(0.32 * 0.4 + 0.005)
      for (const sVol of r.sounds) {
        expect(sVol).toBeGreaterThan(0)
        expect(sVol).toBeLessThanOrEqual(0.2 * 0.4 + 0.01)
      }
    }

    // Raise SFX volume to 100% live -> all cached action howls update to their reduced (3/4) base levels.
    await button(page, '游戏设置').click()
    await page.getByRole('slider', { name: '音效音量' }).fill('100')
    for (const [name, base] of Object.entries(expectedBase)) {
      await expect.poll(async () => (await howlVolume(name))?.group).toBeCloseTo(base, 3)
    }

    // Set SFX volume to 0% -> all cached action & reveal howls drop to 0 and new actions stay silent.
    await page.getByRole('slider', { name: '音效音量' }).fill('0')
    for (const name of Object.keys(expectedBase)) {
      await expect.poll(async () => (await howlVolume(name))?.group).toBe(0)
    }
    await button(page, '关闭').click()

    const starts = await page.evaluateHandle(() => {
      const count = { effects: 0 }
      const start = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (!this.loop && this.buffer && this.buffer.length > 1) count.effects++
        start.apply(this, args)
      }
      return count
    })
    await button(page, '下一手').click()
    await button(guest, '弃牌').click()
    await expect(button(page, '下一手')).toBeVisible()
    expect(await starts.jsonValue()).toEqual({ effects: 0 })
  } finally {
    await guest.close()
  }
})

test('pixel card back defaults to silk and switches live between silk, wave, and nebula in settings', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/')
  await login(page)
  await startPractice(page)

  // Default card back is A+ (绯红丝绸 / silk) on both board slots and opponent hole cards.
  const boardBacks = page.locator('.board .back')
  const oppBacks = page.locator('.seat .opp-mini-back')
  await expect(boardBacks).toHaveCount(5)
  await expect(boardBacks.first()).toHaveAttribute('data-card-back', 'silk')
  await expect(boardBacks.first().locator('img')).toHaveAttribute('src', '/art/card-back-silk.png')
  await expect(oppBacks.first()).toHaveAttribute('data-card-back', 'silk')

  // Open 游戏设置 -> switch to 靛蓝拱浪 (wave) and verify live update on the table.
  await button(page, '游戏设置').click()
  const silkOpt = page.getByRole('radio', { name: '绯红丝绸' })
  const waveOpt = page.getByRole('radio', { name: '靛蓝拱浪' })
  const nebulaOpt = page.getByRole('radio', { name: '暗夜星云' })
  await expect(silkOpt).toBeChecked()
  await waveOpt.click()
  await expect(waveOpt).toBeChecked()
  await expect(boardBacks.first()).toHaveAttribute('data-card-back', 'wave')
  await expect(boardBacks.first().locator('img')).toHaveAttribute('src', '/art/card-back-wave.png')
  await expect(oppBacks.first()).toHaveAttribute('data-card-back', 'wave')

  // Switch to 暗夜星云 (nebula), close, reload, and verify persistence in localStorage.
  await nebulaOpt.click()
  await expect(nebulaOpt).toBeChecked()
  await expect(boardBacks.first()).toHaveAttribute('data-card-back', 'nebula')
  await expect(boardBacks.first().locator('img')).toHaveAttribute('src', '/art/card-back-nebula.png')
  await button(page, '关闭').click()

  await page.reload()
  await startPractice(page)
  await expect(page.locator('.board .back').first()).toHaveAttribute('data-card-back', 'nebula')
  await expect(page.locator('.seat .opp-mini-back').first()).toHaveAttribute('data-card-back', 'nebula')
  await button(page, '游戏设置').click()
  await expect(page.getByRole('radio', { name: '暗夜星云' })).toBeChecked()
})

test('practice supports normal vs super mode with joker draft, skills, settings, no GTO, and responsive layout', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await setPracticeDeck(page, [
    '9c', 'As', '8d', 'Ah',
    '2c', 'Kd', '7h', '3s',
    '5d', 'Tc',
    '4c', 'Jh',
  ])
  await page.goto('/?debug=1')
  await login(page)

  // Production build must never expose practice debug panel or window.__practiceDebug.
  await expect(page.locator('.debug')).toHaveCount(0)
  expect(await page.evaluate(() => '__practiceDebug' in window)).toBe(false)

  // Open unified 创建房间 -> 单人模式: default mode is 普通模式 with 牌桌异象 hidden.
  await openSoloDialog(page)
  const dlg = dialog(page)
  await expect(dlg.getByRole('button', { name: '普通模式' })).toHaveAttribute('aria-pressed', 'true')
  await expect(dlg.getByRole('button', { name: '超级模式' })).toHaveAttribute('aria-pressed', 'false')
  await expect(dlg.getByRole('button', { name: '每 3 手触发' })).toHaveCount(0)

  // Switch to 超级模式 -> 牌桌异象 option appears (default 每 3 手触发) and tooltip works on hover.
  const superBtn = dlg.getByRole('button', { name: '超级模式' })
  await superBtn.hover()
  await expect(page.getByRole('tooltip')).toContainText('超级模式')
  await superBtn.click()
  await expect(superBtn).toHaveAttribute('aria-pressed', 'true')
  await expect(dlg.getByRole('button', { name: '每 3 手触发' })).toHaveAttribute('aria-pressed', 'true')
  await expect(dlg).toContainText('开局三选一小丑')

  // Choose 2 seats for deterministic preflop/flop progression, then start practice.
  const fewer = dlg.getByRole('button', { name: '减少人数' })
  await fewer.click()
  await fewer.click()
  await dlg.getByRole('button', { name: '开始游戏' }).click()

  // Super Mode practice opens private 3-choice Joker draft with active countdown timer.
  const draftDialog = page.getByRole('dialog', { name: '选择本局小丑' })
  await expect(draftDialog).toBeVisible()
  await expect(draftDialog.locator('.joker-draft-note .timer')).toBeVisible()
  await expect(draftDialog).toContainText('本局沿用')
  const draftChoices = draftDialog.locator('.joker-draft button')
  await expect(draftChoices).toHaveCount(3)
  const offerLabels = await draftChoices.evaluateAll((btns) => btns.map((b) => b.getAttribute('aria-label')))
  expect(new Set(offerLabels).size).toBe(3)
  expect(offerLabels).not.toContain('选择 经典小丑')

  // Pick a Joker -> immediately deals Hand 1 on the Table.
  const chosenPortrait = await draftChoices.first().locator('img').getAttribute('src')
  const chosenId = chosenPortrait!.split('/').at(-1)!.replace('.png', '') as SkillJoker
  await draftChoices.first().click()
  await expect(draftDialog).toHaveCount(0)
  await expect(page.locator('.game')).toHaveAttribute('data-hand', '1')
  await expect(page.locator('.local-game.is-super')).toHaveText('超级练习')
  await expect(page.locator('.my-profile .avatar')).toHaveAttribute('src', chosenPortrait!)
  await expect(page.locator('.inhand .card')).toHaveCount(2)

  // GTO 答案 must NOT appear in Super Mode practice, and Effect Log defaults to OPEN automatically.
  await expect(page.getByRole('button', { name: '查看 GTO 标准答案' })).toHaveCount(0)
  await expect(button(page, '触发日志')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.ef-log-panel')).toBeVisible()

  // Verify responsive layout on desktop, medium, and compact mobile landscape without horizontal overflow.
  for (const [width, height] of [[1440, 900], [1100, 580], [844, 390], [568, 320]] as const) {
    await page.setViewportSize({ width, height })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, `${width}x${height} overflow`).toBeLessThanOrEqual(1)
    await expect(page.locator('.local-game.is-super')).toBeVisible()
  }
  await page.setViewportSize({ width: 1280, height: 720 })

  // Advance to Hero's skill window (preflop for heart/honey, flop for the other 22 jokers) and trigger the skill.
  if (chosenId !== 'heart' && chosenId !== 'honey') {
    await page.getByRole('button', { name: /^(过牌|跟注)/ }).click()
    await expect(page.locator('.board .face')).toHaveCount(3, { timeout: 10000 })
  }
  const skillBtn = page.getByRole('button', { name: '发动 · ' + JOKER_SKILLS[chosenId].name })
  if (await skillBtn.isVisible({ timeout: 8000 }).catch(() => false)) {
    await skillBtn.click()
    if (chosenId === 'lulu') {
      await page.locator('.joker-hole-options button').first().click()
      await page.getByRole('button', { name: /^(下注|加注)至 / }).click()
    } else if (chosenId === 'glacier' || chosenId === 'duo') {
      await button(page, chosenId === 'glacier' ? '冰封并下注' : '加戏并下注').click()
      await page.getByRole('button', { name: /^(下注|加注)至 / }).click()
    } else if (chosenId === 'captain') {
      await page.getByRole('button', { name: /^套牢 .* 并下注$/ }).click()
      await page.getByRole('button', { name: /^(下注|加注)至 / }).click()
    } else if (chosenId === 'scarlet') {
      await page.locator('.joker-hole-options button').first().click()
      await page.locator('.joker-hole-options button').first().click()
    } else if (chosenId === 'sundae' || chosenId === 'honey' || chosenId === 'blaze' || chosenId === 'prism') {
      await page.locator('.joker-hole-options button').first().click()
    } else if (chosenId === 'diamond') {
      await page.locator('.joker-rank-btns button').first().click()
    } else if (chosenId === 'gold') {
      await page.locator('.joker-options button').first().click()
    } else if (chosenId === 'mask' || chosenId === 'mime' || chosenId === 'mint') {
      await page.getByRole('button', { name: /^指定 .* 发动$/ }).click()
    } else if (chosenId === 'lion') {
      await button(page, '发动并过牌').click()
    } else {
      await button(page, '确认发动').click()
      if (chosenId === 'moon') {
        await expect(page.locator('.joker-pending-card .card')).toHaveCount(3)
        await page.locator('.joker-options button').first().click()
      }
    }
    await expect(page.locator('.ef-log-panel')).toBeVisible()
    await expect(page.locator('.ef-log-panel')).toContainText(JOKER_SKILLS[chosenId].name)
    await button(page, '触发日志').click()
    await expect(page.locator('.ef-log-panel')).toHaveCount(0)
    await button(page, '触发日志').click()
    await expect(page.locator('.ef-log-panel')).toBeVisible()
  }

  // Settle Hand 1 (fold whenever Hero acts, or wait if Clock / bot fold already settled the hand).
  const settingsBtn = button(page, '练习设置')
  const foldBtn = button(page, '弃牌')
  for (let i = 0; i < 6; i++) {
    if (await settingsBtn.isVisible()) break
    await Promise.race([
      settingsBtn.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {}),
      foldBtn.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {}),
    ])
    if (await settingsBtn.isVisible()) break
    if ((await foldBtn.isVisible()) && (await foldBtn.isEnabled())) {
      await foldBtn.click()
    } else if (await button(page, '过牌').isVisible().catch(() => false)) {
      await button(page, '过牌').click()
    } else if (await page.getByRole('button', { name: /^跟注 / }).isVisible().catch(() => false)) {
      await page.getByRole('button', { name: /^跟注 / }).click()
    }
  }
  await expect(settingsBtn).toBeVisible({ timeout: 15000 })
  await settingsBtn.click()
  await expect(page.locator('.local-game.is-super')).toHaveText('超级练习')
  await expect(page.locator('.room-settings')).toContainText('超级模式')
  const wildSelect = page.getByLabel('牌桌异象')
  await expect(wildSelect).toHaveValue('on')
  await wildSelect.selectOption('off')
  await expect(wildSelect).toHaveValue('off')

  // Resume Hand 2 -> must NOT re-draft and keeps Hero's drafted Joker.
  await button(page, '开始游戏').click()
  await expect(page.getByRole('dialog', { name: '选择本局小丑' })).toHaveCount(0)
  await expect(page.locator('.game')).toHaveAttribute('data-hand', '2')
  await expect(page.locator('.my-profile .avatar')).toHaveAttribute('src', chosenPortrait!)
})

test('practice super mode victory overlay distinguishes mode and restart re-drafts in super mode', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  // 2-player practice: order from dealer (hero seat 0) is [bot, hero].
  // Bot gets Ks Kd, Hero gets As Ah; clean runout gives Hero a clean all-in win.
  await setPracticeDeck(page, [
    'Ks', 'As', 'Kd', 'Ah',
    '2c', '5d', '8h', '3s',
    '4c', '9d',
    '6c', 'Jc',
  ])
  await page.goto('/')
  await login(page)
  await openSoloDialog(page)
  const dlg = dialog(page)
  await dlg.getByRole('button', { name: '超级模式' }).click()
  await dlg.getByRole('button', { name: '减少人数' }).click()
  await dlg.getByRole('button', { name: '减少人数' }).click()
  await dlg.getByRole('button', { name: '开始游戏' }).click()

  // Complete initial 3-choice draft.
  const draftDialog = page.getByRole('dialog', { name: '选择本局小丑' })
  await expect(draftDialog).toBeVisible()
  await draftDialog.locator('.joker-draft button').first().click()
  await expect(draftDialog).toHaveCount(0)

  // Hero shoves preflop with AA; bot calls with KK and busts!
  await button(page, '加注').click()
  await button(page, '全下').click()
  await button(page, '全下 1,000').click()

  const overlay = page.locator('.practice-outcome.is-victory')
  await expect(overlay).toBeVisible({ timeout: 20000 })
  await expect(overlay).toContainText('超级练习 · 清台大捷')

  // Click 重开一局 -> preserves Super Mode and opens a fresh 3-choice Joker draft!
  await overlay.getByRole('button', { name: '重开一局' }).click()
  await expect(overlay).toHaveCount(0)
  await expect(draftDialog).toBeVisible()
  await expect(draftDialog.locator('.joker-draft button')).toHaveCount(3)
})

test('unified create room dialog toggles solo vs online defaults, collapses advanced settings, and preserves custom solo stack/blinds', async ({ page }) => {
  await setPracticeDeck(page, ['Ks', 'As', 'Kd', 'Ah', '5c', '2d', '8c', '9h', '6c', '4s', '3c', 'Td'])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/')
  await login(page)

  // Home has unified 创建房间 + 加入房间 and no separate 单人练习 button.
  await expect(button(page, '创建房间')).toBeVisible()
  await expect(button(page, '单人练习')).toHaveCount(0)

  // Even when connected, the dialog opens in solo mode.
  await openSoloDialog(page)
  const dlg = dialog(page)
  await expect(button(page, '联机模式')).toHaveAttribute('aria-pressed', 'false')
  await expect(dlg).toContainText('桌上人数')
  await expect(dlg).toContainText('4 人')
  await expect(button(page, '1,000')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, '开始游戏')).toBeVisible()

  // Advanced settings are collapsed by default with concise summary.
  const advToggle = dlg.getByRole('button', { name: '高级功能', exact: true })
  await expect(advToggle).toHaveAttribute('aria-expanded', 'false')
  await expect(dlg.locator('.advanced-summary')).toHaveText('30秒 · 3秒 · 7-2 3BB · 鱿鱼开 · 偷看关')
  await expect(dlg.getByRole('button', { name: '60 秒', exact: true })).toHaveCount(0)
  await expect(dlg.getByRole('button', { name: '5 BB', exact: true })).toHaveCount(0)

  // Both room types start with the same stack.
  await button(page, '联机模式').click()
  await expect(dlg).toContainText('人数上限')
  await expect(dlg).toContainText('8 人')
  await expect(button(page, '1,000')).toHaveAttribute('aria-pressed', 'true')
  await expect(dlg.getByRole('button', { name: '创建房间', exact: true })).toBeVisible()
  await button(page, '单人模式').click()
  await expect(button(page, '1,000')).toHaveAttribute('aria-pressed', 'true')

  // Manual stack choice is preserved when toggling room type back and forth.
  await dlg.getByRole('button', { name: '5,000', exact: true }).click()
  await dlg.getByRole('button', { name: '联机模式', exact: true }).click()
  await expect(dlg.getByRole('button', { name: '5,000', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(dlg).toContainText('8 人')
  await dlg.getByRole('button', { name: '单人模式', exact: true }).click()
  await expect(dlg.getByRole('button', { name: '5,000', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(dlg).toContainText('4 人')

  // Expand 高级功能, modify settings, collapse again -> summary updates.
  await enableBoardPeek(page)
  await expect(advToggle).toHaveAttribute('aria-expanded', 'true')
  await dlg.getByRole('button', { name: '60 秒', exact: true }).click()
  await dlg.getByRole('button', { name: '5 秒', exact: true }).click()
  await dlg.getByRole('group', { name: '7-2 赏金' }).getByRole('button', { name: '关闭' }).click()
  await advToggle.click()
  await expect(advToggle).toHaveAttribute('aria-expanded', 'false')
  await expect(dlg.locator('.advanced-summary')).toHaveText('60秒 · 5秒 · 无7-2 · 鱿鱼开 · 偷看开')

  // Verify responsive modal layout (collapsed & expanded) across desktop, medium, and phone landscape.
  const submitBtn = dlg.getByRole('button', { name: '开始游戏', exact: true })
  for (const [width, height] of [[1440, 900], [1100, 580], [844, 390], [568, 320]] as const) {
    await page.setViewportSize({ width, height })
    const collapsedOverflow = await dlg.locator('.panel').evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(collapsedOverflow, `${width}x${height} collapsed overflow`).toBeLessThanOrEqual(1)
    await expect(submitBtn, `${width}x${height} submit visible collapsed`).toBeInViewport({ ratio: 1 })
    await advToggle.click()
    const expandedOverflow = await dlg.locator('.panel').evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(expandedOverflow, `${width}x${height} expanded overflow`).toBeLessThanOrEqual(1)
    await expect(submitBtn, `${width}x${height} submit visible expanded`).toBeInViewport({ ratio: 1 })
    const peek = dlg.getByRole('group', { name: '偷看公共牌' })
    await peek.scrollIntoViewIfNeeded()
    const on = peek.getByRole('button', { name: '开启' })
    const off = peek.getByRole('button', { name: '关闭' })
    await expect(on).toBeInViewport({ ratio: 1 })
    await expect(off).toBeInViewport({ ratio: 1 })
    await expect(on).toHaveAttribute('aria-pressed', 'true')
    await off.click()
    await expect(off).toHaveAttribute('aria-pressed', 'true')
    await page.screenshot({ path: test.info().outputPath(`advanced-${width}.png`) })
    await on.click()
    await advToggle.click()
  }
  await page.setViewportSize({ width: 1280, height: 720 })

  // Pick 2 seats + 5,000 stack + 25/50 blinds in 单人模式 and start.
  await dlg.getByRole('button', { name: '25/50', exact: true }).click()
  await dlg.getByRole('button', { name: '减少人数', exact: true }).click()
  await dlg.getByRole('button', { name: '减少人数', exact: true }).click()
  await dlg.getByRole('button', { name: '开始游戏', exact: true }).click()

  // Hero posts SB 25 (4,975 left), bot posts BB 50 (4,950 left).
  await expect(page.locator('.my-profile .balance')).toHaveText('4,975')
  await expect(page.locator('.seat .balance')).toHaveText('4,950')

  // Shove AA to win and confirm 重开一局 preserves custom 5,000 stack & 25/50 blinds!
  await button(page, '加注').click()
  await button(page, '全下').click()
  await button(page, '全下 5,000').click()
  const overlay = page.locator('.practice-outcome.is-victory')
  await expect(overlay).toBeVisible({ timeout: 14000 })
  await expect(overlay).toContainText('10,000')
  await overlay.getByRole('button', { name: '重开一局' }).click()
  await expect(overlay).toHaveCount(0)
  await expect(page.locator('.my-profile .balance')).toHaveText('4,975')
  await expect(page.locator('.seat .balance')).toHaveText('4,950')
  await button(page, '弃牌').click()
  await expect(page.locator('.board-peek-trigger')).toHaveCount(5)
})
