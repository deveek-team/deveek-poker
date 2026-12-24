import { testToken } from './test-token'
import type { Page } from '@playwright/test'
import { test, expect, login } from './fixtures'
import { Client, type Room } from '@colyseus/sdk'
import { JOKERS, JOKER_SKILLS, MAX_SEATS, SKILL_JOKERS, type SkillJoker, type Snapshot } from '@deveek/protocol'
import { mkdirSync, writeFileSync } from 'node:fs'
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const sizes = [
  [2560, 1440],
  [1920, 1080],
  [1440, 900],
  [1280, 720],
  [1280, 800],
  [1240, 800],
  [1320, 800],
  [1152, 768],
  [940, 600],
  [939, 600],
  [1000, 900],
  [1025, 1024],
  [1152, 1100],
  [1101, 761],
  [1024, 768],
  [1024, 600],
  [960, 540],
  [844, 390],
  [812, 375],
  [740, 360],
  [667, 375],
  [568, 320],
  [932, 430],
]
test('home and hand guide reuse the card suits and load chip artwork', async ({ page }) => {
  await page.goto('/')
  await login(page)
  const chips = page.locator('.floaters img')
  await expect(chips.first()).toBeVisible()
  await chips.evaluateAll((images) => Promise.all(images.map((img) => (img as HTMLImageElement).decode())))
  await btn(page, '牌型速查').click()
  for (const suit of ['h', 'd', 's', 'c']) {
    const face = page.locator(`.fan .face.${suit} .card-pip`)
    const path = await face.getAttribute('d')
    expect(path).toBeTruthy()
    await expect(page.locator(`footer .suit.${suit} path`)).toHaveAttribute('d', path!)
    const sample = page.locator(`.ranks span.${suit} .suit path`).first()
    await expect(sample).toBeVisible()
    await expect(sample).toHaveAttribute('d', path!)
  }
})

test('the home portrait is keyboard-selectable and follows the player into a classic room', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 })
  await page.goto('/')
  await login(page)
  await expect(page.locator('.main-joker img')).toHaveAttribute('src', '/art/classic.png')
  await expect(page.locator('.profile img')).toHaveAttribute('src', '/art/classic.png')
  await btn(page, '选择小丑').click()
  const cards = page.locator('.picker img')
  await expect(cards).toHaveCount(JOKERS.length)
  await expect(btn(page, '经典小丑')).toHaveAttribute('aria-pressed', 'true')
  await cards.evaluateAll((nodes) => Promise.all(nodes.map((node) => (node as HTMLImageElement).decode())))
  const ids = await cards.evaluateAll((nodes) =>
    nodes.map((raw) => {
      const n = raw as HTMLImageElement
      return [n.getAttribute('src'), n.naturalWidth, n.naturalHeight]
    }),
  )
  expect(ids).toEqual([...JOKERS.slice(1), JOKERS[0]].map((j) => ['/art/' + j.id + '.png', ...(j.id === 'lulu' ? [213, 285] : [71, 95])]))
  await expect(page.locator('.picker button').last()).toHaveAccessibleName('揭晓神秘小丑')
  await expect(page.locator('.mystery img')).toHaveCSS('opacity', '0')
  await btn(page, '揭晓神秘小丑').press('Enter')
  await expect(btn(page, '狗尾巴噜噜')).toHaveAttribute('aria-pressed', 'false')
  for (const j of JOKERS) {
    const button = btn(page, j.name)
    await button.press('Enter')
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.picker [aria-pressed="true"]')).toHaveCount(1)
  }
  await btn(page, '幻彩小丑').click()
  await btn(page, '保存').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.main-joker img')).toHaveAttribute('src', '/art/prism.png')
  await btn(page, '创建房间').click()
  await page.getByRole('dialog').getByRole('button', { name: '创建房间' }).click()
  await expect(page.locator('.room-settings')).toContainText('普通模式')
  await expect(page.locator('.entry.own img.avatar')).toHaveAttribute('src', '/art/prism.png')
  await btn(page, '添加陪练').click()
  await page.setViewportSize({ width: 667, height: 375 })
  await btn(page, '开始游戏').click()
  await expect(page.locator('.my-profile img.avatar')).toHaveAttribute('src', '/art/prism.png')
  const botSrc = await page.locator('.seat img.avatar').getAttribute('src')
  expect(botSrc).not.toBe('/art/classic.png')
  expect(botSrc).not.toBe('/art/prism.png')
  const botJoker = botSrc?.match(/^\/art\/([a-z]+)\.png$/)?.[1] as SkillJoker
  expect(SKILL_JOKERS).toContain(botJoker)
  await page.locator('.my-profile .avatar').click()
  await expect(page.locator('.seat-detail')).toContainText('幻彩小丑')
  await expect(page.locator('.joker-detail')).toHaveCount(0)
  await expect(page.locator('.seat-cards .card')).toHaveCount(2)
  await btn(page, '关闭').click()
  await page.locator('.seat .avatar').click()
  await expect(page.locator('.seat-detail')).toContainText(JOKERS.find((j) => j.id === botJoker)!.name)
  await expect(page.locator('.joker-detail')).toHaveCount(0)
})

test('bots use distinct random non-default Jokers in practice and skills rooms', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await page.goto('/')
  await login(page)
  await btn(page, '单人练习').click()
  await btn(page, '开始练习').click()
  await expect(page.locator('.seat')).toHaveCount(3)
  const practiceSrcs = await page.locator('.seat img.avatar').evaluateAll((nodes) =>
    nodes.map((n) => n.getAttribute('src')),
  )
  expect(new Set(practiceSrcs).size).toBe(3)
  for (const src of practiceSrcs) {
    expect(src).not.toBe('/art/classic.png')
    const id = src?.match(/^\/art\/([a-z]+)\.png$/)?.[1] as SkillJoker
    expect(SKILL_JOKERS).toContain(id)
  }
  await page.locator('.seat .avatar').first().click()
  await expect(page.locator('.joker-detail')).toHaveCount(0)
  await btn(page, '关闭').click()
  await btn(page, '离开房间').click()
  await btn(page, '离开').click()

  await btn(page, '创建房间').click()
  await btn(page, '超级模式').click()
  await page.getByRole('dialog').getByRole('button', { name: '创建房间' }).click()
  await btn(page, '添加陪练').click()
  await expect(page.locator('.entry:not(.own)')).toHaveCount(1)
  await btn(page, '添加陪练').click()
  await expect(page.locator('.entry:not(.own)')).toHaveCount(2)
  const lobbyBots = await page.locator('.entry:not(.own) img.avatar').evaluateAll((nodes) =>
    nodes.map((n) => n.getAttribute('src')),
  )
  expect(lobbyBots).toHaveLength(2)
  expect(new Set(lobbyBots).size).toBe(2)
  for (const src of lobbyBots) {
    expect(src).not.toBe('/art/classic.png')
    expect(SKILL_JOKERS).toContain(src?.match(/^\/art\/([a-z]+)\.png$/)?.[1] as SkillJoker)
  }
  await btn(page, '开始游戏').click()
  await page.getByRole('dialog', { name: '选择本局小丑' }).locator('.joker-draft button').first().click()
  await expect(page.locator('.seat')).toHaveCount(2)
  const tableBots = await page.locator('.seat img.avatar').evaluateAll((nodes) =>
    nodes.map((n) => n.getAttribute('src')),
  )
  expect(new Set(tableBots)).toEqual(new Set(lobbyBots))
  const firstId = tableBots[0]!.match(/^\/art\/([a-z]+)\.png$/)![1] as SkillJoker
  await page.locator('.seat .avatar').first().click()
  await expect(page.locator('.joker-detail')).toContainText(JOKER_SKILLS[firstId].name)
})
async function checkLayout(page: Page, stage: string, engine: string) {
  const problems: string[] = []
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
    if (stage === 'raise' && [1440, 844, 568].includes(width)) {
      const geometry = () => page.locator('.rail, .player .avatar, .board, .inhand, .wager, .turn-fuse')
        .evaluateAll((nodes) => nodes.map((node) => {
          const { x, y, width, height } = node.getBoundingClientRect()
          return [x, y, width, height]
        }))
      await btn(page, '取消加注').click()
      const before = await geometry()
      await btn(page, '加注').click()
      expect(await geometry()).toEqual(before)
      await btn(page, '半池').click()
      expect(await geometry()).toEqual(before)
      await btn(page, '取消加注').click()
      expect(await geometry()).toEqual(before)
      await btn(page, '加注').click()
      expect((await page.getByLabel('加注滑杆').boundingBox())!.width).toBeGreaterThan(80)
    }
    const issues = await page.evaluate(() => {
      const all = (s: string) => Array.from(document.querySelectorAll<HTMLElement>(s)).filter((el) => el.getClientRects().length)
      const blocks = all(
        '.player,.board,.information,.inhand,.my-state,.actions,.tools,.room-tools,.pot,.street,.wager,.seat-hand:has(.reveal) .avatar,.reveal .card,.reveal-action',
      )
      const failures: string[] = []
      if (innerWidth >= 1440 && innerHeight >= 900) {
        if (all('.inhand')[0].offsetWidth < 185) failures.push('small hand')
        if (all('.board')[0].offsetWidth < 660) failures.push('small board')
      }
      const testNodes = [
        ...blocks,
        ...all(
          '.player .avatar,.player .last,.player .balance,.actions button,.actions input,.reveal,.pot-results,.board .face',
        ),
      ]
      const name = (el: HTMLElement) => String(el.className).trim()
      for (const el of testNodes) {
        const b = el.getBoundingClientRect()
        if (
          b.left < -0.5 ||
          b.right > innerWidth + 0.5 ||
          b.top < -0.5 ||
          b.bottom > innerHeight + 0.5 ||
          b.width < 1 ||
          b.height < 1
        )
          failures.push('clip ' + name(el))
        if (el.matches('.avatar') && (b.width < 21 || Math.abs(b.width / b.height - 71 / 95) > 0.02))
          failures.push('art ' + b.width)
        if (el.matches('.balance, .actions button, .my-state,.wager') && el.scrollWidth > el.clientWidth + 1)
          failures.push('text ' + name(el))
        for (const neighbor of blocks) {
          if (el.contains(neighbor) || neighbor.contains(el)) continue
          const d = neighbor.getBoundingClientRect()
          if (
            Math.min(b.right, d.right) - Math.max(b.left, d.left) > 1 &&
            Math.min(b.bottom, d.bottom) - Math.max(b.top, d.top) > 1
          )
            failures.push(name(el) + ' / ' + name(neighbor))
        }
      }
      const foldedJoker = document.querySelector('.seat.folded .avatar')
      if (foldedJoker) {
        const width = foldedJoker.getBoundingClientRect().width
        for (const joker of all('.seat-hand:has(.reveal) .avatar')) {
          if (joker.getBoundingClientRect().width !== width) failures.push('revealed Joker size')
        }
      }
      return Array.from(new Set(failures))
    })
    if (issues.length) problems.push(width + 'x' + height + ' ' + issues.join(', '))
    if (engine === 'chromium' && [1440, 844, 568].includes(width)) {
      mkdirSync('release/previews', { recursive: true })
      await page.screenshot({ path: 'release/previews/' + stage + '-' + width + '.png' })
    }
  }
  expect.soft(problems, stage).toEqual([])
}
test('8 seated players, full raise panel, flop and all-in showdown', async ({
  page,
  browserName,
  baseURL,
}) => {
  test.setTimeout(100_000)
  await page.goto('/')
  await login(page, '时光')
  await btn(page, '游戏设置').click()
  await page.getByRole('switch', { name: '动态效果' }).click()
  await btn(page, '关闭').click()
  await btn(page, '创建房间').click()
  await btn(page, '2,000').click()
  await btn(page, '60 秒').click()
  await page.getByRole('dialog').getByRole('button', { name: '创建房间' }).click()
  const code = await page.locator('.room-heading b').innerText()
  const guests: Room[] = []
  const names = ['远山', '晚风', '凉夜', '月光', '花火', '青梅', '日落']
  const problems: string[] = []
  try {
    for (const [i, name] of names.entries()) {
      const g = await new Client(baseURL!).joinById(code, { token: await testToken(baseURL!, name), profile: { name, joker: JOKERS[i + 1].id } })
      guests.push(g)
      g.onMessage('notice', (s: string) => problems.push(s))
      g.onMessage('snapshot', (v: Snapshot) => {
        if (v.actor !== v.me || !v.choices) return
        const fold = i === names.length - 1 && v.phase === 'flop' && v.choices.call > 0
        const defaultMove = v.choices.call ? 'call' : 'check'
        g.send('cmd', {
          op: 'move',
          hand: v.hand,
          turn: v.turn,
          move: { type: fold ? 'fold' : defaultMove },
        })
      })
    }
    await expect(page.locator('.entry')).toHaveCount(MAX_SEATS)
    await btn(page, '开始游戏').click()
    await btn(page, '加注').click()
    await expect(page.locator('.player .avatar')).toHaveCount(MAX_SEATS)
    await expect(page.locator('.wager')).toHaveCount(MAX_SEATS)
    await expect(page.locator('[data-seat="1"] .wager')).toHaveText('10')
    await expect(page.locator('[data-seat="2"] .wager')).toHaveText('20')
    await expect(page.locator('.my-state .wager')).toHaveText('0')
    await expect(page.locator('.seat .face')).toHaveCount(0)
    await checkLayout(page, 'raise', browserName)
    await btn(page, '取消加注').click()
    await btn(page, '跟注 20').click()
    await expect(page.locator('.board .face')).toHaveCount(3)
    await btn(page, '下注').waitFor()
    await expect(page.locator('.seat .wager.checked')).toHaveText(Array(MAX_SEATS - 1).fill('过牌'))
    await expect(page.locator('.seat .last, .wager.checked .bet-chips')).toHaveCount(0)
    await btn(page, '查看 远山').click()
    await expect(page.locator('dialog .wager')).toHaveText('0')
    await expect(page.locator('dialog')).toContainText('过牌')
    await btn(page, '关闭').click()
    await btn(page, '查看本轮下注').click()
    await expect(page.locator('.bets-summary')).toContainText('本轮合计 0')
    await expect(page.locator('.bets-list tbody tr').nth(1).locator('td')).toHaveText(['0', '20', '1,980'])
    await btn(page, '关闭').click()
    await checkLayout(page, 'flop', browserName)
    await btn(page, '下注').click()
    await btn(page, '全下').click()
    await btn(page, '全下 1,980').click()
    await expect(page.locator('.player.won').first()).toBeVisible()
    await expect(page.locator('.community .information')).toHaveCount(0)
    await expect(page.locator('.wager,.bets-open')).toHaveCount(0)
    await expect(page.locator('.seat.folded')).toHaveCount(1)
    await expect(page.locator('.reveal .card')).toHaveCount((MAX_SEATS - 2) * 2)
    await expect(page.locator('.board .face')).toHaveCount(5)
    await expect(page.locator('.pot')).toContainText('14,020')
    await checkLayout(page, 'showdown', browserName)
    await btn(page, '查看 远山').click()
    await expect(page.locator('.seat-detail')).toContainText(JOKERS[1].name)
    await expect(page.locator('.seat-cards .card')).toHaveCount(2)
    expect(problems).toEqual([])
    if (!test.info().errors.length) {
      mkdirSync('release/verification', { recursive: true })
      writeFileSync(
        'release/verification/layout-' + browserName + '.json',
        JSON.stringify({ sizes, stages: ['raise', 'flop', 'showdown'], players: MAX_SEATS, passed: true }, null, 2),
      )
    }
  } finally {
    await Promise.allSettled(guests.map((g) => g.leave()))
  }
})

test('street wagers remain visible across raises, partial calls, folds and all-ins', async ({
  page,
  browserName,
  baseURL,
}) => {
  test.setTimeout(90_000)
  await page.goto('/')
  await login(page, '日光')
  await btn(page, '游戏设置').click()
  await page.getByRole('switch', { name: '动态效果' }).click()
  await btn(page, '关闭').click()
  await btn(page, '创建房间').click()
  await btn(page, '10,000').click()
  await btn(page, '60 秒').click()
  await page.getByRole('dialog').getByRole('button', { name: '创建房间' }).click()
  const code = await page.locator('.room-heading b').innerText()
  const guests: Room[] = []
  const errors: string[] = []
  const names = ['远山', '晚风', '凉夜', '月光', '花火', '青梅', '日落']
  const seat = (i: number) => page.locator('[data-seat="' + i + '"]')
  try {
    for (const [i, name] of names.entries()) {
      const g = await new Client(baseURL!).joinById(code, { token: await testToken(baseURL!, name), profile: { name, joker: JOKERS[i + 1].id } })
      guests.push(g)
      g.onMessage('notice', (message: string) => errors.push(message))
      g.onMessage('snapshot', (v: Snapshot) => {
        if (!v.choices || v.actor !== v.me || v.phase !== 'preflop') return
        if (v.bet === 10000 && v.me === 7) return
        const raise =
          v.me === 4 && v.bet === 20
            ? 80
            : v.me === 6 && v.bet === 80
              ? 200
              : v.me === 7 && v.bet === 200
                ? 600
                : v.me === 2 && v.bet === 600
                  ? 1500
                  : v.me === 6 && v.bet === 1500
                    ? 3200
                    : 0
        const fold = v.me === 5 || (v.me === 3 && v.bet === 1500)
        g.send('cmd', {
          op: 'move',
          hand: v.hand,
          turn: v.turn,
          move: raise ? { type: 'raise', to: raise } : { type: fold ? 'fold' : 'call' },
        })
      })
    }
    await expect(page.locator('.entry')).toHaveCount(MAX_SEATS)
    await btn(page, '开始游戏').click()
    await btn(page, '跟注 600').waitFor()
    const expected = ['0', '10', '20', '20', '80', '0', '200', '600']
    for (let i = 1; i < MAX_SEATS; i++) await expect(seat(i).locator('.wager')).toHaveText(expected[i])
    await expect(page.locator('.seat .last')).toHaveCount(0)
    await expect(seat(5).locator('.wager')).toBeHidden()
    await checkLayout(page, 'bets', browserName)
    await btn(page, '查看本轮下注').click()
    await expect(page.locator('.bets-list tbody tr')).toHaveCount(MAX_SEATS)
    await expect(page.locator('.bets-summary')).toContainText('本轮合计 930')
    await expect(page.locator('.bets-list tbody td:first-of-type')).toHaveText(expected)
    for (const [width, height] of [[568, 320], [844, 390], [1440, 900]]) {
      await page.setViewportSize({ width, height })
      await expect(page.locator('.bets-list tbody tr').last()).toBeVisible()
      expect(
        await page.locator('.bets-scroll').evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1)
      if (browserName === 'chromium')
        await page.screenshot({ path: 'release/previews/details-' + width + '.png' })
    }
    await btn(page, '关闭').click()
    await btn(page, '跟注 600').click()
    await btn(page, '跟注 2,600').waitFor()
    await expect(page.locator('.my-state .wager')).toHaveText('600')
    await expect(seat(1).locator('.wager')).toHaveText('600')
    await expect(seat(3)).toHaveClass(/folded/)
    await expect(seat(3)).not.toContainText('弃牌')
    await expect(seat(3).locator('.wager')).toBeVisible()
    await expect(seat(3).locator('.wager')).toHaveText('20')
    await seat(1).click()
    await expect(page.locator('dialog .wager')).toHaveText('600')
    await expect(page.locator('dialog')).toContainText('跟注 590')
    await btn(page, '关闭').click()
    await btn(page, '加注').click()
    await btn(page, '全下').click()
    await btn(page, '全下 10,000').click()
    await expect(seat(7).locator('.turn-fuse')).toBeVisible()
    await expect(seat(7).locator('.wager')).toHaveText('3,200')
    await expect(page.locator('.wager[data-bet="10000"]')).toHaveCount(5)
    await checkLayout(page, 'large-bets', browserName)
    expect(errors).toEqual([])
    if (!test.info().errors.length) {
      mkdirSync('release/verification', { recursive: true })
      writeFileSync(
        'release/verification/wagers-' + browserName + '.json',
        JSON.stringify({ sizes, stages: ['bets', 'large-bets'], players: MAX_SEATS, passed: true }, null, 2),
      )
    }
  } finally {
    await Promise.allSettled(guests.map((g) => g.leave()))
  }
})
