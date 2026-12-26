import {
  HAND_NAMES,
  RANKS,
  SUITS,
  WILD_CARD,
  isWildCard,
  type BossPowerId,
  type Card,
  type ChallengeComboId,
  type ChallengeItemId,
  type ChallengeJokerId,
  type ChallengeMutatorId,
  type ChallengeRelicId,
  type Move,
} from '@deveek/protocol'
import { chooseMove } from './bot-strategy'
import { BOT_PROFILES } from './bot-styles'
import { scoreCategory } from './cards'
import {
  CHALLENGE_BOSSES,
  CHALLENGE_ITEMS,
  CHALLENGE_JOKER_IDS,
  CHALLENGE_RELICS,
  MAX_BANNED_RANKS,
  MAX_BANNED_SUITS,
  MAX_DECK_SIZE,
  MAX_ITEM_SLOTS,
  MAX_RELICS,
  MAX_SQUAD_JOKERS,
  MIN_DECK_SIZE,
  MYSTERY_EVENTS,
  STARTING_BLESSINGS,
  advanceToNextStage,
  applyRewardChoice,
  chooseRouteOption,
  computeEffectiveStartStack,
  computeHandMods,
  createChallengeRun,
  createLiveStageTable,
  currentStageKey,
  detectActiveCombos,
  getChallengeJokerSpec,
  grantRelicToRun,
  nextRand,
  pickOne,
  resolveMysteryEvent,
  shopAddWild,
  shopBanRank,
  shopBanSuit,
  shopBuyItem,
  shopBuyJoker,
  shopBuyLife,
  shopBuyRelic,
  shopPrintCard,
  shopReroll,
  shopSellRelic,
  shopTagCard,
  shopTrimCard,
  shopUpgradeCost,
  shopUpgradeJoker,
  starterOffer,
  type ChallengeRunState,
  type LiveStageController,
  type StartingBlessing,
  type SynergyTag,
} from './challenge'
import { evaluateChallengeHand } from './challenge-eval'

export type SimPlaystyle = 'expand_value' | 'super_forge' | 'trick_control' | 'lowball_tempo'

export const SIM_PLAYSTYLES: readonly SimPlaystyle[] = [
  'expand_value',
  'super_forge',
  'trick_control',
  'lowball_tempo',
]

export interface ComboBenchmarkPreset {
  id: ChallengeComboId
  name: string
  playstyle: SimPlaystyle
  blessing: StartingBlessing['id']
  starterJoker: ChallengeJokerId
  extraJokers?: ChallengeJokerId[]
  extraRelics?: ChallengeRelicId[]
  extraItems?: ChallengeItemId[]
  startBannedRanks?: string[]
  startBannedSuits?: string[]
  startPrintCards?: Card[]
  startWilds?: number
}

/** Dedicated starting-package presets to benchmark all 12 mechanical combo engines cleanly. */
export const COMBO_BENCHMARK_PRESETS: Record<ChallengeComboId, ComboBenchmarkPreset> = {
  five_of_a_kind_forge: {
    id: 'five_of_a_kind_forge',
    name: '五条造神',
    playstyle: 'super_forge',
    blessing: 'deck_cut',
    starterJoker: 'ch_wild_joker',
    extraJokers: ['ch_copier', 'ch_clone_ace'],
    extraRelics: ['print_press'],
    startPrintCards: ['As', 'As'],
  },
  ten_choose_five: {
    id: 'ten_choose_five',
    name: '十选五核弹',
    playstyle: 'expand_value',
    blessing: 'deep_pockets',
    starterJoker: 'ch_third_hand',
    extraJokers: ['ch_sixth_board', 'ch_private_card'],
    extraRelics: ['extra_hole_charm'],
  },
  four_card_god: {
    id: 'four_card_god',
    name: '四牌成神',
    playstyle: 'super_forge',
    blessing: 'gold_vault',
    starterJoker: 'ch_suit_painter',
    extraJokers: ['ch_spade', 'ch_rank_dial'],
    extraRelics: ['four_flush', 'four_straight'],
  },
  board_heist: {
    id: 'board_heist',
    name: '偷天换日',
    playstyle: 'trick_control',
    blessing: 'gadget_kit',
    starterJoker: 'ch_board_swap',
    extraJokers: ['ch_pickpocket', 'ch_pyro'],
    extraRelics: ['gadget_pouch'],
  },
  oracle_hook: {
    id: 'oracle_hook',
    name: '先知宰猪',
    playstyle: 'trick_control',
    blessing: 'deep_pockets',
    starterJoker: 'ch_hook',
    extraJokers: ['ch_crystal', 'ch_moon', 'ch_radar'],
    extraRelics: ['xray_lens'],
  },
  lowball_ambush: {
    id: 'lowball_ambush',
    name: '倒置反杀',
    playstyle: 'lowball_tempo',
    blessing: 'gadget_kit',
    starterJoker: 'ch_lowball',
    extraJokers: ['ch_pickpocket', 'ch_poison'],
    extraItems: ['flip_lowball'],
  },
  pure_shoe: {
    id: 'pure_shoe',
    name: '极纯牌靴',
    playstyle: 'expand_value',
    blessing: 'deck_cut',
    starterJoker: 'ch_shredder',
    extraJokers: ['ch_scissor', 'ch_gold'],
    extraRelics: ['slim_box', 'must_high_card', 'must_suited'],
    startBannedRanks: ['2', '3', '4'],
    startBannedSuits: ['c'],
  },
  sleeve_combo: {
    id: 'sleeve_combo',
    name: '袖口叠牌',
    playstyle: 'super_forge',
    blessing: 'gold_vault',
    starterJoker: 'ch_sleeve_pocket',
    extraJokers: ['ch_clone_ace', 'ch_suit_painter'],
    extraRelics: ['pocket_boost'],
  },
  infinite_sleight: {
    id: 'infinite_sleight',
    name: '永动魔术',
    playstyle: 'trick_control',
    blessing: 'gadget_kit',
    starterJoker: 'ch_clock',
    extraJokers: ['ch_sleight', 'ch_extra_draw', 'ch_rank_dial'],
    extraRelics: ['gadget_pouch'],
  },
  safe_bully: {
    id: 'safe_bully',
    name: '无伤操盘',
    playstyle: 'lowball_tempo',
    blessing: 'deep_pockets',
    starterJoker: 'ch_dealer_crown',
    extraJokers: ['ch_rewind', 'ch_lulu'],
    extraRelics: ['phoenix_feather', 'deep_stack'],
  },
  timeline_lock: {
    id: 'timeline_lock',
    name: '时间线锁死',
    playstyle: 'expand_value',
    blessing: 'deep_pockets',
    starterJoker: 'ch_skip_street',
    extraJokers: ['ch_run_twice', 'ch_moon'],
    extraRelics: ['river_miracle'],
  },
  enchanted_rainbow: {
    id: 'enchanted_rainbow',
    name: '附魔牌库',
    playstyle: 'super_forge',
    blessing: 'gold_vault',
    starterJoker: 'ch_enchanter',
    extraJokers: ['ch_spade', 'ch_heart'],
    extraRelics: ['red_black_flush', 'gap_straight'],
  },
}

export interface SimRunOptions {
  ascension?: number
  seed?: number
  playstyle?: SimPlaystyle | 'mixed'
  startingJoker?: ChallengeJokerId
  blessing?: StartingBlessing['id']
  extraJokers?: ChallengeJokerId[]
  extraRelics?: ChallengeRelicId[]
  extraItems?: ChallengeItemId[]
  startBannedRanks?: string[]
  startBannedSuits?: string[]
  startPrintCards?: Card[]
  startWilds?: number
  routePreference?: 'auto' | 'elite' | 'event'
  stageOnly?: string
  startGold?: number
}

export interface StageSimRecord {
  stageKey: string
  stageName: string
  kind: 'normal' | 'elite' | 'boss'
  bossPowerId?: BossPowerId
  mutators: ChallengeMutatorId[]
  attempts: number
  cleared: boolean
  clearedByKo: boolean
  handsUsed: number
  maxHands: number
  finalChips: number
  targetChips: number
  livesLost: number
  outOfHands: boolean
  busted: boolean
  bossTriggers: number
}

export interface SimRunResult {
  seed: number
  ascension: number
  playstyle: SimPlaystyle
  starterJoker: ChallengeJokerId
  blessing: StartingBlessing['id']
  won: boolean
  failedStage?: string
  stagesCleared: number
  livesLeft: number
  finalGold: number
  finalDeckSize: number
  finalWildCount: number
  finalBannedCount: number
  finalTaggedCount: number
  finalSquad: ChallengeJokerId[]
  finalRelics: ChallengeRelicId[]
  activeCombos: ChallengeComboId[]
  totalHands: number
  handsWon: number
  opponentsKo: number
  skillsUsed: number
  itemsUsed: number
  bossTriggers: number
  superHandsCount: number
  lowballWins: number
  hookWins: number
  bannedSkips: number
  bestHandRank: number
  bestHandName: string
  biggestPot: number
  stageRecords: StageSimRecord[]
  error?: string
}

export interface ElementWinStat {
  id: string
  name: string
  picks: number
  pickRate: number
  wins: number
  winRate: number
  delta: number
  flag?: 'OP' | 'WEAK'
}

export interface StageAggregateStat {
  stageKey: string
  stageName: string
  reached: number
  cleared: number
  clearRate: number
  koRate: number
  avgHands: number
  avgLivesLost: number
  outOfHandsRate: number
  bustRate: number
}

export interface BossAggregateStat {
  bossId: BossPowerId
  name: string
  encounters: number
  clearRate: number
  avgTriggers: number
}

export interface ComboAggregateStat {
  id: ChallengeComboId
  name: string
  activations: number
  activationRate: number
  winRate: number
  delta: number
}

export interface BatchSimSummary {
  ascension: number
  runs: number
  wins: number
  winRate: number
  crashes: number
  avgStagesCleared: number
  avgHands: number
  avgGoldLeft: number
  avgDeckSize: number
  avgWildCount: number
  avgBannedCount: number
  avgTaggedCount: number
  avgSkillsUsed: number
  avgItemsUsed: number
  avgActiveCombos: number
  superHandRunRate: number
  totalSuperHands: number
  totalLowballWins: number
  totalHookWins: number
  avgBannedSkips: number
  handRankHistogram: Record<string, number>
  byPlaystyle: Record<SimPlaystyle, { runs: number; winRate: number; avgStages: number }>
  byStage: StageAggregateStat[]
  byBoss: BossAggregateStat[]
  byMutator: Record<ChallengeMutatorId, { encounters: number; clearRate: number }>
  starterJokerStats: ElementWinStat[]
  jokerStats: ElementWinStat[]
  relicStats: ElementWinStat[]
  blessingStats: ElementWinStat[]
  comboStats: ComboAggregateStat[]
}

const STYLE_TAGS: Record<SimPlaystyle, readonly SynergyTag[]> = {
  expand_value: ['expand_hole', 'expand_board', 'thin_ban'],
  super_forge: ['print_wild', 'paint_flush', 'straight_mod', 'enchant_stash'],
  trick_control: ['swap_burn', 'oracle_peek', 'hook_control', 'tempo_cd'],
  lowball_tempo: ['lowball', 'hook_control', 'tempo_cd', 'swap_burn'],
}

function buildTagWeights(run: ChallengeRunState, style: SimPlaystyle): Map<SynergyTag, number> {
  const map = new Map<SynergyTag, number>()
  for (const t of STYLE_TAGS[style]) map.set(t, (map.get(t) ?? 0) + 1.5)
  for (const j of run.squad) {
    for (const t of getChallengeJokerSpec(j.id).tags ?? []) map.set(t, (map.get(t) ?? 0) + 2.2)
  }
  for (const r of run.relics) {
    for (const t of CHALLENGE_RELICS[r]?.tags ?? []) map.set(t, (map.get(t) ?? 0) + 2.2)
  }
  return map
}

function scoreTags(tags: readonly SynergyTag[] | undefined, weights: Map<SynergyTag, number>): number {
  if (!tags?.length) return 0
  let s = 0
  for (const t of tags) s += weights.get(t) ?? 0
  return s
}

function scoreJokerForStyle(id: ChallengeJokerId, style: SimPlaystyle, run: ChallengeRunState): number {
  const sp = getChallengeJokerSpec(id)
  const w = buildTagWeights(run, style)
  let score = 46 + scoreTags(sp.tags, w) * 11
  if (sp.rarity === 'legendary') score += 16
  else if (sp.rarity === 'rare') score += 9
  // High-impact mechanic synergies
  if (id === 'ch_third_hand' || id === 'ch_wild_joker' || id === 'ch_private_card' || id === 'ch_hook') score += 12
  if (id === 'ch_clock' && run.squad.filter((j) => getChallengeJokerSpec(j.id).active).length >= 1) score += 16
  if (id === 'ch_copier' && (run.squad.some((j) => j.id === 'ch_wild_joker') || run.relics.includes('print_press'))) score += 18
  if (id === 'ch_suit_painter' && (run.relics.includes('four_flush') || run.relics.includes('red_black_flush'))) score += 18
  return score
}

function scoreRelicForStyle(id: ChallengeRelicId, style: SimPlaystyle, run: ChallengeRunState): number {
  const sp = CHALLENGE_RELICS[id]
  const w = buildTagWeights(run, style)
  let score = 50 + scoreTags(sp.tags, w) * 12
  if (sp.rarity === 'legendary') score += 18
  else if (sp.rarity === 'rare') score += 10
  if (id === 'extra_hole_charm' || id === 'four_flush' || id === 'four_straight' || id === 'wild_amulet') score += 15
  if (id === 'four_straight' && run.relics.includes('four_flush')) score += 24
  if (id === 'four_flush' && run.relics.includes('four_straight')) score += 24
  if (id === 'vip_card' && run.act <= 2) score += 14
  return score
}

function scoreItemForStyle(id: ChallengeItemId, style: SimPlaystyle, run: ChallengeRunState): number {
  const sp = CHALLENGE_ITEMS[id]
  const w = buildTagWeights(run, style)
  let score = 30 + scoreTags(sp.tags, w) * 8
  if (id === 'inject_wild') score += 22
  if (id === 'hook_call' || id === 'board_swap_item') score += 14
  if (id === 'flip_lowball' && style === 'lowball_tempo') score += 16
  if (id === 'reset_cd' && run.squad.filter((j) => getChallengeJokerSpec(j.id).active).length >= 2) score += 16
  return score
}

function worstHoleIndex(cards: readonly Card[], board: readonly Card[], mods: ReturnType<typeof computeHandMods>): number {
  if (cards.length <= 1) return 0
  // Pick the card whose removal leaves the highest remaining score (or lowest rank preflop)
  if (board.length === 0) {
    let minI = 0
    let minVal = 999
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i]
      if (isWildCard(c)) continue
      const r = RANKS.indexOf(c[0])
      const paired = cards.some((x, j) => j !== i && !isWildCard(x) && x[0] === c[0])
      const val = r + (paired ? 20 : 0)
      if (val < minVal) {
        minVal = val
        minI = i
      }
    }
    return minI
  }
  let bestLeaveScore = -1
  let worstIdx = 0
  for (let i = 0; i < cards.length; i++) {
    if (isWildCard(cards[i])) continue
    const rest = cards.filter((_, j) => j !== i)
    const sc = evaluateChallengeHand(rest, board.slice(), mods).score
    if (sc > bestLeaveScore) {
      bestLeaveScore = sc
      worstIdx = i
    }
  }
  return worstIdx
}

function maybeUseSkillsAndItems(
  ctrl: LiveStageController,
  run: ChallengeRunState,
  style: SimPlaystyle,
) {
  const t = ctrl.table
  const me = ctrl.human
  const hud = ctrl.buildHud()
  const mods = computeHandMods(run.relics, run.squad, run.cardTags, {
    exclusiveBoard: hud.exclusiveBoard,
    invertShowdown: hud.lowballActive,
  })
  const postflop = t.phase !== 'preflop' && t.board.length >= 1
  const evalNow = () => evaluateChallengeHand(me.cards, t.board, mods)
  const catNow = () => scoreCategory(evalNow().score)
  const liveEnemies = () => t.players.filter((q) => q.bot && !q.folded && q.cards.length >= 1)
  const richestEnemy = () => liveEnemies().sort((a, b) => b.chips - a.chips)[0]
  const pot = t.amount
  const big = t.currentBig

  // --- 1. Fire Active Squad Skills Smartly ---
  for (const opt of hud.activeSkills) {
    if (!opt.ready) continue
    if (t.idle || t.current !== me) return
    const cat = catNow()
    const lowball = ctrl.buildHud().lowballActive

    switch (opt.skillId) {
      case 'extra_draw_skill': {
        if (me.cards.length < 5) ctrl.useSquadSkill(opt.jokerId)
        break
      }
      case 'borrow_card_skill': {
        const opp = richestEnemy()
        if (postflop && opp) ctrl.useSquadSkill(opt.jokerId, opp.id)
        break
      }
      case 'copier_print_skill': {
        const bestNonWild = me.cards
          .filter((c) => !isWildCard(c))
          .sort((a, b) => RANKS.indexOf(b[0]) - RANKS.indexOf(a[0]))[0]
        if (bestNonWild && RANKS.indexOf(bestNonWild[0]) >= 8) {
          ctrl.useSquadSkill(opt.jokerId)
        }
        break
      }
      case 'clone_rank_skill': {
        const nonWild = me.cards.filter((c) => !isWildCard(c))
        const top = nonWild.slice().sort((a, b) => RANKS.indexOf(b[0]) - RANKS.indexOf(a[0]))[0]
        if (top && (RANKS.indexOf(top[0]) >= 7 || (postflop && t.board.some((b) => b[0] === top[0])))) {
          ctrl.useSquadSkill(opt.jokerId)
        }
        break
      }
      case 'paint_suit_skill': {
        const nonWild = me.cards.filter((c) => !isWildCard(c))
        if (nonWild.length >= 2 && nonWild.some((c) => c[1] !== nonWild[0][1])) {
          ctrl.useSquadSkill(opt.jokerId)
        }
        break
      }
      case 'rank_dial_skill': {
        if (!lowball) {
          // Dial whichever hole card improves our hand most (or raises Q/K toward A)
          let bestIdx = -1
          let bestGain = 0
          const base = evalNow().score
          for (let i = 0; i < me.cards.length; i++) {
            const c = me.cards[i]
            if (isWildCard(c)) continue
            const r = RANKS.indexOf(c[0])
            if (r >= 12) continue
            const test = me.cards.slice()
            test[i] = RANKS[r + 1] + c[1]
            const gain = evaluateChallengeHand(test, t.board, mods).score - base
            if (gain > bestGain || (bestIdx < 0 && r >= 9)) {
              bestGain = gain
              bestIdx = i
            }
          }
          if (bestIdx >= 0) ctrl.useSquadSkill(opt.jokerId, bestIdx)
        }
        break
      }
      case 'board_swap_skill': {
        if (postflop && !lowball) {
          ctrl.useSquadSkill(opt.jokerId) // uses smart threat-reducing pickBestHoleBoardSwap!
        }
        break
      }
      case 'pickpocket_skill': {
        const opp = richestEnemy()
        const worstIdx = worstHoleIndex(me.cards, t.board, mods)
        const worstCard = me.cards[worstIdx]
        if (opp && worstCard && !isWildCard(worstCard) && (cat <= 1 || RANKS.indexOf(worstCard[0]) <= 6)) {
          ctrl.useSquadSkill(opt.jokerId, opp.id)
        }
        break
      }
      case 'pyro_burn_skill': {
        if (postflop && t.board.length >= 1) {
          const pickBurn = (): number => {
            const curEv = evaluateChallengeHand(me.cards, t.board, mods)
            const curCat = scoreCategory(curEv.score)
            let bestBi = -1
            let bestScore = 0
            for (let bi = 0; bi < t.board.length; bi++) {
              const card = t.board[bi]
              const without = t.board.filter((_, i) => i !== bi)
              const nextEv = evaluateChallengeHand(me.cards, without, mods)
              const nextCat = scoreCategory(nextEv.score)
              if (lowball) {
                // In lowball, burning a board card that drops our own hand rank (breaks a pair!) is huge.
                if (nextEv.score < curEv.score) {
                  const gain = (curCat - nextCat) * 100 + 20
                  if (gain > bestScore) {
                    bestScore = gain
                    bestBi = bi
                  }
                }
                continue
              }
              if (nextCat < curCat) continue
              let danger = 0
              const s = card[1]
              const boardSameSuit = t.board.filter((c) => !isWildCard(c) && c[1] === s).length
              const mySameSuit = me.cards.filter((c) => !isWildCard(c) && c[1] === s).length
              if (boardSameSuit >= 3 && mySameSuit < 2) danger += 50
              const r = card[0]
              const boardSameRank = t.board.filter((c) => !isWildCard(c) && c[0] === r).length
              if (boardSameRank >= 2 && curCat <= 2) danger += 35
              if (curCat >= 1 && !isWildCard(card) && RANKS.indexOf(r) >= 9 && !me.cards.some((c) => !isWildCard(c) && c[0] === r)) {
                danger += 15
              }
              if (danger > bestScore) {
                bestScore = danger
                bestBi = bi
              }
            }
            return bestBi
          }
          const maxBurns = run.squad.find((j) => j.id === opt.jokerId)?.level === 2 ? 2 : 1
          for (let attempt = 0; attempt < maxBurns && t.board.length >= 1; attempt++) {
            const bi = pickBurn()
            if (bi < 0) break
            const err = ctrl.useSquadSkill(opt.jokerId, bi)
            if (err) break
          }
        }
        break
      }
      case 'sleeve_stash_skill': {
        if (!run.stashedCard) {
          let bestIdx = -1
          let bestRank = 9
          for (let i = 0; i < me.cards.length; i++) {
            const c = me.cards[i]
            const r = isWildCard(c) ? 14 : RANKS.indexOf(c[0])
            if (r >= bestRank) {
              bestRank = r
              bestIdx = i
            }
          }
          if (bestIdx >= 0) ctrl.useSquadSkill(opt.jokerId, bestIdx)
        }
        break
      }
      case 'lowball_flip_skill': {
        if (postflop && cat === 0 && !lowball) {
          const opp = richestEnemy()
          if (opp && (pot >= big * 3 || t.phase === 'river' || style === 'lowball_tempo')) {
            ctrl.useSquadSkill(opt.jokerId)
          }
        }
        break
      }
      case 'moon_scry': {
        if (t.phase === 'flop' || t.phase === 'turn') {
          ctrl.useSquadSkill(opt.jokerId)
          const pending = ctrl.buildHud().pendingSkill
          if (pending && pending.skillId === 'moon_scry') {
            let bestPick = 0
            let bestScore = lowball ? Number.POSITIVE_INFINITY : -1
            pending.cards.forEach((c, idx) => {
              const sc = evaluateChallengeHand(me.cards, [...t.board, c], mods).score
              if (lowball ? sc < bestScore : sc > bestScore) {
                bestScore = sc
                bestPick = idx
              }
            })
            ctrl.resolvePendingSkill(String(bestPick))
          }
        }
        break
      }
      case 'xray_peek': {
        const opp = richestEnemy()
        if (postflop && opp) ctrl.useSquadSkill(opt.jokerId, opp.id)
        break
      }
      case 'intimidate_show': {
        const hidden = liveEnemies().filter((q) => q.shown.length < q.cards.length)
        if (postflop && hidden.length) ctrl.useSquadSkill(opt.jokerId, hidden[0].id)
        break
      }
      case 'lulu_dare_skill': {
        if (postflop && (cat >= 2 || (style === 'lowball_tempo' && t.bet === 0))) {
          ctrl.useSquadSkill(opt.jokerId)
        }
        break
      }
      case 'hook_enemy_skill': {
        const opp = liveEnemies().filter((q) => q.chips > 0).sort((a, b) => b.chips - a.chips)[0]
        const monster = (!lowball && cat >= 3) || (lowball && cat === 0 && postflop)
        if (opp && monster) {
          ctrl.useSquadSkill(opt.jokerId, opp.id)
        }
        break
      }
      case 'disarm_enemy_skill': {
        const opp = liveEnemies().filter((q) => q.cards.length >= 2).sort((a, b) => b.chips - a.chips)[0]
        if (postflop && opp && pot >= big * 2) ctrl.useSquadSkill(opt.jokerId, opp.id)
        break
      }
      case 'skip_street_skill': {
        if (postflop && pot >= big * 3 && t.choices().call === 0) {
          const check = t.cheatRadarCheck(me, mods)
          if (check.ahead && ((!lowball && cat >= 2) || (lowball && cat === 0))) {
            ctrl.useSquadSkill(opt.jokerId)
            return // Hand immediately settled!
          }
        }
        break
      }
      case 'poison_enemy_skill': {
        if (cat <= 1 && !lowball) ctrl.useSquadSkill(opt.jokerId)
        break
      }
      case 'scissor_shred': {
        if (run.deck.length > MIN_DECK_SIZE) {
          const wIdx = worstHoleIndex(me.cards, t.board, mods)
          const wc = me.cards[wIdx]
          if (wc && !isWildCard(wc) && RANKS.indexOf(wc[0]) <= 6) {
            ctrl.useSquadSkill(opt.jokerId, wIdx)
          }
        }
        break
      }
      case 'sleight_swap': {
        if (!lowball && cat === 0) {
          const wIdx = worstHoleIndex(me.cards, t.board, mods)
          ctrl.useSquadSkill(opt.jokerId, wIdx)
        }
        break
      }
      case 'enchant_hole_skill': {
        let pickIdx = -1
        for (let i = 0; i < me.cards.length; i++) {
          const c = me.cards[i]
          if (!isWildCard(c) && RANKS.indexOf(c[0]) >= 7 && !(run.cardTags[c]?.length >= 2)) {
            pickIdx = i
            break
          }
        }
        if (pickIdx >= 0) ctrl.useSquadSkill(opt.jokerId, pickIdx)
        break
      }
    }
  }

  if (t.idle || t.current !== me) return

  // --- 2. Fire Tactical Consumable Items in High-Leverage Spots ---
  const highLeverage =
    ctrl.stage.kind === 'boss' ||
    t.hand >= ctrl.maxHands - 3 ||
    pot >= big * 4 ||
    me.chips < ctrl.stage.targetChips * 0.65

  for (let slot = run.items.length - 1; slot >= 0; slot--) {
    if (t.idle || t.current !== me) return
    const itemId = run.items[slot]
    const cat = catNow()
    const lowball = ctrl.buildHud().lowballActive
    const opp = richestEnemy()

    if (itemId === 'inject_wild' && postflop && !lowball && (highLeverage || cat >= 2)) {
      ctrl.useItem(slot)
    } else if (itemId === 'hook_call' && postflop && opp && opp.chips > 0 && ((!lowball && cat >= 3) || (lowball && cat === 0))) {
      ctrl.useItem(slot, opp.id)
    } else if (itemId === 'flip_lowball' && postflop && cat === 0 && !lowball && (pot >= big * 4 || t.phase === 'river')) {
      ctrl.useItem(slot)
    } else if (itemId === 'board_swap_item' && postflop && !lowball && highLeverage) {
      const baseCat = cat
      let bestSpec: string | undefined
      let bestCat = baseCat
      for (let hi = 0; hi < me.cards.length; hi++) {
        for (let bi = 0; bi < t.board.length; bi++) {
          const th = me.cards.slice()
          const tb = t.board.slice()
          ;[th[hi], tb[bi]] = [tb[bi], th[hi]]
          const c2 = scoreCategory(evaluateChallengeHand(th, tb, mods).score)
          if (c2 > bestCat) {
            bestCat = c2
            bestSpec = `${hi}:${bi}`
          }
        }
      }
      if (bestSpec && bestCat >= baseCat + 1) ctrl.useItem(slot, bestSpec)
    } else if (itemId === 'paint_suit' && !lowball && me.cards.filter((c) => !isWildCard(c)).length >= 2) {
      const nw = me.cards.filter((c) => !isWildCard(c))
      if (nw.some((c) => c[1] !== nw[0][1]) && (run.relics.includes('four_flush') || run.relics.includes('red_black_flush') || highLeverage)) {
        ctrl.useItem(slot)
      }
    } else if (itemId === 'mirror_hole' && !lowball) {
      const nw = me.cards.filter((c) => !isWildCard(c))
      const top = nw.slice().sort((a, b) => RANKS.indexOf(b[0]) - RANKS.indexOf(a[0]))[0]
      if (top && RANKS.indexOf(top[0]) >= 9 && nw.some((c) => c !== top)) {
        ctrl.useItem(slot)
      }
    } else if (itemId === 'burn_board' && postflop && t.board.length >= 1 && highLeverage) {
      const curEv = evaluateChallengeHand(me.cards, t.board, mods)
      let bestBi = -1
      for (let bi = 0; bi < t.board.length; bi++) {
        const card = t.board[bi]
        const without = t.board.filter((_, i) => i !== bi)
        const nextEv = evaluateChallengeHand(me.cards, without, mods)
        const nextCat = scoreCategory(nextEv.score)
        if (lowball) {
          if (nextEv.score < curEv.score) {
            bestBi = bi
            break
          }
          continue
        }
        if (nextCat < cat) continue
        const boardSameSuit = t.board.filter((c) => !isWildCard(c) && c[1] === card[1]).length
        const mySameSuit = me.cards.filter((c) => !isWildCard(c) && c[1] === card[1]).length
        const boardSameRank = t.board.filter((c) => !isWildCard(c) && c[0] === card[0]).length
        if ((boardSameSuit >= 3 && mySameSuit < 2) || (boardSameRank >= 2 && cat <= 2)) {
          bestBi = bi
          break
        }
      }
      if (bestBi >= 0) ctrl.useItem(slot, bestBi)
    } else if (itemId === 'swap_hole' && !lowball && cat === 0 && highLeverage) {
      ctrl.useItem(slot, worstHoleIndex(me.cards, t.board, mods))
    } else if (itemId === 'mulligan_hand' && !postflop && !lowball && cat === 0) {
      const maxR = Math.max(...me.cards.map((c) => (isWildCard(c) ? 14 : RANKS.indexOf(c[0]))))
      if (maxR <= 7) ctrl.useItem(slot)
    } else if (itemId === 'peek_enemy' && postflop && opp && highLeverage) {
      ctrl.useItem(slot, opp.id)
    } else if (itemId === 'freeze_street' && postflop && cat === 1 && t.bet > 0) {
      ctrl.useItem(slot)
    } else if (itemId === 'reset_cd' && (run.squad.some((j) => j.wait > 0) || t.hand >= ctrl.maxHands - 1)) {
      ctrl.useItem(slot)
    }
  }
}

function chooseSimHumanMove(
  ctrl: LiveStageController,
  run: ChallengeRunState,
  style: SimPlaystyle,
): Move {
  const t = ctrl.table
  const me = ctrl.human
  const view = t.view(me.seat)
  const c = view.choices
  if (!c) return { type: 'fold' }
  const hud = ctrl.buildHud()
  const mods = computeHandMods(run.relics, run.squad, run.cardTags, {
    exclusiveBoard: hud.exclusiveBoard,
    invertShowdown: hud.lowballActive,
  })
  const ev = evaluateChallengeHand(me.cards, view.board, mods)
  const cat = scoreCategory(ev.score)
  const preflop = view.phase === 'preflop'
  const big = Math.max(1, t.currentBig)
  const pot = Math.max(big, view.amount)
  const callFrac = c.call / (pot + c.call)
  const noCall = Boolean(view.noCall && c.call > 0)
  const mustBet = Boolean(view.mustBet && c.call === 0)
  const lowball = hud.lowballActive
  const hookedEnemyActive = hud.hookedSeat !== undefined

  const clamp = (to: number) => Math.max(c.minTo, Math.min(c.maxTo, Math.round(to)))

  const sanitize = (proposed: Move): Move => {
    if (proposed.type === 'call') {
      if (c.call === 0) return mustBet && c.canRaise ? { type: 'raise', to: c.minTo } : { type: 'check' }
      if (noCall) return c.canRaise ? { type: 'raise', to: c.minTo } : { type: 'fold' }
      return { type: 'call' }
    }
    if (proposed.type === 'check') {
      if (c.call > 0) return noCall ? { type: 'fold' } : { type: 'call' }
      if (mustBet) return c.canRaise ? { type: 'raise', to: c.minTo } : { type: 'fold' }
      return { type: 'check' }
    }
    if (proposed.type === 'raise') {
      if (!c.canRaise || c.minTo > c.maxTo) return c.call > 0 ? (noCall ? { type: 'fold' } : { type: 'call' }) : { type: 'check' }
      return { type: 'raise', to: clamp(proposed.to) }
    }
    return proposed
  }

  // If Lowball is active, High Card (`cat === 0`) is a monster!
  if (lowball) {
    if (cat === 0) {
      if (c.canRaise) return sanitize({ type: 'raise', to: hookedEnemyActive ? c.maxTo : clamp(view.bet + Math.round(pot * 0.9)) })
      return sanitize(c.call > 0 ? { type: 'call' } : { type: 'check' })
    }
    if (cat === 1 && callFrac <= 0.35) return sanitize(c.call > 0 ? { type: 'call' } : { type: 'check' })
    return sanitize(c.call > 0 ? { type: 'fold' } : { type: 'check' })
  }

  // Super Hands (Five of a Kind .. Flush Five) or Hooked Enemy with Trips+: EXTRACT MAX VALUE!
  if (cat >= 10 || (hookedEnemyActive && cat >= 3)) {
    if (c.canRaise) {
      // With Hook Call active, opponent CANNOT fold — shove for maximum extraction!
      return sanitize({ type: 'raise', to: hookedEnemyActive ? c.maxTo : clamp(view.bet + Math.round(pot * 1.1)) })
    }
    return sanitize(c.call > 0 ? { type: 'call' } : { type: 'check' })
  }

  // If Radar/X-Ray explicitly told the player they are AHEAD or BEHIND postflop, use that real info!
  const radarAhead = hud.radarSummary?.includes('领先') || hud.radarSummary?.includes('反超')
  const radarBehind = hud.radarSummary?.includes('落后')
  if (!preflop && radarBehind && c.call > 0 && callFrac >= 0.25 && cat <= 2) {
    return sanitize({ type: 'fold' })
  }
  if (!preflop && radarAhead && c.canRaise && cat >= 1 && nextRand(run) < 0.72) {
    return sanitize({ type: 'raise', to: clamp(view.bet + Math.round(pot * 0.75)) })
  }

  // Strong Made Hand (Straight/Flush/Full House/Quads/SF) or Trips+
  if (!preflop && cat >= 4) {
    if (c.canRaise && nextRand(run) < 0.85) {
      const sz = cat >= 6 ? Math.round(pot * 1.15) : Math.round(pot * 0.8)
      return sanitize({ type: 'raise', to: clamp(view.bet + sz) })
    }
    return sanitize(c.call > 0 ? { type: 'call' } : { type: 'check' })
  }
  if (!preflop && cat >= 2) {
    if (c.call === 0 && c.canRaise && nextRand(run) < (cat >= 3 ? 0.82 : 0.65)) {
      return sanitize({ type: 'raise', to: clamp(Math.round(pot * (cat >= 3 ? 0.78 : 0.58))) })
    }
    if (c.call > 0) {
      if (cat >= 3 && c.canRaise && nextRand(run) < 0.58) {
        return sanitize({ type: 'raise', to: clamp(view.bet + Math.round(pot * 0.8)) })
      }
      return sanitize(callFrac <= 0.65 || cat >= 3 ? { type: 'call' } : { type: 'fold' })
    }
    return sanitize({ type: 'check' })
  }

  // Standard 2-card unique hand can delegate to GTO solver; multi-card / wild hands use clean strength logic!
  const canUseGto =
    me.cards.length === 2 &&
    ((preflop && view.board.length === 0) || (!preflop && view.board.length >= 3 && view.board.length <= 5)) &&
    !me.cards.some(isWildCard) &&
    !view.board.some(isWildCard) &&
    new Set([...me.cards, ...view.board]).size === me.cards.length + view.board.length

  if (canUseGto) {
    const profileIdx =
      style === 'expand_value' ? 0 : style === 'super_forge' ? 1 : style === 'trick_control' ? 4 : 3
    const baseProfile = BOT_PROFILES[profileIdx % BOT_PROFILES.length]
    const rolls = new Uint32Array([
      Math.floor(nextRand(run) * 0xffffffff) >>> 0,
      Math.floor(nextRand(run) * 0xffffffff) >>> 0,
      Math.floor(nextRand(run) * 0xffffffff) >>> 0,
      Math.floor(nextRand(run) * 0xffffffff) >>> 0,
    ])
    let move = chooseMove(t.botPosition(), baseProfile, rolls)
    // With Fold Insurance (`偷鸡保险`), bluff slightly wider!
    if (run.squad.some((j) => j.id === 'ch_rewind') && !preflop && c.call === 0 && c.canRaise && cat === 0 && nextRand(run) < 0.35) {
      move = { type: 'raise', to: clamp(Math.round(pot * 0.68)) }
    }
    return sanitize(move)
  }

  // Multi-hole / Wild / 6-board clean poker heuristic
  if (preflop) {
    const hasWild = me.cards.some(isWildCard)
    const hasPair = cat >= 1
    const maxRank = Math.max(...me.cards.map((card) => (isWildCard(card) ? 13 : RANKS.indexOf(card[0]))))
    const suitedCount = Math.max(...[...SUITS].map((s) => me.cards.filter((card) => card[1] === s).length))
    const strongPre = hasWild || hasPair || maxRank >= 10 || suitedCount >= 3 || me.cards.length >= 3
    if (c.call === 0) {
      if (c.canRaise && (strongPre || nextRand(run) < 0.38)) {
        return sanitize({ type: 'raise', to: clamp(big * (hasWild || cat >= 2 ? 3.5 : 2.5)) })
      }
      return sanitize({ type: 'check' })
    }
    if (c.canRaise && (hasWild || cat >= 2 || (hasPair && maxRank >= 9)) && nextRand(run) < 0.55) {
      return sanitize({ type: 'raise', to: clamp(view.bet + big * 3) })
    }
    if (strongPre || callFrac <= 0.32) return sanitize({ type: 'call' })
    return sanitize({ type: 'fold' })
  }

  // Postflop pair (cat === 1) or High Card (cat === 0)
  if (cat === 1) {
    if (c.call === 0 && c.canRaise && nextRand(run) < 0.45) {
      return sanitize({ type: 'raise', to: clamp(Math.round(pot * 0.52)) })
    }
    if (c.call > 0) return sanitize(callFrac <= 0.42 ? { type: 'call' } : { type: 'fold' })
    return sanitize({ type: 'check' })
  }

  // High Card postflop: occasional bluff, check free, fold to pressure
  if (c.call === 0) {
    const bluffChance = run.squad.some((j) => j.id === 'ch_rewind') ? 0.32 : 0.16
    if (c.canRaise && nextRand(run) < bluffChance) {
      return sanitize({ type: 'raise', to: clamp(Math.round(pot * 0.65)) })
    }
    return sanitize({ type: 'check' })
  }
  if (callFrac <= 0.18 && t.phase !== 'river') return sanitize({ type: 'call' })
  return sanitize({ type: 'fold' })
}

function handleRewardDecision(run: ChallengeRunState, style: SimPlaystyle) {
  const opts = run.rewardOptions ?? []
  if (!opts.length) return
  let bestIdx = 0
  let bestScore = -1
  for (let i = 0; i < opts.length; i++) {
    const o = opts[i]
    let sc = 20
    if (o.kind === 'relic' && o.id && run.relics.length < MAX_RELICS) {
      sc = scoreRelicForStyle(o.id as ChallengeRelicId, style, run) + 18
    } else if (o.kind === 'joker' && o.id && run.squad.length < MAX_SQUAD_JOKERS) {
      sc = scoreJokerForStyle(o.id as ChallengeJokerId, style, run) + 16
    } else if (o.kind === 'upgrade') {
      sc = 92
    } else if (o.kind === 'ban_rank') {
      sc = 84
    } else if (o.kind === 'print_tag') {
      sc = 82
    } else if (o.kind === 'item' && o.id && run.items.length < MAX_ITEM_SLOTS) {
      sc = scoreItemForStyle(o.id as ChallengeItemId, style, run)
    } else if (o.kind === 'gold') {
      sc = 45 + (o.gold ?? 0) * 0.35
    }
    if (sc > bestScore) {
      bestScore = sc
      bestIdx = i
    }
  }
  applyRewardChoice(run, bestIdx)
}

function handleMysteryEventDecision(run: ChallengeRunState, style: SimPlaystyle) {
  const eid = run.activeEventId
  if (!eid) return
  const choices = MYSTERY_EVENTS[eid].choices(run).filter((c) => !c.disabledReason)
  if (!choices.length) return
  const priority: Record<string, number> = {
    blood_wild: run.lives >= 3 ? 95 : 40,
    ban_two_lows: 92,
    print_aces: style === 'super_forge' ? 98 : 80,
    free_upgrade: 94,
    mystery_relic: 86,
    enchant_highs: 82,
    double_stakes: run.act <= 2 ? 78 : 55,
    heal_life: run.lives < run.maxLives ? 96 : 60,
    free_joker: run.squad.length < MAX_SQUAD_JOKERS ? 88 : 55,
    purge_lows: 74,
    free_gadgets: 70,
    walk_away: 45,
  }
  choices.sort((a, b) => (priority[b.id] ?? 50) - (priority[a.id] ?? 50))
  resolveMysteryEvent(run, choices[0].id)
}

function handleShopDecision(run: ChallengeRunState, style: SimPlaystyle) {
  const shop = run.shop
  if (!shop) return

  // 1. Heal if critically low on lives
  if (run.lives === 1 && run.lives < run.maxLives && !shop.healBought && run.gold >= shop.healPrice) {
    shopBuyLife(run)
  }

  // 2. Buy high-synergy Relics (or sell weak relic to swap in a legendary!)
  const relicCands = shop.relics
    .map((o, idx) => ({ o, idx, sc: scoreRelicForStyle(o.id, style, run) }))
    .filter((x) => !x.o.sold)
    .sort((a, b) => b.sc - a.sc)
  for (const cand of relicCands) {
    if (run.gold < cand.o.price) continue
    if (run.relics.length < MAX_RELICS && cand.sc >= 62) {
      shopBuyRelic(run, cand.idx)
    } else if (run.relics.length >= MAX_RELICS && cand.sc >= 90) {
      let worstIdx = 0
      let worstSc = 999
      for (let i = 0; i < run.relics.length; i++) {
        const sc = scoreRelicForStyle(run.relics[i], style, run)
        if (sc < worstSc) {
          worstSc = sc
          worstIdx = i
        }
      }
      if (cand.sc > worstSc + 18) {
        shopSellRelic(run, worstIdx)
        shopBuyRelic(run, cand.idx)
      }
    }
  }

  // 3. Buy high-synergy Jokers up to 4 slots
  const jokerCands = shop.jokers
    .map((o, idx) => ({ o, idx, sc: scoreJokerForStyle(o.id, style, run) }))
    .filter((x) => !x.o.sold)
    .sort((a, b) => b.sc - a.sc)
  for (const cand of jokerCands) {
    if (run.squad.length >= MAX_SQUAD_JOKERS) break
    if (run.gold >= cand.o.price && cand.sc >= 56) {
      shopBuyJoker(run, cand.idx)
    }
  }

  // 4. Upgrade best Lv.1 Joker (huge spike: 4 hole cards, 7 board cards, +2 wilds, cooldown 0!)
  const upCost = shopUpgradeCost(run)
  if (run.gold >= upCost) {
    const upIdx = run.squad
      .map((j, idx) => ({ j, idx, sc: scoreJokerForStyle(j.id, style, run) }))
      .filter((x) => x.j.level < 2)
      .sort((a, b) => b.sc - a.sc)[0]?.idx
    if (upIdx !== undefined) shopUpgradeJoker(run, upIdx)
  }

  // 5. Merchant Workshop Services: Ban Ranks (`禁抽`), Ban Suit, Add Wild (`鬼牌`), Print High Card (`印牌`), Tag (`贴标`), Trim!
  if (run.shop && !run.shop.wildBought && run.gold >= run.shop.wildPrice && run.deck.length < MAX_DECK_SIZE) {
    if (style === 'super_forge' || run.gold >= run.shop.wildPrice + 40) {
      shopAddWild(run)
    }
  }
  // Ban low ranks 2, 3, 4 for ourselves!
  for (const rank of ['2', '3', '4', '5']) {
    if (!run.shop || run.bannedRanks.length >= MAX_BANNED_RANKS) break
    if (run.bannedRanks.includes(rank)) continue
    if (run.gold >= run.shop.banRankPrice + 25) {
      shopBanRank(run, rank)
    }
  }
  // Ban an off-suit if leaning into flush/spade/heart!
  if (
    run.shop &&
    run.bannedSuits.length < MAX_BANNED_SUITS &&
    run.gold >= run.shop.banSuitPrice + 30 &&
    (style === 'super_forge' ||
      run.relics.includes('four_flush') ||
      run.squad.some((j) => j.id === 'ch_spade' || j.id === 'ch_heart' || j.id === 'ch_suit_painter'))
  ) {
    const targetBanSuit = run.squad.some((j) => j.id === 'ch_heart') ? 'c' : 'd'
    if (!run.bannedSuits.includes(targetBanSuit)) shopBanSuit(run, targetBanSuit)
  }
  // Print Ace (`A♠`) for Five of a Kind / Flush Five!
  if (
    run.shop &&
    run.shop.printUsed < 2 &&
    run.gold >= run.shop.printPrice + 25 &&
    run.deck.length < MAX_DECK_SIZE &&
    (style === 'super_forge' || run.squad.some((j) => j.id === 'ch_copier' || j.id === 'ch_wild_joker'))
  ) {
    const high = run.deck.filter((c) => !isWildCard(c)).sort((a, b) => RANKS.indexOf(b[0]) - RANKS.indexOf(a[0]))[0]
    if (high) shopPrintCard(run, high)
  }
  // Tag high card with dual_suit or float_rank
  if (run.shop && run.shop.tagUsed === 0 && run.gold >= run.shop.tagPrice + 30) {
    const high = run.deck
      .filter((c) => !isWildCard(c) && !(run.cardTags[c]?.includes('dual_suit')))
      .sort((a, b) => RANKS.indexOf(b[0]) - RANKS.indexOf(a[0]))[0]
    if (high) shopTagCard(run, high, 'dual_suit')
  }

  // 6. Buy strong tactical items
  if (run.shop) {
    const itemCands = run.shop.items
      .map((o, idx) => ({ o, idx, sc: scoreItemForStyle(o.id, style, run) }))
      .filter((x) => !x.o.sold)
      .sort((a, b) => b.sc - a.sc)
    for (const cand of itemCands) {
      if (run.items.length >= MAX_ITEM_SLOTS) break
      if (run.gold >= cand.o.price && cand.sc >= 36) shopBuyItem(run, cand.idx)
    }
  }

  // 7. Free reroll (VIP Card / Sun Merchant Lv.2) -> check for upgrades!
  if (run.shop && run.shop.rerollCost === 0) {
    shopReroll(run)
    for (let i = 0; i < (run.shop?.relics.length ?? 0); i++) {
      if (run.relics.length < MAX_RELICS && run.shop && !run.shop.relics[i].sold && run.gold >= run.shop.relics[i].price) {
        if (scoreRelicForStyle(run.shop.relics[i].id, style, run) >= 72) shopBuyRelic(run, i)
      }
    }
    for (let i = 0; i < (run.shop?.jokers.length ?? 0); i++) {
      if (run.squad.length < MAX_SQUAD_JOKERS && run.shop && !run.shop.jokers[i].sold && run.gold >= run.shop.jokers[i].price) {
        if (scoreJokerForStyle(run.shop.jokers[i].id, style, run) >= 65) shopBuyJoker(run, i)
      }
    }
  }

  // 8. Trim lowest card if spare gold
  if (run.shop && run.gold >= run.shop.trimPrice + 25 && run.deck.length > MIN_DECK_SIZE) {
    const low = run.deck.filter((c) => !isWildCard(c)).sort((a, b) => RANKS.indexOf(a[0]) - RANKS.indexOf(b[0]))[0]
    if (low && RANKS.indexOf(low[0]) <= 4) shopTrimCard(run, low)
  }
}

function playOneStageAttempt(
  run: ChallengeRunState,
  style: SimPlaystyle,
): {
  outcome: 'cleared' | 'life_lost' | 'run_lost' | 'run_won'
  handsUsed: number
  maxHands: number
  finalChips: number
  targetChips: number
  clearedByKo: boolean
  outOfHands: boolean
  busted: boolean
  bossTriggers: number
} {
  const ctrl = createLiveStageTable(run, { name: '模拟玩家', joker: 'lulu' })
  const t = ctrl.table
  let safetySteps = 0

  while (true) {
    if (t.phase === 'waiting' || t.phase === 'result') {
      const done = ctrl.finalizeStageIfDone()
      if (done) {
        const botsLeft = t.players.filter((p) => p.bot && p.chips > 0).length
        return {
          outcome: done,
          handsUsed: t.hand,
          maxHands: ctrl.maxHands,
          finalChips: ctrl.human.chips,
          targetChips: ctrl.stage.targetChips,
          clearedByKo: botsLeft === 0 && ctrl.human.chips > 0,
          outOfHands: t.hand >= ctrl.maxHands && ctrl.human.chips > 0 && ctrl.human.chips < ctrl.stage.targetChips,
          busted: ctrl.human.chips <= 0,
          bossTriggers: ctrl.bossTriggersThisStage,
        }
      }
      t.start()
    }

    if (++safetySteps > 4000) {
      throw new Error(`Stage loop exceeded 4000 steps at ${ctrl.stage.id} hand ${t.hand}`)
    }

    const actor = t.current
    if (!actor) continue
    if (actor.bot) {
      ctrl.playCurrentBot()
    } else {
      maybeUseSkillsAndItems(ctrl, run, style)
      if (!t.idle && t.current === ctrl.human) {
        const move = chooseSimHumanMove(ctrl, run, style)
        t.move(ctrl.human.seat, move)
      }
    }
  }
}

export function simulateChallengeRun(options: SimRunOptions = {}): SimRunResult {
  const ascension = options.ascension ?? 1
  const seed = (options.seed ?? 260101) >>> 0
  const styleRng = { rngState: (seed ^ 0x9e3779b9) >>> 0 }
  const playstyle: SimPlaystyle =
    options.playstyle && options.playstyle !== 'mixed'
      ? options.playstyle
      : SIM_PLAYSTYLES[Math.floor(nextRand(styleRng) * SIM_PLAYSTYLES.length)]

  const blessRng = { rngState: (seed ^ 0x5bf03635) >>> 0 }
  const blessing: StartingBlessing['id'] =
    options.blessing ?? STARTING_BLESSINGS[Math.floor(nextRand(blessRng) * STARTING_BLESSINGS.length)].id

  let starterJoker = options.startingJoker
  if (!starterJoker) {
    const offers = starterOffer(seed)
    const tmpRun = createChallengeRun(offers[0], blessing, ascension, seed)
    offers.sort((a, b) => scoreJokerForStyle(b, playstyle, tmpRun) - scoreJokerForStyle(a, playstyle, tmpRun))
    starterJoker = offers[0]
  }

  const run = createChallengeRun(starterJoker, blessing, ascension, seed)
  if (options.startGold !== undefined) run.gold = options.startGold
  if (options.extraJokers) {
    for (const jid of options.extraJokers) {
      if (run.squad.length < MAX_SQUAD_JOKERS && !run.squad.some((j) => j.id === jid)) {
        run.squad.push({ id: jid, level: 1, wait: 0 })
        const wi = getChallengeJokerSpec(jid).params?.wildInject?.[0] ?? 0
        for (let k = 0; k < wi && run.deck.length < MAX_DECK_SIZE; k++) run.deck.push(WILD_CARD)
      }
    }
  }
  if (options.extraRelics) {
    for (const rid of options.extraRelics) grantRelicToRun(run, rid)
  }
  if (options.extraItems) {
    for (const iid of options.extraItems) {
      if (run.items.length < MAX_ITEM_SLOTS) run.items.push(iid)
    }
  }
  if (options.startBannedRanks) {
    for (const r of options.startBannedRanks) {
      if (!run.bannedRanks.includes(r) && run.bannedRanks.length < MAX_BANNED_RANKS) run.bannedRanks.push(r)
    }
  }
  if (options.startBannedSuits) {
    for (const s of options.startBannedSuits) {
      if (!run.bannedSuits.includes(s) && run.bannedSuits.length < MAX_BANNED_SUITS) run.bannedSuits.push(s)
    }
  }
  if (options.startPrintCards) {
    for (const c of options.startPrintCards) {
      if (run.deck.length < MAX_DECK_SIZE) run.deck.push(c)
    }
  }
  if (options.startWilds) {
    for (let k = 0; k < options.startWilds && run.deck.length < MAX_DECK_SIZE; k++) run.deck.push(WILD_CARD)
  }

  const stageRecords: StageSimRecord[] = []
  let failedStage: string | undefined
  let error: string | undefined

  try {
    if (options.stageOnly) {
      const [aStr, sStr] = options.stageOnly.split('-')
      run.act = Math.max(1, Math.min(3, Number(aStr) || 1)) as 1 | 2 | 3
      run.stage = Math.max(1, Math.min(3, Number(sStr) || 1)) as 1 | 2 | 3
      run.selectedStage = run.actStages[currentStageKey(run)]
    }

    let loopGuard = 0
    while (run.phase !== 'victory' && run.phase !== 'defeat') {
      if (++loopGuard > 60) throw new Error('Run loop guard exceeded')

      if (run.phase === 'map') {
        if (run.stage === 2 && !options.stageOnly) {
          const pref = options.routePreference ?? 'auto'
          const pickEvent =
            pref === 'event'
              ? true
              : pref === 'elite'
                ? false
                : run.lives <= 1 || nextRand(run) < 0.42
          chooseRouteOption(run, pickEvent ? 1 : 0)
        } else {
          run.phase = 'table'
        }
      }

      if (run.phase === 'event') {
        handleMysteryEventDecision(run, playstyle)
      }

      if (run.phase === 'table') {
        const stageKey = currentStageKey(run)
        const stageSpec = run.selectedStage ?? run.actStages[stageKey]
        let attempts = 0
        let livesLost = 0
        let cleared = false
        let clearedByKo = false
        let lastHands = 0
        let lastMaxHands = 0
        let lastChips = 0
        let lastTarget = 0
        let lastOutOfHands = false
        let lastBusted = false
        let totalBossTriggers = 0

        while (true) {
          attempts++
          const res = playOneStageAttempt(run, playstyle)
          lastHands = res.handsUsed
          lastMaxHands = res.maxHands
          lastChips = res.finalChips
          lastTarget = res.targetChips
          totalBossTriggers += res.bossTriggers
          if (res.outcome === 'cleared' || res.outcome === 'run_won') {
            cleared = true
            clearedByKo = res.clearedByKo
            break
          }
          livesLost++
          lastOutOfHands = res.outOfHands
          lastBusted = res.busted
          if (res.outcome === 'run_lost' || options.stageOnly) {
            failedStage = stageKey
            if (options.stageOnly) run.phase = 'defeat'
            break
          }
        }

        stageRecords.push({
          stageKey,
          stageName: stageSpec.name,
          kind: stageSpec.kind,
          bossPowerId: stageSpec.bossPowerId,
          mutators: stageSpec.mutators.slice(),
          attempts,
          cleared,
          clearedByKo,
          handsUsed: lastHands,
          maxHands: lastMaxHands,
          finalChips: lastChips,
          targetChips: lastTarget,
          livesLost,
          outOfHands: lastOutOfHands,
          busted: lastBusted,
          bossTriggers: totalBossTriggers,
        })

        if (options.stageOnly) {
          if (cleared) run.phase = 'victory'
          break
        }
      }

      if (run.phase === 'reward') {
        handleRewardDecision(run, playstyle)
      }
      if (run.phase === 'shop') {
        handleShopDecision(run, playstyle)
        advanceToNextStage(run)
      }
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e)
  }

  const wildCount = run.deck.filter(isWildCard).length
  const bannedCount = run.bannedRanks.length + run.bannedSuits.length
  const taggedCount = Object.keys(run.cardTags).length
  const combos = detectActiveCombos({
    squad: run.squad,
    relics: run.relics,
    items: run.items,
    deckSize: run.deck.length,
    wildCount,
    bannedCount,
    taggedCount,
  }).map((c) => c.id)

  return {
    seed,
    ascension,
    playstyle,
    starterJoker,
    blessing,
    won: run.phase === 'victory',
    failedStage,
    stagesCleared: run.stats.stagesCleared,
    livesLeft: run.lives,
    finalGold: run.gold,
    finalDeckSize: run.deck.length,
    finalWildCount: wildCount,
    finalBannedCount: bannedCount,
    finalTaggedCount: taggedCount,
    finalSquad: run.squad.map((j) => j.id),
    finalRelics: run.relics.slice(),
    activeCombos: combos,
    totalHands: run.stats.handsPlayed,
    handsWon: run.stats.handsWon,
    opponentsKo: run.stats.opponentsKo,
    skillsUsed: run.stats.skillsUsed,
    itemsUsed: run.stats.itemsUsed,
    bossTriggers: run.stats.bossTriggers,
    superHandsCount: run.stats.superHandsCount,
    lowballWins: run.stats.lowballWins,
    hookWins: run.stats.hookWins,
    bannedSkips: run.stats.bannedSkips,
    bestHandRank: run.stats.bestHandRank,
    bestHandName: run.stats.bestHandName,
    biggestPot: run.stats.biggestPot,
    stageRecords,
    error,
  }
}

export function aggregateSimResults(ascension: number, results: readonly SimRunResult[]): BatchSimSummary {
  const runs = results.length
  const wins = results.filter((r) => r.won).length
  const winRate = runs ? wins / runs : 0
  const crashes = results.filter((r) => Boolean(r.error)).length

  const avg = (fn: (r: SimRunResult) => number) =>
    runs ? results.reduce((s, r) => s + fn(r), 0) / runs : 0

  const byPlaystyle = {} as BatchSimSummary['byPlaystyle']
  for (const ps of SIM_PLAYSTYLES) {
    const sub = results.filter((r) => r.playstyle === ps)
    byPlaystyle[ps] = {
      runs: sub.length,
      winRate: sub.length ? sub.filter((r) => r.won).length / sub.length : 0,
      avgStages: sub.length ? sub.reduce((s, r) => s + r.stagesCleared, 0) / sub.length : 0,
    }
  }

  const stageMap = new Map<string, { name: string; recs: StageSimRecord[] }>()
  const bossMap = new Map<BossPowerId, { recs: StageSimRecord[] }>()
  const mutatorMap = new Map<ChallengeMutatorId, { enc: number; clr: number }>()

  for (const r of results) {
    for (const rec of r.stageRecords) {
      const st = stageMap.get(rec.stageKey) ?? { name: rec.stageName, recs: [] }
      st.recs.push(rec)
      stageMap.set(rec.stageKey, st)
      if (rec.bossPowerId) {
        const bs = bossMap.get(rec.bossPowerId) ?? { recs: [] }
        bs.recs.push(rec)
        bossMap.set(rec.bossPowerId, bs)
      }
      for (const m of rec.mutators) {
        const mm = mutatorMap.get(m) ?? { enc: 0, clr: 0 }
        mm.enc++
        if (rec.cleared) mm.clr++
        mutatorMap.set(m, mm)
      }
    }
  }

  const byStage: StageAggregateStat[] = [...stageMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([stageKey, { name, recs }]) => {
      const reached = recs.length
      const cleared = recs.filter((x) => x.cleared).length
      return {
        stageKey,
        stageName: name,
        reached,
        cleared,
        clearRate: reached ? cleared / reached : 0,
        koRate: reached ? recs.filter((x) => x.clearedByKo).length / reached : 0,
        avgHands: reached ? recs.reduce((s, x) => s + x.handsUsed, 0) / reached : 0,
        avgLivesLost: reached ? recs.reduce((s, x) => s + x.livesLost, 0) / reached : 0,
        outOfHandsRate: reached ? recs.filter((x) => x.outOfHands).length / reached : 0,
        bustRate: reached ? recs.filter((x) => x.busted).length / reached : 0,
      }
    })

  const byBoss: BossAggregateStat[] = (Object.keys(CHALLENGE_BOSSES) as BossPowerId[]).map((bossId) => {
    const recs = bossMap.get(bossId)?.recs ?? []
    const enc = recs.length
    return {
      bossId,
      name: CHALLENGE_BOSSES[bossId].name,
      encounters: enc,
      clearRate: enc ? recs.filter((x) => x.cleared).length / enc : 0,
      avgTriggers: enc ? recs.reduce((s, x) => s + x.bossTriggers, 0) / enc : 0,
    }
  })

  const byMutator = {} as BatchSimSummary['byMutator']
  for (const [m, { enc, clr }] of mutatorMap) {
    byMutator[m] = { encounters: enc, clearRate: enc ? clr / enc : 0 }
  }

  const buildElementStats = (
    ids: readonly string[],
    getName: (id: string) => string,
    getPicks: (r: SimRunResult) => readonly string[],
  ): ElementWinStat[] => {
    const raw = ids.map((id) => {
      let picks = 0
      let w = 0
      for (const r of results) {
        if (getPicks(r).includes(id)) {
          picks++
          if (r.won) w++
        }
      }
      const wr = picks ? w / picks : 0
      return { id, name: getName(id), picks, pickRate: runs ? picks / runs : 0, wins: w, winRate: wr }
    })
    const active = raw.filter((x) => x.picks >= 5)
    const peerMean = active.length
      ? active.reduce((s, x) => s + x.winRate * x.picks, 0) / active.reduce((s, x) => s + x.picks, 0)
      : winRate
    return raw
      .map((x) => {
        const delta = x.picks >= 5 ? x.winRate - peerMean : 0
        const flag: ElementWinStat['flag'] =
          x.picks >= 8 ? (delta >= 0.16 ? 'OP' : delta <= -0.16 ? 'WEAK' : undefined) : undefined
        return { ...x, delta, flag }
      })
      .sort((a, b) => b.winRate - a.winRate)
  }

  const starterJokerStats = buildElementStats(
    CHALLENGE_JOKER_IDS,
    (id) => getChallengeJokerSpec(id as ChallengeJokerId).name,
    (r) => [r.starterJoker],
  )
  const jokerStats = buildElementStats(
    CHALLENGE_JOKER_IDS,
    (id) => getChallengeJokerSpec(id as ChallengeJokerId).name,
    (r) => r.finalSquad,
  )
  const relicStats = buildElementStats(
    Object.keys(CHALLENGE_RELICS),
    (id) => CHALLENGE_RELICS[id as ChallengeRelicId].name,
    (r) => r.finalRelics,
  )
  const blessingStats = buildElementStats(
    STARTING_BLESSINGS.map((b) => b.id),
    (id) => STARTING_BLESSINGS.find((b) => b.id === id)?.name ?? id,
    (r) => [r.blessing],
  )

  const comboStats: ComboAggregateStat[] = (Object.keys(COMBO_BENCHMARK_PRESETS) as ChallengeComboId[]).map((cid) => {
    const sub = results.filter((r) => r.activeCombos.includes(cid))
    const wr = sub.length ? sub.filter((r) => r.won).length / sub.length : 0
    return {
      id: cid,
      name: COMBO_BENCHMARK_PRESETS[cid].name,
      activations: sub.length,
      activationRate: runs ? sub.length / runs : 0,
      winRate: wr,
      delta: sub.length >= 5 ? wr - winRate : 0,
    }
  }).sort((a, b) => b.winRate - a.winRate)

  const handRankHistogram: Record<string, number> = {}
  for (const r of results) {
    handRankHistogram[r.bestHandName] = (handRankHistogram[r.bestHandName] ?? 0) + 1
  }

  return {
    ascension,
    runs,
    wins,
    winRate,
    crashes,
    avgStagesCleared: avg((r) => r.stagesCleared),
    avgHands: avg((r) => r.totalHands),
    avgGoldLeft: avg((r) => r.finalGold),
    avgDeckSize: avg((r) => r.finalDeckSize),
    avgWildCount: avg((r) => r.finalWildCount),
    avgBannedCount: avg((r) => r.finalBannedCount),
    avgTaggedCount: avg((r) => r.finalTaggedCount),
    avgSkillsUsed: avg((r) => r.skillsUsed),
    avgItemsUsed: avg((r) => r.itemsUsed),
    avgActiveCombos: avg((r) => r.activeCombos.length),
    superHandRunRate: runs ? results.filter((r) => r.superHandsCount > 0).length / runs : 0,
    totalSuperHands: results.reduce((s, r) => s + r.superHandsCount, 0),
    totalLowballWins: results.reduce((s, r) => s + r.lowballWins, 0),
    totalHookWins: results.reduce((s, r) => s + r.hookWins, 0),
    avgBannedSkips: avg((r) => r.bannedSkips),
    handRankHistogram,
    byPlaystyle,
    byStage,
    byBoss,
    byMutator,
    starterJokerStats,
    jokerStats,
    relicStats,
    blessingStats,
    comboStats,
  }
}

export function runBatchSimulation(
  runs = 40,
  ascension = 1,
  baseSeed = 260101,
  options: Omit<SimRunOptions, 'ascension' | 'seed'> = {},
): BatchSimSummary {
  const results: SimRunResult[] = []
  for (let i = 0; i < runs; i++) {
    const seed = (baseSeed + Math.imul(i + 1, 2654435761)) >>> 0
    results.push(simulateChallengeRun({ ...options, ascension, seed }))
  }
  return aggregateSimResults(ascension, results)
}

export { CHALLENGE_BOSSES, CHALLENGE_JOKER_IDS, HAND_NAMES, computeEffectiveStartStack, pickOne }
