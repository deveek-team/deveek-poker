import { describe, expect, it } from 'vitest'
import {
  CHALLENGE_ITEM_IDS,
  CHALLENGE_JOKER_IDS,
  CHALLENGE_MUTATOR_IDS,
  CHALLENGE_RELIC_IDS,
  DEFAULT_JOKER,
  SKILL_JOKERS,
  THROW_ITEMS,
} from '@deveek/protocol'
import { STARTING_BLESSINGS } from '@deveek/poker-engine/challenge'
import { CONCEPTS, resolveConcepts } from './glossary'
import {
  buildChallengeBlessingTip,
  buildChallengeEnemyTip,
  buildChallengeItemTip,
  buildChallengeJokerTip,
  buildChallengeMutatorTip,
  buildChallengeRelicTip,
  buildConceptTip,
  buildGildedCardTip,
  buildSkillJokerTip,
  buildThrowItemTip,
} from './tooltip-builders'

describe('tooltip builders and concept glossary', () => {
  it('generates valid tooltips for every Challenge joker, relic, item, blessing, and mutator', () => {
    for (const id of CHALLENGE_JOKER_IDS) {
      const tip = buildChallengeJokerTip(id, { level: 1 })
      expect(tip.title).toBeTruthy()
      expect(tip.body).toBeTruthy()
      expect((tip.concepts ?? []).length).toBeLessThanOrEqual(3)
      const tipLv2 = buildChallengeJokerTip(id, { level: 2 })
      expect(tipLv2.title).toContain('★Lv.2')
    }
    for (const id of CHALLENGE_RELIC_IDS) {
      const tip = buildChallengeRelicTip(id)
      expect(tip.title).toBeTruthy()
      expect(tip.body).toBeTruthy()
      expect((tip.concepts ?? []).length).toBeLessThanOrEqual(3)
    }
    for (const id of CHALLENGE_ITEM_IDS) {
      const tip = buildChallengeItemTip(id)
      expect(tip.title).toBeTruthy()
      expect(tip.body).toBeTruthy()
      expect((tip.concepts ?? []).length).toBeLessThanOrEqual(3)
    }
    for (const blessing of STARTING_BLESSINGS) {
      const tip = buildChallengeBlessingTip(blessing)
      expect(tip.title).toBeTruthy()
      expect(tip.body).toBeTruthy()
      expect((tip.concepts ?? []).length).toBeLessThanOrEqual(3)
    }
    for (const id of CHALLENGE_MUTATOR_IDS) {
      const tip = buildChallengeMutatorTip(id)
      expect(tip.title).toBeTruthy()
      expect(tip.body).toBeTruthy()
    }
  })

  it('generates valid tooltips for every Skill Mode joker and throwable item', () => {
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
    }
    for (const item of THROW_ITEMS) {
      const tip = buildThrowItemTip(item)
      expect(tip.title).toBeTruthy()
      expect(tip.body).toBeTruthy()
    }
  })

  it('automatically attaches v3 mechanic concept cards to blessings, jokers, relics, and items', () => {
    const deckCut = STARTING_BLESSINGS.find((b) => b.id === 'deck_cut')!
    expect(buildChallengeBlessingTip(deckCut).concepts?.map((c) => c.id)).toContain('ban_draw')
    expect(buildChallengeJokerTip('ch_wild_joker').concepts?.map((c) => c.id)).toContain('wild_card')
    expect(buildChallengeJokerTip('ch_lowball').concepts?.map((c) => c.id)).toContain('lowball_flip')
    expect(buildChallengeJokerTip('ch_hook').concepts?.map((c) => c.id)).toContain('hook_enemy')
    expect(buildChallengeRelicTip('wild_amulet').concepts?.map((c) => c.id)).toContain('wild_card')
    expect(buildChallengeItemTip('inject_wild').concepts?.map((c) => c.id)).toContain('wild_card')
    expect(buildChallengeItemTip('flip_lowball').concepts?.map((c) => c.id)).toContain('lowball_flip')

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

  it('reflects live tags, print copies, and gilded status in card tooltips', () => {
    const baseTip = buildGildedCardTip('As', { isGilded: true })
    expect(baseTip.title).toContain('镀金牌')
    expect(baseTip.body).toContain('+18%')
    expect(baseTip.body).toContain('+10 黑金')

    const taggedTip = buildGildedCardTip('As', {
      isGilded: false,
      count: 3,
      tags: ['dual_suit', 'float_rank'],
    })
    expect(taggedTip.rows?.some((r) => r.label.includes('×3'))).toBe(true)
    expect(taggedTip.rows?.some((r) => r.label.includes('双花色'))).toBe(true)
    expect(taggedTip.rows?.some((r) => r.label.includes('浮动 ±1'))).toBe(true)
  })

  it('attaches rule-warping and table-rule concepts accurately across both modes', () => {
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

    expect(buildSkillJokerTip('duo').concepts?.map((c) => c.id)).toContain('force_dare')
    expect(buildSkillJokerTip('glacier').concepts?.map((c) => c.id)).toContain('frost_freeze')
    expect(buildSkillJokerTip('lion').concepts?.map((c) => c.id)).toEqual(
      expect.arrayContaining(['lion_roar', 'next_player']),
    )
    expect(buildSkillJokerTip('lulu').concepts?.map((c) => c.id)).toContain('tail_wag')
    expect(buildSkillJokerTip('prism').concepts?.map((c) => c.id)).toContain('wild_card')
    expect(buildSkillJokerTip('negative').concepts?.map((c) => c.id)).toContain('lowball_flip')
    expect(buildSkillJokerTip('captain').concepts?.map((c) => c.id)).toContain('hook_enemy')
    expect(buildSkillJokerTip('orbit').concepts?.map((c) => c.id)).toContain('exclusive_board')
    expect(buildSkillJokerTip('pond').concepts?.map((c) => c.id)).toContain('dual_river')
    expect(buildSkillJokerTip('arcade').concepts?.map((c) => c.id)).toContain('arcade_shield')
    expect(buildSkillJokerTip('honey').concepts?.map((c) => c.id)).toContain('stash_card')
    expect(buildSkillJokerTip('mint').concepts?.map((c) => c.id)).toContain('skill_peek')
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
