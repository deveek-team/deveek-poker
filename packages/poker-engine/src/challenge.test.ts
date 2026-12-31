import { afterEach, describe, expect, it } from 'vitest'
import { HAND_NAMES, WILD_CARD } from '@deveek/protocol'
import { potLayers, scoreCards } from './cards'
import { distributeWithMods, evaluateChallengeHand } from './challenge-eval'
import {
  CHALLENGE_ASCENSIONS,
  CHALLENGE_COMBOS,
  CHALLENGE_ITEMS,
  CHALLENGE_JOKER_IDS,
  CHALLENGE_MUTATORS,
  CHALLENGE_RELICS,
  MAX_ITEM_SLOTS,
  MAX_RELICS,
  MAX_SQUAD_JOKERS,
  MIN_DECK_SIZE,
  STARTING_BLESSINGS,
  advanceToNextStage,
  applyRewardChoice,
  auditChallengeComplexity,
  chooseRouteOption,
  clearCustomBlankJokers,
  createChallengeRun,
  createLiveStageTable,
  detectActiveCombos,
  fullStandardDeck,
  generateShop,
  getChallengeJokerSpec,
  getEffectiveStageSpec,
  grantRelicToRun,
  isBlankChallengeJoker,
  registerBlankJoker,
  resolveMysteryEvent,
  shopAddWild,
  shopBanRank,
  shopBanSuit,
  shopBuyItem,
  shopBuyJoker,
  shopBuyRelic,
  shopDismissJoker,
  shopGildCard,
  shopPrintCard,
  shopPurgeSuit,
  shopReroll,
  shopSellRelic,
  shopTagCard,
  shopTrimCard,
  shopUpgradeJoker,
  stageBlindForHand,
} from './challenge'
import { runBatchSimulation, simulateChallengeRun } from './challenge-sim'

afterEach(() => {
  clearCustomBlankJokers()
})

describe('challenge v3 complexity quota & blank joker architecture', () => {
  it('strictly satisfies the 70/20/10 simplicity ceiling across all 101 player-visible elements', () => {
    const audit = auditChallengeComplexity()
    expect(CHALLENGE_JOKER_IDS).toHaveLength(36)
    expect(Object.keys(CHALLENGE_RELICS)).toHaveLength(22)
    expect(Object.keys(CHALLENGE_ITEMS)).toHaveLength(12)
    expect(Object.keys(CHALLENGE_MUTATORS)).toHaveLength(7)
    expect(Object.keys(CHALLENGE_MUTATORS)).not.toContain('blood_squid')
    expect(STARTING_BLESSINGS).toHaveLength(6)
    expect(CHALLENGE_COMBOS).toHaveLength(12)
    expect(MAX_SQUAD_JOKERS).toBe(4)
    expect(MAX_RELICS).toBe(5)
    expect(MAX_ITEM_SLOTS).toBe(5)
    expect(audit.total).toBe(101)
    expect(audit.simplePct).toBeGreaterThanOrEqual(70)
    expect(audit.mediumPct).toBeLessThanOrEqual(20)
    expect(audit.complexPct).toBeLessThanOrEqual(10)
    expect(audit.passesQuota).toBe(true)
  })

  it('disables Squid Game across every Challenge stage across all ascensions', () => {
    for (let asc = 1; asc <= 5; asc++) {
      const run = createChallengeRun('ch_third_hand', 'gold_vault', asc, 8800 + asc)
      for (const stage of Object.values(run.actStages)) {
        expect(stage.mutators as readonly string[]).not.toContain('blood_squid')
        run.act = stage.act
        run.stage = stage.stage
        run.selectedStage = stage
        const ctrl = createLiveStageTable(run, { name: '无鱿测试', joker: 'lulu' })
        expect(ctrl.table.rules.squidGame).toBe(false)
        expect(ctrl.table.squidActive).toBe(false)
      }
    }
  })

  it('supports runtime Blank Joker registration and execution without any art asset', () => {
    const spec = registerBlankJoker({
      id: 'blank_test_expand',
      name: '测试扩牌白板',
      verb: '独享',
      archetype: '扩牌',
      rarity: 'rare',
      complexity: 'simple',
      kind: 'passive',
      sigil: '★',
      accent: '#38bdf8',
      text: '任意赢池时额外 +25 金，每手翻牌发 1 张独享暗公牌。',
      goldText: '任意赢池时额外 +40 金，每手翻牌发 2 张独享暗公牌。',
      price: 100,
      tags: ['expand_board'],
      customTrigger: 'any_win',
      params: { exclusiveBoardCount: [1, 2], goldBonus: [25, 40] },
    })
    expect(isBlankChallengeJoker(spec)).toBe(true)
    expect(getChallengeJokerSpec('blank_test_expand').name).toBe('测试扩牌白板')

    const run = createChallengeRun('blank_test_expand', 'gold_vault', 1, 1001)
    const startGold = run.gold
    const ctrl = createLiveStageTable(run, { name: '测试员', joker: 'lulu' })
    ctrl.table.start()

    // Force human win by folding bots
    let guard = 0
    while (!ctrl.table.idle && guard++ < 40) {
      const p = ctrl.table.current!
      const c = ctrl.table.choices()
      if (p === ctrl.human) {
        ctrl.table.move(p.seat, c.canRaise ? { type: 'raise', to: c.minTo } : { type: 'check' })
      } else {
        ctrl.table.move(p.seat, { type: 'fold' })
      }
    }
    expect(ctrl.table.phase).toBe('result')
    expect(run.gold).toBe(startGold + 25)
  })
})

describe('challenge v3 super hands, rule-breaking mods, tags, wilds, and lowball', () => {
  it('ranks super hands strictly above Royal Flush: Royal < 五条 < 同花葫芦 < 同花四条 < 同花五条', () => {
    const royal = evaluateChallengeHand(['As', 'Ks'], ['Qs', 'Js', 'Ts', '4d', '2c'], { superHands: true })
    const fiveKind = evaluateChallengeHand(['As', 'Ah'], ['Ad', 'Ac', 'As', '4d', '2c'], { superHands: true })
    const flushHouse = evaluateChallengeHand(['Ks', 'Ks'], ['Ks', '9s', '9s', '4d', '2c'], { superHands: true })
    const flushFour = evaluateChallengeHand(['Qs', 'Qs'], ['Qs', 'Qs', '7s', '4d', '2c'], { superHands: true })
    const flushFive = evaluateChallengeHand(['As', WILD_CARD], ['As', 'As', 'As', '4d', '2c'], { superHands: true })

    expect(royal.rank).toBe(HAND_NAMES[9])
    expect(fiveKind.rank).toBe(HAND_NAMES[10])
    expect(flushHouse.rank).toBe(HAND_NAMES[11])
    expect(flushFour.rank).toBe(HAND_NAMES[12])
    expect(flushFive.rank).toBe(HAND_NAMES[13])

    expect(fiveKind.score).toBeGreaterThan(royal.score)
    expect(flushHouse.score).toBeGreaterThan(fiveKind.score)
    expect(flushFour.score).toBeGreaterThan(flushHouse.score)
    expect(flushFive.score).toBeGreaterThan(flushFour.score)
  })

  it('supports 4-card flush, 4-card straight, and 4-card straight flush when both active', () => {
    const fourFlush = evaluateChallengeHand(['Ah', '9h'], ['Kh', '4h', '2c', '7d', 'Ts'], {
      fourFlush: true,
    })
    expect(fourFlush.rank).toBe(HAND_NAMES[5])
    const straightScore = scoreCards(['As', 'Kd', 'Qc', 'Jh', 'Ts'])
    const weakTrueFlush = scoreCards(['7s', '5s', '4s', '3s', '2s'])
    expect(fourFlush.score).toBeGreaterThan(straightScore)
    expect(fourFlush.score).toBeLessThan(weakTrueFlush)

    const fourStraight = evaluateChallengeHand(['9s', '8d'], ['7c', '6h', '2d', 'Kc', 'As'], {
      fourStraight: true,
    })
    expect(fourStraight.rank).toBe(HAND_NAMES[4])
    const trips = scoreCards(['As', 'Ah', 'Ad', 'Kc', 'Qs'])
    const wheel = scoreCards(['As', '2c', '3d', '4h', '5s'])
    expect(fourStraight.score).toBeGreaterThan(trips)
    expect(fourStraight.score).toBeLessThan(wheel)

    const fourSF = evaluateChallengeHand(['9h', '8h'], ['7h', '6h', '2c', 'Kd', 'As'], {
      fourFlush: true,
      fourStraight: true,
    })
    expect(fourSF.rank).toBe(HAND_NAMES[8])
  })

  it('supports dual_suit & float_rank card tags, multi-hole expansion, exclusiveBoard, and Lowball inversion', () => {
    // 4-hole cards + exclusiveBoard
    const expanded = evaluateChallengeHand(['As', 'Ks', 'Qs', '2d'], ['Js', '4c', '7h'], {
      exclusiveBoard: ['Ts'],
    })
    expect(expanded.rank).toBe(HAND_NAMES[9])

    // dual_suit turns red ♦ into ♥ to finish a 5-card flush
    const dual = evaluateChallengeHand(['Ah', 'Kh'], ['Qh', 'Jh', '5d'], {
      cardTags: { '5d': ['dual_suit'] },
    })
    expect(dual.rank).toBe(HAND_NAMES[5])

    // float_rank lets 4c act as 5c to finish 8-7-6-5-4? Here 9-8-7-6 + 4c(+1=5) -> Straight!
    const floated = evaluateChallengeHand(['9s', '8d'], ['7c', '6h', '4c'], {
      cardTags: { '4c': ['float_rank'] },
    })
    expect(floated.rank).toBe(HAND_NAMES[4])

    // float_rank lets 3× A♠[±1] + K♦ K♣ form Five of a Kind (Kings)!
    const floatFive = evaluateChallengeHand(['As', 'As', 'As'], ['Kd', 'Kc', '6c', '5s', 'Qh'], {
      superHands: true,
      cardTags: { As: ['float_rank'] },
    })
    expect(floatFive.rank).toBe(HAND_NAMES[10])

    // invertShowdown: distributeWithMods awards main pot to the LOWEST hand (7-5-4-3-2 High Card beats AA Pair!)
    const pots = distributeWithMods(
      [
        { seat: 0, cards: ['7s', '2d'], invested: 200, folded: false },
        { seat: 1, cards: ['As', 'Ad'], invested: 200, folded: false },
      ],
      ['5c', '4h', '3s', 'Kc', '9d'],
      potLayers,
      0,
      { invertShowdown: true },
    )
    expect(pots[0].winners).toEqual([0])
    expect(pots[0].rank).toContain('倒置·')
  })

  it('supports redBlackFlush, gapStraight, wrapStraight, heartsWildSuit, pocketBoost, and sevenTwoAsAces', () => {
    expect(
      evaluateChallengeHand(['Ah', '9d'], ['Kh', '8d', '5h', '2c', '3s'], { redBlackFlush: true }).rank,
    ).toBe(HAND_NAMES[5])
    expect(
      evaluateChallengeHand(['9s', '8d'], ['6c', '5h', '4d', '2s', 'Kc'], { gapStraight: true }).rank,
    ).toBe(HAND_NAMES[4])
    expect(
      evaluateChallengeHand(['As', '2d'], ['Kc', 'Qh', '3s', '8c', '9d'], { wrapStraight: true }).rank,
    ).toBe(HAND_NAMES[4])
    expect(
      evaluateChallengeHand(['Ah', 'Kh'], ['Qs', 'Js', 'Ts', '4d', '2c'], { heartsWildSuit: true }).rank,
    ).toBe(HAND_NAMES[9])
    const boosted = evaluateChallengeHand(['2s', '2d'], ['Jc', '9h', '6s', '4c', '3d'], { pocketBoost: true })
    expect(boosted.rank).toBe(HAND_NAMES[3]) // 22 -> 66 + board 6s = Trips 6!
    const sevenTwo = evaluateChallengeHand(['7s', '2d'], ['Kc', '9h', '5s', '3c', 'Jd'], {
      sevenTwoAsAces: true,
    })
    expect(sevenTwo.score).toBeGreaterThan(scoreCards(['Kh', 'Qd', 'Kc', '9h', '5s', '3c', 'Jd']))
  })
})

describe('challenge v3 merchant workshop, asymmetric ban-draw, live mechanics, and simulations', () => {
  it('supports Merchant banRank/banSuit (human-only skip), printCard (inherits tags), addWild (bots skip wilds), and tagCard', () => {
    const run = createChallengeRun('ch_third_hand', 'gold_vault', 1, 12345)
    run.gold = 2000
    run.shop = generateShop(run)

    expect(shopBanRank(run, '2')).toBeUndefined()
    expect(shopBanRank(run, '3')).toBeUndefined()
    expect(shopBanSuit(run, 'c')).toBeUndefined()
    expect(run.bannedRanks).toEqual(['2', '3'])
    expect(run.bannedSuits).toEqual(['c'])

    expect(shopTagCard(run, 'As', 'invalid_tag' as never)).toBeTruthy()
    expect(shopTagCard(run, 'As', 'dual_suit')).toBeUndefined()
    expect(shopPrintCard(run, 'As')).toBeUndefined()
    expect(run.deck.filter((c) => c === 'As')).toHaveLength(2)
    expect(run.cardTags.As).toContain('dual_suit')

    expect(shopAddWild(run)).toBeUndefined()
    expect(run.deck.filter((c) => c === WILD_CARD)).toHaveLength(1)
    expect(shopAddWild(run)).toBeTruthy() // 1 per shop

    // Launch table with 3 hole cards (ch_third_hand) and verify human never draws banned ranks/suits and bots never draw W*
    const ctrl = createLiveStageTable(run, { name: '牌靴测试', joker: 'lulu' })
    ctrl.table.start()
    expect(ctrl.human.cards).toHaveLength(3)
    for (const c of ctrl.human.cards) {
      if (c !== WILD_CARD) {
        expect(run.bannedRanks).not.toContain(c[0])
        expect(run.bannedSuits).not.toContain(c[1])
      }
    }
    for (const p of ctrl.table.players) {
      if (p.bot) expect(p.cards).not.toContain(WILD_CARD)
    }
  })

  it('keeps private copies and wilds out of bot deals, forecasts, board streets and bot redraws', () => {
    const run = createChallengeRun('ch_dealer_crown', 'gold_vault', 1, 42)
    run.squad.push({ id: 'ch_third_hand', level: 1, wait: 0 })
    const { table, human } = createLiveStageTable(run, { name: '印牌测试', joker: 'lulu' })
    const rest = fullStandardDeck().filter((c) => c !== 'As' && c !== 'Ks')
    const bots = table.players.filter((p) => p.bot)
    const sharedHoles = ['As', ...rest.splice(0, bots.length * 2 - 1)]
    const board = [rest[1], rest[2], rest[3], rest[5], rest[7]]
    table.start(['Ks', 'Ks', WILD_CARD, 'As', 'As', ...sharedHoles.slice(1), rest[0], WILD_CARD, 'As', ...rest.slice(1), 'As', WILD_CARD])
    expect(bots.flatMap((p) => p.cards)).toEqual(sharedHoles)
    expect(human.cards).toEqual(['Ks', 'Ks', WILD_CARD])
    expect(table.cheatPeekDeckTop(4)).toEqual(board.slice(0, 4))
    const privateTitles = ['抽到印牌副本', '抽到万能鬼牌']
    expect(table.effectLogForSeat(human.seat).filter((e) => e.private).map((e) => e.title)).toEqual(privateTitles)
    expect(table.effectLogForSeat(bots[0].seat).some((e) => privateTitles.includes(e.title))).toBe(false)
    table.cheatForceEnemyRedraw(human, bots[0].id, '逼换')
    expect(bots[0].cards).not.toContain(WILD_CARD)
    expect(table.cheatMulliganHand(human)).toEqual([WILD_CARD, 'As', rest.at(-2)])
    for (let step = 0; table.current && step < 40; step++) {
      table.move(table.current.seat, table.choices().call ? { type: 'call' } : { type: 'check' })
    }
    expect(table.board).toEqual(board)
  })

  it('filters trims and bans only for the player, including redraws and boss-forced replacements', () => {
    const run = createChallengeRun('ch_dealer_crown', 'gold_vault', 1, 42)
    run.gold = 2000
    run.shop = generateShop(run)
    for (const card of ['As', 'Ac', 'Ah']) expect(shopTrimCard(run, card)).toBeUndefined()
    expect(shopBanRank(run, '2')).toBeUndefined()
    const { table, human } = createLiveStageTable(run, { name: '删牌测试', joker: 'lulu' })
    const bots = table.players.filter((p) => p.bot)
    const rest = fullStandardDeck().filter((card) => !['A', '2'].includes(card[0]))
    const botCards = ['As', '2c', ...rest.splice(0, bots.length * 2 - 2)]
    table.start(['As', '2c', ...rest.slice(0, 2), ...botCards.slice(2), 'Ac', '2h', ...rest.slice(2), '2s', 'Ah'])
    expect(bots.flatMap((p) => p.cards)).toEqual(botCards)
    expect(human.cards).toEqual(rest.slice(0, 2))
    expect(table.cheatPeekDeckTop(1)).toEqual(['2h'])
    expect(table.cheatSwapHoleByBot(bots[0], human, '扒手')?.newCard).toBe(rest.at(-1))
    expect(table.cheatSwapHole(human, 0, '换牌', false, () => false)).toBe(rest.at(-2))
    expect(table.cheatDrawExtraHole(human, '补牌', 1).fresh).toBe(rest.at(-3))
    expect(table.cheatMulliganHand(human)).toEqual(rest.slice(-6, -3).reverse())
  })

  it('keeps deleted originals in the seeded shared deck even when the personal deck is tiny', () => {
    const run = createChallengeRun('ch_dealer_crown', 'gold_vault', 1, 66)
    const trimmed = structuredClone(run)
    trimmed.deck = run.deck.slice(0, MIN_DECK_SIZE)
    for (const r of [run, trimmed]) {
      const { table, human } = createLiveStageTable(r, { name: '提纯测试', joker: 'lulu' })
      table.start()
      expect(human.cards).toHaveLength(2)
      expect(human.cards.every((c) => r.deck.includes(c))).toBe(true)
      const all = table.players.flatMap((p) => p.cards)
      for (let c = table.cheatDrawExclusiveCard(); c; c = table.cheatDrawExclusiveCard()) all.push(c)
      expect(all.sort()).toEqual(fullStandardDeck().sort())
    }
  })

  it('draws a single wild in exactly two of its 53 possible positions, even on the button', () => {
    const hits: number[] = []
    for (let i = 0; i <= 52; i++) {
      const run = createChallengeRun('ch_dealer_crown', 'deep_pockets', 1, 42)
      const { table, human } = createLiveStageTable(run, { name: '概率测试', joker: 'lulu' })
      const deck = fullStandardDeck()
      deck.splice(i, 0, WILD_CARD)
      table.start(deck)
      if (human.cards.includes(WILD_CARD)) hits.push(i)
    }
    expect(hits).toEqual([0, 1])
  })

  it('prevents wilds from leaving the hand via a board swap or a pickpocket', () => {
    const run = createChallengeRun('ch_dealer_crown', 'gold_vault', 1, 42)
    const { table, human } = createLiveStageTable(run, { name: '鬼牌测试', joker: 'lulu' })
    table.start([WILD_CARD, WILD_CARD, ...fullStandardDeck()])
    while (table.phase === 'preflop' && table.current) {
      table.move(table.current.seat, table.choices().call ? { type: 'call' } : { type: 'check' })
    }
    const bot = table.players.find((p) => p.bot)!
    expect(() => table.cheatSwapHoleWithEnemy(human, bot.id)).toThrow('鬼牌')
    expect(() => table.cheatSwapHoleWithBoard(human, 0, 0)).toThrow('鬼牌')
    expect(human.cards).toEqual([WILD_CARD, WILD_CARD])
    expect([...bot.cards, ...table.board]).not.toContain(WILD_CARD)
  })

  it('leaves rejected personal candidates available only for the next human draw', () => {
    const run = createChallengeRun('ch_sleight', 'gold_vault', 1, 42)
    const { table, human } = createLiveStageTable(run, { name: '换牌测试', joker: 'lulu' })
    table.start([...fullStandardDeck(), 'As', WILD_CARD, WILD_CARD])
    const preview = table.cheatPeekDeckTop(4)
    const before = table.deckRemaining()
    expect(table.cheatDrawExtraHole(human, '暗抽', 3).candidates).toEqual([WILD_CARD, WILD_CARD, 'As'])
    expect(table.deckRemaining()).toBe(before - 1)
    expect(table.cheatSwapHole(human, 0, '换牌', true)).toBe(WILD_CARD)
    expect(table.cheatSwapHole(human, 1)).toBe('As')
    expect(table.cheatPeekDeckTop(4)).toEqual(preview)
  })

  it('keeps the upgraded copier’s explicit shared board effect separate from its permanent print', () => {
    const run = createChallengeRun('ch_copier', 'gold_vault', 1, 42)
    run.squad[0].level = 2
    const ctrl = createLiveStageTable(run, { name: '复印测试', joker: 'lulu' })
    const { table, human } = ctrl
    table.start(fullStandardDeck())
    while (table.current && table.current !== human) {
      table.move(table.current.seat, table.choices().call ? { type: 'call' } : { type: 'check' })
    }
    expect(ctrl.useSquadSkill('ch_copier')).toBeUndefined()
    expect(run.deck).toHaveLength(53)
    expect(table.cheatPeekDeckTop(1)).toEqual(run.deck.slice(-1))
  })

  it('can finish a seeded private-deck run with a hooked bot facing a preflop shove', () => {
    const result = simulateChallengeRun({ seed: 648468859, ascension: 1, playstyle: 'mixed' })
    expect(result.error).toBeUndefined()
  })

  it('executes v3 active skills, cheat items, stage-start logs, and full shop/reward/event loop without table card-flip leaks', () => {
    const run = createChallengeRun('ch_sleight', 'deep_pockets', 1, 9901)
    run.squad.push({ id: 'ch_xray', level: 2, wait: 0 }, { id: 'ch_sixth_board', level: 1, wait: 0 })
    grantRelicToRun(run, 'deep_stack')
    grantRelicToRun(run, 'extra_hole_charm')
    run.items = ['peek_enemy', 'flip_lowball', 'swap_hole']

    const ctrl = createLiveStageTable(run, { name: '测试赌神', joker: 'lulu' })
    expect(ctrl.table.rules.mode).toBe('classic')
    expect(ctrl.getEffectLog().some((e) => e.hand === 0)).toBe(true)

    ctrl.table.start()
    expect(ctrl.table.hand).toBe(1)
    expect(ctrl.human.cards).toHaveLength(3) // extra_hole_charm -> 3 hole cards

    let guard = 0
    while (ctrl.table.current !== ctrl.human && !ctrl.table.idle && guard++ < 20) {
      ctrl.playCurrentBot()
    }
    expect(ctrl.table.current).toBe(ctrl.human)

    // Use peek_enemy -> logs in effectLog, opponent table cards stay hidden (no table card-flip cheat!)
    const targetBot = ctrl.table.players.find((p) => p.bot && !p.folded)!
    expect(ctrl.useItem(0, targetBot.id)).toBeUndefined()
    const peekView = ctrl.table.view(ctrl.human.seat)
    const oppView = peekView.players.find((p) => p.id === targetBot.id)!
    expect(oppView.handRevealed).toBeUndefined()
    expect(oppView.cards).toEqual([])
    expect(peekView.effectLog?.some((e) => e.hand === 1 && e.source === 'item')).toBe(true)

    // Activate flip_lowball -> sets lowballActive in HUD
    expect(ctrl.useItem(0)).toBeUndefined()
    expect(ctrl.buildHud().lowballActive).toBe(true)

    // Active skill ch_sleight swaps hole card 0
    const beforeCard = ctrl.human.cards[0]
    expect(ctrl.useSquadSkill('ch_sleight', 0)).toBeUndefined()
    expect(ctrl.human.cards[0]).not.toBe(beforeCard)

    // Win stage & transition cleanly to rewards -> Midnight Shop -> Route Fork -> Event
    ctrl.table.grantChips(ctrl.human, 6000)
    while (!ctrl.table.idle && guard++ < 50) {
      const p = ctrl.table.current!
      const c = ctrl.table.choices()
      if (p === ctrl.human) {
        ctrl.table.move(p.seat, c.canRaise ? { type: 'raise', to: c.maxTo } : c.call > 0 ? { type: 'call' } : { type: 'check' })
      } else {
        ctrl.table.move(p.seat, { type: 'fold' })
      }
    }
    expect(ctrl.table.phase).toBe('result')
    expect(ctrl.finalizeStageIfDone()).toBe('cleared')
    expect(run.phase).toBe('reward')
    expect(run.rewardOptions).toHaveLength(3)

    applyRewardChoice(run, 0)
    expect(run.phase).toBe('shop')
    expect(run.shop).toBeDefined()

    // Verify shop operations
    run.gold = 1200
    expect(shopBuyJoker(run, 0)).toBeUndefined()
    expect(shopUpgradeJoker(run, 0)).toBeUndefined()
    expect(shopDismissJoker(run, run.squad.length - 1)).toBeUndefined()
    expect(shopBuyRelic(run, 0)).toBeUndefined()
    expect(shopSellRelic(run, run.relics.length - 1)).toBeUndefined()
    expect(shopBuyItem(run, 0)).toBeUndefined()
    expect(shopReroll(run)).toBeUndefined()
    const beforeDeck = run.deck.length
    expect(shopTrimCard(run, run.deck.find((c) => c !== WILD_CARD)!)).toBeUndefined()
    expect(run.deck.length).toBe(beforeDeck - 1)
    expect(shopPurgeSuit(run, 'h')).toBeUndefined()
    expect(run.deck.length).toBeGreaterThanOrEqual(MIN_DECK_SIZE)
    expect(shopGildCard(run, run.deck.find((c) => c !== WILD_CARD)!)).toBeUndefined()

    advanceToNextStage(run)
    expect(run.stage).toBe(2)
    expect(chooseRouteOption(run, 1)).toBe(true)
    expect(run.phase).toBe('event')
    expect(resolveMysteryEvent(run, 'safe_gold').length).toBeGreaterThan(0)
    expect(run.phase).toBe('shop')
  })

  it('detects v3 mechanical synergy combos and scales blinds across ascensions', () => {
    const r1 = createChallengeRun('ch_third_hand', 'gold_vault', 1, 4242)
    const r5 = createChallengeRun('ch_third_hand', 'deck_cut', 5, 4242)
    expect(CHALLENGE_ASCENSIONS).toHaveLength(5)
    expect(r1.lives).toBe(3)
    expect(r5.lives).toBe(2)
    r1.act = 3
    r1.stage = 3
    r1.selectedStage = r1.actStages['3-3']
    r5.act = 3
    r5.stage = 3
    r5.selectedStage = r5.actStages['3-3']
    expect(getEffectiveStageSpec(r5).targetChips).toBeGreaterThan(getEffectiveStageSpec(r1).targetChips)
    expect(r5.bannedRanks).toEqual(['2', '3'])

    // Stage 2 route choice locks once selected (prevents retrying Elite -> pivoting to Mystery Event)
    const forkRun = createChallengeRun('ch_third_hand', 'gold_vault', 1, 5150)
    forkRun.stage = 2
    forkRun.selectedStage = undefined
    expect(chooseRouteOption(forkRun, 0)).toBe(true)
    expect(forkRun.selectedStage).toBeDefined()
    expect(chooseRouteOption(forkRun, 1)).toBe(false)

    const b1 = stageBlindForHand(r1.actStages['1-1'], 1)
    const b4 = stageBlindForHand(r1.actStages['1-1'], 4)
    expect(b4.big).toBeGreaterThan(b1.big)

    r1.relics.push('extra_hole_charm', 'four_flush', 'four_straight')
    const combos = detectActiveCombos({
      squad: r1.squad,
      relics: r1.relics,
      items: r1.items,
      deckSize: r1.deck.length,
      wildCount: 0,
      bannedCount: 0,
      taggedCount: 0,
    })
    expect(combos.some((c) => c.id === 'ten_choose_five')).toBe(true)
    expect(combos.some((c) => c.id === 'four_card_god')).toBe(true)
  })

  it('burns board cards permanently for the hand all the way down to 0 via ch_pyro Lv.1/Lv.2 and burn_board', () => {
    // 1) Lv.1 焚牌魔术师 + 焚牌火柴: burn-only, no pending modal, deck untouched, no 2-card floor
    const run = createChallengeRun('ch_pyro', 'deep_pockets', 1, 31415)
    run.items = ['burn_board', 'burn_board', 'freeze_street']
    const ctrl = createLiveStageTable(run, { name: '焚牌测试', joker: 'lulu' })
    ctrl.table.start()

    const stepToHuman = () => {
      let guard = 0
      while (ctrl.table.current !== ctrl.human && !ctrl.table.idle && guard++ < 40) {
        ctrl.playCurrentBot()
      }
    }
    const advanceToStreet = (targetPhase: 'flop' | 'turn' | 'river') => {
      let guard = 0
      while (!ctrl.table.idle && ctrl.table.phase !== targetPhase && guard++ < 80) {
        stepToHuman()
        if (ctrl.table.idle || ctrl.table.phase === targetPhase) break
        const c = ctrl.table.choices()
        ctrl.table.move(ctrl.human.seat, c.call > 0 ? { type: 'call' } : { type: 'check' })
      }
      stepToHuman()
    }

    // Preflop: ch_pyro disabled
    stepToHuman()
    expect(ctrl.buildHud().activeSkills.find((s) => s.jokerId === 'ch_pyro')?.ready).toBe(false)

    // Advance to flop (3 board cards)
    advanceToStreet('flop')
    expect(ctrl.table.phase).toBe('flop')
    expect(ctrl.table.board).toHaveLength(3)
    const flopBefore = ctrl.table.board.slice()
    const deckBeforeBurn = ctrl.table.deckRemaining()

    // Activate ch_pyro Lv.1 on board index 1 -> immediately burns 3 -> 2 without refill or pending modal
    expect(ctrl.useSquadSkill('ch_pyro', 1)).toBeUndefined()
    expect(ctrl.buildHud().pendingSkill).toBeUndefined()
    expect(ctrl.table.board).toEqual([flopBefore[0], flopBefore[2]])
    expect(ctrl.table.deckRemaining()).toBe(deckBeforeBurn)
    expect(run.squad.find((j) => j.id === 'ch_pyro')?.wait).toBe(1)
    const pyroLog = ctrl.getEffectLog().find((e) => e.title === '焚牌魔术师')
    expect(pyroLog?.detail).toContain('彻底烧毁公牌')
    expect(pyroLog?.detail).not.toContain('不补牌')

    // No 2-card floor: 焚牌火柴 can burn 2 -> 1 and 1 -> 0 on the same flop!
    expect(ctrl.useItem(0, 0)).toBeUndefined()
    expect(ctrl.table.board).toEqual([flopBefore[2]])
    expect(ctrl.table.deckRemaining()).toBe(deckBeforeBurn)
    const matchLog = ctrl.getEffectLog().find((e) => e.title === '焚牌火柴')
    expect(matchLog?.detail).toContain('彻底烧毁公牌')
    expect(matchLog?.detail).not.toContain('不补牌')

    expect(ctrl.useItem(0, 0)).toBeUndefined()
    expect(ctrl.table.board).toHaveLength(0)
    expect(ctrl.table.deckRemaining()).toBe(deckBeforeBurn)
    expect(ctrl.table.view(ctrl.human.seat).players.find((p) => p.seat === ctrl.human.seat)?.rank).toBeTruthy()
    // Non-board postflop item still works on a 0-card flop!
    expect(ctrl.useItem(0)).toBeUndefined()

    // Advance to turn -> 1 new turn card is dealt cleanly (board grows 0 -> 1)
    advanceToStreet('turn')
    expect(ctrl.table.phase).toBe('turn')
    expect(ctrl.table.board).toHaveLength(1)

    // 2) Lv.2 焚牌魔术师 on standard 3-card flop: burns 3 -> 2 -> 1, then reset_cd burns 1 -> 0 and disables with '桌面已无公牌'
    const run2 = createChallengeRun('ch_pyro', 'deep_pockets', 1, 27182)
    run2.squad[0].level = 2
    run2.items = ['reset_cd', 'burn_board']
    const ctrl2 = createLiveStageTable(run2, { name: '焚牌觉醒测试', joker: 'lulu' })
    ctrl2.table.start()

    let g2 = 0
    while (!ctrl2.table.idle && ctrl2.table.phase !== 'flop' && g2++ < 80) {
      while (ctrl2.table.current !== ctrl2.human && !ctrl2.table.idle && g2++ < 80) ctrl2.playCurrentBot()
      if (ctrl2.table.idle || ctrl2.table.phase !== 'preflop') break
      const c = ctrl2.table.choices()
      ctrl2.table.move(ctrl2.human.seat, c.call > 0 ? { type: 'call' } : { type: 'check' })
    }
    while (ctrl2.table.current !== ctrl2.human && !ctrl2.table.idle && g2++ < 80) ctrl2.playCurrentBot()

    expect(ctrl2.table.phase).toBe('flop')
    expect(ctrl2.table.board).toHaveLength(3)
    const deckBeforeLv2 = ctrl2.table.deckRemaining()

    // 1st burn at Lv.2: board 3 -> 2, wait remains 0 so it can be activated a 2nd time in the same hand
    expect(ctrl2.useSquadSkill('ch_pyro', 0)).toBeUndefined()
    expect(ctrl2.table.board).toHaveLength(2)
    expect(ctrl2.table.deckRemaining()).toBe(deckBeforeLv2)
    expect(run2.squad[0].wait).toBe(0)
    expect(ctrl2.buildHud().activeSkills.find((s) => s.jokerId === 'ch_pyro')?.ready).toBe(true)

    // 2nd burn at Lv.2: board 2 -> 1, enters cooldown (wait = 1)
    expect(ctrl2.useSquadSkill('ch_pyro', 0)).toBeUndefined()
    expect(ctrl2.table.board).toHaveLength(1)
    expect(ctrl2.table.deckRemaining()).toBe(deckBeforeLv2)
    expect(run2.squad[0].wait).toBe(1)
    expect(ctrl2.useSquadSkill('ch_pyro', 0)).toContain('冷却')

    // 刷新怀表 restores charges; burn last board card 1 -> 0, then both ch_pyro and burn_board report no board cards left
    expect(ctrl2.useItem(0)).toBeUndefined()
    expect(run2.squad[0].wait).toBe(0)
    expect(ctrl2.useSquadSkill('ch_pyro', 0)).toBeUndefined()
    expect(ctrl2.table.board).toHaveLength(0)
    expect(ctrl2.buildHud().activeSkills.find((s) => s.jokerId === 'ch_pyro')?.disabledReason).toBe('桌面已无公牌')
    expect(ctrl2.useItem(0, 0)).toBe('桌面已无公牌可烧')
  })

  it('runs headless multi-playstyle batch simulations and isolated final-boss benchmarks with zero crashes', () => {
    const batch = runBatchSimulation(6, 1, 2026)
    expect(batch.runs).toBe(6)
    expect(batch.crashes).toBe(0)
    expect(batch.avgHands).toBeGreaterThan(0)
    expect(Object.keys(batch.byPlaystyle).length).toBeGreaterThanOrEqual(2)

    const bossBench = runBatchSimulation(3, 3, 9001, {
      stageOnly: '3-3',
      extraRelics: ['four_flush', 'extra_hole_charm'],
    })
    expect(bossBench.runs).toBe(3)
    expect(bossBench.crashes).toBe(0)
    expect(bossBench.byBoss.some((b) => b.bossId === 'lulu_crown')).toBe(true)
  })
})
