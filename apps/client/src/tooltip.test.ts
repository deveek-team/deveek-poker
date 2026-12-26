import { describe, expect, it } from 'vitest'
import {
  CHALLENGE_ITEM_IDS,
  CHALLENGE_JOKER_IDS,
  CHALLENGE_MUTATOR_IDS,
  CHALLENGE_RELIC_IDS,
  DEFAULT_JOKER,
  SKILL_JOKERS,
} from '@deveek/protocol'
import { STARTING_BLESSINGS } from '@deveek/poker-engine/challenge'
import { CONCEPTS, resolveConcepts } from './glossary'
import {
  buildChallengeBlessingSupplementTip,
  buildChallengeBuffTip,
  buildChallengeEnemyTip,
  buildChallengeEventChoiceSupplementTip,
  buildChallengeItemSupplementTip,
  buildChallengeItemTip,
  buildChallengeJokerSupplementTip,
  buildChallengeJokerTip,
  buildChallengeMutatorSupplementTip,
  buildChallengeRelicSupplementTip,
  buildChallengeRelicTip,
  buildConceptCardsTip,
  buildConceptTip,
  buildGildedCardTip,
  buildSkillJokerSupplementTip,
  buildSkillJokerTip,
} from './tooltip-builders'

describe('tooltip builders and concept glossary', () => {
  it('generates valid full tooltips for Challenge jokers, relics, items and supplement tips for full-text cards', () => {
    for (const id of CHALLENGE_JOKER_IDS) {
      const tip = buildChallengeJokerTip(id, { level: 1 })
      expect(tip.title).toBeTruthy()
      expect(tip.body).toBeTruthy()
      expect((tip.concepts ?? []).length).toBeLessThanOrEqual(3)
      const tipLv2 = buildChallengeJokerTip(id, { level: 2 })
      expect(tipLv2.title).toContain('★Lv.2')

      // Supplement-only mode never repeats the card body
      const supp = buildChallengeJokerSupplementTip(id, { level: 1, showUpgradeRow: true })
      expect(supp?.body).toBeUndefined()
      expect(supp?.rows?.some((r) => r.label.includes('鎏金觉醒 Lv.2'))).toBe(true)
    }
    for (const id of CHALLENGE_RELIC_IDS) {
      const tip = buildChallengeRelicTip(id)
      expect(tip.title).toBeTruthy()
      expect(tip.body).toBeTruthy()
      expect((tip.concepts ?? []).length).toBeLessThanOrEqual(3)

      const supp = buildChallengeRelicSupplementTip(id)
      expect(supp?.body).toBeUndefined()
    }
    for (const id of CHALLENGE_ITEM_IDS) {
      const tip = buildChallengeItemTip(id)
      expect(tip.title).toBeTruthy()
      expect(tip.body).toBeTruthy()
      expect((tip.concepts ?? []).length).toBeLessThanOrEqual(3)

      const supp = buildChallengeItemSupplementTip(id)
      expect(supp?.body).toBeUndefined()
    }
    for (const blessing of STARTING_BLESSINGS) {
      const supp = buildChallengeBlessingSupplementTip(blessing)
      expect(supp).toBeDefined()
      expect(supp!.body).toBeUndefined()
      expect((supp!.concepts ?? []).length).toBeLessThanOrEqual(3)
    }
    // Plain mutators with no hidden terms return undefined in supplement mode
    expect(buildChallengeMutatorSupplementTip('turbo_blinds')).toBeUndefined()
    expect(buildChallengeMutatorSupplementTip('short_clock')).toBeUndefined()
    expect(buildChallengeMutatorSupplementTip('heavy_ante')?.concepts?.map((c) => c.id)).toContain('ante')
    expect(buildChallengeMutatorSupplementTip('fold_tax')?.concepts?.map((c) => c.id)).not.toContain('fold_tax')
    expect(CHALLENGE_MUTATOR_IDS.length).toBeGreaterThan(0)
  })

  it('generates valid Skill Mode full tooltips without self-paraphrase duplicates and supplement-only draft tips', () => {
    const classicTip = buildSkillJokerTip(DEFAULT_JOKER)
    expect(classicTip.badge).toBe('无技能')
    for (const id of SKILL_JOKERS) {
      const readyTip = buildSkillJokerTip(id, { playerName: '测试', wait: 0, readyNow: true })
      expect(readyTip.title).toBeTruthy()
      expect(readyTip.body).toBeTruthy()
      expect(readyTip.badge).toBe('当前可发动')
      expect((readyTip.concepts ?? []).length).toBeLessThanOrEqual(3)

      const cdTip = buildSkillJokerTip(id, { playerName: '测试', wait: 2 })
      expect(cdTip.badge).toBe('冷却 2 手')

      const draftTip = buildSkillJokerSupplementTip(id)
      if (draftTip) {
        expect(draftTip.title).toBeUndefined()
        expect(draftTip.body).toBeUndefined()
        expect((draftTip.concepts ?? []).length).toBeGreaterThan(0)
      }
    }

    // Draft supplement shows only extra rule concepts (e.g. duplicate_cards on diamond) and omits self-explanatory skills
    expect(buildSkillJokerSupplementTip('diamond')?.concepts?.map((c) => c.id)).toEqual(['duplicate_cards'])
    expect(buildSkillJokerSupplementTip('prism')?.concepts?.map((c) => c.id)).toEqual(['wild_card'])
    expect(buildSkillJokerSupplementTip('glacier')).toBeUndefined()
    expect(buildSkillJokerSupplementTip('blaze')).toBeUndefined()
    expect(buildSkillJokerSupplementTip('heart')).toBeUndefined()
  })

  it('automatically attaches v3 mechanic concept cards to blessings, jokers, relics, and items', () => {
    const deckCut = STARTING_BLESSINGS.find((b) => b.id === 'deck_cut')!
    expect(buildChallengeBlessingSupplementTip(deckCut)?.concepts?.map((c) => c.id)).toContain('ban_draw')
    const relicGift = STARTING_BLESSINGS.find((b) => b.id === 'relic_gift')!
    expect(buildChallengeBlessingSupplementTip(relicGift)?.concepts?.map((c) => c.id)).toContain('rule_warp')
    const gadgetKit = STARTING_BLESSINGS.find((b) => b.id === 'gadget_kit')!
    expect(buildChallengeBlessingSupplementTip(gadgetKit)?.rows?.[0].label).toContain('4 件老千道具')

    expect(buildChallengeJokerTip('ch_wild_joker').concepts?.map((c) => c.id)).toContain('wild_card')
    expect(buildChallengeJokerTip('ch_lowball').concepts?.map((c) => c.id)).toContain('lowball_flip')
    expect(buildChallengeJokerTip('ch_hook').concepts?.map((c) => c.id)).toContain('hook_enemy')
    expect(buildChallengeRelicTip('wild_amulet').concepts?.map((c) => c.id)).toContain('wild_card')
    expect(buildChallengeItemTip('inject_wild').concepts?.map((c) => c.id)).toContain('wild_card')
    expect(buildChallengeItemTip('flip_lowball').concepts?.map((c) => c.id)).toContain('lowball_flip')
    expect(buildChallengeEventChoiceSupplementTip('离开', '安静走开，什么也不做。')).toBeUndefined()
    expect(
      buildChallengeEventChoiceSupplementTip('血月锻造', '为一张手牌镀金，消耗 1 枚火漆命。')?.concepts?.map(
        (c) => c.id,
      ),
    ).toEqual(expect.arrayContaining(['gilded', 'wax_lives']))
    expect(buildConceptCardsTip(['ban_draw'])?.concepts?.map((c) => c.id)).toEqual(['ban_draw'])

    // Simple burn wording & target hints for 焚牌魔术师, 焚牌火柴 & 烈焰赌徒 (no '不补牌' or '至少留' clutter)
    const pyroLv1 = buildChallengeJokerTip('ch_pyro', { level: 1 })
    expect(pyroLv1.body).toContain('彻底烧毁')
    expect(pyroLv1.body).not.toContain('不补牌')
    expect(pyroLv1.body).not.toContain('至少留')
    expect(pyroLv1.body).not.toContain('重发')
    const pyroLv2 = buildChallengeJokerTip('ch_pyro', { level: 2 })
    expect(pyroLv2.body).toContain('2 次')
    expect(pyroLv2.body).not.toContain('不补牌')
    expect(pyroLv2.body).not.toContain('至少留')
    expect(pyroLv2.body).not.toContain('重发')
    expect(pyroLv2.body).not.toContain('2 选 1')

    const burnMatch = buildChallengeItemTip('burn_board')
    expect(burnMatch.subtitle).toContain('需选一张公牌')
    expect(burnMatch.body).toContain('彻底烧毁')
    expect(burnMatch.body).not.toContain('不补牌')
    expect(burnMatch.body).not.toContain('至少留')
    expect(burnMatch.body).not.toContain('补发')

    const blazeTip = buildSkillJokerTip('blaze')
    expect(blazeTip.body).toContain('彻底烧毁')
    expect(blazeTip.body).not.toContain('不补牌')
    expect(blazeTip.body).not.toContain('至少留')
  })

  it('reflects live tags, print copies, banned and gilded status without self-duplicating concept cards', () => {
    const baseTip = buildGildedCardTip('As', { isGilded: true })
    expect(baseTip.title).toContain('镀金牌')
    expect(baseTip.body).toContain('+18%')
    expect(baseTip.body).toContain('+10 黑金')
    expect(baseTip.concepts).toBeUndefined()

    const taggedTip = buildGildedCardTip('As', {
      isGilded: false,
      isBanned: true,
      count: 3,
      tags: ['dual_suit', 'float_rank'],
    })
    expect(taggedTip.rows?.some((r) => r.label.includes('×3'))).toBe(true)
    expect(taggedTip.rows?.some((r) => r.label.includes('双花色'))).toBe(true)
    expect(taggedTip.rows?.some((r) => r.label.includes('浮动 ±1'))).toBe(true)
    expect(taggedTip.rows?.some((r) => r.label.includes('禁抽'))).toBe(true)

    // Wild & print keep only super_hands (not self-repeating wild_card / print_card)
    expect(buildGildedCardTip('W*', { isGilded: false }).concepts?.map((c) => c.id)).toEqual(['super_hands'])
    expect(buildGildedCardTip('As', { isGilded: false, mode: 'print' }).concepts?.map((c) => c.id)).toEqual([
      'super_hands',
    ])
    // Buff pills explain themselves cleanly without duplicate side concept cards
    expect(buildChallengeBuffTip('倒置审判（比小）').concepts).toBeUndefined()
    expect(buildChallengeBuffTip('血月池 +40').concepts).toBeUndefined()
  })

  it('attaches only genuinely incremental rule concepts across both modes', () => {
    expect(buildChallengeRelicTip('four_flush').concepts?.map((c) => c.id)).toContain('rule_warp')
    expect(buildChallengeJokerTip('ch_lulu').concepts?.map((c) => c.id)).toContain('force_dare')
    expect(buildChallengeItemTip('hook_call').concepts?.map((c) => c.id)).toContain('hook_enemy')
    expect(
      buildChallengeEnemyTip({
        name: '铁壁暴君',
        persona: 'maniac_aggro',
        isBoss: true,
        bossTitle: '铁壁暴君 · 假面戏剧',
        bossPowerText: 'Boss 翻牌后首次下注强制加戏：不能平跟，只能加注或弃牌。',
      }).concepts?.map((c) => c.id),
    ).toContain('force_dare')

    // Incremental concepts kept on Skill Mode jokers
    expect(buildSkillJokerTip('duo').concepts?.map((c) => c.id)).toContain('force_dare')
    expect(buildSkillJokerTip('lion').concepts?.map((c) => c.id)).toEqual(['next_player'])
    expect(buildSkillJokerTip('lulu').concepts?.map((c) => c.id)).toEqual(['tail_wag'])
    expect(buildSkillJokerTip('prism').concepts?.map((c) => c.id)).toEqual(['wild_card'])
    expect(buildSkillJokerTip('captain').concepts?.map((c) => c.id)).toEqual(['hook_enemy'])
    expect(buildSkillJokerTip('honey').concepts?.map((c) => c.id)).toEqual(['deck_tail'])
    expect(buildSkillJokerTip('diamond').concepts?.map((c) => c.id)).toEqual(['duplicate_cards'])

    // Self-paraphrase concept cards are excluded on their originating skills
    expect(buildSkillJokerTip('glacier').concepts).toBeUndefined()
    expect(buildSkillJokerTip('orbit').concepts).toBeUndefined()
    expect(buildSkillJokerTip('pond').concepts).toBeUndefined()
    expect(buildSkillJokerTip('arcade').concepts).toBeUndefined()
    expect(buildSkillJokerTip('negative').concepts).toBeUndefined()
    expect(buildSkillJokerTip('mint').concepts).toBeUndefined()

    // Shared concepts stay mode-agnostic (no Challenge-only names inside shared open_card)
    expect(CONCEPTS.open_card.summary).not.toContain('铁面判官')
  })

  it('keeps skill-only and non-challenge concepts out of challenge mode and caps concept count', () => {
    const chConcepts = resolveConcepts({
      text: '偷看下家底牌并镀金，触发加戏、冰封、7-2与鱿鱼',
      scope: 'challenge',
    })
    expect(chConcepts.length).toBeLessThanOrEqual(3)
    expect(chConcepts.some((c) => c.id === 'next_player')).toBe(false)
    expect(chConcepts.some((c) => c.id === 'squid_game')).toBe(false)
    expect(chConcepts[0].id).toBe('gilded')
    expect(CONCEPTS.gilded.summary).toContain('+18%')

    const squidOnly = resolveConcepts({
      text: '本局开启鱿鱼游戏',
      scope: 'challenge',
    })
    expect(squidOnly).toHaveLength(0)

    const squidTip = buildConceptTip('squid_game')
    expect(squidTip.body).toContain('1 BB')
    expect(squidTip.body).not.toContain('嗜血鱿鱼')
  })
})
