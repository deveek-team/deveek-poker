import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Page } from '@playwright/test'
import { test, expect, login } from './fixtures'
import { createChallengeRun, generateShop, shuffleWith } from '@deveek/poker-engine/challenge'

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const previewDir = resolve(process.cwd(), '.local/previews/challenge')

test.describe('solo roguelike challenge mode', () => {
  test('opens challenge mode directly for regular players without any account restriction', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    await login(page, '普通玩家')

    const challengeBtn = btn(page, '肉鸽爬塔')
    await expect(challengeBtn).toBeVisible()
    await expect(challengeBtn).toBeEnabled()
    await expect(challengeBtn).not.toHaveAttribute('aria-disabled', 'true')

    const enabledFace = await challengeBtn.evaluate((el) => getComputedStyle(el, '::after').backgroundColor)
    expect(enabledFace).toBe('rgb(139, 104, 200)')
    const tip = page.getByRole('tooltip')
    await challengeBtn.hover()
    await expect(tip).toHaveCount(0)

    await challengeBtn.click()
    await expect(page.getByRole('dialog', { name: '肉鸽爬塔 · 午夜赌局' })).toBeVisible()
  })

  test('entry, map briefing with AI personas, live table HUD, cheat items, build inspector, and save/resume', async ({ page }) => {
    test.setTimeout(70000)
    mkdirSync(previewDir, { recursive: true })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    await login(page, 'test_9101')

    // Production build must NOT expose debug panel or window.__challengeDebug
    const hasDebugLeak = await page.evaluate(() => Boolean((window as unknown as { __challengeDebug?: unknown }).__challengeDebug))
    expect(hasDebugLeak).toBe(false)
    await expect(page.locator('details.debug')).toHaveCount(0)

    await expect(btn(page, '肉鸽爬塔')).toBeVisible()
    await page.screenshot({ path: resolve(previewDir, 'home-desktop.png') })

    await btn(page, '肉鸽爬塔').click()
    const entryDialog = page.getByRole('dialog', { name: '肉鸽爬塔 · 午夜赌局' })
    await expect(entryDialog).toBeVisible()
    await expect(entryDialog).toContainText('1. 选择赌注阶位')
    await expect(entryDialog).toContainText('2. 初始小丑（三选一）')
    await expect(entryDialog).toContainText('3. 开局赐福')

    // Select deck_cut blessing (bans 2 & 3, prints 1 extra As -> 53 cards!)
    await entryDialog.getByRole('button', { name: /禁抽印牌包/ }).click()
    await page.screenshot({ path: resolve(previewDir, 'entry-desktop.png') })
    await entryDialog.getByRole('button', { name: /踏入午夜赌局/ }).click()

    // Now on Challenge Map Screen with Stage 1-1 & AI Persona intel
    await expect(page.locator('.ch-map-track')).toBeVisible()
    await expect(page.locator('.ch-topbar')).toContainText('牌库 53')
    await expect(page.locator('.ch-panel')).toContainText('第 1-1 关 · 暗巷鱼塘')
    await expect(page.locator('.ch-table-hint')).toContainText('鱼群爱跟注')
    await expect(page.locator('.ch-enemy-row').first()).toContainText('黏人鱼群')
    await page.screenshot({ path: resolve(previewDir, 'map-desktop.png') })

    // Enter Stage 1-1 Live Table -> Effect Log Panel must be AUTOMATICALLY OPEN in Challenge Mode!
    await page.getByRole('button', { name: /入座开战/ }).click()
    await expect(page.locator('.game')).toBeVisible()
    await expect(page.locator('.ch-table-hud')).toBeVisible()
    await expect(page.locator('.local-game')).toHaveText('肉鸽爬塔')
    await expect(page.locator('.ch-table-hud')).toContainText('1-1')
    const logToggleBtn = btn(page, '触发日志')
    await expect(logToggleBtn).toBeVisible()
    await expect(logToggleBtn).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.ef-log-panel')).toBeVisible()
    await expect(page.locator('.ch-table-tray.is-right')).toHaveCount(0)
    await expect(page.locator('.squid-stack')).toHaveCount(0)
    await expect(page.locator('.ef-log-group[data-hand-relation="current"]')).toContainText('本手')

    // Verify zero overlap between .room-tools, .ch-table-hud, and .tools on desktop
    const layoutMetrics = await page.evaluate(() => {
      const left = document.querySelector('.room-tools')!.getBoundingClientRect()
      const hud = document.querySelector('.ch-table-hud')!.getBoundingClientRect()
      const right = document.querySelector('.tools')!.getBoundingClientRect()
      const rail = document.querySelector('.rail')!.getBoundingClientRect()
      const card = document.querySelector('.inhand .card')?.getBoundingClientRect()
      return {
        leftRight: left.right,
        hudLeft: hud.left,
        hudRight: hud.right,
        rightLeft: right.left,
        railTop: rail.top,
        railHeight: rail.height,
        cardW: card?.width ?? 0,
        cardH: card?.height ?? 0,
      }
    })
    expect(layoutMetrics.hudLeft).toBeGreaterThanOrEqual(layoutMetrics.leftRight - 2)
    expect(layoutMetrics.hudRight).toBeLessThanOrEqual(layoutMetrics.rightLeft + 2)

    // Wait for player's turn and verify no player countdown fuse is shown in Challenge Mode
    await expect(page.locator('.actions.moves')).toBeVisible({ timeout: 15000 })
    await expect(page.locator('.turn-fuse')).toHaveCount(0)
    await page.screenshot({ path: resolve(previewDir, 'table-desktop.png') })

    const beforeRail = await page.locator('.rail').boundingBox()
    const beforeCard = await page.locator('.inhand .card').first().boundingBox()

    // Open Build & Deck modal from HUD
    await page.getByRole('button', { name: '查看当前构筑与词条' }).click()
    const buildModal = page.getByRole('dialog', { name: '当前构筑与牌库' })
    await expect(buildModal).toBeVisible()
    await expect(buildModal).toContainText('53 张')
    await expect(buildModal).toContainText('禁抽点数：2 3')
    await expect(buildModal).toContainText('本桌对手牌风')
    await btn(page, '关闭').click()

    // Use starting Cheat Item: 换牌手套 (swap_hole)
    const itemBtn = page.getByRole('button', { name: '打开老千道具袋' })
    await expect(itemBtn).toBeVisible()
    await itemBtn.click()
    const bagModal = page.getByRole('dialog', { name: '老千道具袋' })
    await expect(bagModal).toBeVisible()
    await expect(bagModal).toContainText('换牌手套')
    await bagModal.getByRole('button', { name: '使用' }).first().click()
    const swapDialog = page.getByRole('dialog', { name: '换牌手套' })
    await expect(swapDialog).toBeVisible()
    const holeCards = swapDialog.locator('.joker-hole-options .card')
    await expect(holeCards).toHaveCount(2)
    for (let i = 0; i < 2; i++) {
      const box = await holeCards.nth(i).boundingBox()
      expect(box).not.toBeNull()
      expect(box!.width).toBeGreaterThanOrEqual(60)
      expect(box!.height).toBeGreaterThanOrEqual(75)
      expect(Math.abs(box!.width / box!.height - 40 / 51)).toBeLessThan(0.05)
    }
    await swapDialog.locator('.joker-hole-options button').first().click()
    await expect(page.locator('.inhand > .card:first-child .card-cue[data-cue="redraw"]')).toBeVisible()
    await expect(page.locator('.cue-caption')).toContainText('换牌手套')
    await page.waitForTimeout(260)
    await page.screenshot({ path: resolve(previewDir, 'redraw.png') })
    await expect(page.locator('.joker-feedback')).toHaveCount(0)
    await expect(page.locator('.ef-log-group[data-hand-relation="current"]')).toContainText('换牌手套')

    // Toggle Effect Log Panel closed and back open via top-right button -> zero shift on left tray, log panel anchor, rail, or cards!
    const beforeLogBox = await page.locator('.ef-log-panel').boundingBox()
    const beforeLeftTrayBox = await page.locator('.ch-table-tray.is-left').boundingBox()
    await logToggleBtn.click()
    await expect(page.locator('.ef-log-panel')).toHaveCount(0)
    await expect(logToggleBtn).toHaveAttribute('aria-pressed', 'false')
    const closedLeftTrayBox = await page.locator('.ch-table-tray.is-left').boundingBox()
    expect(Math.abs(closedLeftTrayBox!.x - beforeLeftTrayBox!.x)).toBeLessThan(0.5)
    expect(Math.abs(closedLeftTrayBox!.y - beforeLeftTrayBox!.y)).toBeLessThan(0.5)
    await logToggleBtn.click()
    await expect(page.locator('.ef-log-panel')).toBeVisible()
    await expect(logToggleBtn).toHaveAttribute('aria-pressed', 'true')
    const reopenedLogBox = await page.locator('.ef-log-panel').boundingBox()
    expect(Math.abs(reopenedLogBox!.x - beforeLogBox!.x)).toBeLessThan(0.5)
    expect(Math.abs(reopenedLogBox!.y - beforeLogBox!.y)).toBeLessThan(0.5)

    // Wait for swapped hole card deal-in animation to finish, then verify layout stability when opening raise panel
    await page.waitForTimeout(450)
    const settledRail = await page.locator('.rail').boundingBox()
    const settledCard = await page.locator('.inhand .card').first().boundingBox()
    expect(Math.abs(settledRail!.height - beforeRail!.height)).toBeLessThan(1.5)
    expect(Math.abs(settledCard!.width - beforeCard!.width)).toBeLessThan(1.5)

    await btn(page, '加注').or(btn(page, '下注')).click()
    const duringRaiseRail = await page.locator('.rail').boundingBox()
    const duringRaiseCard = await page.locator('.inhand .card').first().boundingBox()
    expect(Math.abs(duringRaiseRail!.height - settledRail!.height)).toBeLessThan(1.5)
    expect(Math.abs(duringRaiseCard!.width - settledCard!.width)).toBeLessThan(1.5)
    await page.locator('.cancel-raise').click()

    // Fold Hand 1 and wait for Hand 2 to deal -> verify chronological order (Hand 1 above Hand 2) and visual separation!
    await btn(page, '弃牌').click()
    await expect(page.locator('.game')).toHaveAttribute('data-hand', '2', { timeout: 40000 })
    const currentGroup = page.locator('.ef-log-group[data-hand-relation="current"]')
    const prevGroup = page.locator('.ef-log-group[data-hand-relation="prev"]')
    await expect(currentGroup).toBeVisible()
    await expect(currentGroup).toContainText('本手')
    await expect(currentGroup).toContainText('第 2 手')
    await expect(prevGroup).toBeVisible()
    await expect(prevGroup).toContainText('上一手')
    await expect(prevGroup).toContainText('第 1 手')
    await expect(prevGroup).toContainText('换牌手套')

    // Chronological bottom-latest order: previous hand (Hand 1) sits above current hand (Hand 2)
    const prevBox = await prevGroup.boundingBox()
    const curBox = await currentGroup.boundingBox()
    expect(prevBox!.y).toBeLessThan(curBox!.y)

    const styleDiff = await page.evaluate(() => {
      const curTag = getComputedStyle(document.querySelector('.ef-log-hand-tag.is-current')!)
      const prevTag = getComputedStyle(document.querySelector('.ef-log-hand-tag.is-prev')!)
      return {
        curBg: curTag.backgroundColor,
        prevBg: prevTag.backgroundColor,
        curColor: curTag.color,
        prevColor: prevTag.color,
      }
    })
    expect(styleDiff.curBg).not.toBe(styleDiff.prevBg)
    await page.screenshot({ path: resolve(previewDir, 'table-log-hands-desktop.png') })

    // Verify medium window (1100x580) with multi-hand log panel open
    await page.setViewportSize({ width: 1100, height: 580 })
    await page.screenshot({ path: resolve(previewDir, 'table-log-hands-medium.png') })
    await page.setViewportSize({ width: 1440, height: 900 })

    // Leave cleanly to verify auto-save & resume, and also verify Practice mode defaults to Effect Log Panel CLOSED!
    await btn(page, '离开房间').click()
    await expect(page.getByRole('dialog', { name: '暂存并返回大厅？' })).toBeVisible()
    await btn(page, '离开').click()

    // Enter Single-Player Practice -> Effect Log Panel must default to CLOSED, and top-right button opens it!
    await btn(page, '创建房间').click()
    await btn(page, '单人模式').click()
    await btn(page, '开始游戏').click()
    await expect(page.locator('.game')).toBeVisible()
    await expect(btn(page, '触发日志')).toHaveAttribute('aria-pressed', 'false')
    await expect(page.locator('.ef-log-panel')).toHaveCount(0)
    await btn(page, '触发日志').click()
    await expect(btn(page, '触发日志')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.ef-log-panel')).toBeVisible()
    await btn(page, '离开房间').click()
    await btn(page, '离开').click()

    // Reload page and confirm Saved Run appears and resumes!
    await page.reload()
    await btn(page, '肉鸽爬塔').click()
    const resumeDialog = page.getByRole('dialog', { name: '肉鸽爬塔 · 午夜赌局' })
    await expect(resumeDialog).toContainText('检测到未完成的挑战存档')
    await btn(page, '继续挑战').click()
    await expect(page.locator('.ch-map-track')).toBeVisible()
    await expect(page.locator('.ch-topbar')).toContainText('牌库 53')
  })

  test('expanded hole cards keep every rank and suit visible', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await login(page, 'test_9134')
    await expect(btn(page, '肉鸽爬塔')).toBeVisible()

    for (const count of [3, 4, 5]) {
      // Reproduce 3♣ 4♣ K♠, then put the widest index (10) inside the denser fans.
      const run = createChallengeRun('ch_third_hand', 'gadget_kit', 1, count === 3 ? 177749 : 270487)
      // Trim the first six draws from the personal deck without advancing the run's RNG.
      run.deck = shuffleWith({ ...run }, run.deck).slice(6)
      if (count >= 4) run.relics.push('extra_hole_charm')
      if (count === 5) {
        run.squad[0].level = 2
        run.gildedCards = ['Tc']
        run.cardTags.Tc = ['dual_suit', 'float_rank']
      }
      await page.evaluate((state) => localStorage.setItem('poker-challenge-run:test_9134', JSON.stringify(state)), run)
      await page.reload()
      await btn(page, '肉鸽爬塔').click()
      await btn(page, '继续挑战').click()
      await page.getByRole('button', { name: /入座开战/ }).click()
      const cards = page.locator('.inhand .card')
      await expect(cards).toHaveCount(count)
      await expect(cards.nth(1)).toHaveAccessibleName(count === 3 ? '4♣' : /^10♣/)

      for (const [width, height] of [[1440, 900], [1100, 580], [844, 390], [568, 320]]) {
        await page.setViewportSize({ width, height })
        const row = await cards.evaluateAll((faces) => faces.map((face, i) => {
          const box = face.getBoundingClientRect()
          const pip = face.querySelector('.card-pip')!.getBoundingClientRect()
          const overlap = i ? faces[i - 1].getBoundingClientRect().right - box.left : 0
          const probeX = overlap > 0 ? box.left + overlap / 2 : box.left + box.width / 2
          const top = document.elementFromPoint(probeX, box.top + box.height / 2)
          return {
            top: box.top, bottom: box.bottom, width: box.width, overlap,
            rotate: getComputedStyle(face).rotate,
            rightOnTop: top?.closest('.card') === face,
            pipCenter: pip.left + pip.width / 2 - box.left,
            scale: getComputedStyle(face.querySelector('.card-pip')!).scale,
          }
        }))
        row.forEach((card, i) => {
          expect(card.top).toBe(row[0].top)
          expect(card.bottom).toBe(row[0].bottom)
          expect(card.rotate).toBe('none')
          expect(card.pipCenter).toBeCloseTo(card.width / 2, 1)
          expect(card.scale).toBe(row[0].scale)
          if (i === 0) return
          expect(card.rightOnTop).toBe(true)
          if (count <= 3) {
            expect(card.overlap).toBeLessThan(-1)
          } else {
            expect(card.overlap).toBeGreaterThan(0)
          }
          expect(card.overlap).toBeCloseTo(row[1].overlap, 1)
        })
        // A glyph can have its full bounding box even when painted behind the next card.
        const hidden = await cards.evaluateAll((faces) => faces.flatMap((face) => {
          const glyphs = Array.from(face.querySelectorAll('.card-top, .card-pip'))
          const marks = Array.from(face.querySelectorAll('.card-gild-mark, .card-tag-mark'))
          return glyphs.filter((glyph) => {
            const box = glyph.getBoundingClientRect()
            if (marks.some((mark) => {
              const rect = mark.getBoundingClientRect()
              return rect.left < box.right && rect.right > box.left && rect.top < box.bottom && rect.bottom > box.top
            })) return true
            const y = box.top + box.height / 2
            return [box.left + 0.5, box.right - 0.5].some((x) =>
              document.elementFromPoint(x, y)?.closest('.card') !== face)
          }).map((glyph) => [face.getAttribute('aria-label'), glyph.getAttribute('class')])
        }))
        expect(hidden, `${count} cards at ${width}×${height}`).toEqual([])
      }
    }
  })

  test('midnight shop, workshop (ban/print/wild/tag/trim/gild), blank joker rendering, multi-hole cards, route fork, mystery event, and compact mobile landscape layout', async ({ page }) => {
    mkdirSync(previewDir, { recursive: true })
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('/')
    await login(page, 'test_9102')
    await expect(btn(page, '肉鸽爬塔')).toBeVisible()

    // Seed a rich saved run with a Blank Joker ('ch_third_hand') + 'extra_hole_charm' (4 hole cards!) + 'four_flush' combo at Midnight Shop
    const run = createChallengeRun('ch_third_hand', 'gadget_kit', 1, 7777)
    run.gold = 1400
    run.relics.push('extra_hole_charm', 'four_flush')
    run.shop = generateShop(run)
    run.phase = 'shop'
    await page.evaluate((payload) => {
      localStorage.setItem('poker-challenge-run:test_9102', JSON.stringify(payload))
    }, run)

    await page.reload()
    await btn(page, '肉鸽爬塔').click()
    await btn(page, '继续挑战').click()

    await expect(page.locator('.ch-panel')).toContainText('午夜黑市 · 强化构筑')
    // Verify Blank Joker Card and Live Active Combo Banner render cleanly!
    await expect(page.locator('.ch-squad-row .ch-blank-joker').first()).toBeVisible()
    await expect(page.locator('.ch-combo-card').first()).toContainText('十选五核弹')
    await page.screenshot({ path: resolve(previewDir, 'shop-desktop.png') })

    // Buy a Relic (now 3 owned), sell 1 back (2 owned), Buy a Joker, Upgrade Blank Joker to Gold Lv.2, Buy a Cheat Item
    await page.locator('.ch-shelf').nth(0).getByRole('button').first().click()
    await expect(page.locator('.ch-owned-relic-pill')).toHaveCount(3)
    await page.locator('.ch-mini-sell').last().click()
    await expect(page.locator('.ch-owned-relic-pill')).toHaveCount(2)
    await page.locator('.ch-shelf').nth(1).getByRole('button').first().click()
    await page.locator('.ch-squad-row').first().getByRole('button', { name: /觉醒/ }).click()
    await expect(page.locator('.ch-squad-row').first()).toContainText('★鎏金')
    await page.locator('.ch-shelf').nth(2).getByRole('button').first().click()

    // Merchant Workshop: Ban rank '2', Ban suit ♣, Inject Wild W★, Print card, Tag dual_suit, Trim card, Gild card
    await page.locator('.ch-ban-ranks .ch-ban-btn').first().click()
    await expect(page.locator('.ch-ban-ranks .ch-ban-btn.is-banned')).toHaveCount(1)
    await page.locator('.ch-ban-suits .ch-suit-btn').last().click()
    await expect(page.locator('.ch-ban-suits .ch-suit-btn.is-banned')).toHaveCount(1)
    await page.getByRole('button', { name: /\+1 鬼牌/ }).click()
    await expect(page.locator('.ch-shoe-pills')).toContainText('鬼牌 ×1')
    await expect(page.getByText('已塞入 1 张仅你能抽到的万能鬼牌 W★！')).toBeVisible()

    const beforeDeck = Number(
      (await page.locator('.ch-topbar').innerText()).match(/牌库\s*(\d+)/)?.[1] ?? '53',
    )
    // Print a card (+1 to deck & shows ×2 count badge!)
    await page.getByRole('button', { name: /点牌印牌/ }).click()
    await page.locator('.ch-mini-card:not(.is-missing)').first().click()
    await expect(page.locator('.ch-topbar')).toContainText(`牌库 ${beforeDeck + 1}`)
    await expect(page.locator('.ch-mini-count').first()).toContainText('×2')
    await expect(page.getByText('印牌成功，副本仅你能抽到！')).toBeVisible()

    // Tag dual_suit
    await page.getByRole('button', { name: /贴双花/ }).click()
    await page.locator('.ch-mini-card:not(.is-missing)').first().click()
    await expect(page.locator('.ch-mini-tag').first()).toContainText('双')

    // Trim a card (-1 to deck) & Gild a card
    await page.getByRole('button', { name: /点牌删除/ }).click()
    await page.locator('.ch-mini-card:not(.is-missing)').last().click()
    await expect(page.locator('.ch-topbar')).toContainText(`牌库 ${beforeDeck}`)
    const beforeGilded = await page.locator('.ch-mini-card.is-gilded').count()
    await page.getByRole('button', { name: /点牌镀金/ }).click()
    await page.locator('.ch-mini-card:not(.is-missing):not(.is-gilded)').first().click()
    await expect(page.locator('.ch-mini-card.is-gilded')).toHaveCount(beforeGilded + 1)

    // Advance to Stage 1-2 Route Fork -> Choose Mystery Event -> Resolve Choice -> Back to Shop
    await btn(page, '前往下一关').click()
    await expect(page.locator('.ch-panel')).toContainText('第 1-2 关 · 路线抉择')
    await expect(page.locator('.ch-panel')).not.toContainText('鱿鱼')
    await page.screenshot({ path: resolve(previewDir, 'fork-desktop.png') })
    await btn(page, '进入神秘奇遇').click()
    await expect(page.locator('.ch-panel')).toContainText('神秘奇遇')
    await page.screenshot({ path: resolve(previewDir, 'event-desktop.png') })
    await page.locator('.ch-event-choice button:enabled').last().click()
    await expect(page.locator('.ch-panel')).toContainText('午夜黑市 · 强化构筑')

    // Advance to Act 1 Boss (1-3) and inspect mobile landscape viewports (1100x580, 844x390, 568x320)
    await btn(page, '前往下一关').click()
    await expect(page.locator('.ch-panel')).toContainText('第 1-3 关')
    await expect(page.locator('.ch-boss-power')).toBeVisible()

    for (const [w, h, tag] of [
      [1100, 580, 'medium'],
      [844, 390, 'mobile-844'],
      [568, 320, 'mobile-568'],
    ] as const) {
      await page.setViewportSize({ width: w, height: h })
      await page.screenshot({ path: resolve(previewDir, `boss-map-${tag}.png`) })
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
      expect(overflow).toBe(false)
    }

    // Enter Boss table at 844x390 mobile landscape with 5 hole cards (ch_third_hand Lv.2 +2 + extra_hole_charm +1)
    await page.setViewportSize({ width: 844, height: 390 })
    await page.getByRole('button', { name: /入座开战/ }).click()
    await expect(page.locator('.game')).toBeVisible()
    await expect(page.locator('.ch-table-hud.is-boss')).toBeVisible()
    await expect(page.locator('.actions.moves')).toBeVisible({ timeout: 15000 })
    await expect(page.locator('.inhand .card')).toHaveCount(5)
    await page.screenshot({ path: resolve(previewDir, 'boss-table-mobile-844.png') })

    const mobileCheck = await page.evaluate(() => {
      const left = document.querySelector('.room-tools')!.getBoundingClientRect()
      const hud = document.querySelector('.ch-table-hud')!.getBoundingClientRect()
      const right = document.querySelector('.tools')!.getBoundingClientRect()
      return {
        leftRight: left.right,
        hudLeft: hud.left,
        hudRight: hud.right,
        rightLeft: right.left,
      }
    })
    expect(mobileCheck.hudLeft).toBeGreaterThanOrEqual(mobileCheck.leftRight - 2)
    expect(mobileCheck.hudRight).toBeLessThanOrEqual(mobileCheck.rightLeft + 2)

    // Also capture 568x320 ultra-compact landscape and assert zero HUD overlap with left/right toolbars
    await page.setViewportSize({ width: 568, height: 320 })
    await page.screenshot({ path: resolve(previewDir, 'boss-table-mobile-568.png') })
    const compactCheck = await page.evaluate(() => {
      const left = document.querySelector('.room-tools')!.getBoundingClientRect()
      const hud = document.querySelector('.ch-table-hud')!.getBoundingClientRect()
      const right = document.querySelector('.tools')!.getBoundingClientRect()
      return {
        leftRight: left.right,
        hudLeft: hud.left,
        hudRight: hud.right,
        rightLeft: right.left,
      }
    })
    expect(compactCheck.hudLeft).toBeGreaterThanOrEqual(compactCheck.leftRight - 2)
    expect(compactCheck.hudRight).toBeLessThanOrEqual(compactCheck.rightLeft + 2)
  })

  test('effect log panel scrolls bottom-latest, auto-follows new entries, shows jump pill when scrolled up, and resizes freely without layout jitter', async ({ page }) => {
    mkdirSync(previewDir, { recursive: true })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    await login(page, 'test_9103')
    await expect(btn(page, '肉鸽爬塔')).toBeVisible()

    // Seed a run with stage-start relics + 5 instant cheat items to quickly fill & overflow the scrollable log
    const run = createChallengeRun('ch_third_hand', 'gadget_kit', 1, 8888)
    run.relics = ['deep_stack', 'extra_hole_charm']
    run.items = ['mulligan_hand', 'reset_cd', 'flip_lowball', 'paint_suit', 'mirror_hole']
    await page.evaluate((payload) => {
      localStorage.removeItem('poker-effect-log-size')
      localStorage.setItem('poker-challenge-run:test_9103', JSON.stringify(payload))
    }, run)

    await page.reload()
    await btn(page, '肉鸽爬塔').click()
    await btn(page, '继续挑战').click()
    await page.getByRole('button', { name: /入座开战/ }).click()
    await expect(page.locator('.game')).toBeVisible()
    await expect(page.locator('.actions.moves')).toBeVisible({ timeout: 15000 })

    const panel = page.locator('.ef-log-panel')
    const body = page.locator('.ef-log-body')
    await expect(panel).toBeVisible()

    // Verify default desktop size matches original dimensions (~296x336 at 1440x900)
    const defaultBox = await panel.boundingBox()
    expect(Math.abs(defaultBox!.width - 296)).toBeLessThan(2)
    expect(Math.abs(defaultBox!.height - 336)).toBeLessThan(2)

    const useFirstBagItem = async () => {
      await page.getByRole('button', { name: '打开老千道具袋' }).click()
      const bag = page.getByRole('dialog', { name: '老千道具袋' })
      await expect(bag).toBeVisible()
      await bag.getByRole('button', { name: '使用' }).first().click()
      await expect(bag).toHaveCount(0)
    }

    // Use 4 instant items -> generates 2 stage-start entries + 4 current-hand entries (overflows default height)
    for (let i = 0; i < 4; i++) {
      await useFirstBagItem()
    }

    // Confirm chronological ordering: stage group sits above current-hand group, entries strictly ascending by id
    const orderInfo = await page.evaluate(() => {
      const stageEl = document.querySelector('.ef-log-group[data-hand-relation="stage"]')!
      const curEl = document.querySelector('.ef-log-group[data-hand-relation="current"]')!
      const entries = [...document.querySelectorAll('.ef-log-entry')]
      const ids = entries.map((el) => Number(el.getAttribute('data-log-id')))
      const ys = entries.map((el) => el.getBoundingClientRect().top)
      const bodyEl = document.querySelector('.ef-log-body')!
      return {
        stageTop: stageEl.getBoundingClientRect().top,
        curTop: curEl.getBoundingClientRect().top,
        ids,
        ys,
        scrollTop: bodyEl.scrollTop,
        scrollHeight: bodyEl.scrollHeight,
        clientHeight: bodyEl.clientHeight,
        lastTitle: entries.at(-1)?.querySelector('.ef-log-title')?.textContent ?? '',
      }
    })
    expect(orderInfo.stageTop).toBeLessThan(orderInfo.curTop)
    for (let i = 1; i < orderInfo.ids.length; i++) {
      expect(orderInfo.ids[i]).toBeGreaterThan(orderInfo.ids[i - 1])
      expect(orderInfo.ys[i]).toBeGreaterThan(orderInfo.ys[i - 1])
    }
    expect(orderInfo.scrollHeight).toBeGreaterThan(orderInfo.clientHeight + 20)
    // Auto-scrolled to bottom showing the newest entry (染花油墨)
    expect(orderInfo.scrollHeight - orderInfo.scrollTop - orderInfo.clientHeight).toBeLessThanOrEqual(2)
    expect(orderInfo.lastTitle).toContain('染花油墨')
    const handHeader = panel.locator('.ef-log-group.is-current .ef-log-hand-sep')
    await expect(handHeader).toBeInViewport({ ratio: 0.99 })
    await expect(handHeader).toContainText('第 1 手')
    await expect(panel.locator('.ef-log-entry.is-latest .ef-log-delta')).toBeInViewport()
    await page.screenshot({ path: resolve(previewDir, 'table-log-scroll-bottom-desktop.png') })

    // Scroll up to top -> floating "回到底部" pill appears
    await body.evaluate((el) => {
      el.scrollTop = 0
    })
    const jumpBtn = page.locator('.ef-log-jump')
    await expect(jumpBtn).toBeVisible()
    await expect(jumpBtn).toContainText('回到底部')

    // Append 1 more entry (镜面克隆) while scrolled up -> pill shows "1 条新日志" without yanking scroll position
    await useFirstBagItem()
    await expect(jumpBtn).toContainText('1 条新日志')
    const scrollTopWhileUp = await body.evaluate((el) => el.scrollTop)
    expect(scrollTopWhileUp).toBeLessThan(20)
    await page.screenshot({ path: resolve(previewDir, 'table-log-scrolled-up-desktop.png') })

    // Click jump pill -> immediately snaps to bottom and hides pill; newest item 镜面克隆 is at bottom
    await jumpBtn.click()
    await expect(jumpBtn).toHaveCount(0)
    const afterJump = await page.evaluate(() => {
      const bodyEl = document.querySelector('.ef-log-body')!
      const last = [...document.querySelectorAll('.ef-log-entry')].at(-1)
      return {
        dist: bodyEl.scrollHeight - bodyEl.scrollTop - bodyEl.clientHeight,
        lastTitle: last?.querySelector('.ef-log-title')?.textContent ?? '',
      }
    })
    expect(afterJump.dist).toBeLessThanOrEqual(2)
    expect(afterJump.lastTitle).toContain('镜面克隆')
    await panel.screenshot({ path: resolve(previewDir, 'effect-log-detail.png'), animations: 'disabled' })

    // Close and reopen log panel -> must open automatically scrolled to the bottom
    const logToggleBtn = btn(page, '触发日志')
    await logToggleBtn.click()
    await expect(panel).toHaveCount(0)
    await logToggleBtn.click()
    await expect(panel).toBeVisible()
    const reopenDist = await body.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight)
    expect(reopenDist).toBeLessThanOrEqual(2)

    // Freely resize panel via bottom-left corner handle (drag left by 120px and down by 110px)
    const beforeRail = await page.locator('.rail').boundingBox()
    const beforeLeftTray = await page.locator('.ch-table-tray.is-left').boundingBox()
    const grip = page.locator('.ef-log-resize-sw')
    const gripBox = await grip.boundingBox()
    const startX = gripBox!.x + gripBox!.width / 2
    const startY = gripBox!.y + gripBox!.height / 2
    await page.mouse.move(startX, startY)
    await page.mouse.down()
    await page.mouse.move(startX - 120, startY + 110, { steps: 6 })
    await page.mouse.up()

    const resizedBox = await panel.boundingBox()
    expect(resizedBox!.width).toBeGreaterThan(defaultBox!.width + 100)
    expect(resizedBox!.height).toBeGreaterThan(defaultBox!.height + 90)
    // Right edge & top edge remain cleanly anchored
    expect(Math.abs(resizedBox!.x + resizedBox!.width - (defaultBox!.x + defaultBox!.width))).toBeLessThan(2)
    expect(Math.abs(resizedBox!.y - defaultBox!.y)).toBeLessThan(2)
    // Zero shift on rail or left tray
    const afterRail = await page.locator('.rail').boundingBox()
    const afterLeftTray = await page.locator('.ch-table-tray.is-left').boundingBox()
    expect(Math.abs(afterRail!.height - beforeRail!.height)).toBeLessThan(0.5)
    expect(Math.abs(afterLeftTray!.x - beforeLeftTray!.x)).toBeLessThan(0.5)
    await page.screenshot({ path: resolve(previewDir, 'table-log-resized-desktop.png') })

    // Reopening preserves custom size, and clicking reset button snaps back to default size
    const resetBtn = page.getByRole('button', { name: '恢复触发日志默认大小' })
    await expect(resetBtn).toBeVisible()
    await logToggleBtn.click()
    await logToggleBtn.click()
    const persistedBox = await panel.boundingBox()
    expect(Math.abs(persistedBox!.width - resizedBox!.width)).toBeLessThan(2)
    expect(Math.abs(persistedBox!.height - resizedBox!.height)).toBeLessThan(2)

    await resetBtn.click()
    await expect(resetBtn).toHaveCount(0)
    const restoredBox = await panel.boundingBox()
    expect(Math.abs(restoredBox!.width - defaultBox!.width)).toBeLessThan(2)
    expect(Math.abs(restoredBox!.height - defaultBox!.height)).toBeLessThan(2)

    // Verify compact mobile landscape (844x390) with overflowing log open and auto-scrolled to bottom
    await page.setViewportSize({ width: 844, height: 390 })
    await expect
      .poll(() => body.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight), { timeout: 2000 })
      .toBeLessThanOrEqual(2)
    await expect(jumpBtn).toHaveCount(0)
    await expect(handHeader).toBeInViewport({ ratio: 0.99 })
    expect(await body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    await page.screenshot({ path: resolve(previewDir, 'table-log-scroll-mobile-844.png') })
  })

  test('ch_pyro Lv.2 and burn_board burn board cards down to 0 with clean wording and stable layout', async ({ page }) => {
    test.setTimeout(70000)
    mkdirSync(previewDir, { recursive: true })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    await login(page, 'test_9104')
    await expect(btn(page, '肉鸽爬塔')).toBeVisible()

    // Seed a run with 焚牌魔术师 Lv.2 + 2x 焚牌火柴 on a standard 3-card flop
    const run = createChallengeRun('ch_pyro', 'deep_pockets', 1, 65432)
    run.squad[0].level = 2
    run.items = ['burn_board', 'burn_board']
    await page.evaluate((payload) => {
      localStorage.setItem('poker-challenge-run:test_9104', JSON.stringify(payload))
    }, run)

    await page.reload()
    await btn(page, '肉鸽爬塔').click()
    await btn(page, '继续挑战').click()
    await page.getByRole('button', { name: /入座开战/ }).click()
    await expect(page.locator('.game')).toBeVisible()
    await expect(page.locator('.actions.moves')).toBeVisible({ timeout: 15000 })

    // Hover 焚牌魔术师 in left tray -> verify concise Lv.2 tooltip (no '不补牌' or '至少留')
    const pyroTrayBtn = page.locator('.ch-tray-joker').first()
    await pyroTrayBtn.hover()
    const tip = page.getByRole('tooltip')
    await expect(tip).toBeVisible()
    await expect(tip).toContainText('焚牌魔术师')
    await expect(tip).toContainText('本手所有人都无法使用')
    await expect(tip).not.toContainText('不补牌')
    await expect(tip).not.toContainText('至少留')
    await expect(tip).not.toContainText('重发公牌')
    await expect(tip).not.toContainText('2 选 1')
    await page.screenshot({ path: resolve(previewDir, 'pyro-tooltip-desktop.png') })
    await page.mouse.move(4, 4)

    // Advance preflop -> flop (3 revealed cards)
    const revealedBoard = page.locator('.board-card[data-state="revealed"]')
    for (let step = 0; step < 8; step++) {
      await expect(page.locator('.actions.moves')).toBeVisible({ timeout: 15000 })
      if ((await revealedBoard.count()) >= 3) break
      const checkBtn = btn(page, '过牌')
      const callBtn = page.locator('.actions.moves button', { hasText: /^跟注/ })
      if (await checkBtn.isVisible()) await checkBtn.click()
      else await callBtn.click()
      await expect(page.locator('.actions.moves')).toBeHidden({ timeout: 5000 }).catch(() => {})
    }
    await expect(revealedBoard).toHaveCount(3, { timeout: 15000 })
    await expect(page.locator('.actions.moves')).toBeVisible({ timeout: 15000 })

    const beforeRail = await page.locator('.rail').boundingBox()
    const beforeCard = await page.locator('.inhand .card').first().boundingBox()

    // 1st burn with 焚牌魔术师 Lv.2: 3 -> 2 revealed cards
    const slotBoxes = () => page.locator('.board-slot').evaluateAll(nodes => nodes.map(el => {
      const { x, y, width, height } = el.getBoundingClientRect()
      return [x, y, width, height]
    }))
    const beforeBurn = await slotBoxes()
    await pyroTrayBtn.click()
    const pyroDialog = page.getByRole('dialog', { name: '焚毁公牌' })
    await expect(pyroDialog).toBeVisible()
    await expect(pyroDialog.locator('.joker-hole-options button')).toHaveCount(3)
    await pyroDialog.locator('.joker-hole-options button').first().click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(revealedBoard).toHaveCount(2)
    await expect(page.locator('.board-slot:first-child .cue-fire')).toBeVisible()
    await page.waitForTimeout(320)
    await page.screenshot({ path: resolve(previewDir, 'burn.png') })
    expect(await slotBoxes()).toEqual(beforeBurn)
    const currentLog = page.locator('.ef-log-group[data-hand-relation="current"]')
    await expect(currentLog).toContainText('彻底烧毁公牌')
    await expect(currentLog).not.toContainText('不补牌')

    // 2nd burn in the SAME hand at Lv.2: 2 -> 1 revealed card (no 2-card floor!), then enters cooldown
    await expect(pyroTrayBtn).toHaveClass(/is-ready/)
    await pyroTrayBtn.click()
    await expect(pyroDialog).toBeVisible()
    await expect(pyroDialog.locator('.joker-hole-options button')).toHaveCount(2)
    await pyroDialog.locator('.joker-hole-options button').first().click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(revealedBoard).toHaveCount(1)
    await expect(page.locator('.burned-slot')).toHaveCount(2)
    await expect(pyroTrayBtn).not.toHaveClass(/is-ready/)

    // 3rd burn with 焚牌火柴: burn the final board card 1 -> 0!
    await page.getByRole('button', { name: '打开老千道具袋' }).click()
    const bagModal = page.getByRole('dialog', { name: '老千道具袋' })
    await expect(bagModal).toBeVisible()
    await bagModal.getByRole('button', { name: '使用' }).first().click()
    const matchDialog = page.getByRole('dialog', { name: '焚牌火柴' })
    await expect(matchDialog).toBeVisible()
    await expect(matchDialog.locator('.joker-hole-options button')).toHaveCount(1)
    await matchDialog.locator('.joker-hole-options button').first().click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(revealedBoard).toHaveCount(0)
    await expect(page.locator('.burned-slot')).toHaveCount(3)
    expect(await slotBoxes()).toEqual(beforeBurn)
    await expect(currentLog).toContainText('焚牌火柴')

    // With 0 board cards left, the second 焚牌火柴 shows '桌面已无公牌'
    await page.getByRole('button', { name: '打开老千道具袋' }).click()
    await expect(bagModal).toBeVisible()
    await expect(bagModal).toContainText('桌面已无公牌')
    await btn(page, '关闭').click()

    // Verify layout stability after burning 3 -> 0 board cards
    const afterBurnRail = await page.locator('.rail').boundingBox()
    const afterBurnCard = await page.locator('.inhand .card').first().boundingBox()
    expect(Math.abs(afterBurnRail!.height - beforeRail!.height)).toBeLessThan(1.5)
    expect(Math.abs(afterBurnCard!.width - beforeCard!.width)).toBeLessThan(1.5)

    // Advance to Turn -> 1st Turn card reveals cleanly (0 -> 1)!
    for (let step = 0; step < 8; step++) {
      await expect(page.locator('.actions.moves')).toBeVisible({ timeout: 15000 })
      if ((await revealedBoard.count()) >= 1) break
      const checkBtn = btn(page, '过牌')
      const callBtn = page.locator('.actions.moves button', { hasText: /^跟注/ })
      if (await checkBtn.isVisible()) await checkBtn.click()
      else await callBtn.click()
      await expect(page.locator('.actions.moves')).toBeHidden({ timeout: 5000 }).catch(() => {})
    }
    await expect(revealedBoard).toHaveCount(1, { timeout: 15000 })
    await expect(page.locator('.board-card[data-state="revealed"] .face').first()).toBeVisible()
    await expect(page.locator('.board-slot:nth-child(4) .board-card')).toHaveAttribute('data-state', 'revealed')
    await expect(page.locator('.cue-fire')).toHaveCount(0)
    await page.screenshot({ path: resolve(previewDir, 'pyro-burn-only-desktop.png') })
  })
})
