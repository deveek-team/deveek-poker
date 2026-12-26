import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Locator, Page } from '@playwright/test'
import { test, expect, login } from './fixtures'
import { JOKER_SKILLS, type SkillJoker } from '@deveek/protocol'
import { createChallengeRun, generateShop } from '@deveek/poker-engine/challenge'

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const previewDir = resolve(process.cwd(), '.local/previews/tooltips')

async function assertTooltipInsideViewport(tip: Locator) {
  await expect(tip).toBeVisible()
  const metrics = await tip.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return {
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
      opacity: Number(cs.opacity),
      vw: window.innerWidth,
      vh: window.innerHeight,
    }
  })
  expect(metrics.opacity).toBeGreaterThan(0.95)
  expect(metrics.width).toBeGreaterThan(100)
  expect(metrics.height).toBeGreaterThan(40)
  expect(metrics.left).toBeGreaterThanOrEqual(0)
  expect(metrics.top).toBeGreaterThanOrEqual(0)
  expect(metrics.right).toBeLessThanOrEqual(metrics.vw + 1)
  expect(metrics.bottom).toBeLessThanOrEqual(metrics.vh + 1)
}

test.describe('instant hover tooltips and concept cards in Challenge Mode and Skill Mode', () => {
  test('Challenge Mode entry, shop, deck forge, live table loadout trays, gilded cards, and layout safety', async ({
    page,
  }) => {
    mkdirSync(previewDir, { recursive: true })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    await login(page, 'test_9201')

    // 1. Entry Dialog: hover blessing mentioning "镀金", initial joker, and locked ascension tier
    await btn(page, '肉鸽爬塔').click()
    const entryDialog = page.getByRole('dialog', { name: '肉鸽爬塔 · 午夜赌局' })
    await expect(entryDialog).toBeVisible()

    const tip = page.getByRole('tooltip')

    // Hover "禁抽印牌包" blessing -> immediately shows 禁抽 concept explanation card!
    await entryDialog.getByRole('button', { name: /禁抽印牌包/ }).hover()
    await assertTooltipInsideViewport(tip)
    await expect(tip).toContainText('禁抽印牌包')
    await expect(tip).toContainText('禁抽')
    await page.screenshot({ path: resolve(previewDir, 'entry-gilded-concept.png') })

    // Hover locked 4th ascension tier -> still triggers hover tooltip (not swallowed by disabled)
    await entryDialog.locator('.ch-asc-btn').nth(3).hover()
    await assertTooltipInsideViewport(tip)
    await expect(tip).toContainText('四阶')
    await expect(tip).toContainText('未解锁')

    // Hover first initial Joker -> shows Lv.1 & Lv.2 鎏金觉醒 box
    await entryDialog.locator('.ch-joker-pick').first().hover()
    await assertTooltipInsideViewport(tip)
    await expect(tip).toContainText('鎏金觉醒 Lv.2')

    await btn(page, '关闭').click()

    // 2. Seed rich Challenge run at Midnight Shop to test Jokers, Relics, Items, Owned Relic pills, and Gilded Deck cards
    const run = createChallengeRun('ch_lulu', 'gadget_kit', 1, 4242)
    run.gold = 900
    run.squad.push({ id: 'ch_wild_joker', level: 1, wait: 0 })
    run.squad.push({ id: 'ch_lowball', level: 2, wait: 0 })
    run.squad.push({ id: 'ch_extra_draw', level: 1, wait: 0 })
    run.relics.push('four_flush', 'wild_amulet')
    run.items = ['inject_wild', 'hook_call', 'flip_lowball']
    run.gildedCards = ['As', 'Ks', 'Qs', 'Js', 'Ah', 'Kh']
    run.shop = generateShop(run)
    run.phase = 'shop'

    await page.evaluate((payload) => {
      localStorage.setItem('poker-challenge-run:test_9201', JSON.stringify(payload))
    }, run)

    await page.reload()
    await btn(page, '肉鸽爬塔').click()
    await btn(page, '继续挑战').click()
    await expect(page.locator('.ch-panel')).toContainText('午夜黑市 · 强化构筑')

    // Hover owned relic pill ("浅水同花") -> shows full effect + 规则篡改 concept card
    await page.locator('.ch-owned-relic-pill', { hasText: '浅水同花' }).hover()
    await assertTooltipInsideViewport(tip)
    await expect(tip).toContainText('浅水同花')
    await expect(tip).toContainText('规则篡改')
    await page.screenshot({ path: resolve(previewDir, 'shop-owned-relic-tip.png') })

    // Hover squad joker ("鬼牌魔匠") -> shows 万能鬼牌 concept card
    await page.locator('.ch-squad-row', { hasText: '鬼牌魔匠' }).hover()
    await assertTooltipInsideViewport(tip)
    await expect(tip).toContainText('鬼牌魔匠')
    await expect(tip).toContainText('鬼牌')

    // Hover "点牌镀金" button -> explains 镀金 concept immediately
    const gildBtn = page.getByRole('button', { name: /点牌镀金/ })
    await gildBtn.scrollIntoViewIfNeeded()
    await gildBtn.hover()
    await assertTooltipInsideViewport(tip)
    await expect(tip).toContainText('点牌镀金')
    await expect(tip).toContainText('+18% 筹码与 +10 黑金')

    // Switch to gild mode and hover an already-gilded card (non-clickable) -> still shows ★ 镀金牌
    await gildBtn.click()
    const gildedMini = page.locator('.ch-mini-card.is-gilded').first()
    await gildedMini.scrollIntoViewIfNeeded()
    await gildedMini.hover()
    await assertTooltipInsideViewport(tip)
    await expect(tip).toContainText('镀金牌')
    await expect(tip).toContainText('+18%')
    await page.screenshot({ path: resolve(previewDir, 'shop-gilded-card-tip.png') })

    // 3. Enter live Challenge table (Stage 1-1) with full loadout and gilded cards
    // Keep all non-wild deck cards gilded so hole cards are guaranteed gilded for deterministic live-table gilded card test!
    await page.evaluate(() => {
      const raw = localStorage.getItem('poker-challenge-run:test_9201')
      if (!raw) return
      const saved = JSON.parse(raw)
      saved.gildedCards = saved.deck.filter((c: string) => c !== 'W*')
      saved.phase = 'map'
      localStorage.setItem('poker-challenge-run:test_9201', JSON.stringify(saved))
    })
    await page.reload()
    await btn(page, '肉鸽爬塔').click()
    await btn(page, '继续挑战').click()
    await page.getByRole('button', { name: /入座开战/ }).click()

    await expect(page.locator('.game')).toBeVisible()
    await expect(page.locator('.actions.moves')).toBeVisible({ timeout: 15000 })

    // Verify out-of-flow left loadout tray and top-right floating Effect Log Panel render cleanly with ZERO overlap
    await expect(page.locator('.ch-table-tray.is-left')).toBeVisible()
    await expect(page.locator('.ch-table-tray.is-right')).toHaveCount(0)
    await expect(page.locator('.ef-log-panel')).toBeVisible()

    const overlapIssues = await page.evaluate(() => {
      const rectOf = (sel: string) =>
        Array.from(document.querySelectorAll<HTMLElement>(sel))
          .filter((el) => el.getClientRects().length > 0)
          .map((el) => ({ sel, r: el.getBoundingClientRect() }))
      const intersects = (a: DOMRect, b: DOMRect) =>
        a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1

      const overlays = rectOf('.ch-table-tray, .ef-log-panel')
      const obstacles = rectOf('.room-tools, .tools, .ch-table-hud, .player, .board, .inhand, .actions')
      const hits: string[] = []
      for (const t of overlays) {
        for (const o of obstacles) {
          if (intersects(t.r, o.r)) hits.push(`${t.sel} overlaps ${o.sel}`)
        }
      }
      return hits
    })
    expect(overlapIssues).toEqual([])

    const beforeRail = await page.locator('.rail').boundingBox()
    const beforeCard = await page.locator('.inhand .card').first().boundingBox()

    // Hover Squad Joker ("狗尾巴戏法") in live table left tray -> shows 狗尾巴戏法 + 加戏（禁平跟） concept card
    await page.locator('.ch-tray-joker').first().hover()
    await assertTooltipInsideViewport(tip)
    await expect(tip).toContainText('狗尾巴戏法')
    await expect(tip).toContainText('加戏（禁平跟）')
    await page.screenshot({ path: resolve(previewDir, 'table-challenge-joker-tip.png') })

    // Hover Relic ("浅水同花") in live table left tray -> shows 规则篡改
    await page.locator('.ch-tray-chip.is-relic', { hasText: '浅水同花' }).hover()
    await assertTooltipInsideViewport(tip)
    await expect(tip).toContainText('浅水同花')
    await expect(tip).toContainText('规则篡改')

    // Hover gilded hole card on live table -> shows ★ 镀金牌 tooltip immediately!
    const gildedHole = page.locator('.inhand .card.is-gilded-card').first()
    await expect(gildedHole).toBeVisible()
    await gildedHole.hover()
    await assertTooltipInsideViewport(tip)
    await expect(tip).toContainText('镀金牌')
    await expect(tip).toContainText('+18%')
    await page.screenshot({ path: resolve(previewDir, 'table-challenge-gilded-card-tip.png') })

    // Hover opponent portrait -> shows AI persona ("黏人鱼群")
    await page.locator('.seat .seat-portrait-btn').first().hover()
    await assertTooltipInsideViewport(tip)
    await expect(tip).toContainText('黏人鱼群')

    // Hover bottom action bar 小丑技能 button -> no hover tooltip; clicking opens skill list where rows still show tooltips
    const skillBtn = page.getByRole('button', { name: /^小丑技能 \(\d+\)$/ })
    await expect(skillBtn).toBeVisible()
    await skillBtn.hover()
    await expect(tip).toHaveCount(0)
    await skillBtn.click()
    const skillDialog = page.getByRole('dialog', { name: '小丑主动技能' })
    await expect(skillDialog).toBeVisible()
    await skillDialog.locator('.ch-action-item', { hasText: '狗尾巴戏法' }).hover()
    await assertTooltipInsideViewport(tip)
    await expect(tip).toContainText('狗尾巴戏法')
    await expect(tip).toContainText('加戏（禁平跟）')
    await btn(page, '关闭').click()

    // Hover bottom action bar 道具 button -> no hover tooltip; clicking opens bag where items still show tooltips
    await page.getByRole('button', { name: '打开老千道具袋' }).hover()
    await expect(tip).toHaveCount(0)
    await page.getByRole('button', { name: '打开老千道具袋' }).click()
    const bagDialog = page.getByRole('dialog', { name: '老千道具袋' })
    await expect(bagDialog).toBeVisible()
    await bagDialog.locator('.ch-action-item', { hasText: '万能贴纸' }).hover()
    await assertTooltipInsideViewport(tip)
    await expect(tip).toContainText('万能贴纸')
    await expect(tip).toContainText('鬼牌')
    await btn(page, '关闭').click()

    // Move mouse to empty corner -> tooltip disappears cleanly
    await page.mouse.move(4, 4)
    await expect(tip).toHaveCount(0)

    // Verify ZERO layout shift on .rail and .inhand .card throughout all hover interactions
    const afterRail = await page.locator('.rail').boundingBox()
    const afterCard = await page.locator('.inhand .card').first().boundingBox()
    expect(Math.abs(afterRail!.height - beforeRail!.height)).toBeLessThan(1.5)
    expect(Math.abs(afterCard!.width - beforeCard!.width)).toBeLessThan(1.5)

    // Check compact mobile landscape (844x390 & 568x320): trays hide cleanly, HUD hover still works inside viewport
    for (const [w, h] of [
      [844, 390],
      [568, 320],
    ] as const) {
      await page.setViewportSize({ width: w, height: h })
      await expect(page.locator('.ch-table-tray.is-left')).toBeHidden()
      await page.locator('.ch-hud-chip.is-lives').or(page.locator('.ch-hud-progress')).first().hover()
      await assertTooltipInsideViewport(tip)
    }
  })

  test('Skill Mode create room, lobby, draft, and live table Joker & skill tooltips with concept cards', async ({
    page,
  }) => {
    mkdirSync(previewDir, { recursive: true })
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('/')
    await login(page, 'test_9202')

    const tip = page.getByRole('tooltip')

    // 1. Create Room dialog -> hover "超级模式" shows super mode concept tooltip
    await btn(page, '创建房间').click()
    await btn(page, '超级模式').hover()
    await assertTooltipInsideViewport(tip)
    await expect(tip).toContainText('超级模式（24 小丑 + 牌桌异象）')
    await btn(page, '超级模式').click()
    await page.getByRole('dialog').getByRole('button', { name: '创建房间' }).click()

    // 2. Skill Mode Lobby -> add bots and hover a bot entry to see its Joker skill immediately
    await btn(page, '添加陪练').click()
    await expect(page.locator('.entry:not(.own)')).toHaveCount(1)
    const botSrc = await page.locator('.entry:not(.own) img.avatar').first().getAttribute('src')
    const botJoker = botSrc!.match(/^\/art\/([a-z]+)\.png$/)![1] as SkillJoker
    await page.locator('.entry:not(.own)').first().hover()
    await assertTooltipInsideViewport(tip)
    await expect(tip).toContainText(JOKER_SKILLS[botJoker].name)
    await expect(tip).toContainText(JOKER_SKILLS[botJoker].text)

    // 3. Start game -> JokerDraft modal -> hover first option shows instant tooltip ABOVE modal
    await btn(page, '开始游戏').click()
    const draftDialog = page.getByRole('dialog', { name: '选择本局小丑' })
    await expect(draftDialog).toBeVisible()
    const firstOption = draftDialog.locator('.joker-draft button').first()
    const firstSrc = await firstOption.locator('img.avatar').getAttribute('src')
    const draftedJoker = firstSrc!.match(/^\/art\/([a-z]+)\.png$/)![1] as SkillJoker

    await firstOption.hover()
    await assertTooltipInsideViewport(tip)
    await expect(tip).toContainText(JOKER_SKILLS[draftedJoker].name)
    await expect(tip).toContainText(JOKER_SKILLS[draftedJoker].text)
    await page.screenshot({ path: resolve(previewDir, 'skills-draft-tip.png') })

    // Select first option and enter live Skill Mode table -> Effect Log Panel must be OPEN by default
    await firstOption.click()
    await expect(page.locator('.game')).toBeVisible()
    await expect(page.locator('.seat')).toHaveCount(1)
    await expect(btn(page, '触发日志')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.ef-log-panel')).toBeVisible()

    // Hover opponent Joker portrait on table -> immediately shows bot's skill & status!
    await page.locator('.seat .seat-portrait-btn').first().hover()
    await assertTooltipInsideViewport(tip)
    await expect(tip).toContainText(JOKER_SKILLS[botJoker].name)
    await expect(tip).toContainText(JOKER_SKILLS[botJoker].text)
    await page.screenshot({ path: resolve(previewDir, 'skills-table-seat-tip.png') })

    // Hover own Joker portrait on table -> immediately shows drafted skill!
    await page.locator('.my-profile .seat-hand').hover()
    await assertTooltipInsideViewport(tip)
    await expect(tip).toContainText(JOKER_SKILLS[draftedJoker].name)
    await expect(tip).toContainText(JOKER_SKILLS[draftedJoker].text)

    // Move away -> tooltip hides cleanly
    await page.mouse.move(4, 4)
    await expect(tip).toHaveCount(0)
  })
})
