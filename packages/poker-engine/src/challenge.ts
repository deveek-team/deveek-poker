import {
  CHALLENGE_JOKER_IDS,
  DEFAULT_RULES,
  HAND_NAMES,
  RANKS,
  RulesSchema,
  SUITS,
  SUIT_GLYPH,
  WILD_CARD,
  isWildCard,
  rankLabel,
  type BossPowerId,
  type Card,
  type ChallengeActiveOption,
  type ChallengeBotPersonaId,
  type ChallengeCardTag,
  type ChallengeEnemyPersonaView,
  type ChallengeHandMods,
  type ChallengeItemId,
  type ChallengeJokerId,
  type ChallengeMutatorId,
  type ChallengePendingSkill,
  type ChallengeRarity,
  type ChallengeRelicId,
  type ChallengeSquadJoker,
  type ChallengeTableView,
  type EffectLogEntry,
  type JokerId,
  type Profile,
  type SevenTwoBounty,
  type SkillJoker,
} from '@deveek/protocol'
import { scoreCategory } from './cards'
import { playChallengeBot } from './challenge-ai'
import { evaluateChallengeHand } from './challenge-eval'
import {
  BUILTIN_CHALLENGE_JOKERS,
  CHALLENGE_BOSSES,
  CHALLENGE_BOT_PERSONAS,
  CHALLENGE_COMBOS,
  CHALLENGE_ITEMS,
  CHALLENGE_MUTATORS,
  CHALLENGE_RELICS,
  CHALLENGE_SHOP_OPS,
  MYSTERY_EVENT_COMPLEXITY,
  STARTING_BLESSINGS,
  allChallengeJokerIds,
  auditChallengeComplexity,
  clearCustomBlankJokers,
  detectActiveCombos,
  getChallengeJokerSpec,
  isBlankChallengeJoker,
  registerBlankJoker,
  unregisterBlankJoker,
  type ChallengeBossSpec,
  type ChallengeBotPersonaSpec,
  type ChallengeComboSpec,
  type ChallengeJokerSpec,
  type ComplexityAuditReport,
  type ItemSpec,
  type MutatorSpec,
  type RelicSpec,
  type StartingBlessing,
  type SynergyTag,
} from './challenge-catalog'
import { cardText } from './jokers'
import { Table, type ChallengeEngineHooks, type ChallengeHandEndContext, type Player } from './index'

export {
  BUILTIN_CHALLENGE_JOKERS,
  CHALLENGE_BOSSES,
  CHALLENGE_BOT_PERSONAS,
  CHALLENGE_COMBOS,
  CHALLENGE_ITEMS,
  CHALLENGE_JOKER_IDS,
  CHALLENGE_MUTATORS,
  CHALLENGE_RELICS,
  CHALLENGE_SHOP_OPS,
  MYSTERY_EVENT_COMPLEXITY,
  STARTING_BLESSINGS,
  allChallengeJokerIds,
  auditChallengeComplexity,
  clearCustomBlankJokers,
  detectActiveCombos,
  getChallengeJokerSpec,
  isBlankChallengeJoker,
  registerBlankJoker,
  unregisterBlankJoker,
}
export type {
  ChallengeBossSpec,
  ChallengeBotPersonaSpec,
  ChallengeComboSpec,
  ChallengeJokerSpec,
  ComplexityAuditReport,
  ItemSpec,
  MutatorSpec,
  RelicSpec,
  StartingBlessing,
  SynergyTag,
}

export const MAX_SQUAD_JOKERS = 4
export const MAX_RELICS = 5
export const MAX_ITEM_SLOTS = 5
export const MIN_DECK_SIZE = 20
export const MAX_DECK_SIZE = 72
export const MAX_WILD_CARDS = 6
export const MAX_BANNED_RANKS = 5
export const MAX_BANNED_SUITS = 2
export const MAX_ASCENSION = 5

export const ACT_BASE_STACK: Record<1 | 2 | 3, number> = {
  1: 1600,
  2: 2200,
  3: 2800,
}

export interface AscensionSpec {
  level: number
  name: string
  subtitle: string
  lives: number
  /** Per-act multiplier on target chips: [Act1, Act2, Act3]. */
  actTargetMult: readonly [number, number, number]
  enemyStackMult: number
  handDelta: number
  shopPriceMult: number
  extraHeavyAnte: boolean
  extraAct3HighBar: boolean
  summary: string
}

export const CHALLENGE_ASCENSIONS: readonly AscensionSpec[] = [
  {
    level: 1,
    name: '一阶 · 午夜试炼',
    subtitle: '畅爽构筑 · 熟悉 25 大玩法',
    lives: 3,
    actTargetMult: [0.8, 0.96, 1.12],
    enemyStackMult: 0.96,
    handDelta: 1,
    shopPriceMult: 0.95,
    extraHeavyAnte: false,
    extraAct3HighBar: false,
    summary: '3 枚火漆命 · 宽裕手数 · 畅玩多底牌、禁抽与超规牌型',
  },
  {
    level: 2,
    name: '二阶 · 血月升盲',
    subtitle: '中后期抬压 · 对手加厚',
    lives: 3,
    actTargetMult: [0.88, 1.08, 1.28],
    enemyStackMult: 1.08,
    handDelta: 0,
    shopPriceMult: 1.05,
    extraHeavyAnte: false,
    extraAct3HighBar: false,
    summary: '标准手数 · 中后期目标抬升 · 对手加厚 · 黑市 +5%',
  },
  {
    level: 3,
    name: '三阶 · 暗巷老千',
    subtitle: '限时收紧 · 黑市涨价',
    lives: 3,
    actTargetMult: [0.95, 1.2, 1.44],
    enemyStackMult: 1.22,
    handDelta: -1,
    shopPriceMult: 1.12,
    extraHeavyAnte: false,
    extraAct3HighBar: false,
    summary: '每关手数 -1 · 中后期高压目标 · 对手 +22% · 黑市 +12%',
  },
  {
    level: 4,
    name: '四阶 · 幽灵火漆',
    subtitle: '仅余 2 命 · 全程底注',
    lives: 2,
    actTargetMult: [1.02, 1.32, 1.62],
    enemyStackMult: 1.36,
    handDelta: -1,
    shopPriceMult: 1.2,
    extraHeavyAnte: true,
    extraAct3HighBar: false,
    summary: '仅 2 枚火漆命 · 全程重额底注 · 终局 Boss 携双护卫 + 4 底牌',
  },
  {
    level: 5,
    name: '五阶 · 绝境深渊',
    subtitle: '赌神终极试炼',
    lives: 2,
    actTargetMult: [1.08, 1.44, 1.82],
    enemyStackMult: 1.5,
    handDelta: -1,
    shopPriceMult: 1.28,
    extraHeavyAnte: true,
    extraAct3HighBar: true,
    summary: '2 命 · 全程重底注 · 第三幕严苛桌规 · 终局四底王座决战',
  },
]

export interface MysteryEventChoice {
  id: string
  label: string
  detail: string
  tone: 'red' | 'blue' | 'green' | 'orange' | 'purple'
  disabledReason?: string
}

export interface MysteryEventSpec {
  id: 'devil_bargain' | 'dealer_blackbox' | 'midnight_forge' | 'alley_oracle'
  title: string
  story: string
  joker: SkillJoker
  choices: (run: ChallengeRunState) => MysteryEventChoice[]
}

export interface StageBotSpec {
  name: string
  joker: SkillJoker
  persona: ChallengeBotPersonaId
  stackMult: number
  isBoss?: boolean
  bossPower?: BossPowerId
}

export interface ChallengeStageSpec {
  id: string
  act: 1 | 2 | 3
  stage: 1 | 2 | 3
  kind: 'normal' | 'elite' | 'boss'
  name: string
  subtitle: string
  tableHint: string
  bossName?: string
  bossTitle?: string
  bossPowerId?: BossPowerId
  bossPowerText?: string
  baseBig: number
  blindEveryHands: number
  maxHands: number
  targetChips: number
  mutators: ChallengeMutatorId[]
  sevenTwoBounty: SevenTwoBounty
  bots: StageBotSpec[]
  clearGold: number
  guaranteesRelicReward: boolean
}

export interface RouteOption {
  kind: 'stage' | 'event'
  title: string
  subtitle: string
  badge: string
  stageSpec?: ChallengeStageSpec
  eventId?: MysteryEventSpec['id']
}

export interface ShopStock {
  jokers: { id: ChallengeJokerId; price: number; sold: boolean }[]
  relics: { id: ChallengeRelicId; price: number; sold: boolean }[]
  items: { id: ChallengeItemId; price: number; sold: boolean }[]
  rerollCost: number
  freeRerollAvailable?: boolean
  trimPrice: number
  trimUsed: number
  suitPrice: number
  suitUsed: number
  gildPrice: number
  gildUsed: number
  banRankPrice: number
  banSuitPrice: number
  printPrice: number
  printUsed: number
  wildPrice: number
  wildBought: boolean
  tagPrice: number
  tagUsed: number
  healPrice: number
  healBought: boolean
}

export interface RewardOption {
  kind: 'relic' | 'joker' | 'item' | 'gold' | 'upgrade' | 'ban_rank' | 'print_tag' | 'extra_stack'
  id?: string
  gold?: number
  title: string
  subtitle: string
  rarity?: ChallengeRarity
}

export interface StageClearReport {
  stageName: string
  clearedByKo: boolean
  finalChips: number
  targetChips: number
  handsUsed: number
  maxHands: number
  baseGold: number
  surplusGold: number
  speedGold: number
  interestGold: number
  totalGold: number
  gildedCardAdded?: Card
  isFinalVictory: boolean
}

export interface ChallengeRunStats {
  stagesCleared: number
  handsPlayed: number
  handsWon: number
  opponentsKo: number
  biggestPot: number
  bestHandRank: number
  bestHandName: string
  goldEarned: number
  skillsUsed: number
  itemsUsed: number
  bossTriggers: number
  superHandsCount: number
  lowballWins: number
  hookWins: number
  bannedSkips: number
}

export interface ChallengeRunState {
  version: 3
  seed: number
  rngState: number
  ascension: number
  act: 1 | 2 | 3
  stage: 1 | 2 | 3
  phase: 'map' | 'table' | 'reward' | 'shop' | 'event' | 'victory' | 'defeat'
  lives: number
  maxLives: number
  gold: number
  bonusStack: number
  deck: Card[]
  // A transformed hole card can be printed even after its original was trimmed.
  printedOnly?: Card[]
  gildedCards: Card[]
  cardTags: Record<Card, ChallengeCardTag[]>
  bannedRanks: string[]
  bannedSuits: string[]
  stashedCard?: Card
  stashedIsExtra?: boolean
  poisonQueue: Card[]
  squad: ChallengeSquadJoker[]
  relics: ChallengeRelicId[]
  items: ChallengeItemId[]
  actStages: Record<string, ChallengeStageSpec>
  routeForks: Record<number, RouteOption[]>
  selectedStage?: ChallengeStageSpec
  activeEventId?: MysteryEventSpec['id']
  lastEventResult?: string
  nextStageTargetBoost: number
  shop?: ShopStock
  rewardOptions?: RewardOption[]
  lastClearReport?: StageClearReport
  retryCount: number
  stats: ChallengeRunStats
}

export interface ChallengeMetaProgress {
  maxUnlockedAscension: number
  bestClearedAscension: number
  totalRuns: number
  totalWins: number
}

export const DEFAULT_CHALLENGE_META: ChallengeMetaProgress = {
  maxUnlockedAscension: 1,
  bestClearedAscension: 0,
  totalRuns: 0,
  totalWins: 0,
}

// === Deterministic Seeded PRNG (Mulberry32) ===
export function nextRand(state: { rngState: number }): number {
  state.rngState = (state.rngState + 0x6d2b79f5) | 0
  let t = Math.imul(state.rngState ^ (state.rngState >>> 15), 1 | state.rngState)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export function pickOne<T>(state: { rngState: number }, list: readonly T[]): T {
  return list[Math.floor(nextRand(state) * list.length)]
}

export function shuffleWith<T>(state: { rngState: number }, items: readonly T[]): T[] {
  const out = items.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand(state) * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export function fullStandardDeck(): Card[] {
  return [...SUITS].flatMap((s) => [...RANKS].map((r) => r + s))
}

export function getAscensionSpec(level: number): AscensionSpec {
  const clamped = Math.max(1, Math.min(MAX_ASCENSION, Math.floor(level)))
  return CHALLENGE_ASCENSIONS[clamped - 1]
}

export function computeEffectiveStartStack(
  run: Pick<ChallengeRunState, 'act' | 'bonusStack' | 'relics' | 'squad'>,
): number {
  let stack = ACT_BASE_STACK[run.act] + run.bonusStack
  if (run.relics.includes('deep_stack')) stack += 450
  return Math.max(1000, Math.round(stack / 50) * 50)
}

export function computeHandMods(
  relics: readonly ChallengeRelicId[],
  squad?: readonly ChallengeSquadJoker[],
  cardTags?: Record<Card, ChallengeCardTag[]>,
  extra?: { exclusiveBoard?: Card[]; invertShowdown?: boolean },
): ChallengeHandMods {
  const mods: ChallengeHandMods = { superHands: true }
  for (const id of relics) {
    const modKey = CHALLENGE_RELICS[id]?.handMod
    if (modKey) (mods as Record<string, unknown>)[modKey] = true
  }
  if (squad) {
    const spade = squad.find((j) => j.id === 'ch_spade')
    if (spade) {
      mods.spadeFourFlush = true
      if (spade.level >= 2) mods.spadeMergeAllBlack = true
    }
    if (squad.some((j) => j.id === 'ch_heart')) {
      mods.heartsDualRed = true
    }
  }
  if (cardTags && Object.keys(cardTags).length > 0) {
    mods.cardTags = cardTags
  }
  if (extra?.exclusiveBoard?.length) {
    mods.exclusiveBoard = extra.exclusiveBoard.slice()
  }
  if (extra?.invertShowdown) {
    mods.invertShowdown = true
  }
  return mods
}

export function jokerCooldownFor(joker: ChallengeSquadJoker): number {
  const spec = getChallengeJokerSpec(joker.id)
  if (!spec.active) return 0
  return spec.active.cooldown[joker.level === 2 ? 1 : 0]
}

export function computeStageMaxHands(run: ChallengeRunState, stage: ChallengeStageSpec): number {
  const asc = getAscensionSpec(run.ascension)
  let hands = stage.maxHands + asc.handDelta
  if (stage.mutators.includes('short_clock')) hands -= 1
  if (run.relics.includes('deep_stack')) hands += 1
  const clock = run.squad.find((j) => j.id === 'ch_clock')
  if (clock) {
    const p = getChallengeJokerSpec('ch_clock').params?.extraHands
    hands += p ? p[clock.level - 1] : 2
  }
  return Math.max(8, Math.min(18, hands))
}

export function stageBlindForHand(
  stage: ChallengeStageSpec,
  handNumber: number,
): { big: number; nextHand?: number; nextBig?: number } {
  const stepHands = stage.mutators.includes('turbo_blinds')
    ? Math.max(2, stage.blindEveryHands - 1)
    : stage.blindEveryHands
  const tier = Math.floor(Math.max(0, handNumber - 1) / stepHands)
  const scale = [1, 1.5, 2.5, 4, 6, 9]
  const mult = scale[Math.min(tier, scale.length - 1)]
  const big = Math.round((stage.baseBig * mult) / 10) * 10
  if (tier >= scale.length - 1) return { big }
  const nextHand = (tier + 1) * stepHands + 1
  const nextBig = Math.round((stage.baseBig * scale[tier + 1]) / 10) * 10
  return { big, nextHand, nextBig }
}

function makeBot(
  name: string,
  joker: SkillJoker,
  persona: ChallengeBotPersonaId,
  stackMult: number,
  extra?: { isBoss?: boolean; bossPower?: BossPowerId },
): StageBotSpec {
  return { name, joker, persona, stackMult, ...extra }
}

function buildAct1Stages(run: { rngState: number }): {
  stages: Record<string, ChallengeStageSpec>
  fork: RouteOption[]
} {
  const s1: ChallengeStageSpec = {
    id: '1-1',
    act: 1,
    stage: 1,
    kind: 'normal',
    name: '暗巷鱼塘',
    subtitle: '黏人鱼群 · 试试你的开局魔术',
    tableHint: '鱼群爱跟注不爱弃牌：大胆扩容成大牌或套牢钩榨干！',
    baseBig: 40,
    blindEveryHands: 3,
    maxHands: 11,
    targetChips: 2450,
    mutators: [],
    sevenTwoBounty: 0,
    bots: [
      makeBot('肥鱼·阿饼', 'pond', 'fish_caller', 1.1),
      makeBot('跟注猫·咪咪', 'honey', 'fish_caller', 1.1),
      makeBot('甜筒水手', 'sundae', 'fish_caller', 1.15),
    ],
    clearGold: 75,
    guaranteesRelicReward: false,
  }

  const s2Elite: ChallengeStageSpec = {
    id: '1-2',
    act: 1,
    stage: 2,
    kind: 'elite',
    name: '紧凶暗室',
    subtitle: '精英桌 · 高赏金高风险',
    tableHint: '紧凶老狐爱弃边缘牌：加戏偷鸡或套牢钩留人最克制。',
    baseBig: 50,
    blindEveryHands: 3,
    maxHands: 11,
    targetChips: 2850,
    mutators: ['heavy_ante', 'turbo_blinds'],
    sevenTwoBounty: 0,
    bots: [
      makeBot('冷血老狐·薄荷', 'mint', 'nit_shark', 1.25),
      makeBot('冰面账房', 'mime', 'nit_shark', 1.2),
      makeBot('火药桶·阿爆', 'blaze', 'maniac_aggro', 1.3),
    ],
    clearGold: 105,
    guaranteesRelicReward: true,
  }

  const bossPool: ChallengeStageSpec[] = [
    {
      id: '1-3',
      act: 1,
      stage: 3,
      kind: 'boss',
      name: '铁壁暴君',
      subtitle: '第一幕 Boss · 强制加戏',
      tableHint: 'Boss 翻后禁平跟：用透视/雷达确认领先后反手重加收割！',
      bossName: CHALLENGE_BOSSES.iron_tax.name,
      bossTitle: CHALLENGE_BOSSES.iron_tax.title,
      bossPowerId: 'iron_tax',
      bossPowerText: CHALLENGE_BOSSES.iron_tax.powerText,
      baseBig: 60,
      blindEveryHands: 3,
      maxHands: 11,
      targetChips: 3250,
      mutators: ['heavy_ante'],
      sevenTwoBounty: 0,
      bots: [
        makeBot('铁壁暴君', 'duo', 'maniac_aggro', 1.7, { isBoss: true, bossPower: 'iron_tax' }),
        makeBot('暴君护卫', 'lion', 'fish_caller', 1.1),
      ],
      clearGold: 135,
      guaranteesRelicReward: true,
    },
    {
      id: '1-3',
      act: 1,
      stage: 3,
      kind: 'boss',
      name: '血月三手鲨',
      subtitle: '第一幕 Boss · 三底嗜血',
      tableHint: 'Boss 自己也起手 3 张底牌！用缴械/烧牌/超规牌型硬刚！',
      bossName: CHALLENGE_BOSSES.blood_frenzy.name,
      bossTitle: CHALLENGE_BOSSES.blood_frenzy.title,
      bossPowerId: 'blood_frenzy',
      bossPowerText: CHALLENGE_BOSSES.blood_frenzy.powerText,
      baseBig: 60,
      blindEveryHands: 3,
      maxHands: 11,
      targetChips: 3300,
      mutators: ['heavy_ante'],
      sevenTwoBounty: 0,
      bots: [
        makeBot('血月三手鲨', 'scarlet', 'maniac_aggro', 1.72, { isBoss: true, bossPower: 'blood_frenzy' }),
        makeBot('血契陪赌', 'diamond', 'fish_caller', 1.1),
      ],
      clearGold: 135,
      guaranteesRelicReward: true,
    },
    {
      id: '1-3',
      act: 1,
      stage: 3,
      kind: 'boss',
      name: '寒霜裁判',
      subtitle: '第一幕 Boss · 冰封焚牌',
      tableHint: 'Boss 会冻结翻牌加注并在转牌重洗翻牌：靠扩牌和双跑稳压！',
      bossName: CHALLENGE_BOSSES.frost_lock.name,
      bossTitle: CHALLENGE_BOSSES.frost_lock.title,
      bossPowerId: 'frost_lock',
      bossPowerText: CHALLENGE_BOSSES.frost_lock.powerText,
      baseBig: 60,
      blindEveryHands: 3,
      maxHands: 11,
      targetChips: 3250,
      mutators: ['heavy_ante'],
      sevenTwoBounty: 0,
      bots: [
        makeBot('寒霜裁判', 'glacier', 'nit_shark', 1.68, { isBoss: true, bossPower: 'frost_lock' }),
        makeBot('冰雕看守', 'arcade', 'trap_master', 1.1),
      ],
      clearGold: 135,
      guaranteesRelicReward: true,
    },
  ]

  const boss = pickOne(run, bossPool)
  const eventId = pickOne(run, ['devil_bargain', 'dealer_blackbox', 'midnight_forge', 'alley_oracle'] as const)
  const fork: RouteOption[] = [
    {
      kind: 'stage',
      title: `精英牌桌 · ${s2Elite.name}`,
      subtitle: '高额黑金 + 必掉秘技护符（紧凶与狂暴混桌）',
      badge: '精英 · 必掉秘技',
      stageSpec: s2Elite,
    },
    {
      kind: 'event',
      title: `暗巷奇遇 · ${MYSTERY_EVENT_COMPLEXITY[eventId].name}`,
      subtitle: '免战触发神秘事件，随后直达午夜黑市禁抽/印牌',
      badge: '奇遇 + 黑市',
      eventId,
    },
  ]
  return { stages: { '1-1': s1, '1-2': s2Elite, '1-3': boss }, fork }
}

function buildAct2Stages(run: { rngState: number }): {
  stages: Record<string, ChallengeStageSpec>
  fork: RouteOption[]
} {
  const s1: ChallengeStageSpec = {
    id: '2-1',
    act: 2,
    stage: 1,
    kind: 'normal',
    name: '霓虹金库',
    subtitle: '暗巷伏击 · 当心慢打反加',
    tableHint: '对手强牌爱过牌设伏：用透视/雷达避开陷阱，再用天地互换拆台！',
    baseBig: 60,
    blindEveryHands: 3,
    maxHands: 11,
    targetChips: 3650,
    mutators: ['heavy_ante'],
    sevenTwoBounty: 0,
    bots: [
      makeBot('伏击猫·棱镜', 'prism', 'trap_master', 1.2),
      makeBot('霓虹猎手', 'arcade', 'trap_master', 1.2),
      makeBot('疯犬赌徒', 'mask', 'maniac_aggro', 1.3),
    ],
    clearGold: 95,
    guaranteesRelicReward: false,
  }

  const s2Elite: ChallengeStageSpec = {
    id: '2-2',
    act: 2,
    stage: 2,
    kind: 'elite',
    name: '7-2 修罗场',
    subtitle: '精英桌 · 狂暴赌徒 + 暗夜明牌',
    tableHint: '含暗夜明牌（最小底牌公开）+ 5 BB 7-2 赏金：带倒置或扩牌大牌直接收割！',
    baseBig: 80,
    blindEveryHands: 3,
    maxHands: 11,
    targetChips: 4200,
    mutators: ['seven_two_hell', 'exposed_low'],
    sevenTwoBounty: 5,
    bots: [
      makeBot('狂徒·船长', 'captain', 'maniac_aggro', 1.35),
      makeBot('疯赌·樱姬', 'sakura', 'maniac_aggro', 1.3),
      makeBot('暗影伏兵', 'orbit', 'trap_master', 1.25),
    ],
    clearGold: 125,
    guaranteesRelicReward: true,
  }

  const bossPool: ChallengeStageSpec[] = [
    {
      id: '2-3',
      act: 2,
      stage: 3,
      kind: 'boss',
      name: '时间荷官',
      subtitle: '第二幕 Boss · 逆转公牌',
      tableHint: 'Boss 没成牌就会重发转/河牌：用时光快进提前摊牌最解气！',
      bossName: CHALLENGE_BOSSES.turn_rewind.name,
      bossTitle: CHALLENGE_BOSSES.turn_rewind.title,
      bossPowerId: 'turn_rewind',
      bossPowerText: CHALLENGE_BOSSES.turn_rewind.powerText,
      baseBig: 80,
      blindEveryHands: 3,
      maxHands: 11,
      targetChips: 4850,
      mutators: ['turbo_blinds', 'heavy_ante'],
      sevenTwoBounty: 0,
      bots: [
        makeBot('时间荷官', 'clock', 'balanced_pro', 1.85, { isBoss: true, bossPower: 'turn_rewind' }),
        makeBot('砂漏侍者', 'negative', 'trap_master', 1.2),
      ],
      clearGold: 155,
      guaranteesRelicReward: true,
    },
    {
      id: '2-3',
      act: 2,
      stage: 3,
      kind: 'boss',
      name: '双子老千',
      subtitle: '第二幕 Boss · 三手扒牌',
      tableHint: 'Boss 起手 3 张底牌还会扒换你的底牌：多藏牌/扩手稳住牌力！',
      bossName: CHALLENGE_BOSSES.twin_pressure.name,
      bossTitle: CHALLENGE_BOSSES.twin_pressure.title,
      bossPowerId: 'twin_pressure',
      bossPowerText: CHALLENGE_BOSSES.twin_pressure.powerText,
      baseBig: 80,
      blindEveryHands: 3,
      maxHands: 11,
      targetChips: 4900,
      mutators: ['heavy_ante'],
      sevenTwoBounty: 0,
      bots: [
        makeBot('双子老千', 'blaze', 'maniac_aggro', 1.85, { isBoss: true, bossPower: 'twin_pressure' }),
        makeBot('影分身', 'glacier', 'nit_shark', 1.22),
      ],
      clearGold: 155,
      guaranteesRelicReward: true,
    },
    {
      id: '2-3',
      act: 2,
      stage: 3,
      kind: 'boss',
      name: '暗月读心师',
      subtitle: '第二幕 Boss · 透视压迫',
      tableHint: '你的小牌明牌公开：用染花/克隆/倒置审判反套路 Boss！',
      bossName: CHALLENGE_BOSSES.mind_drain.name,
      bossTitle: CHALLENGE_BOSSES.mind_drain.title,
      bossPowerId: 'mind_drain',
      bossPowerText: CHALLENGE_BOSSES.mind_drain.powerText,
      baseBig: 80,
      blindEveryHands: 3,
      maxHands: 11,
      targetChips: 4850,
      mutators: ['exposed_low', 'heavy_ante'],
      sevenTwoBounty: 0,
      bots: [
        makeBot('暗月读心师', 'moon', 'trap_master', 1.85, { isBoss: true, bossPower: 'mind_drain' }),
        makeBot('月影仆从', 'mint', 'nit_shark', 1.2),
      ],
      clearGold: 155,
      guaranteesRelicReward: true,
    },
  ]

  const boss = pickOne(run, bossPool)
  const eventId = pickOne(run, ['devil_bargain', 'dealer_blackbox', 'midnight_forge', 'alley_oracle'] as const)
  const fork: RouteOption[] = [
    {
      kind: 'stage',
      title: `精英牌桌 · ${s2Elite.name}`,
      subtitle: '5 BB 7-2 赏金 + 必掉秘技护符 + 155 黑金',
      badge: '精英 · 必掉秘技',
      stageSpec: s2Elite,
    },
    {
      kind: 'event',
      title: `暗巷奇遇 · ${MYSTERY_EVENT_COMPLEXITY[eventId].name}`,
      subtitle: '免费改装牌靴或白嫖鬼牌/秘技，随后直达黑市',
      badge: '奇遇 + 黑市',
      eventId,
    },
  ]
  return { stages: { '2-1': s1, '2-2': s2Elite, '2-3': boss }, fork }
}

function buildAct3Stages(run: { rngState: number; ascension: number }): {
  stages: Record<string, ChallengeStageSpec>
  fork: RouteOption[]
} {
  const s1: ChallengeStageSpec = {
    id: '3-1',
    act: 3,
    stage: 1,
    kind: 'elite',
    name: '王座前哨',
    subtitle: '大师混编 · 检验你的终局构筑',
    tableHint: '王座大师少送破绽，用完整连携（五条/十选五/套牢钩）正面破防！',
    baseBig: 100,
    blindEveryHands: 2,
    maxHands: 11,
    targetChips: 5000,
    mutators: ['turbo_blinds', 'heavy_ante'],
    sevenTwoBounty: 0,
    bots: [
      makeBot('王座大师·黑桃', 'spade', 'balanced_pro', 1.45),
      makeBot('金库暗伏', 'gold', 'trap_master', 1.35),
      makeBot('血刃狂徒', 'scarlet', 'maniac_aggro', 1.38),
    ],
    clearGold: 120,
    guaranteesRelicReward: true,
  }

  const s2Elite: ChallengeStageSpec = {
    id: '3-2',
    act: 3,
    stage: 2,
    kind: 'elite',
    name: '暗夜审讯室',
    subtitle: '终局精英 · 暗夜明牌 + 怯战税',
    tableHint: '含暗夜明牌（最小底牌公开）+ 怯战税双重施压，适合扩牌/倒置/悔牌硬刚！',
    baseBig: 120,
    blindEveryHands: 2,
    maxHands: 11,
    targetChips: 5600,
    mutators: ['exposed_low', 'high_bar', 'fold_tax'],
    sevenTwoBounty: 0,
    bots: [
      makeBot('审讯官·假面', 'mask', 'balanced_pro', 1.55),
      makeBot('无声刽子手', 'mime', 'nit_shark', 1.4),
    ],
    clearGold: 145,
    guaranteesRelicReward: true,
  }

  const finalBots: StageBotSpec[] = [
    makeBot('午夜之主·觉醒噜噜', 'lulu', 'balanced_pro', 2.85, { isBoss: true, bossPower: 'lulu_crown' }),
    makeBot('王座护卫·月刃', 'moon', 'trap_master', 1.55),
  ]
  if (run.ascension >= 4) {
    finalBots.push(makeBot('王座铁卫·假面', 'duo', 'maniac_aggro', 1.5))
  }

  const boss: ChallengeStageSpec = {
    id: '3-3',
    act: 3,
    stage: 3,
    kind: 'boss',
    name: '午夜之主',
    subtitle: '最终 Boss · 觉醒狗尾巴噜噜',
    tableHint: 'Boss 起手 3~4 张底牌且携护卫坐镇，轮换 4 大王座威压！用完整超规流派一决胜负！',
    bossName: CHALLENGE_BOSSES.lulu_crown.name,
    bossTitle: CHALLENGE_BOSSES.lulu_crown.title,
    bossPowerId: 'lulu_crown',
    bossPowerText: CHALLENGE_BOSSES.lulu_crown.powerText,
    baseBig: 120,
    blindEveryHands: 2,
    maxHands: 12,
    targetChips: 7600,
    mutators: ['heavy_ante', 'turbo_blinds'],
    sevenTwoBounty: 0,
    bots: finalBots,
    clearGold: 200,
    guaranteesRelicReward: true,
  }

  const eventId = pickOne(run, ['devil_bargain', 'dealer_blackbox', 'midnight_forge', 'alley_oracle'] as const)
  const fork: RouteOption[] = [
    {
      kind: 'stage',
      title: `终局精英 · ${s2Elite.name}`,
      subtitle: '高风险高回报 · 180 黑金 + 必掉秘技护符',
      badge: '精英 · 必掉秘技',
      stageSpec: s2Elite,
    },
    {
      kind: 'event',
      title: `圣殿奇遇 · ${MYSTERY_EVENT_COMPLEXITY[eventId].name}`,
      subtitle: '决战前最后一次印牌、禁抽或拿鬼牌的机会',
      badge: '奇遇 + 黑市',
      eventId,
    },
  ]
  return { stages: { '3-1': s1, '3-2': s2Elite, '3-3': boss }, fork }
}

// === 4 Concise Mystery Events (Pure Mechanic Rewards!) ===
export const MYSTERY_EVENTS: Record<MysteryEventSpec['id'], MysteryEventSpec> = {
  devil_bargain: {
    id: 'devil_bargain',
    title: '魔鬼赌约',
    story: '黑衣荷官推来一张燃着紫火的契约：以风险换取打破德州铁律的筹码。',
    joker: 'mask',
    choices: (run) => [
      {
        id: 'blood_wild',
        label: '血契塞鬼牌（-1 命 → 牌库塞入至多 2 张万能鬼牌 ★）',
        detail: `塞入至多 2 张仅你能抽到的万能鬼牌（上限 ${MAX_WILD_CARDS} 张）。`,
        tone: 'red',
        disabledReason:
          run.lives <= 1
            ? '仅剩最后 1 枚火漆命，无法献祭'
            : run.deck.filter(isWildCard).length >= MAX_WILD_CARDS
              ? `牌库鬼牌已达上限（${MAX_WILD_CARDS} 张）`
              : undefined,
      },
      {
        id: 'double_stakes',
        label: '豪赌换双宝（下关目标 +18% → +160 黑金 + 1 秘技）',
        detail: '接受更高目标筹码，立刻拿到 160 黑金与 1 件随机秘技护符。',
        tone: 'orange',
        disabledReason: run.relics.length >= MAX_RELICS ? '秘技槽已满（5/5）' : undefined,
      },
      {
        id: 'walk_away',
        label: '稳健收尾（获 1 件随机老千道具 + 50 黑金）',
        detail: '拒绝血契，顺手拿走黑市小礼。',
        tone: 'green',
      },
    ],
  },
  dealer_blackbox: {
    id: 'dealer_blackbox',
    title: '荷官黑箱',
    story: '暗巷深处摆着一只上锁的牌靴黑箱，里面装着禁抽契约与老千军火。',
    joker: 'prism',
    choices: (run) => [
      {
        id: 'ban_two_lows',
        label: '私密禁抽令（免费禁抽 2 个最低未禁点数！）',
        detail: '从此发给你的底牌永久跳过它们，对手仍照常抽到！',
        tone: 'purple',
        disabledReason: run.bannedRanks.length >= MAX_BANNED_RANKS ? '已达禁抽点数上限' : undefined,
      },
      {
        id: 'mystery_relic',
        label: '花 65 黑金开启秘技盒（必得 1 件稀有/传说秘技）',
        detail: '极高概率开出四张同花、迷你顺子、扩容袋或鬼牌护符。',
        tone: 'blue',
        disabledReason:
          run.gold < 65 ? '黑金币不足 65' : run.relics.length >= MAX_RELICS ? '秘技槽已满' : undefined,
      },
      {
        id: 'free_gadgets',
        label: '直接拿走 2 件老千道具',
        detail: '补充万能贴纸、套牢铁钩、偷天换日符等强力道具。',
        tone: 'green',
      },
    ],
  },
  midnight_forge: {
    id: 'midnight_forge',
    title: '午夜印牌炉',
    story: '暗金印刷机仍在低鸣，可以把你的牌靴改造成疯狂的五条机器。',
    joker: 'gold',
    choices: (run) => [
      {
        id: 'print_aces',
        label: '疯狂印 A（免费复制 2 张最高牌永久入库！）',
        detail: '新增的 2 张副本仅你能抽到，原牌仍由全桌共享。',
        tone: 'orange',
        disabledReason: run.deck.length >= MAX_DECK_SIZE - 1 ? '牌库已接近上限' : undefined,
      },
      {
        id: 'enchant_highs',
        label: '批量贴标（为 3 张高牌贴上双花色 + 浮动±1！）',
        detail: '同时兼容同色双花与上下浮动点数，顺子同花信手拈来。',
        tone: 'purple',
      },
      {
        id: 'purge_lows',
        label: '销毁 4 张最低废牌',
        detail: `牌库当前 ${run.deck.length} 张（下限 ${MIN_DECK_SIZE} 张）。`,
        tone: 'blue',
        disabledReason: run.deck.length <= MIN_DECK_SIZE + 1 ? '牌库已足够精简' : undefined,
      },
    ],
  },
  alley_oracle: {
    id: 'alley_oracle',
    title: '暗巷神谕',
    story: '月光下的占卜师为你翻开三张命运牌：觉醒、回血或重铸小丑。',
    joker: 'moon',
    choices: (run) => [
      {
        id: 'free_upgrade',
        label: '觉醒神谕（免费将 1 张小丑升至 Lv.2 鎏金！）',
        detail: '立刻解锁 Lv.2 强力形态（如 4 张底牌、冷却清零、7 张公牌等）！',
        tone: 'purple',
        disabledReason: run.squad.every((j) => j.level >= 2) ? '全队小丑均已满级' : undefined,
      },
      {
        id: 'heal_life',
        label: '重铸火漆（恢复 +1 火漆命，满命改为 +95 黑金）',
        detail: '稳住容错，为 Boss 决战留足底气。',
        tone: 'green',
      },
      {
        id: 'free_joker',
        label: '招揽 1 张新玩法小丑（满队改为 +100 黑金）',
        detail: '直接扩充你的玩法小丑阵容。',
        tone: 'blue',
      },
    ],
  },
}

// === Starter Offer & Run Creation ===
export function starterOffer(seed: number): ChallengeJokerId[] {
  const rng = { rngState: (seed ^ 0x51a7c3) >>> 0 }
  const archetypes: ChallengeJokerSpec['archetype'][] = ['扩牌', '魔术', '超规', '先知', '操盘', '牌靴']
  const pickedArchs = shuffleWith(rng, archetypes).slice(0, 3)
  const pool = allChallengeJokerIds()
  const out: ChallengeJokerId[] = []
  for (const arch of pickedArchs) {
    const cands = pool.filter((id) => {
      const sp = getChallengeJokerSpec(id)
      return sp.archetype === arch && !out.includes(id)
    })
    if (cands.length) out.push(pickOne(rng, cands))
  }
  while (out.length < 3) {
    const cand = pickOne(rng, pool)
    if (!out.includes(cand)) out.push(cand)
  }
  return out
}

function addTagToCard(run: ChallengeRunState, card: Card, tag: ChallengeCardTag) {
  if (isWildCard(card)) return
  const cur = run.cardTags[card] ?? []
  if (!cur.includes(tag)) run.cardTags[card] = [...cur, tag]
}

function addWildToDeck(run: ChallengeRunState, count = 1): number {
  let added = 0
  while (added < count) {
    const curWilds = run.deck.filter(isWildCard).length
    if (curWilds >= MAX_WILD_CARDS) break
    if (run.deck.length >= MAX_DECK_SIZE) {
      if (!dropLowestUntaggedNonWild(run)) break
    }
    run.deck.push(WILD_CARD)
    added++
  }
  return added
}

function dropLowestUntaggedNonWild(run: ChallengeRunState): Card | undefined {
  const untagged = run.deck.filter((c) => !isWildCard(c) && !(run.cardTags[c]?.length))
  const pool = untagged.length ? untagged : run.deck.filter((c) => !isWildCard(c))
  if (!pool.length) return undefined
  const lowest = pool.slice().sort((a, b) => RANKS.indexOf(a[0]) - RANKS.indexOf(b[0]))[0]
  const idx = run.deck.indexOf(lowest)
  if (idx >= 0) {
    run.deck.splice(idx, 1)
    cleanupOrphanCardMeta(run, lowest)
    return lowest
  }
  return undefined
}

function cleanupOrphanCardMeta(run: ChallengeRunState, card: Card) {
  if (!run.deck.includes(card)) {
    run.gildedCards = run.gildedCards.filter((c) => c !== card)
    delete run.cardTags[card]
  }
}

function pushPrintedCard(run: ChallengeRunState, card: Card): Card | undefined {
  let replaced: Card | undefined
  if (run.deck.length >= MAX_DECK_SIZE) {
    replaced = dropLowestUntaggedNonWild(run)
  }
  if (!run.deck.includes(card) && !run.printedOnly?.includes(card)) {
    run.printedOnly = [...(run.printedOnly ?? []), card]
  }
  run.deck.push(card)
  return replaced
}

function highestNonWildCard(deck: readonly Card[]): Card {
  const nonWild = deck.filter((c) => !isWildCard(c))
  if (!nonWild.length) return 'As'
  return nonWild.slice().sort((a, b) => RANKS.indexOf(b[0]) - RANKS.indexOf(a[0]))[0]
}

export function createChallengeRun(
  starterJoker: ChallengeJokerId,
  blessingId: StartingBlessing['id'],
  ascension = 1,
  seed = Date.now() & 0x7fffffff,
): ChallengeRunState {
  const asc = getAscensionSpec(ascension)
  const rng = { rngState: (seed || 1) >>> 0 }
  const deck = fullStandardDeck()
  const gildedCards: Card[] = []
  const cardTags: Record<Card, ChallengeCardTag[]> = {}
  const bannedRanks: string[] = []
  const bannedSuits: string[] = []
  const relics: ChallengeRelicId[] = []
  const items: ChallengeItemId[] = ['swap_hole']
  const squad: ChallengeSquadJoker[] = [{ id: starterJoker, level: 1, wait: 0 }]
  let gold = 60
  let bonusStack = 0

  // Immediate recruit effect if starter is ch_wild_joker!
  const starterSpec = getChallengeJokerSpec(starterJoker)
  if (starterSpec.params?.wildInject) {
    for (let i = 0; i < starterSpec.params.wildInject[0]; i++) deck.push(WILD_CARD)
  }

  if (blessingId === 'gold_vault') {
    gold += 120
  } else if (blessingId === 'relic_gift') {
    const starterRelicPool = (Object.keys(CHALLENGE_RELICS) as ChallengeRelicId[]).filter(
      (id) => CHALLENGE_RELICS[id].rarity !== 'common',
    )
    const picked = pickOne(rng, starterRelicPool)
    relics.push(picked)
  } else if (blessingId === 'deck_cut') {
    bannedRanks.push('2', '3')
    deck.push('As')
  } else if (blessingId === 'deep_pockets') {
    bonusStack += 350
    deck.push(WILD_CARD)
  } else if (blessingId === 'gadget_kit') {
    items.length = 0
    items.push('inject_wild', 'board_swap_item', 'hook_call', 'flip_lowball')
  } else if (blessingId === 'duo_pact') {
    gold = 20
    const sameArch = allChallengeJokerIds().filter(
      (id) => id !== starterJoker && getChallengeJokerSpec(id).archetype === starterSpec.archetype,
    )
    const partner = sameArch.length
      ? pickOne(rng, sameArch)
      : pickOne(rng, allChallengeJokerIds().filter((id) => id !== starterJoker))
    squad.push({ id: partner, level: 1, wait: 0 })
    const partnerSpec = getChallengeJokerSpec(partner)
    if (partnerSpec.params?.wildInject) {
      for (let i = 0; i < partnerSpec.params.wildInject[0]; i++) deck.push(WILD_CARD)
    }
  }

  const a1 = buildAct1Stages(rng)
  const a2 = buildAct2Stages(rng)
  const a3 = buildAct3Stages({ rngState: rng.rngState, ascension: asc.level })

  const run: ChallengeRunState = {
    version: 3,
    seed: seed || 1,
    rngState: rng.rngState,
    ascension: asc.level,
    act: 1,
    stage: 1,
    phase: 'map',
    lives: asc.lives,
    maxLives: asc.lives,
    gold,
    bonusStack,
    deck,
    gildedCards,
    cardTags,
    bannedRanks,
    bannedSuits,
    poisonQueue: [],
    squad,
    relics: [],
    items,
    actStages: { ...a1.stages, ...a2.stages, ...a3.stages },
    routeForks: { 1: a1.fork, 2: a2.fork, 3: a3.fork },
    nextStageTargetBoost: 0,
    retryCount: 0,
    stats: {
      stagesCleared: 0,
      handsPlayed: 0,
      handsWon: 0,
      opponentsKo: 0,
      biggestPot: 0,
      bestHandRank: 0,
      bestHandName: HAND_NAMES[0],
      goldEarned: gold,
      skillsUsed: 0,
      itemsUsed: 0,
      bossTriggers: 0,
      superHandsCount: 0,
      lowballWins: 0,
      hookWins: 0,
      bannedSkips: 0,
    },
  }
  for (const rid of relics) grantRelicToRun(run, rid)
  return run
}

export function currentStageKey(run: Pick<ChallengeRunState, 'act' | 'stage'>) {
  return `${run.act}-${run.stage}`
}

export function getEffectiveStageSpec(run: ChallengeRunState): ChallengeStageSpec {
  const base = run.selectedStage ?? run.actStages[currentStageKey(run)]
  const asc = getAscensionSpec(run.ascension)
  const actMult = asc.actTargetMult[base.act - 1]
  const mutators = base.mutators.slice()
  if (asc.extraHeavyAnte && !mutators.includes('heavy_ante')) mutators.push('heavy_ante')
  if (asc.extraAct3HighBar && base.act === 3 && !mutators.includes('high_bar')) mutators.push('high_bar')
  const boost = 1 + run.nextStageTargetBoost
  const rawTarget = Math.round((base.targetChips * actMult * boost) / 50) * 50
  // Guarantee a meaningful real profit above effective start stack so bonus stack never shrinks a stage to a 1-blind win!
  const startStack = computeEffectiveStartStack(run)
  const actProfitScale = [1, 1.35, 1.75][base.act - 1]
  const minProfitBase = base.kind === 'boss' ? 1250 : base.kind === 'elite' ? 950 : 700
  const minProfit = Math.round((minProfitBase * actProfitScale * actMult * boost) / 50) * 50
  const targetChips = Math.max(rawTarget, startStack + minProfit)
  const bots = base.bots.map((b) => ({
    ...b,
    stackMult: Number((b.stackMult * asc.enemyStackMult).toFixed(2)),
  }))
  return { ...base, mutators, targetChips, bots }
}

// === Synergy-Weighted Shop & Rewards ===
function collectBuildTags(run: Pick<ChallengeRunState, 'squad' | 'relics' | 'items'>): Map<SynergyTag, number> {
  const counts = new Map<SynergyTag, number>()
  const add = (tags?: readonly SynergyTag[], weight = 1) => {
    if (!tags) return
    for (const t of tags) counts.set(t, (counts.get(t) ?? 0) + weight)
  }
  for (const j of run.squad) add(getChallengeJokerSpec(j.id).tags, 2)
  for (const r of run.relics) add(CHALLENGE_RELICS[r]?.tags, 2)
  for (const it of run.items) add(CHALLENGE_ITEMS[it]?.tags, 1)
  return counts
}

function pickWeightedBySynergy<T extends string>(
  run: { rngState: number },
  pool: readonly T[],
  count: number,
  getTags: (id: T) => readonly SynergyTag[] | undefined,
  buildTags: Map<SynergyTag, number>,
): T[] {
  const remaining = pool.slice()
  const picked: T[] = []
  while (picked.length < count && remaining.length > 0) {
    const weights = remaining.map((id) => {
      let w = 1
      const tags = getTags(id)
      if (tags) {
        for (const t of tags) {
          const score = buildTags.get(t) ?? 0
          if (score > 0) w += 1.45 * Math.min(3, score)
        }
      }
      return w
    })
    const total = weights.reduce((a, b) => a + b, 0)
    let roll = nextRand(run) * total
    let idx = remaining.length - 1
    for (let i = 0; i < remaining.length; i++) {
      roll -= weights[i]
      if (roll <= 0) {
        idx = i
        break
      }
    }
    picked.push(remaining.splice(idx, 1)[0])
  }
  return picked
}

export function shopPriceMult(run: ChallengeRunState): number {
  let mult = getAscensionSpec(run.ascension).shopPriceMult
  if (run.relics.includes('vip_card')) mult *= 0.75
  const goldJoker = run.squad.find((j) => j.id === 'ch_gold')
  if (goldJoker) {
    const disc = getChallengeJokerSpec('ch_gold').params?.shopDiscount?.[goldJoker.level - 1] ?? 0.8
    mult *= disc
  }
  return Math.max(0.65, mult)
}

/** Immediately recalculates unsold prices and free reroll status in the currently open shop (e.g., right after buying VIP Card or Sun Merchant!). */
function repriceCurrentShop(run: ChallengeRunState) {
  const s = run.shop
  if (!s) return
  const pm = shopPriceMult(run)
  for (const o of s.jokers) {
    if (!o.sold) o.price = Math.round((getChallengeJokerSpec(o.id).price * pm) / 5) * 5
  }
  for (const o of s.relics) {
    if (!o.sold) o.price = Math.round((CHALLENGE_RELICS[o.id].price * pm) / 5) * 5
  }
  for (const o of s.items) {
    if (!o.sold) o.price = Math.round((CHALLENGE_ITEMS[o.id].price * pm) / 5) * 5
  }
  const goldLv2 = run.squad.some((j) => j.id === 'ch_gold' && j.level >= 2)
  if ((run.relics.includes('vip_card') || goldLv2) && !s.freeRerollAvailable && s.rerollCost <= Math.round((40 * getAscensionSpec(run.ascension).shopPriceMult) / 5) * 5) {
    s.freeRerollAvailable = true
    s.rerollCost = 0
  } else if (s.rerollCost > 0) {
    s.rerollCost = Math.max(15, Math.round((s.rerollCost * (pm / getAscensionSpec(run.ascension).shopPriceMult)) / 5) * 5)
  }
  s.trimPrice = Math.round(((35 + s.trimUsed * 10) * pm) / 5) * 5
  s.suitPrice = Math.round(((55 + s.suitUsed * 15) * pm) / 5) * 5
  s.gildPrice = Math.round(((40 + s.gildUsed * 10) * pm) / 5) * 5
  s.banRankPrice = Math.round(((40 + run.bannedRanks.length * 15) * pm) / 5) * 5
  s.banSuitPrice = Math.round(((65 + run.bannedSuits.length * 30) * pm) / 5) * 5
  s.printPrice = Math.round(((50 + s.printUsed * 15) * pm) / 5) * 5
  s.wildPrice = Math.round((95 * pm) / 5) * 5
  s.tagPrice = Math.round(((45 + s.tagUsed * 10) * pm) / 5) * 5
  s.healPrice = Math.round((115 * pm) / 5) * 5
}

export function generateShop(run: ChallengeRunState): ShopStock {
  const pm = shopPriceMult(run)
  const buildTags = collectBuildTags(run)
  const ownedJokers = new Set(run.squad.map((j) => j.id))
  const availJokers = allChallengeJokerIds().filter((id) => !ownedJokers.has(id))
  const jokers = pickWeightedBySynergy(
    run,
    availJokers,
    4,
    (id) => getChallengeJokerSpec(id).tags,
    buildTags,
  ).map((id) => ({
    id,
    price: Math.round((getChallengeJokerSpec(id).price * pm) / 5) * 5,
    sold: false,
  }))

  const ownedRelics = new Set(run.relics)
  const availRelics = (Object.keys(CHALLENGE_RELICS) as ChallengeRelicId[]).filter((id) => !ownedRelics.has(id))
  const relics = pickWeightedBySynergy(
    run,
    availRelics,
    4,
    (id) => CHALLENGE_RELICS[id].tags,
    buildTags,
  ).map((id) => ({
    id,
    price: Math.round((CHALLENGE_RELICS[id].price * pm) / 5) * 5,
    sold: false,
  }))

  const availItems = Object.keys(CHALLENGE_ITEMS) as ChallengeItemId[]
  const items = pickWeightedBySynergy(
    run,
    availItems,
    3,
    (id) => CHALLENGE_ITEMS[id].tags,
    buildTags,
  ).map((id) => ({
    id,
    price: Math.round((CHALLENGE_ITEMS[id].price * pm) / 5) * 5,
    sold: false,
  }))

  const goldLv2 = run.squad.some((j) => j.id === 'ch_gold' && j.level >= 2)
  const freeFirstReroll = run.relics.includes('vip_card') || goldLv2

  return {
    jokers,
    relics,
    items,
    rerollCost: freeFirstReroll ? 0 : Math.round((30 * pm) / 5) * 5,
    freeRerollAvailable: freeFirstReroll,
    trimPrice: Math.round((35 * pm) / 5) * 5,
    trimUsed: 0,
    suitPrice: Math.round((55 * pm) / 5) * 5,
    suitUsed: 0,
    gildPrice: Math.round((40 * pm) / 5) * 5,
    gildUsed: 0,
    banRankPrice: Math.round(((40 + run.bannedRanks.length * 15) * pm) / 5) * 5,
    banSuitPrice: Math.round(((65 + run.bannedSuits.length * 30) * pm) / 5) * 5,
    printPrice: Math.round((50 * pm) / 5) * 5,
    printUsed: 0,
    wildPrice: Math.round((95 * pm) / 5) * 5,
    wildBought: false,
    tagPrice: Math.round((45 * pm) / 5) * 5,
    tagUsed: 0,
    healPrice: Math.round((115 * pm) / 5) * 5,
    healBought: false,
  }
}

export function generateStageRewards(run: ChallengeRunState, stage: ChallengeStageSpec): RewardOption[] {
  const options: RewardOption[] = []
  const buildTags = collectBuildTags(run)
  const ownedRelics = new Set(run.relics)
  const availRelics = (Object.keys(CHALLENGE_RELICS) as ChallengeRelicId[]).filter((id) => !ownedRelics.has(id))
  const ownedJokers = new Set(run.squad.map((j) => j.id))
  const availJokers = allChallengeJokerIds().filter((id) => !ownedJokers.has(id))

  if (availRelics.length && run.relics.length < MAX_RELICS) {
    const preferred = stage.guaranteesRelicReward
      ? availRelics.filter((r) => CHALLENGE_RELICS[r].rarity !== 'common')
      : availRelics
    const r = pickWeightedBySynergy(
      run,
      preferred.length ? preferred : availRelics,
      1,
      (id) => CHALLENGE_RELICS[id].tags,
      buildTags,
    )[0]
    const spec = CHALLENGE_RELICS[r]
    options.push({
      kind: 'relic',
      id: r,
      title: `秘技 · ${spec.name}`,
      subtitle: `[${spec.verb}] ${spec.text}`,
      rarity: spec.rarity,
    })
  }

  if (availJokers.length && run.squad.length < MAX_SQUAD_JOKERS) {
    const j = pickWeightedBySynergy(
      run,
      availJokers,
      1,
      (id) => getChallengeJokerSpec(id).tags,
      buildTags,
    )[0]
    const spec = getChallengeJokerSpec(j)
    options.push({
      kind: 'joker',
      id: j,
      title: `小丑 · ${spec.name}`,
      subtitle: `[${spec.verb}] ${spec.text}`,
      rarity: spec.rarity,
    })
  }

  const itemId = pickWeightedBySynergy(
    run,
    Object.keys(CHALLENGE_ITEMS) as ChallengeItemId[],
    1,
    (id) => CHALLENGE_ITEMS[id].tags,
    buildTags,
  )[0]
  const itemSpec = CHALLENGE_ITEMS[itemId]
  if (run.items.length < MAX_ITEM_SLOTS) {
    options.push({
      kind: 'item',
      id: itemId,
      title: `老千道具 · ${itemSpec.name}`,
      subtitle: `[${itemSpec.verb}] ${itemSpec.text}`,
      rarity: itemSpec.rarity,
    })
  }

  const goldAmt = stage.kind === 'boss' ? 105 : stage.kind === 'elite' ? 85 : 65
  options.push({
    kind: 'gold',
    gold: goldAmt,
    title: `黑金战利品 +${goldAmt}`,
    subtitle: '存进黑市做禁抽、印牌、买鬼牌或招募核心小丑。',
    rarity: 'common',
  })

  // Guarantee 3 meaningful choices even when Joker/Relic/Item slots are full!
  if (options.length < 3) {
    const upgradable = run.squad.find((j) => j.level < 2)
    if (upgradable) {
      const sp = getChallengeJokerSpec(upgradable.id)
      options.push({
        kind: 'upgrade',
        id: upgradable.id,
        title: `免费觉醒 · ${sp.name} Lv.2`,
        subtitle: sp.goldText,
        rarity: 'legendary',
      })
    }
  }
  if (options.length < 3 && run.bannedRanks.length < MAX_BANNED_RANKS) {
    const nextRank = [...RANKS].find((r) => !run.bannedRanks.includes(r))
    if (nextRank) {
      options.push({
        kind: 'ban_rank',
        id: nextRank,
        title: `免费禁抽点数 · ${rankLabel(nextRank + 's')}`,
        subtitle: `仅你自己永不再抽到 ${rankLabel(nextRank + 's')}（对手照常抽到）！`,
        rarity: 'rare',
      })
    }
  }
  if (options.length < 3) {
    // Pick highest non-wild card that does not already carry both tags!
    const nonWildSorted = [...new Set(run.deck.filter((c) => !isWildCard(c)))].sort(
      (a, b) => RANKS.indexOf(b[0]) - RANKS.indexOf(a[0]),
    )
    const targetCard =
      nonWildSorted.find((c) => (run.cardTags[c]?.length ?? 0) < 2) ?? highestNonWildCard(run.deck)
    const nextTag: ChallengeCardTag = run.cardTags[targetCard]?.includes('dual_suit')
      ? 'float_rank'
      : 'dual_suit'
    options.push({
      kind: 'print_tag',
      id: `${targetCard}:${nextTag}`,
      title: `免费印牌贴标 · ${cardText(targetCard)}`,
      subtitle: `永久印入 1 张仅你能抽到的 ${cardText(targetCard)} 并附魔「${nextTag === 'dual_suit' ? '双花色' : '浮动 ±1'}」。`,
      rarity: 'rare',
    })
  }
  if (options.length < 3) {
    options.push({
      kind: 'extra_stack',
      gold: 250,
      title: '永久本金扩容 +250',
      subtitle: '此后每关起始筹码永久 +250，轻松应对后期高压升盲！',
      rarity: 'rare',
    })
  }

  return options.slice(0, 3)
}

function addJokerToSquad(run: ChallengeRunState, id: ChallengeJokerId) {
  run.squad.push({ id, level: 1, wait: 0 })
  const spec = getChallengeJokerSpec(id)
  if (spec.params?.wildInject) {
    addWildToDeck(run, spec.params.wildInject[0])
  }
}

export function grantRelicToRun(run: ChallengeRunState, id: ChallengeRelicId) {
  if (run.relics.includes(id) || run.relics.length >= MAX_RELICS) return
  run.relics.push(id)
  if (id === 'slim_box') {
    for (let k = 0; k < 4 && run.deck.length > MIN_DECK_SIZE; k++) {
      dropLowestUntaggedNonWild(run)
    }
  } else if (id === 'wild_amulet') {
    addWildToDeck(run, 1)
  } else if (id === 'print_press') {
    pushPrintedCard(run, highestNonWildCard(run.deck))
  } else if (id === 'gadget_pouch') {
    if (run.items.length < MAX_ITEM_SLOTS) {
      run.items.push(pickOne(run, Object.keys(CHALLENGE_ITEMS) as ChallengeItemId[]))
    }
  }
}

export function applyRewardChoice(run: ChallengeRunState, index: number): string {
  const opt = run.rewardOptions?.[index]
  if (!opt) return '奖励选项无效'
  let msg = ''
  if (opt.kind === 'relic' && opt.id) {
    const rid = opt.id as ChallengeRelicId
    if (!run.relics.includes(rid) && run.relics.length < MAX_RELICS) {
      grantRelicToRun(run, rid)
      msg = `获得秘技护符「${CHALLENGE_RELICS[rid].name}」`
    } else {
      run.gold += 65
      run.stats.goldEarned += 65
      msg = '秘技已满，折算 +65 黑金'
    }
  } else if (opt.kind === 'joker' && opt.id) {
    const jid = opt.id as ChallengeJokerId
    if (run.squad.length < MAX_SQUAD_JOKERS && !run.squad.some((j) => j.id === jid)) {
      addJokerToSquad(run, jid)
      msg = `招募玩法小丑「${getChallengeJokerSpec(jid).name}」`
    } else {
      run.gold += 65
      run.stats.goldEarned += 65
      msg = '阵容已满，折算 +65 黑金'
    }
  } else if (opt.kind === 'item' && opt.id) {
    const iid = opt.id as ChallengeItemId
    if (run.items.length < MAX_ITEM_SLOTS) {
      run.items.push(iid)
      msg = `获得老千道具「${CHALLENGE_ITEMS[iid].name}」`
    } else {
      run.gold += 40
      run.stats.goldEarned += 40
      msg = '道具袋已满，折算 +40 黑金'
    }
  } else if (opt.kind === 'upgrade' && opt.id) {
    const target = run.squad.find((j) => j.id === opt.id && j.level < 2) ?? run.squad.find((j) => j.level < 2)
    if (target) {
      target.level = 2
      const sp = getChallengeJokerSpec(target.id)
      if (sp.params?.wildInject) addWildToDeck(run, sp.params.wildInject[1])
      msg = `免费觉醒：「${sp.name}」升至 Lv.2 鎏金！`
    } else {
      run.gold += 80
      run.stats.goldEarned += 80
      msg = '全队满级，折算 +80 黑金'
    }
  } else if (opt.kind === 'ban_rank' && opt.id) {
    if (!run.bannedRanks.includes(opt.id) && run.bannedRanks.length < MAX_BANNED_RANKS) {
      run.bannedRanks.push(opt.id)
      msg = `免费禁抽点数 ${rankLabel(opt.id + 's')}！`
    } else {
      run.gold += 65
      run.stats.goldEarned += 65
      msg = '禁抽已满，折算 +65 黑金'
    }
  } else if (opt.kind === 'print_tag' && opt.id) {
    const [cardId, rawTag] = opt.id.split(':')
    const tag: ChallengeCardTag = rawTag === 'float_rank' ? 'float_rank' : 'dual_suit'
    pushPrintedCard(run, cardId)
    addTagToCard(run, cardId, tag)
    msg = `免费印入 ${cardText(cardId)} 并贴上「${tag === 'float_rank' ? '浮动 ±1' : '双花色'}」标签！`
  } else if (opt.kind === 'extra_stack') {
    const add = opt.gold ?? 250
    run.bonusStack += add
    msg = `每关起始本金永久 +${add}！`
  } else if (opt.kind === 'gold' && opt.gold) {
    run.gold += opt.gold
    run.stats.goldEarned += opt.gold
    msg = `收入 +${opt.gold} 黑金币`
  }
  run.rewardOptions = undefined
  run.shop = generateShop(run)
  run.phase = 'shop'
  return msg
}

export function advanceToNextStage(run: ChallengeRunState) {
  run.shop = undefined
  run.selectedStage = undefined
  run.activeEventId = undefined
  run.lastEventResult = undefined
  if (run.stage < 3) {
    run.stage = (run.stage + 1) as 1 | 2 | 3
  } else if (run.act < 3) {
    run.act = (run.act + 1) as 1 | 2 | 3
    run.stage = 1
  } else {
    run.phase = 'victory'
    return
  }
  run.phase = 'map'
}

export function chooseRouteOption(run: ChallengeRunState, routeIdx: number): boolean {
  if (run.stage !== 2 || run.selectedStage) return false
  const fork = run.routeForks[run.act]
  const opt = fork?.[routeIdx]
  if (!opt) return false
  if (opt.kind === 'stage' && opt.stageSpec) {
    run.selectedStage = opt.stageSpec
    run.phase = 'table'
    return true
  }
  if (opt.kind === 'event' && opt.eventId) {
    run.activeEventId = opt.eventId
    run.phase = 'event'
    return true
  }
  return false
}

export function resolveMysteryEvent(run: ChallengeRunState, choiceId: string): string {
  const id = run.activeEventId
  if (!id) return '当前没有奇遇事件'
  let summary = ''

  if (id === 'devil_bargain') {
    if (choiceId === 'blood_wild' && run.lives > 1 && run.deck.filter(isWildCard).length < MAX_WILD_CARDS) {
      run.lives -= 1
      const before = run.deck.filter(isWildCard).length
      addWildToDeck(run, 2)
      const added = run.deck.filter(isWildCard).length - before
      summary = `献祭 1 枚火漆命，牌库注入 ${added} 张万能鬼牌（★）！`
    } else if (choiceId === 'double_stakes' && run.relics.length < MAX_RELICS) {
      run.nextStageTargetBoost += 0.18
      run.gold += 160
      run.stats.goldEarned += 160
      const avail = (Object.keys(CHALLENGE_RELICS) as ChallengeRelicId[]).filter((r) => !run.relics.includes(r))
      if (avail.length) {
        const picked = pickOne(run, avail)
        grantRelicToRun(run, picked)
        summary = `接受豪赌：+160 黑金，获得秘技「${CHALLENGE_RELICS[picked].name}」（下关目标 +18%）`
      } else {
        summary = '接受豪赌：+160 黑金（下关目标 +18%）'
      }
    } else {
      run.gold += 50
      run.stats.goldEarned += 50
      if (run.items.length < MAX_ITEM_SLOTS) {
        const it = pickOne(run, Object.keys(CHALLENGE_ITEMS) as ChallengeItemId[])
        run.items.push(it)
        summary = `拒绝血契，获赠「${CHALLENGE_ITEMS[it].name}」与 +50 黑金`
      } else {
        summary = '拒绝血契，收获 +50 黑金'
      }
    }
  } else if (id === 'dealer_blackbox') {
    if (choiceId === 'ban_two_lows' && run.bannedRanks.length < MAX_BANNED_RANKS) {
      const added: string[] = []
      for (const r of [...RANKS]) {
        if (run.bannedRanks.length >= MAX_BANNED_RANKS || added.length >= 2) break
        if (!run.bannedRanks.includes(r)) {
          run.bannedRanks.push(r)
          added.push(rankLabel(r + 's'))
        }
      }
      summary = `私密禁抽令生效：你自己永不再抽到 ${added.join('、')}（对手照常抽到）！`
    } else if (choiceId === 'mystery_relic' && run.gold >= 65 && run.relics.length < MAX_RELICS) {
      run.gold -= 65
      const avail = (Object.keys(CHALLENGE_RELICS) as ChallengeRelicId[]).filter(
        (r) => !run.relics.includes(r) && CHALLENGE_RELICS[r].rarity !== 'common',
      )
      const fallback = (Object.keys(CHALLENGE_RELICS) as ChallengeRelicId[]).filter((r) => !run.relics.includes(r))
      const pool = avail.length ? avail : fallback
      if (pool.length) {
        const picked = pickOne(run, pool)
        grantRelicToRun(run, picked)
        summary = `开启黑箱：获得秘技「${CHALLENGE_RELICS[picked].name}」！`
      } else {
        summary = '黑箱空空如也'
      }
    } else {
      const got: string[] = []
      for (let k = 0; k < 2 && run.items.length < MAX_ITEM_SLOTS; k++) {
        const it = pickOne(run, Object.keys(CHALLENGE_ITEMS) as ChallengeItemId[])
        run.items.push(it)
        got.push(CHALLENGE_ITEMS[it].name)
      }
      if (!got.length) {
        run.gold += 60
        run.stats.goldEarned += 60
        summary = '道具袋已满，改领 +60 黑金'
      } else {
        summary = `获得老千道具：${got.join('、')}`
      }
    }
  } else if (id === 'midnight_forge') {
    if (choiceId === 'print_aces' && run.deck.length < MAX_DECK_SIZE - 1) {
      const top = highestNonWildCard(run.deck)
      run.deck.push(top, top)
      summary = `午夜印刷机轰鸣：永久印入 2 张 ${cardText(top)}（冲向同花五条！）`
    } else if (choiceId === 'enchant_highs') {
      const highs = run.deck
        .filter((c) => !isWildCard(c))
        .sort((a, b) => RANKS.indexOf(b[0]) - RANKS.indexOf(a[0]))
      const tagged: Card[] = []
      for (const c of highs) {
        if (tagged.includes(c)) continue
        addTagToCard(run, c, 'dual_suit')
        addTagToCard(run, c, 'float_rank')
        tagged.push(c)
        if (tagged.length >= 3) break
      }
      summary = `批量贴标完成：${tagged.map(cardText).join(' ')} 获得双花色与浮动±1！`
    } else {
      const removed: Card[] = []
      for (let k = 0; k < 4 && run.deck.length > MIN_DECK_SIZE; k++) {
        const nonWild = run.deck.filter((c) => !isWildCard(c))
        if (!nonWild.length) break
        const low = nonWild.sort((a, b) => RANKS.indexOf(a[0]) - RANKS.indexOf(b[0]))[0]
        const idx = run.deck.indexOf(low)
        if (idx >= 0) {
          run.deck.splice(idx, 1)
          removed.push(low)
        }
      }
      summary = `永久销毁废牌：${removed.map(cardText).join(' ') || '无'}`
    }
  } else if (id === 'alley_oracle') {
    if (choiceId === 'free_upgrade') {
      const cand = run.squad.find((j) => j.level < 2)
      if (cand) {
        cand.level = 2
        const spec = getChallengeJokerSpec(cand.id)
        if (spec.params?.wildInject) {
          for (let i = 0; i < spec.params.wildInject[1] && run.deck.length < MAX_DECK_SIZE; i++) {
            run.deck.push(WILD_CARD)
          }
        }
        summary = `神谕觉醒：「${spec.name}」升至 Lv.2 鎏金！`
      } else {
        run.gold += 80
        run.stats.goldEarned += 80
        summary = '全队已满级，改领 +80 黑金'
      }
    } else if (choiceId === 'heal_life') {
      if (run.lives < run.maxLives) {
        run.lives += 1
        summary = '重铸火漆，恢复 +1 火漆命'
      } else {
        run.gold += 95
        run.stats.goldEarned += 95
        summary = '火漆满状态，获赠 +95 黑金'
      }
    } else {
      const owned = new Set(run.squad.map((j) => j.id))
      const avail = allChallengeJokerIds().filter((j) => !owned.has(j))
      if (avail.length && run.squad.length < MAX_SQUAD_JOKERS) {
        const picked = pickOne(run, avail)
        addJokerToSquad(run, picked)
        summary = `招募新玩法小丑「${getChallengeJokerSpec(picked).name}」`
      } else {
        run.gold += 100
        run.stats.goldEarned += 100
        summary = '阵容已满，折算 +100 黑金'
      }
    }
  }

  run.lastEventResult = summary
  run.activeEventId = undefined
  run.shop = generateShop(run)
  run.phase = 'shop'
  return summary
}

// === Black Market Shop Actions (Including Ban Rank, Ban Suit, Print, Wild, Tag!) ===
export function shopUpgradeCost(run: ChallengeRunState): number {
  return Math.round((85 * shopPriceMult(run)) / 5) * 5
}

export function shopBuyJoker(run: ChallengeRunState, idx: number): string | undefined {
  const offer = run.shop?.jokers[idx]
  if (!offer || offer.sold) return '该小丑已售出'
  if (run.squad.length >= MAX_SQUAD_JOKERS) return `小丑槽位已满（最多 ${MAX_SQUAD_JOKERS} 张），请先解雇再招募`
  if (run.gold < offer.price) return '黑金币不足'
  run.gold -= offer.price
  offer.sold = true
  addJokerToSquad(run, offer.id)
  if (offer.id === 'ch_gold') repriceCurrentShop(run)
  return undefined
}

export function shopUpgradeJoker(run: ChallengeRunState, squadIdx: number): string | undefined {
  const j = run.squad[squadIdx]
  if (!j) return '未找到小丑'
  if (j.level >= 2) return '已达满级 Lv.2'
  const cost = shopUpgradeCost(run)
  if (run.gold < cost) return `需要 ${cost} 黑金币`
  run.gold -= cost
  j.level = 2
  const spec = getChallengeJokerSpec(j.id)
  if (spec.params?.wildInject) addWildToDeck(run, spec.params.wildInject[1])
  if (j.id === 'ch_gold') repriceCurrentShop(run)
  return undefined
}

export function shopDismissJoker(run: ChallengeRunState, squadIdx: number): string | undefined {
  if (run.squad.length <= 1) return '至少保留 1 张小丑'
  const j = run.squad[squadIdx]
  if (!j) return '未找到小丑'
  const refund = j.level === 2 ? 75 : 40
  run.squad.splice(squadIdx, 1)
  run.gold += refund
  // Prevent buy-and-immediately-dismiss wild-card farming!
  if (j.id === 'ch_wild_joker') {
    const wIdx = run.deck.indexOf(WILD_CARD)
    if (wIdx >= 0) run.deck.splice(wIdx, 1)
  }
  if (j.id === 'ch_gold') repriceCurrentShop(run)
  return undefined
}

export function shopBuyRelic(run: ChallengeRunState, idx: number): string | undefined {
  const offer = run.shop?.relics[idx]
  if (!offer || offer.sold) return '该秘技已售出'
  if (run.relics.length >= MAX_RELICS) return `秘技护符已满（最多 ${MAX_RELICS} 件），可先出售旧秘技`
  if (run.gold < offer.price) return '黑金币不足'
  run.gold -= offer.price
  offer.sold = true
  grantRelicToRun(run, offer.id)
  if (offer.id === 'vip_card') repriceCurrentShop(run)
  return undefined
}

export function shopSellRelic(run: ChallengeRunState, relicIdx: number): string | undefined {
  const id = run.relics[relicIdx]
  if (!id) return '未找到秘技护符'
  const refund = Math.round((CHALLENGE_RELICS[id].price * 0.5) / 5) * 5
  run.relics.splice(relicIdx, 1)
  run.gold += refund
  if (id === 'vip_card') repriceCurrentShop(run)
  return undefined
}

export function shopBuyItem(run: ChallengeRunState, idx: number): string | undefined {
  const offer = run.shop?.items[idx]
  if (!offer || offer.sold) return '该道具已售出'
  if (run.items.length >= MAX_ITEM_SLOTS) return `道具袋已满（上限 ${MAX_ITEM_SLOTS} 格）`
  if (run.gold < offer.price) return '黑金币不足'
  run.gold -= offer.price
  offer.sold = true
  run.items.push(offer.id)
  return undefined
}

export function shopReroll(run: ChallengeRunState): string | undefined {
  if (!run.shop) return '黑市未开启'
  const cost = run.shop.rerollCost
  if (run.gold < cost) return '黑金币不足'
  run.gold -= cost
  const prev = run.shop
  const next = generateShop(run)
  next.rerollCost = cost === 0 ? Math.round((30 * shopPriceMult(run)) / 5) * 5 : cost + 15
  next.freeRerollAvailable = false
  next.trimUsed = prev.trimUsed
  next.trimPrice = prev.trimPrice
  next.suitUsed = prev.suitUsed
  next.suitPrice = prev.suitPrice
  next.gildUsed = prev.gildUsed
  next.gildPrice = prev.gildPrice
  next.printUsed = prev.printUsed
  next.printPrice = prev.printPrice
  next.wildBought = prev.wildBought
  next.wildPrice = prev.wildPrice
  next.tagUsed = prev.tagUsed
  next.tagPrice = prev.tagPrice
  next.healBought = prev.healBought
  run.shop = next
  return undefined
}

/** Merchant exclusive service: Ban a rank for ONLY yourself (opponents & board still draw it!). */
export function shopBanRank(run: ChallengeRunState, rank: string): string | undefined {
  if (!run.shop) return '黑市未开启'
  if (!RANKS.includes(rank)) return '点数无效'
  if (run.bannedRanks.includes(rank)) return '已禁抽该点数'
  if (run.bannedRanks.length >= MAX_BANNED_RANKS) return `最多禁抽 ${MAX_BANNED_RANKS} 个点数`
  if (run.gold < run.shop.banRankPrice) return '黑金币不足'
  run.gold -= run.shop.banRankPrice
  run.bannedRanks.push(rank)
  run.shop.banRankPrice = Math.round(((40 + run.bannedRanks.length * 15) * shopPriceMult(run)) / 5) * 5
  return undefined
}

/** Merchant exclusive service: Ban a suit for ONLY yourself (opponents & board still draw it!). */
export function shopBanSuit(run: ChallengeRunState, suit: string): string | undefined {
  if (!run.shop) return '黑市未开启'
  if (!SUITS.includes(suit)) return '花色无效'
  if (run.bannedSuits.includes(suit)) return '已禁抽该花色'
  if (run.bannedSuits.length >= MAX_BANNED_SUITS) return `最多禁抽 ${MAX_BANNED_SUITS} 种花色`
  if (run.gold < run.shop.banSuitPrice) return '黑金币不足'
  run.gold -= run.shop.banSuitPrice
  run.bannedSuits.push(suit)
  run.shop.banSuitPrice = Math.round(((65 + run.bannedSuits.length * 30) * shopPriceMult(run)) / 5) * 5
  return undefined
}

/** Merchant service: Permanently clone a card into the shoe (`印牌` — unlocks Five of a Kind / Flush Five!). */
export function shopPrintCard(run: ChallengeRunState, card: Card): string | undefined {
  if (!run.shop) return '黑市未开启'
  if (!run.deck.includes(card) || isWildCard(card)) return '请选择牌库中的非鬼牌'
  if (run.gold < run.shop.printPrice) return '黑金币不足'
  run.gold -= run.shop.printPrice
  pushPrintedCard(run, card)
  run.shop.printUsed += 1
  run.shop.printPrice += 15
  return undefined
}

/** Merchant service: Inject a real Wild Joker (`W*`) into the shoe! */
export function shopAddWild(run: ChallengeRunState): string | undefined {
  if (!run.shop) return '黑市未开启'
  if (run.shop.wildBought) return '每座黑市限塞 1 张万能鬼牌'
  if (run.deck.filter(isWildCard).length >= MAX_WILD_CARDS) return `牌库鬼牌已达上限（${MAX_WILD_CARDS} 张）`
  if (run.gold < run.shop.wildPrice) return '黑金币不足'
  run.gold -= run.shop.wildPrice
  addWildToDeck(run, 1)
  run.shop.wildBought = true
  return undefined
}

/** Merchant service: Permanently enchant a card with `dual_suit` or `float_rank` (`贴标`). */
export function shopTagCard(run: ChallengeRunState, card: Card, tag: ChallengeCardTag): string | undefined {
  if (!run.shop) return '黑市未开启'
  if (tag !== 'dual_suit' && tag !== 'float_rank') return '标签类型无效，仅支持 dual_suit / float_rank'
  if (!run.deck.includes(card) || isWildCard(card)) return '请选择牌库中的非鬼牌'
  if (run.cardTags[card]?.includes(tag)) return '该牌已贴有此标签'
  if (run.gold < run.shop.tagPrice) return '黑金币不足'
  run.gold -= run.shop.tagPrice
  addTagToCard(run, card, tag)
  run.shop.tagUsed += 1
  run.shop.tagPrice += 10
  return undefined
}

export function shopTrimCard(run: ChallengeRunState, card: Card): string | undefined {
  if (!run.shop) return '黑市未开启'
  if (run.deck.length <= MIN_DECK_SIZE) return `牌库已达最小张数（${MIN_DECK_SIZE} 张）`
  if (run.gold < run.shop.trimPrice) return '黑金币不足'
  const idx = run.deck.indexOf(card)
  if (idx === -1) return '牌库中未找到此牌'
  run.gold -= run.shop.trimPrice
  run.deck.splice(idx, 1)
  run.gildedCards = run.gildedCards.filter((c) => c !== card)
  run.shop.trimUsed += 1
  run.shop.trimPrice += 10
  return undefined
}

export function shopPurgeSuit(run: ChallengeRunState, keepSuit: string): string | undefined {
  if (!run.shop) return '黑市未开启'
  if (run.deck.length <= MIN_DECK_SIZE) return `牌库已达最小张数（${MIN_DECK_SIZE} 张）`
  if (run.gold < run.shop.suitPrice) return '黑金币不足'
  const others = run.deck.filter((c) => !isWildCard(c) && c[1] !== keepSuit)
  if (!others.length) return '已无可删异色牌'
  run.gold -= run.shop.suitPrice
  const toRemove = shuffleWith(run, others).slice(0, Math.min(3, run.deck.length - MIN_DECK_SIZE))
  for (const c of toRemove) {
    const idx = run.deck.indexOf(c)
    if (idx !== -1) run.deck.splice(idx, 1)
    run.gildedCards = run.gildedCards.filter((g) => g !== c)
  }
  run.shop.suitUsed += 1
  run.shop.suitPrice += 15
  return undefined
}

export function shopGildCard(run: ChallengeRunState, card: Card): string | undefined {
  if (!run.shop) return '黑市未开启'
  if (run.gildedCards.includes(card)) return '该牌已镀金'
  if (!run.deck.includes(card) || isWildCard(card)) return '牌库中未找到此牌'
  if (run.gold < run.shop.gildPrice) return '黑金币不足'
  run.gold -= run.shop.gildPrice
  run.gildedCards.push(card)
  run.shop.gildUsed += 1
  run.shop.gildPrice += 10
  return undefined
}

export function shopBuyLife(run: ChallengeRunState): string | undefined {
  if (!run.shop) return '黑市未开启'
  if (run.shop.healBought) return '每座黑市限补 1 枚火漆'
  if (run.lives >= run.maxLives) return '火漆命已满'
  if (run.gold < run.shop.healPrice) return '黑金币不足'
  run.gold -= run.shop.healPrice
  run.lives += 1
  run.shop.healBought = true
  return undefined
}

// === Live Stage Table Controller ===
const LULU_CROWN_RULES = [
  { id: 'dare', name: '王座威压 · 强制加戏', desc: '本手 Boss 翻后首次下注禁平跟！', stance: 'aggro' as const },
  { id: 'frost', name: '王座威压 · 绝对冰封', desc: '本手 Boss 翻牌首次下注即冻结加注！', stance: 'trap' as const },
  { id: 'steal', name: '王座威压 · 翻牌扒手', desc: '本手翻牌后 Boss 强行抽换你 1 张底牌！', stance: 'aggro' as const },
  { id: 'rewind', name: '王座威压 · 河牌逆流', desc: '本手 Boss 河牌落后时自动重洗河牌！', stance: 'trap' as const },
] as const

export interface LiveStageController {
  table: Table
  human: Player
  stage: ChallengeStageSpec
  maxHands: number
  bossTriggersThisStage: number
  useSquadSkill: (jokerId: ChallengeJokerId, target?: string | number) => string | undefined
  resolvePendingSkill: (choice: string) => string | undefined
  useItem: (slot: number, target?: string | number) => string | undefined
  playCurrentBot: () => void
  buildHud: () => ChallengeTableView
  finalizeStageIfDone: () => 'cleared' | 'life_lost' | 'run_lost' | 'run_won' | undefined
  getLastBonusNotes: () => string[]
  getEffectLog: () => EffectLogEntry[]
}

export function createLiveStageTable(
  run: ChallengeRunState,
  profile: Profile,
): LiveStageController {
  const stage = getEffectiveStageSpec(run)
  const startStack = computeEffectiveStartStack(run)
  let maxHands = computeStageMaxHands(run, stage)
  let riverMiracleUsed = false
  let phoenixSaveUsed = false
  let lowballActive = false
  let humanDareArmed = false
  let luluGoldOnFold = false
  let exclusiveBoard: Card[] = []
  let oracleCards: Card[] = []
  let radarSummary: string | undefined
  let extraPotBounty = 0
  let bloodFrenzyTriggered = false
  let bossPostflopTriggeredThisHand = false
  let turnRewindUsedThisHand = false
  let bossTriggersThisStage = 0
  let pendingSkill: ChallengePendingSkill | undefined
  let pyroUsesThisHand = 0
  let stageOutcome: ChallengeTableView['stageOutcome']
  let stageFinalized = false
  let lastBonusNotes: string[] = []
  let activeBuffs: string[] = []

  // Reset squad cooldowns at stage start (Gadget Pouch keeps everything at 0 too).
  for (const j of run.squad) j.wait = 0

  const botMeta = new Map<number, { persona: ChallengeBotPersonaId; bossPower?: BossPowerId; isBoss?: boolean }>()
  let tableRef!: Table

  const isAllowedForHuman = (c: Card): boolean => {
    if (isWildCard(c)) return true
    if (run.bannedRanks.includes(c[0])) return false
    if (run.bannedSuits.includes(c[1])) return false
    return true
  }

  const currentCrownRule = () => {
    if (stage.bossPowerId !== 'lulu_crown') return undefined
    const idx = Math.max(0, (tableRef?.hand || 1) - 1) % LULU_CROWN_RULES.length
    return LULU_CROWN_RULES[idx]
  }

  const currentHandMods = (): ChallengeHandMods =>
    computeHandMods(run.relics, run.squad, run.cardTags, {
      exclusiveBoard,
      invertShowdown: lowballActive,
    })

  const syncBuffs = () => {
    const buffs: string[] = []
    if (lowballActive) buffs.push('倒置审判（比小）')
    if (humanDareArmed) buffs.push('加戏就绪')
    const hooked = tableRef?.getHookedSeat()
    if (hooked !== undefined) {
      const target = tableRef.players.find((p) => p.seat === hooked)
      buffs.push(`套牢：${target?.name ?? '对手'}`)
    }
    if (exclusiveBoard.length) buffs.push(`独享公牌 ${exclusiveBoard.map(cardText).join(' ')}`)
    if (run.stashedCard) buffs.push(`袖口藏牌 ${cardText(run.stashedCard)}`)
    if (extraPotBounty > 0) buffs.push(`血月池 +${extraPotBounty}`)
    activeBuffs = buffs
    const meSeat = tableRef?.players.find((p) => !p.bot)
    if (tableRef && meSeat) refreshRadarOnly(tableRef, meSeat)
  }

  const humanHoleCount = (): number => {
    let n = 2
    const third = run.squad.find((j) => j.id === 'ch_third_hand')
    if (third) {
      const ex = getChallengeJokerSpec('ch_third_hand').params?.extraHole
      n += ex ? ex[third.level - 1] : 1
    }
    if (run.relics.includes('extra_hole_charm')) n += 1
    return Math.min(5, n)
  }

  const extraFlopCards = (): number => {
    const sixth = run.squad.find((j) => j.id === 'ch_sixth_board')
    return sixth ? (getChallengeJokerSpec('ch_sixth_board').params?.extraFlop?.[sixth.level - 1] ?? 0) : 0
  }

  // Cap total extra community cards at +2 (max 7 board cards total) so landscape table layout never overflows!
  const extraRiverCards = (): number => {
    let n = 0
    const sixth = run.squad.find((j) => j.id === 'ch_sixth_board')
    if (sixth) n += getChallengeJokerSpec('ch_sixth_board').params?.extraRiver?.[sixth.level - 1] ?? 1
    if (run.relics.includes('extra_board_charm')) n += 1
    const maxAllowed = Math.max(0, 2 - extraFlopCards())
    return Math.min(maxAllowed, n)
  }

  let stashedDeliveredMsg: string | undefined
  let spadeConvertedCards: Card[] = []
  let poisonDeliveredLogs: { botName: string; card: Card }[] = []
  let xrayedBotIds = new Set<number>()
  let tempWildCardsThisHand = new Set<number>()

  const extraRiverRunouts = (): number => {
    const rt = run.squad.find((j) => j.id === 'ch_run_twice')
    return rt ? (getChallengeJokerSpec('ch_run_twice').params?.extraRunouts?.[rt.level - 1] ?? 1) : 0
  }

  let radarRescueUsedThisHand = false
  let luluRewardGrantedThisStage = false

  // Label copies before shuffling. The table holds only original cards, so
  // every board, peek, burn, bot draw and alternate river uses the same order.
  let drawOrder: { card: Card; personal: boolean }[] = []
  const customDeck = (fixed?: Card[]) => {
    const seen = new Set<Card>(run.printedOnly)
    const entries = (fixed ?? run.deck).map((card) => {
      const personal = isWildCard(card) || seen.has(card)
      seen.add(card)
      return { card, personal }
    })
    // Trimming changes only the player's choices. Keep the same 52 originals
    // in the same pre-shuffle order even after a trim or suit purge.
    const originals = fullStandardDeck().map((card) => ({ card, personal: false }))
    drawOrder = fixed ? entries : shuffleWith(run, [...originals, ...entries.filter((e) => e.personal)])
    return drawOrder.filter((entry) => !entry.personal).map((entry) => entry.card)
  }

  const humanDrawPile = (shared: Card[], initial = false) => {
    const remaining = new Set(shared)
    const owned = new Set(run.deck)
    const entries = drawOrder.filter(({ card, personal }) =>
      (initial || isAllowedForHuman(card)) &&
      (personal || (owned.has(card) && !run.printedOnly?.includes(card) && remaining.has(card))),
    )
    const cards = entries.map((entry) => entry.card)
    const take = (index: number) => {
      const [entry] = entries.splice(index, 1)
      const [card] = cards.splice(index, 1)
      if (entry.personal) {
        drawOrder.splice(drawOrder.indexOf(entry), 1)
        tableRef.logEffect({
          source: 'rule',
          title: isWildCard(card) ? '抽到万能鬼牌' : '抽到印牌副本',
          cue: { kind: isWildCard(card) ? 'wild' : 'copy' },
          bySeat: { [human.seat]: { detail: `仅你能抽到的 ${cardText(card)} 已入手`, private: true } },
          tone: 'gold',
        })
      } else {
        shared.splice(shared.indexOf(card), 1)
      }
      return card
    }
    return { cards, take }
  }

  const refreshRadarOnly = (t: Table, human: Player) => {
    const radar = run.squad.find((j) => j.id === 'ch_radar')
    if (!radar || human.folded || t.phase === 'preflop' || t.board.length < 1) return
    const check = t.cheatRadarCheck(human, currentHandMods())
    radarSummary = check.ahead
      ? `📡 领先全桌（当前 ${check.humanRank}）`
      : `📡 落后 ${check.strongerEnemies} 人（当前 ${check.humanRank}）`
  }

  const updateRadar = (t: Table, human: Player) => {
    const radar = run.squad.find((j) => j.id === 'ch_radar')
    if (!radar || human.folded || t.phase === 'preflop' || t.board.length < 1) return
    const check = t.cheatRadarCheck(human, currentHandMods())
    radarSummary = check.ahead
      ? `📡 领先全桌（当前 ${check.humanRank}）`
      : `📡 落后 ${check.strongerEnemies} 人（当前 ${check.humanRank}）`
    let extraNote = ''
    let redrawn = false
    if (!check.ahead && !radarRescueUsedThisHand && t.deckRemaining() >= 1) {
      radarRescueUsedThisHand = true
      // Auto-eject worst non-wild hole card for a fresh draw (Lv.2: 2-choose-1!)
      let wIdx = 0
      let bestLeave = -1
      const mods = currentHandMods()
      for (let i = 0; i < human.cards.length; i++) {
        if (isWildCard(human.cards[i])) continue
        const sc = evaluateChallengeHand(human.cards.filter((_, j) => j !== i), t.board, mods).score
        if (sc > bestLeave) {
          bestLeave = sc
          wIdx = i
        }
      }
      if (!isWildCard(human.cards[wIdx])) {
        const old = human.cards[wIdx]
        const fresh = t.cheatSwapHole(human, wIdx, '读心雷达·自救', radar.level >= 2, isAllowedForHuman)
        redrawn = true
        const recheck = t.cheatRadarCheck(human, currentHandMods())
        radarSummary = recheck.ahead
          ? `📡 自救反超！（${recheck.humanRank}）`
          : `📡 仍落后 ${recheck.strongerEnemies} 人（${recheck.humanRank}）`
        extraNote = ` · 触发预警自救 ${cardText(old)}→${cardText(fresh)}`
      }
    } else if (radar.level >= 2 && check.strongestBot && check.strongestBot.cards.length > 0) {
      extraNote = ` · 最强对手 ${check.strongestBot.name} 持有 ${cardText(check.strongestBot.cards[0])}`
    }
    t.logEffect({
      source: 'skill',
      title: '读心雷达',
      cue: { kind: redrawn ? 'redraw' : 'peek' },
      detail: `${radarSummary}${extraNote}`,
      delta: redrawn ? '预警自救' : check.ahead ? '领先' : `落后×${check.strongerEnemies}`,
      tone: check.ahead || extraNote.includes('反超') ? 'good' : 'info',
    })
  }

  const hooks: ChallengeEngineHooks = {
    bigBlind: () => stageBlindForHand(stage, Math.max(1, (tableRef?.hand || 0) + 1)).big,
    ante: () => {
      const big = stageBlindForHand(stage, Math.max(1, (tableRef?.hand || 0) + 1)).big
      const pct = stage.mutators.includes('heavy_ante') ? 0.5 : 0.2
      return Math.max(5, Math.round((big * pct) / 5) * 5)
    },
    customDeck,
    humanDrawPile,
    humanHandMods: () => currentHandMods(),
    forceDealerSeat: () => {
      if (run.squad.some((j) => j.id === 'ch_dealer_crown')) {
        return tableRef?.players.find((p) => !p.bot)?.seat
      }
      return undefined
    },
    holeCountFor: (p) => {
      if (!p.bot) return humanHoleCount()
      const meta = botMeta.get(p.id)
      const baseExtra = meta?.bossPower ? CHALLENGE_BOSSES[meta.bossPower]?.bossExtraHole ?? 0 : 0
      const asc4LuluExtra = meta?.bossPower === 'lulu_crown' && run.ascension >= 4 ? 1 : 0
      return 2 + baseExtra + asc4LuluExtra
    },
    customDealFor: (p, shared, count) => {
      if (p.bot) {
        const deck = shared
        const dealt: Card[] = []
        if (run.poisonQueue.length > 0) {
          const wanted = run.poisonQueue.shift()!
          // Pull exact card or same-tier card from deck (NEVER conjure a fake duplicate already held by human!)
          const dIdx = deck.indexOf(wanted)
          const wantHigh = RANKS.indexOf(wanted[0]) >= 9
          const fallbackIdx =
            dIdx >= 0
              ? dIdx
              : deck.findIndex(
                  (c) => !isWildCard(c) && (wantHigh ? RANKS.indexOf(c[0]) >= 9 : RANKS.indexOf(c[0]) <= 3),
                )
          const delivered = fallbackIdx >= 0 ? deck.splice(fallbackIdx, 1)[0] : undefined
          if (delivered) {
            dealt.push(delivered)
            poisonDeliveredLogs.push({ botName: p.name, card: delivered })
          }
        }
        dealt.push(...deck.splice(0, count - dealt.length))
        return dealt
      }

      // Human custom draw: Stash (`藏牌`) + Ban (`禁抽`) + Joint Must-Draw Solver (`必抽`) + Spade Magic!
      const { cards: deck, take } = humanDrawPile(shared, true)
      const dealt: Card[] = []
      let targetCount = count
      if (run.stashedCard) {
        const sc = run.stashedCard
        const isExtra = Boolean(run.stashedIsExtra)
        dealt.push(sc)
        if (isExtra) targetCount = Math.min(5, count + 1)
        stashedDeliveredMsg = isExtra
          ? `袖口暗袋 Lv.2 额外带入 ${cardText(sc)}（本手共 ${targetCount} 张底牌）`
          : `袖口暗袋带入跨手藏牌 ${cardText(sc)}`
        run.stashedCard = undefined
        run.stashedIsExtra = undefined
      }

      const pullAllowed = (pred?: (c: Card) => boolean): Card | undefined => {
        for (let i = 0; i < deck.length; i++) {
          const c = deck[i]
          if (!isAllowedForHuman(c)) {
            run.stats.bannedSkips++
            continue
          }
          if (!pred || pred(c)) return take(i)
        }
        return undefined
      }

      const needHearts = run.squad.find((j) => j.id === 'ch_heart')?.level === 2
        ? 2
        : run.squad.some((j) => j.id === 'ch_heart')
          ? 1
          : 0
      const needHigh = run.relics.includes('must_high_card')
      const needSuited = run.relics.includes('must_suited')
      const needConn = run.relics.includes('must_connected')

      // Joint pair solver when we still have >= 2 slots to fill and multiple must-draw constraints!
      if (dealt.length === 0 && targetCount >= 2 && (needSuited || needConn || needHearts > 0 || needHigh)) {
        const allowedIdxs: number[] = []
        for (let i = 0; i < deck.length; i++) {
          if (isAllowedForHuman(deck[i])) allowedIdxs.push(i)
        }
        const maxPossible = (needHearts > 0 ? 4 : 0) + (needHigh ? 3 : 0) + (needSuited ? 3 : 0) + (needConn ? 3 : 0)
        // Prefer natural non-wild pairs that hit maxPossible (so 1 wild in deck doesn't act as a 65% magnet!),
        // unless a wild was already naturally sitting at the very top of the shuffled deck (idx <= 1).
        const evalPair = (idxA: number, idxB: number) => {
          const ca = deck[idxA]
          const cb = deck[idxB]
          let score = 0
          const pairCards = [ca, cb]
          const hCount = pairCards.filter((c) => !isWildCard(c) && c[1] === 'h').length
          if (needHearts > 0) score += hCount >= needHearts ? 4 : hCount > 0 ? 2 : 0
          if (needHigh) score += pairCards.some((c) => isWildCard(c) || RANKS.indexOf(c[0]) >= 9) ? 3 : 0
          if (needSuited) score += isWildCard(ca) || isWildCard(cb) || ca[1] === cb[1] ? 3 : 0
          if (needConn) {
            score +=
              isWildCard(ca) || isWildCard(cb) || Math.abs(RANKS.indexOf(ca[0]) - RANKS.indexOf(cb[0])) <= 1 ? 3 : 0
          }
          const pulledDeepWild = (isWildCard(ca) && idxA > 1) || (isWildCard(cb) && idxB > 1)
          return score * 10 - (pulledDeepWild ? 5 : 0)
        }
        let bestPair: [number, number] | undefined
        let bestVal = -Infinity
        for (let a = 0; a < allowedIdxs.length; a++) {
          for (let b = a + 1; b < allowedIdxs.length; b++) {
            const val = evalPair(allowedIdxs[a], allowedIdxs[b])
            if (val > bestVal) {
              bestVal = val
              bestPair = [allowedIdxs[a], allowedIdxs[b]]
              if (val >= maxPossible * 10) break
            }
          }
          if (bestVal >= maxPossible * 10) break
        }
        if (bestPair) {
          const [i1, i2] = bestPair[0] > bestPair[1] ? bestPair : [bestPair[1], bestPair[0]]
          const c1 = take(i1)
          const c2 = take(i2)
          dealt.push(c2, c1)
        }
      }

      // Satisfy any remaining single-card constraints (e.g. when stashedCard occupied slot 0!)
      while (
        needHearts > 0 &&
        dealt.filter((c) => !isWildCard(c) && c[1] === 'h').length < needHearts &&
        dealt.length < targetCount
      ) {
        const h = pullAllowed((c) => !isWildCard(c) && c[1] === 'h')
        if (!h) break
        dealt.push(h)
      }
      if (needHigh && dealt.length < targetCount && !dealt.some((c) => isWildCard(c) || RANKS.indexOf(c[0]) >= 9)) {
        const hi = pullAllowed((c) => isWildCard(c) || RANKS.indexOf(c[0]) >= 9)
        if (hi) dealt.push(hi)
      }
      if (dealt.length >= 1 && dealt.length < targetCount && (needSuited || needConn)) {
        const anchor = dealt.find((c) => !isWildCard(c))
        if (anchor) {
          const ar = RANKS.indexOf(anchor[0])
          const as = anchor[1]
          const both =
            needSuited && needConn
              ? pullAllowed((c) => !isWildCard(c) && c[1] === as && Math.abs(RANKS.indexOf(c[0]) - ar) <= 1)
              : undefined
          if (both) dealt.push(both)
          else if (needSuited && !dealt.slice(1).some((c) => isWildCard(c) || c[1] === as)) {
            const sm = pullAllowed((c) => !isWildCard(c) && c[1] === as)
            if (sm) dealt.push(sm)
          } else if (needConn && !dealt.slice(1).some((c) => isWildCard(c) || Math.abs(RANKS.indexOf(c[0]) - ar) <= 1)) {
            const cm = pullAllowed((c) => !isWildCard(c) && Math.abs(RANKS.indexOf(c[0]) - ar) <= 1)
            if (cm) dealt.push(cm)
          }
        }
      }

      while (dealt.length < targetCount && deck.length > 0) {
        const next = pullAllowed()
        if (!next) break
        dealt.push(next)
      }

      // Passive: Spade Magic converts ALL ♣ in hand into ♠ (so it NEVER splits a suited ♣♣ hand into offsuit!)
      if (run.squad.some((j) => j.id === 'ch_spade')) {
        for (let i = 0; i < dealt.length; i++) {
          const c = dealt[i]
          if (!isWildCard(c) && c[1] === 'c') {
            dealt[i] = c[0] + 's'
            spadeConvertedCards.push(dealt[i])
          }
        }
      }

      return dealt
    },
    extraFlopCards,
    extraRiverCards,
    extraRiverRunouts,
    onParallelRiverWon: (altCard, lineNo) => {
      tableRef?.logEffect({
        phase: 'showdown',
        source: 'skill',
        title: '平行河牌',
        cue: { kind: 'split' },
        detail: `第 ${lineNo + 1} 条平行时间线翻出 ${cardText(altCard)} 逆转赢池！`,
        delta: cardText(altCard),
        tone: 'gold',
      })
    },
    exposeHumanLowCard: stage.mutators.includes('exposed_low'),
    preflopFoldTax: () => {
      if (!stage.mutators.includes('fold_tax')) return 0
      const big = stageBlindForHand(stage, Math.max(1, tableRef?.hand || 1)).big
      return Math.max(5, Math.round((big * 0.5) / 5) * 5)
    },
    onExposedLowCard: (card) => {
      const bossAlive =
        stage.bossPowerId === 'mind_drain' &&
        tableRef?.players.some((q) => q.bot && q.chips > 0 && botMeta.get(q.id)?.isBoss)
      if (bossAlive) {
        bossTriggersThisStage++
        run.stats.bossTriggers++
      }
      tableRef?.logEffect({
        phase: 'preflop',
        source: bossAlive ? 'boss' : 'mutator',
        title: bossAlive ? '暗月读心师' : '暗夜明牌',
        cue: { kind: 'show' },
        detail: `你的最小底牌 ${cardText(card)} 被迫公开`,
        delta: cardText(card),
        tone: 'bad',
      })
    },
    onPreflopFoldTax: (paid) => {
      tableRef?.logEffect({
        phase: 'preflop',
        source: 'mutator',
        title: '怯战税',
        cue: { kind: 'reward' },
        detail: `翻牌前弃牌额外缴纳 ${paid} 筹码`,
        delta: `-${paid}筹`,
        tone: 'bad',
      })
    },
    onBeforeDeal: (t) => {
      lowballActive = false
      humanDareArmed = false
      luluGoldOnFold = false
      exclusiveBoard = []
      oracleCards = []
      radarSummary = undefined
      extraPotBounty = 0
      bloodFrenzyTriggered = false
      bossPostflopTriggeredThisHand = false
      turnRewindUsedThisHand = false
      pendingSkill = undefined
      pyroUsesThisHand = 0
      lastBonusNotes = []
      stashedDeliveredMsg = undefined
      spadeConvertedCards = []
      poisonDeliveredLogs = []
      xrayedBotIds = new Set()
      tempWildCardsThisHand = new Set()
      radarRescueUsedThisHand = false
      for (const j of run.squad) {
        if (j.wait > 0) j.wait -= 1
      }
      const human = t.players.find((p) => !p.bot)
      if (human) {
        while (run.deck.length < MIN_DECK_SIZE) run.deck.push('As')
      }
      syncBuffs()
    },
    onAfterDeal: (t) => {
      const human = t.players.find((p) => !p.bot)
      if (!human) return
      if (stashedDeliveredMsg) {
        t.logEffect({
          phase: 'preflop',
          source: 'skill',
          title: '锦囊暗袋 · 出牌',
          cue: { kind: 'stash' },
          detail: stashedDeliveredMsg,
          delta: '袖口带入',
          tone: 'gold',
        })
      }
      if (spadeConvertedCards.length) {
        t.logEffect({
          phase: 'preflop',
          source: 'skill',
          title: '黑桃魔术',
          cue: { kind: 'paint' },
          detail: `手牌全部♣自动转化为♠：${spadeConvertedCards.map(cardText).join(' ')}`,
          delta: `变♠×${spadeConvertedCards.length}`,
          tone: 'info',
        })
      }
      for (const pd of poisonDeliveredLogs) {
        t.logEffect({
          phase: 'preflop',
          source: 'skill',
          title: '塞废生效',
          cue: { kind: 'cut' },
          detail: `向 ${pd.botName} 起手塞入了针对牌 ${cardText(pd.card)}`,
          delta: cardText(pd.card),
          tone: 'good',
        })
      }
      if (t.hand === 1 && run.squad.some((j) => j.id === 'ch_dealer_crown')) {
        t.logEffect({
          phase: 'preflop',
          source: 'skill',
          title: '永恒庄家',
          cue: { kind: 'rule' },
          detail: '霸占庄家位（永远最后行动，免交盲注）',
          delta: '固定庄位',
          tone: 'gold',
        })
      }
      const crystal = run.squad.find((j) => j.id === 'ch_crystal')
      const hasXrayLens = run.relics.includes('xray_lens')
      const oracleCount = crystal ? (crystal.level >= 2 ? 4 : 2) : hasXrayLens ? 1 : 0
      if (oracleCount > 0) {
        oracleCards = t.cheatPeekDeckTop(oracleCount)
        if (oracleCards.length) {
          t.logEffect({
            phase: 'preflop',
            source: crystal ? 'skill' : 'relic',
            title: crystal ? '预言水晶球' : '透视单片镜',
            cue: { kind: 'peek' },
            detail: `提前预言本手将翻出：${oracleCards.map(cardText).join(' ')}`,
            delta: oracleCards.map(cardText).join(''),
            tone: 'gold',
          })
        }
      }
      const totalBoardProjected = 5 + extraFlopCards() + extraRiverCards()
      if (t.hand === 1 && (human.cards.length > 2 || totalBoardProjected > 5)) {
        t.logEffect({
          phase: 'preflop',
          source: 'skill',
          title: '手牌与公牌扩容',
          cue: { kind: 'draw' },
          detail: `本局 ${human.cards.length} 张底牌 + ${totalBoardProjected} 张公牌（${human.cards.length + totalBoardProjected} 选 5）`,
          delta: `${human.cards.length + totalBoardProjected}选5`,
          tone: 'gold',
        })
      }
      const crown = currentCrownRule()
      if (crown) {
        t.logEffect({
          phase: 'preflop',
          source: 'boss',
          title: crown.name,
          cue: { kind: 'rule' },
          detail: crown.desc,
          tone: 'bad',
        })
      }
      syncBuffs()
    },
    onPostFlopDealt: (t) => {
      const human = t.players.find((p) => !p.bot)
      if (!human || human.folded) return

      if (extraFlopCards() > 0) {
        t.logEffect({
          phase: 'flop',
          source: 'skill',
          title: '第六公牌 · 扩桌',
          cue: { kind: 'draw' },
          detail: `翻牌圈额外多发 ${extraFlopCards()} 张公共牌（当前 ${t.board.length} 张）`,
          delta: `+${extraFlopCards()}公牌`,
          tone: 'gold',
        })
      }

      const gildedSeen = human.cards.filter((c) => run.gildedCards.includes(c))
      if (gildedSeen.length > 0) {
        const gain = gildedSeen.length * 15
        run.gold += gain
        run.stats.goldEarned += gain
        t.logEffect({
          phase: 'flop',
          source: 'rule',
          title: '镀金牌进账',
          cue: { kind: 'reward' },
          detail: `手持镀金牌 ${gildedSeen.map(cardText).join(' ')} 见翻牌`,
          delta: `+${gain}金`,
          tone: 'gold',
        })
      }

      const priv = run.squad.find((j) => j.id === 'ch_private_card')
      if (priv) {
        const card = t.cheatDrawExclusiveCard()
        if (card) {
          exclusiveBoard.push(card)
          t.logEffect({
            phase: 'flop',
            source: 'skill',
            title: '私享暗牌',
            cue: { kind: 'peek' },
            detail: `翻出仅你可用的专属公牌 ${cardText(card)}（对手不可用）`,
            delta: cardText(card),
            tone: 'gold',
          })
        }
      }

      if (run.relics.includes('xray_lens')) {
        const candidates = t.players
          .filter((q) => q.bot && !q.folded && q.cards.length >= 1)
          .sort((a, b) => b.chips - a.chips)
        const richest = candidates.find((q) => !xrayedBotIds.has(q.id)) ?? candidates[0]
        if (richest) {
          xrayedBotIds.add(richest.id)
          const fullText = richest.cards.map(cardText).join(' ')
          t.setPrivateNote(human, `透视单片镜 · ${richest.name} 全手：${fullText}`)
          t.logEffect({
            phase: 'flop',
            source: 'relic',
            title: '透视单片镜',
            cue: { kind: 'peek', target: richest.seat },
            detail: `自动看穿 ${richest.name} 的全部暗牌：${fullText}`,
            delta: fullText,
            tone: 'info',
          })
        }
      }

      const crown = currentCrownRule()
      const shouldSteal =
        (stage.bossPowerId === 'twin_pressure' && t.hand % 2 === 0) ||
        crown?.id === 'steal'
      if (shouldSteal) {
        const boss = t.players.find((q) => q.bot && !q.folded && botMeta.get(q.id)?.isBoss)
        if (boss) {
          const res = t.cheatSwapHoleByBot(boss, human, `${boss.name} · 翻牌扒手`)
          if (res) {
            bossTriggersThisStage++
            run.stats.bossTriggers++
            t.logEffect({
              phase: 'flop',
              source: 'boss',
              title: `${boss.name} · 扒牌`,
              cue: { kind: 'redraw', target: human.seat },
              detail: `强行抽换了你的底牌 ${cardText(res.oldCard)} → ${cardText(res.newCard)}`,
              delta: '扒牌',
              tone: 'bad',
            })
          }
        }
      }

      syncBuffs()
    },
    onStreetChanged: (street, t) => {
      const human = t.players.find((p) => !p.bot)
      if (!human || human.folded) return

      if (street === 'river' && extraRiverCards() > 0) {
        t.logEffect({
          phase: 'river',
          source: 'skill',
          title: '扩桌 · 河牌多发',
          cue: { kind: 'draw' },
          detail: `河牌圈额外多发 ${extraRiverCards()} 张公共牌（当前共 ${t.board.length} 张公牌）`,
          delta: `${t.board.length}公牌`,
          tone: 'gold',
        })
      }

      if (street === 'turn') {
        const priv = run.squad.find((j) => j.id === 'ch_private_card' && j.level >= 2)
        if (priv) {
          const card = t.cheatDrawExclusiveCard()
          if (card) {
            exclusiveBoard.push(card)
            t.logEffect({
              phase: 'turn',
              source: 'skill',
              title: '私享暗牌 Lv.2',
              cue: { kind: 'peek' },
              detail: `转牌再翻出第 2 张专属公牌 ${cardText(card)}！`,
              delta: cardText(card),
              tone: 'gold',
            })
          }
        }
      }

      // Boss: Frost Lock (`寒霜裁判`) truly rerolls a FLOP card on turn (matching its exact text)!
      if (street === 'turn' && stage.bossPowerId === 'frost_lock') {
        const boss = t.players.find((q) => q.bot && !q.folded && botMeta.get(q.id)?.isBoss)
        if (boss) {
          const res = t.cheatRerollFlopCardByBot(boss, '寒霜裁判 · 寒风碎牌')
          if (res) {
            bossTriggersThisStage++
            run.stats.bossTriggers++
            t.logEffect({
              phase: 'turn',
              source: 'boss',
              title: '寒霜裁判 · 碎翻牌',
              cue: { kind: 'redraw', board: Math.min(2, t.board.length - 1) },
              detail: `重洗翻牌 ${cardText(res.oldCard)} → ${cardText(res.newCard)}`,
              delta: cardText(res.newCard),
              tone: 'bad',
            })
          }
        }
      }

      // Boss: Time Dealer (`turn_rewind`) or Lulu Crown (`rewind`) redraws turn/river when weak or trailing!
      const crown = currentCrownRule()
      const canRewind =
        (stage.bossPowerId === 'turn_rewind' && (street === 'turn' || street === 'river')) ||
        (crown?.id === 'rewind' && street === 'river')
      if (canRewind && !turnRewindUsedThisHand) {
        const boss = t.players.find((q) => q.bot && !q.folded && botMeta.get(q.id)?.isBoss)
        if (boss && boss.cards.length >= 2) {
          const bossScore = evaluateChallengeHand(boss.cards, t.board, { superHands: true }).score
          const cat = scoreCategory(bossScore)
          let shouldRewind = cat <= 1
          if (crown?.id === 'rewind' && !human.folded) {
            const humanMods = currentHandMods()
            const humanScore = evaluateChallengeHand(human.cards, t.board, humanMods).score
            shouldRewind = humanMods.invertShowdown ? bossScore > humanScore : bossScore < humanScore
          }
          if (shouldRewind) {
            const res = t.cheatRerollBoardByBot(boss, `${boss.name} · 逆转公牌`)
            if (res) {
              turnRewindUsedThisHand = true
              bossTriggersThisStage++
              run.stats.bossTriggers++
              t.logEffect({
                phase: street,
                source: 'boss',
                title: `${boss.name} · 逆转`,
                cue: { kind: 'redraw', board: t.board.length - 1 },
                detail: `${crown?.id === 'rewind' ? 'Boss 河牌落后，逆流重洗河牌' : 'Boss 牌力偏弱，重发公牌'} ${cardText(res.oldCard)} → ${cardText(res.newCard)}`,
                delta: cardText(res.newCard),
                tone: 'bad',
              })
            }
          }
        }
      }

      updateRadar(t, human)
      syncBuffs()
    },
    onPlayerAction: (actor, move, t) => {
      if (move.type !== 'raise') return
      const crown = currentCrownRule()

      if (!actor.bot && humanDareArmed && t.phase !== 'preflop' && t.board.length >= 1) {
        if (t.forceDareCurrentBet(actor, '狗尾巴戏法 · 本轮禁平跟')) {
          humanDareArmed = false
          t.logEffect({
            source: 'skill',
            title: '狗尾巴戏法',
            cue: { kind: 'lock' },
            actor: actor.name,
            detail: '下注触发加戏：本轮对手不可平跟（须加注或弃牌）',
            delta: '禁平跟',
            tone: 'gold',
          })
          syncBuffs()
        }
        return
      }

      if (!actor.bot) return
      const meta = botMeta.get(actor.id)
      const isBoss = Boolean(meta?.isBoss)

      if (stage.bossPowerId === 'blood_frenzy' && !bloodFrenzyTriggered) {
        bloodFrenzyTriggered = true
        const bounty = t.currentBig * 2
        extraPotBounty += bounty
        bossTriggersThisStage++
        run.stats.bossTriggers++
        t.announceNote(`血月赏金 · 底池额外注入 +${bounty}`)
        t.logEffect({
          source: 'boss',
          title: '血月三手鲨 · 赏金池',
          cue: { kind: 'reward' },
          actor: actor.name,
          detail: `血月加注触发，向主池注入 +${bounty} 额外赏金`,
          delta: `+${bounty}筹`,
          tone: 'gold',
        })
        syncBuffs()
      }

      if (!isBoss || bossPostflopTriggeredThisHand || t.phase === 'preflop' || human.folded) return
      if (stage.bossPowerId === 'iron_tax' || crown?.id === 'dare') {
        if (t.forceDareCurrentBet(actor, `${actor.name} · 强制加戏！本轮禁平跟`)) {
          bossPostflopTriggeredThisHand = true
          bossTriggersThisStage++
          run.stats.bossTriggers++
          t.logEffect({
            source: 'boss',
            title: `${actor.name} · 强制加戏`,
            cue: { kind: 'lock' },
            actor: actor.name,
            detail: '本轮你不可平跟，只能加注或弃牌',
            delta: '禁平跟',
            tone: 'bad',
          })
        }
      } else if ((stage.bossPowerId === 'frost_lock' || crown?.id === 'frost') && t.phase === 'flop') {
        if (t.forceFreezeCurrentStreet(actor, `${actor.name} · 绝对零度！本轮禁加注`)) {
          bossPostflopTriggeredThisHand = true
          bossTriggersThisStage++
          run.stats.bossTriggers++
          t.logEffect({
            source: 'boss',
            title: `${actor.name} · 绝对冰封`,
            cue: { kind: 'freeze' },
            actor: actor.name,
            detail: '翻牌圈冻结加注权，本轮全员只能平跟或弃牌',
            delta: '禁加注',
            tone: 'bad',
          })
        }
      }
    },
    riverMiracleAvailable: () => run.relics.includes('river_miracle') && !riverMiracleUsed,
    onRiverMiracleUsed: (oldRiver, freshRiver) => {
      riverMiracleUsed = true
      tableRef?.logEffect({
        phase: 'showdown',
        source: 'relic',
        title: '绝境河杀符',
        cue: { kind: 'redraw', board: tableRef.board.length - 1 },
        detail: `命运重洗河牌：${cardText(oldRiver)} → ${cardText(freshRiver)}`,
        delta: cardText(freshRiver),
        tone: 'gold',
      })
    },
    onHandSettled: (ctx: ChallengeHandEndContext, t: Table) => {
      const notes: string[] = []
      run.stats.handsPlayed += 1
      run.stats.opponentsKo += ctx.newlyEliminatedBots.length
      if (ctx.potAmount > run.stats.biggestPot) run.stats.biggestPot = ctx.potAmount
      if (!ctx.humanFolded && ctx.humanHandCategory >= run.stats.bestHandRank) {
        run.stats.bestHandRank = ctx.humanHandCategory
        run.stats.bestHandName = HAND_NAMES[ctx.humanHandCategory] ?? HAND_NAMES[0]
      }
      if (ctx.humanWonMainPot) run.stats.handsWon += 1

      // Blood Frenzy bounty goes to main pot winner(s)
      if (extraPotBounty > 0 && ctx.mainPotWinners.length > 0) {
        const share = Math.floor(extraPotBounty / ctx.mainPotWinners.length)
        for (const w of ctx.mainPotWinners) t.grantChips(w, share)
        if (ctx.humanWonMainPot) notes.push(`血月赏金 +${share}`)
        extraPotBounty = 0
      }

      // Passive: Fold Refund (`偷鸡保险 · 悔牌`) + Discard Shredder (`弃牌碎纸机 · 删牌`)
      if (ctx.humanFolded) {
        const rewind = run.squad.find((j) => j.id === 'ch_rewind')
        if (rewind && ctx.humanInvested > 0) {
          const pct = getChallengeJokerSpec('ch_rewind').params?.foldRefund?.[rewind.level - 1] ?? 0.5
          const refund = Math.max(5, Math.round((ctx.humanInvested * pct) / 5) * 5)
          t.grantChips(ctx.human, refund)
          notes.push(`偷鸡保险退回 +${refund}`)
          t.logEffect({
            phase: 'showdown',
            source: 'skill',
            title: '偷鸡保险',
            cue: { kind: 'shield' },
            detail: `主动弃牌止损，退回本手投入的 ${Math.round(pct * 100)}%`,
            delta: `+${refund}筹`,
            tone: 'good',
          })
        }

        const shredder = run.squad.find((j) => j.id === 'ch_shredder')
        if (shredder && run.deck.length > MIN_DECK_SIZE) {
          // Only shred UNTAGGED, non-wild low junk cards (<= 9, i.e. rankIdx <= 7) so late-game high/enchanted cards are NEVER harmed!
          const junk = ctx.humanCards.filter(
            (c) => !isWildCard(c) && !(run.cardTags[c]?.length) && RANKS.indexOf(c[0]) <= 7,
          )
          if (junk.length) {
            const low = junk.sort((a, b) => RANKS.indexOf(a[0]) - RANKS.indexOf(b[0]))[0]
            const idx = run.deck.indexOf(low)
            if (idx >= 0) {
              run.deck.splice(idx, 1)
              cleanupOrphanCardMeta(run, low)
              const gBonus = getChallengeJokerSpec('ch_shredder').params?.goldBonus?.[shredder.level - 1] ?? 10
              run.gold += gBonus
              run.stats.goldEarned += gBonus
              notes.push(`碎纸机永久删 ${cardText(low)} +${gBonus}金`)
              t.logEffect({
                phase: 'showdown',
                source: 'skill',
                title: '弃牌碎纸机',
                cue: { kind: 'cut' },
                detail: `弃牌永久烧掉废牌 ${cardText(low)}（牌库剩余 ${run.deck.length} 张）`,
                delta: `删牌 +${gBonus}金`,
                tone: 'info',
              })
            }
          }
        }
      }

      // Human Won Pot Mechanics (ZERO generic +% chip multipliers!)
      if (ctx.humanWonMainPot) {
        if (lowballActive && ctx.showdown) {
          run.stats.lowballWins++
          notes.push('倒置反杀成功！')
        }

        // Super Hand Miracle Jackpot (五条 / 同花葫芦 / 同花四条 / 同花五条!)
        if (ctx.showdown && ctx.humanHandCategory >= 10) {
          run.stats.superHandsCount++
          const tierIdx = ctx.humanHandCategory - 10 // 0..3
          const bbScale = [3, 4, 5, 8][Math.min(3, tierIdx)]
          const goldAward = [50, 65, 80, 120][Math.min(3, tierIdx)]
          const handName = HAND_NAMES[ctx.humanHandCategory]
          // Collect real bounty chips from surviving table opponents (plus jackpot floor)
          let bountyCollected = 0
          for (const opp of t.players) {
            if (!opp.bot || opp.chips <= 0) continue
            const take = Math.min(opp.chips, ctx.big * bbScale)
            if (take > 0) {
              t.grantChips(opp, -take)
              bountyCollected += take
            }
          }
          if (bountyCollected > 0) t.grantChips(ctx.human, bountyCollected)
          run.gold += goldAward
          run.stats.goldEarned += goldAward
          notes.push(`★ 超规奇迹【${handName}】+${bountyCollected}筹 +${goldAward}金！`)
          t.logEffect({
            phase: 'showdown',
            source: 'rule',
            title: `超规奇迹 · ${handName}`,
            cue: { kind: 'reward' },
            detail: `打破德州上限！震慑全桌收缴 ${bountyCollected} 筹码并获黑金赏赐`,
            delta: `+${bountyCollected}筹 +${goldAward}金`,
            tone: 'gold',
          })
        }

        // Clock Magician (`怀表魔术师`): winning resets / ticks all active cooldowns!
        const clock = run.squad.find((j) => j.id === 'ch_clock')
        if (clock) {
          let touched = 0
          for (const sj of run.squad) {
            if (sj.wait > 0) {
              sj.wait = clock.level >= 2 ? 0 : Math.max(0, sj.wait - 1)
              touched++
            }
          }
          if (touched > 0) {
            notes.push(clock.level >= 2 ? '怀表：全冷却清零！' : '怀表：全冷却 -1')
            t.logEffect({
              phase: 'showdown',
              source: 'skill',
              title: '怀表魔术师',
              cue: { kind: 'charge' },
              detail: clock.level >= 2 ? '赢池瞬间清零全队主动冷却！' : '赢池令全队主动冷却额外 -1 手',
              delta: clock.level >= 2 ? '全清零' : '冷却-1',
              tone: 'gold',
            })
          }
        }

        // Runtime-registered Blank Jokers with `customTrigger`
        for (const sj of run.squad) {
          const sp = getChallengeJokerSpec(sj.id)
          if (!sp.customTrigger) continue
          const hit =
            sp.customTrigger === 'any_win' ||
            (sp.customTrigger === 'showdown_win' && ctx.showdown) ||
            (sp.customTrigger === 'bluff_win' && !ctx.showdown) ||
            (sp.customTrigger === 'super_hand' && ctx.showdown && ctx.humanHandCategory >= 10)
          if (!hit) continue
          const g = sp.params?.goldBonus?.[sj.level - 1] ?? 0
          if (g > 0) {
            run.gold += g
            run.stats.goldEarned += g
            notes.push(`${sp.name} +${g}金`)
            t.logEffect({
              phase: 'showdown',
              source: 'skill',
              title: sp.name,
              cue: { kind: 'reward' },
              detail: '白板小丑自定义触发奖励',
              delta: `+${g}金`,
              tone: 'gold',
            })
          }
        }

        // Sun Merchant (`日耀黑商`): gold engine for Black Market workshop
        const goldJ = run.squad.find((j) => j.id === 'ch_gold')
        if (goldJ) {
          const g = getChallengeJokerSpec('ch_gold').params?.goldBonus?.[goldJ.level - 1] ?? 25
          run.gold += g
          run.stats.goldEarned += g
          notes.push(`日耀黑商 +${g}金`)
          t.logEffect({
            phase: 'showdown',
            source: 'skill',
            title: '日耀黑商',
            cue: { kind: 'reward' },
            detail: '赢池赚取黑市改造资金',
            delta: `+${g}金`,
            tone: 'gold',
          })
        }

        // Lulu fold reward (Lv.1 +20 gold + 1 free item/stage; Lv.2 +35 gold + free item!)
        if (luluGoldOnFold && !ctx.showdown) {
          const luluJ = run.squad.find((j) => j.id === 'ch_lulu')
          const g = getChallengeJokerSpec('ch_lulu').params?.goldBonus?.[luluJ ? luluJ.level - 1 : 0] ?? 20
          run.gold += g
          run.stats.goldEarned += g
          let itemNote = ''
          if ((!luluRewardGrantedThisStage || (luluJ?.level ?? 1) >= 2) && run.items.length < MAX_ITEM_SLOTS) {
            luluRewardGrantedThisStage = true
            const gift = pickOne(run, Object.keys(CHALLENGE_ITEMS) as ChallengeItemId[])
            run.items.push(gift)
            itemNote = ` + ${CHALLENGE_ITEMS[gift].name}`
          }
          notes.push(`狗尾巴逼退 +${g}金${itemNote}`)
          t.logEffect({
            phase: 'showdown',
            source: 'skill',
            title: '狗尾巴戏法',
            cue: { kind: 'reward' },
            detail: `明牌加戏成功逼退全桌！获得 +${g} 黑金${itemNote}`,
            delta: `+${g}金${itemNote}`,
            tone: 'gold',
          })
        }

        // Dealer Crown Lv.2 raise gold bonus
        const crownJ = run.squad.find((j) => j.id === 'ch_dealer_crown' && j.level >= 2)
        if (crownJ && ctx.humanRaisedAndForcedFold) {
          run.gold += 20
          run.stats.goldEarned += 20
          notes.push('永恒庄家 +20金')
        }

        // 7-2 Reaper gold bonus
        const has7And2 =
          ctx.humanCards.some((c) => !isWildCard(c) && c[0] === '7') &&
          ctx.humanCards.some((c) => !isWildCard(c) && c[0] === '2')
        if (has7And2 && run.relics.includes('seven_two_reaper') && ctx.showdown) {
          run.gold += 30
          run.stats.goldEarned += 30
          notes.push('7-2 死神 +30金')
        }
      }

      // Survival Floor (`不死火羽` / `偷鸡保险 Lv.2` / `红心引力 Lv.2`)
      if (ctx.human.chips <= 0 && !phoenixSaveUsed) {
        let floorPct = 0
        let sourceTitle = ''
        if (run.relics.includes('phoenix_feather')) {
          floorPct = Math.max(floorPct, 0.25)
          sourceTitle = '不死火羽'
        }
        const rewindLv2 = run.squad.find((j) => j.id === 'ch_rewind' && j.level >= 2)
        if (rewindLv2) {
          floorPct = Math.max(floorPct, 0.25)
          sourceTitle = sourceTitle || '偷鸡保险 Lv.2'
        }
        const heartLv2 = run.squad.find((j) => j.id === 'ch_heart' && j.level >= 2)
        if (heartLv2) {
          floorPct = Math.max(floorPct, 0.2)
          sourceTitle = sourceTitle || '红心引力 Lv.2'
        }
        if (floorPct > 0) {
          phoenixSaveUsed = true
          const saved = Math.max(ctx.big * 3, Math.round((startStack * floorPct) / 10) * 10)
          t.setCustomStack(ctx.human, saved)
          if (run.relics.includes('phoenix_feather') && run.items.length < MAX_ITEM_SLOTS) {
            run.items.push('swap_hole')
          }
          notes.push(`${sourceTitle} 保底复活 ${saved}`)
          t.logEffect({
            phase: 'showdown',
            source: 'relic',
            title: sourceTitle,
            cue: { kind: 'shield' },
            detail: `绝境全下保底复活，留住 ${saved} 筹码！`,
            delta: `复活 ${saved}`,
            tone: 'gold',
          })
        }
      }

      lastBonusNotes = notes
      syncBuffs()
    },
  }

  const tableRules = RulesSchema.parse({
    ...DEFAULT_RULES,
    limit: stage.bots.length + 1,
    stack: 1000,
    big: 20,
    nextHandSeconds: 3,
    sevenTwoBounty: stage.sevenTwoBounty,
    squidGame: false,
    allowBoardPeek: true,
    mode: 'classic',
  })

  const table = new Table(tableRules, { noRebuy: true, challenge: hooks })
  tableRef = table

  const humanArt: JokerId =
    run.squad.map((j) => getChallengeJokerSpec(j.id).art).find(Boolean) ?? profile.joker
  const human = table.add({ name: profile.name, joker: humanArt }, false)
  table.setCustomStack(human, startStack)

  for (const b of stage.bots) {
    const bp = table.add({ name: b.name, joker: b.joker }, true)
    const botStack = Math.max(600, Math.round((startStack * b.stackMult) / 50) * 50)
    table.setCustomStack(bp, botStack)
    botMeta.set(bp.id, { persona: b.persona, bossPower: b.bossPower, isBoss: b.isBoss })
  }

  // Stage-start passive loadout logs (`hand: 0, phase: 'stage'`) so players immediately see active passives!
  if (run.relics.includes('deep_stack')) {
    table.logEffect({
      hand: 0,
      phase: 'stage',
      source: 'relic',
      title: '筹码厚盾',
      cue: { kind: 'shield' },
      detail: '本关开局额外携带起始本金',
      delta: '+450筹',
      tone: 'gold',
    })
  }
  const holeStartCount = humanHoleCount()
  if (holeStartCount > 2) {
    table.logEffect({
      hand: 0,
      phase: 'stage',
      source: 'relic',
      title: '起手扩容',
      cue: { kind: 'draw' },
      detail: `本关每手起手发 ${holeStartCount} 张底牌（${holeStartCount + 5} 选 5）`,
      delta: `${holeStartCount}底牌`,
      tone: 'gold',
    })
  }
  if (extraFlopCards() > 0 || extraRiverCards() > 0) {
    table.logEffect({
      hand: 0,
      phase: 'stage',
      source: 'relic',
      title: '牌桌扩桌',
      cue: { kind: 'draw' },
      detail: `本关每手额外多发 ${extraFlopCards() + extraRiverCards()} 张公共牌`,
      delta: `+${extraFlopCards() + extraRiverCards()}公牌`,
      tone: 'info',
    })
  }
  if (run.bannedRanks.length > 0 || run.bannedSuits.length > 0) {
    const parts = [
      run.bannedRanks.length ? `点数 ${run.bannedRanks.map((r) => (r === 'T' ? '10' : r)).join('/')}` : '',
      run.bannedSuits.length ? `花色 ${run.bannedSuits.map((s) => SUIT_GLYPH[s]).join('')}` : '',
    ].filter(Boolean)
    table.logEffect({
      hand: 0,
      phase: 'stage',
      source: 'rule',
      title: '单向禁抽生效',
      cue: { kind: 'cut' },
      detail: `你的底牌与重抽将永久跳过 ${parts.join(' · ')}（对手照常抽到）`,
      delta: '已滤牌',
      tone: 'info',
    })
  }

  const pickBestHoleBoardSwap = (): { hIdx: number; bIdx: number } => {
    const mods = currentHandMods()
    const baseSelf = evaluateChallengeHand(human.cards, table.board, mods).score
    // Score board danger for opponents (high rank, board pairs, flush-heavy suits)
    const boardThreat = (board: readonly Card[]) => {
      let danger = 0
      const rankCounts = new Map<string, number>()
      const suitCounts = new Map<string, number>()
      for (const c of board) {
        if (isWildCard(c)) {
          danger += 500
          continue
        }
        danger += RANKS.indexOf(c[0]) * 4
        rankCounts.set(c[0], (rankCounts.get(c[0]) ?? 0) + 1)
        suitCounts.set(c[1], (suitCounts.get(c[1]) ?? 0) + 1)
      }
      for (const cnt of rankCounts.values()) if (cnt >= 2) danger += cnt * 35
      for (const cnt of suitCounts.values()) if (cnt >= 3) danger += cnt * 40
      return danger
    }
    let bestVal = -Infinity
    let bestPair = { hIdx: 0, bIdx: 0 }
    for (let hi = 0; hi < human.cards.length; hi++) {
      if (isWildCard(human.cards[hi])) continue
      for (let bi = 0; bi < table.board.length; bi++) {
        const testHole = human.cards.slice()
        const testBoard = table.board.slice()
        ;[testHole[hi], testBoard[bi]] = [testBoard[bi], testHole[hi]]
        const selfScore = evaluateChallengeHand(testHole, testBoard, mods).score
        const selfDelta = selfScore > baseSelf ? 200 : selfScore < baseSelf ? -400 : 0
        const threatDrop = boardThreat(table.board) - boardThreat(testBoard)
        const val = selfDelta + threatDrop
        if (val > bestVal) {
          bestVal = val
          bestPair = { hIdx: hi, bIdx: bi }
        }
      }
    }
    return bestPair
  }

  const buildActiveSkills = (): ChallengeActiveOption[] => {
    const canActNow = !table.idle && table.current === human && !pendingSkill
    const postflop = table.phase !== 'preflop'
    const liveEnemies = table.players.filter((q) => q.bot && !q.folded && q.cards.length >= 1)
    const hiddenEnemies = liveEnemies.filter((q) => q.shown.length < q.cards.length)
    const ableEnemies = liveEnemies.filter((q) => q.chips > 0)
    const out: ChallengeActiveOption[] = []

    for (const sj of run.squad) {
      const spec = getChallengeJokerSpec(sj.id)
      if (!spec.active) continue
      const sk = spec.active
      let disabledReason: string | undefined
      if (!canActNow) disabledReason = '轮到你行动时可用'
      else if (sj.wait > 0) disabledReason = `冷却中（剩 ${sj.wait} 手）`
      else if (sk.postflopOnly && !postflop && !(sk.skillId === 'hook_enemy_skill' && sj.level >= 2)) {
        disabledReason = '翻牌后可用'
      } else if ((sk.needsTarget === 'board' || sk.needsTarget === 'holeAndBoard') && table.board.length < 1) {
        disabledReason = '桌面已无公牌'
      } else if (sk.skillId === 'moon_scry' && table.phase !== 'flop' && table.phase !== 'turn') {
        disabledReason = '翻牌或转牌阶段可用'
      } else if (sk.skillId === 'skip_street_skill' && sj.level < 2 && table.phase !== 'turn') {
        disabledReason = '转牌圈可用（Lv.2 翻牌可用）'
      } else if (sk.skillId === 'skip_street_skill' && table.choices().call > 0) {
        disabledReason = '需先跟注当前下注才可提前摊牌'
      } else if (sk.skillId === 'extra_draw_skill' && human.cards.length >= 5) {
        disabledReason = '手牌已达 5 张上限'
      } else if (sk.skillId === 'scissor_shred' && run.deck.length <= MIN_DECK_SIZE) {
        disabledReason = `牌库已达下限（${MIN_DECK_SIZE} 张）`
      } else if (sk.skillId === 'copier_print_skill' && !human.cards.some((c) => !isWildCard(c))) {
        disabledReason = '手牌全是鬼牌，无牌可印'
      } else if ((sk.skillId === 'board_swap_skill' || sk.skillId === 'pickpocket_skill') && human.cards.every(isWildCard)) {
        disabledReason = '鬼牌不能换给对手或放入公牌'
      } else if (sk.skillId === 'enchant_hole_skill' && !human.cards.some((c) => !isWildCard(c))) {
        disabledReason = '手牌全是鬼牌，无需贴标'
      } else if (sk.skillId === 'sleeve_stash_skill' && !human.cards.some((c) => !isWildCard(c))) {
        disabledReason = '袖口仅可拓印非鬼底牌'
      } else if (sk.skillId === 'lowball_flip_skill' && lowballActive) {
        disabledReason = '本手已开启倒置审判'
      } else if (sk.skillId === 'paint_suit_skill') {
        const nonWild = human.cards.filter((c) => !isWildCard(c))
        if (nonWild.length < 1) {
          disabledReason = '手牌全是鬼牌，无需染花'
        } else {
          const allSame = nonWild.every((c) => c[1] === nonWild[0][1])
          const canBoard = postflop && table.board.some((bc) => !isWildCard(bc) && bc[1] !== nonWild[0][1])
          if (allSame && !canBoard) disabledReason = '底牌与公牌已全同花色'
        }
      } else if (sk.skillId === 'clone_rank_skill') {
        const nonWild = human.cards.filter((c) => !isWildCard(c))
        if (nonWild.length < 1) disabledReason = '手牌全是鬼牌，无需克隆'
        else if (nonWild.length >= 2 && nonWild.every((c) => c === nonWild[0])) disabledReason = '底牌已完全相同'
      } else if (sk.skillId === 'disarm_enemy_skill' && !liveEnemies.some((q) => q.cards.length >= 2)) {
        disabledReason = '对手底牌不足 2 张'
      } else if (sk.skillId === 'hook_enemy_skill' && ableEnemies.length === 0) {
        disabledReason = '无有筹码的对手可套牢'
      } else if (sk.needsTarget === 'enemy' && liveEnemies.length === 0) {
        disabledReason = '无在局对手'
      } else if (sk.needsTarget === 'hiddenEnemy' && hiddenEnemies.length === 0) {
        disabledReason = '对手暗牌已全部公开'
      }

      out.push({
        jokerId: sj.id,
        skillId: sk.skillId,
        name: sk.name,
        text:
          sk.skillId === 'pyro_burn_skill' && sj.level >= 2 && pyroUsesThisHand > 0
            ? `${spec.goldText}（本手已用 ${pyroUsesThisHand}/2 次）`
            : sj.level === 2
              ? spec.goldText
              : spec.text,
        needsTarget: sk.needsTarget,
        postflopOnly: sk.skillId === 'hook_enemy_skill' && sj.level >= 2 ? false : sk.postflopOnly,
        ready: !disabledReason,
        wait: sj.wait,
        disabledReason,
      })
    }
    return out
  }

  const useSquadSkill = (jokerId: ChallengeJokerId, target?: string | number): string | undefined => {
    if (table.idle || table.current !== human) return '当前不是你的行动回合'
    if (pendingSkill) return '请先完成当前技能抉择'
    const sj = run.squad.find((j) => j.id === jokerId)
    if (!sj) return '阵容中未找到该小丑'
    const spec = getChallengeJokerSpec(jokerId)
    if (!spec.active) return '该小丑没有主动技能'
    if (sj.wait > 0) return `冷却中（剩余 ${sj.wait} 手）`

    const sk = spec.active
    const liveEnemies = table.players.filter((q) => q.bot && !q.folded && q.cards.length >= 1)
    const pickEnemyId = () =>
      typeof target === 'number'
        ? target
        : typeof target === 'string' && /^\d+$/.test(target)
          ? Number(target)
          : liveEnemies.sort((a, b) => b.chips - a.chips)[0]?.id

    try {
      switch (sk.skillId) {
        case 'extra_draw_skill': {
          const pickCount = sj.level >= 2 ? 3 : 2
          const { fresh, candidates } = table.cheatDrawExtraHole(human, spec.name, pickCount, isAllowedForHuman)
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'draw' },
            detail: `${candidates.length} 选 1（${candidates.map(cardText).join(' / ')}）择优摸入 ${cardText(fresh)}（共 ${human.cards.length} 底牌）`,
            delta: `+${cardText(fresh)}`,
            tone: 'gold',
          })
          break
        }
        case 'borrow_card_skill': {
          const eid = pickEnemyId()
          if (eid === undefined) return '无在局对手'
          const { copied, target: enemy } = table.cheatBorrowEnemyCard(human, eid, spec.name)
          const extra = sj.level >= 2 ? `（偷看对方全手：${enemy.cards.map(cardText).join(' ')}）` : ''
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'copy', target: enemy.seat },
            detail: `从 ${enemy.name} 处借来 ${cardText(copied)} 加入自己手牌${extra}`,
            delta: `+${cardText(copied)}`,
            tone: 'gold',
          })
          break
        }
        case 'sleight_swap': {
          const idx = Math.max(0, Math.min(human.cards.length - 1, Number(target ?? 0)))
          const old = human.cards[idx]
          const fresh = table.cheatSwapHole(human, idx, spec.name, sj.level >= 2, isAllowedForHuman)
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'redraw' },
            detail: `暗换底牌 ${cardText(old)} → ${cardText(fresh)}${sj.level >= 2 ? '（2选1择优）' : ''}`,
            delta: cardText(fresh),
            tone: 'info',
          })
          break
        }
        case 'board_swap_skill': {
          let hIdx = 0
          let bIdx = 0
          if (typeof target === 'string' && target.includes(':')) {
            const [a, b] = target.split(':').map(Number)
            hIdx = Number.isFinite(a) ? Math.max(0, Math.min(human.cards.length - 1, a)) : 0
            bIdx = Number.isFinite(b) ? Math.max(0, Math.min(table.board.length - 1, b)) : 0
          } else {
            const best = pickBestHoleBoardSwap()
            hIdx = best.hIdx
            bIdx = best.bIdx
          }
          const { holeCard, boardCard } = table.cheatSwapHoleWithBoard(human, hIdx, bIdx, spec.name)
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'swap', board: bIdx },
            detail: `偷天换日：手牌 ${cardText(holeCard)} ↔ 公牌 ${cardText(boardCard)}`,
            delta: cardText(boardCard),
            tone: 'gold',
          })
          break
        }
        case 'pickpocket_skill': {
          const eid = pickEnemyId()
          if (eid === undefined) return '无在局对手'
          const { gave, got, target: enemy } = table.cheatSwapHoleWithEnemy(
            human,
            eid,
            undefined,
            spec.name,
            lowballActive,
          )
          const extra = sj.level >= 2 ? `（对手剩余：${enemy.cards.map(cardText).join(' ')}）` : ''
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'swap', target: enemy.seat },
            detail: `${lowballActive ? '[倒置反向塞大牌] ' : ''}用 ${cardText(gave)} 换走 ${enemy.name} 的 ${cardText(got)}${extra}`,
            delta: `换得 ${cardText(got)}`,
            tone: 'gold',
          })
          break
        }
        case 'pyro_burn_skill': {
          const bIdx =
            target !== undefined && /^\d+$/.test(String(target))
              ? Math.max(0, Math.min(table.board.length - 1, Number(target)))
              : table.board.length - 1
          const { old } = table.cheatBurnBoardCard(human, bIdx, spec.name)
          pyroUsesThisHand += 1
          const maxUses = sj.level >= 2 ? 2 : 1
          const chargeNote = maxUses > 1 ? `（本手 ${pyroUsesThisHand}/${maxUses} 次）` : ''
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'burn', board: bIdx },
            detail: `彻底烧毁公牌 ${cardText(old)}（桌面余 ${table.board.length} 张）${chargeNote}`,
            delta: `烧 ${cardText(old)}`,
            tone: 'gold',
          })
          break
        }
        case 'paint_suit_skill': {
          const preferredIdx =
            target !== undefined && /^\d+$/.test(String(target)) ? Number(target) : undefined
          const boardCount = sj.level >= 2 ? 2 : 1
          const { targetSuit, boardPainted } = table.cheatPaintAllHoleSuits(
            human,
            boardCount,
            spec.name,
            preferredIdx,
          )
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'paint' },
            detail: `底牌全染成 ${SUIT_GLYPH[targetSuit]}${boardPainted.length ? `，公牌亦染为 ${boardPainted.map(cardText).join(' ')}` : ''}`,
            delta: `全${SUIT_GLYPH[targetSuit]}`,
            tone: 'gold',
          })
          break
        }
        case 'sleeve_stash_skill': {
          const idx = Math.max(0, Math.min(human.cards.length - 1, Number(target ?? 0)))
          const card = human.cards[idx]
          if (isWildCard(card) || tempWildCardsThisHand.has(idx)) {
            return '袖口仅可拓印非鬼牌常规底牌'
          }
          run.stashedCard = card
          run.stashedIsExtra = sj.level >= 2
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'stash' },
            detail: `拓印 ${cardText(card)} 存进袖口（本手保留，下局${sj.level >= 2 ? '额外带入手牌' : '替换最差底牌'}）`,
            delta: `藏 ${cardText(card)}`,
            tone: 'gold',
          })
          break
        }
        case 'copier_print_skill': {
          const nonWild = human.cards.filter((c) => !isWildCard(c))
          if (!nonWild.length) return '请先持有非鬼牌底牌'
          const best = nonWild.slice().sort((a, b) => RANKS.indexOf(b[0]) - RANKS.indexOf(a[0]))[0]
          const replaced = pushPrintedCard(run, best)
          if (sj.level >= 2) table.cheatPushDeckTop(best)
          const copies = run.deck.filter((c) => c === best).length
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'copy' },
            bySeat: {
              [human.seat]: {
                detail: `永久印入 1 张仅你能抽到的 ${cardText(best)}（现共 ${copies} 张${replaced ? `，淘汰废牌 ${cardText(replaced)}` : ''}）${sj.level >= 2 ? '，另将 1 张同牌置于下张共享公牌' : ''}`,
                delta: `印 ${cardText(best)}`,
                private: true,
              },
            },
            tone: 'gold',
          })
          break
        }
        case 'clone_rank_skill': {
          const { targetCard, count } = table.cheatMirrorExactCard(human, sj.level >= 2, spec.name)
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'copy' },
            detail: `完全镜像复制 ${count} 张底牌为 ${cardText(targetCard)}（同点同花！）`,
            delta: `×${count + 1} ${cardText(targetCard)}`,
            tone: 'gold',
          })
          break
        }
        case 'rank_dial_skill': {
          const idx = Math.max(0, Math.min(human.cards.length - 1, Number(target ?? 0)))
          const changed = table.cheatDialHoleRank(human, idx, sj.level >= 2, spec.name)
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'paint' },
            detail: `${changed} 张底牌点数升阶 +1（现手牌 ${human.cards.map(cardText).join(' ')}）`,
            delta: `升阶×${changed}`,
            tone: 'good',
          })
          break
        }
        case 'lowball_flip_skill': {
          lowballActive = true
          let swapNote = ''
          if (sj.level >= 2 && human.cards.length >= 1) {
            const maxIdx = human.cards.reduce(
              (m, c, i) =>
                (isWildCard(c) ? 99 : RANKS.indexOf(c[0])) >
                (isWildCard(human.cards[m]) ? 99 : RANKS.indexOf(human.cards[m][0]))
                  ? i
                  : m,
              0,
            )
            const oldCard = human.cards[maxIdx]
            // Avoid ALL ranks currently in remaining hole cards & board so Lv.2 NEVER accidentally pairs the player!
            const takenRanks = new Set<string>([
              ...human.cards.filter((_, i) => i !== maxIdx && !isWildCard(human.cards[i])).map((c) => c[0]),
              ...table.board.filter((c) => !isWildCard(c)).map((c) => c[0]),
            ])
            const fresh = table.cheatSwapHole(
              human,
              maxIdx,
              '倒置裁判 Lv.2',
              false,
              (c) => !isWildCard(c) && RANKS.indexOf(c[0]) <= 5 && !takenRanks.has(c[0]),
            )
            swapNote = `（Lv.2 自动将高牌 ${cardText(oldCard)} 降换为不凑对低牌 ${cardText(fresh)}）`
          }
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'reverse' },
            detail: `开启倒置审判！本手摊牌改为牌型越小越赢${swapNote}`,
            delta: '比小反转',
            tone: 'gold',
          })
          break
        }
        case 'moon_scry': {
          const top3 = table.cheatScryTop3Peek(human)
          const streetName = table.phase === 'flop' ? '转牌' : '河牌'
          pendingSkill = {
            jokerId,
            skillId: 'moon_scry',
            cards: top3,
            prompt: `月夜占卜 · 从牌库顶 ${top3.length} 张中钦定下一张${streetName}（其余烧掉）`,
            options: top3.map((c, i) => ({
              value: String(i),
              label: `锁定 ${cardText(c)} 为下张${streetName}`,
            })),
          }
          return undefined
        }
        case 'xray_peek': {
          const eid = pickEnemyId()
          if (eid === undefined) return '无在局对手'
          const enemy = liveEnemies.find((q) => q.id === eid)
          const cards = table.cheatPeekEnemy(human, eid, spec.name)
          xrayedBotIds.add(eid)
          const isPostflop = table.phase !== 'preflop' && table.board.length >= 1
          const froze = isPostflop ? table.forceFreezeCurrentStreet(human, `${spec.name} · 冻结对手本街加注`, true) : false
          const rankInfo =
            sj.level >= 2 && isPostflop
              ? ` · 当前牌型：${evaluateChallengeHand(cards, table.board, { superHands: true }).rank}`
              : ''
          const nextBoard = sj.level >= 2 && isPostflop ? table.cheatPeekDeckTop(1)[0] : undefined
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'peek', target: enemy?.seat },
            detail: `看穿 ${enemy?.name ?? '对手'} 全手：${cards.map(cardText).join(' ')}${rankInfo}${froze ? '（冻结对手本街加注）' : ''}${nextBoard ? ` · 下张公牌 ${cardText(nextBoard)}` : ''}`,
            delta: froze ? '透视+定身' : cards.map(cardText).join(' '),
            tone: 'info',
          })
          break
        }
        case 'intimidate_show': {
          const hidden = liveEnemies.filter((q) => q.shown.length < q.cards.length)
          const eid =
            typeof target === 'number' && hidden.some((q) => q.id === target)
              ? target
              : hidden[0]?.id
          if (eid === undefined) return '对手暗牌已全部公开'
          const enemy = hidden.find((q) => q.id === eid)!
          // Redraw high card(s) FIRST, then force reveal SECOND so revealed cards are never wiped!
          const res = table.cheatForceEnemyRedraw(human, eid, '威压拆牌', sj.level >= 2 ? 5 : 6, sj.level >= 2)
          const shown = table.cheatForceShow(human, eid, spec.name, sj.level >= 2)
          refreshRadarOnly(table, human)
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'redraw', target: enemy.seat },
            detail: `先将 ${enemy.name} 的 ${res.count} 张高牌强行重抽为低牌（现 ${cardText(res.fresh)}），再迫使其公开 ${shown}`,
            delta: `拆牌×${res.count}`,
            tone: 'gold',
          })
          break
        }
        case 'lulu_dare_skill': {
          const opened = table.cheatOpenOwnCard(human, spec.name)
          humanDareArmed = true
          luluGoldOnFold = true
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'show' },
            detail: `公开底牌 ${cardText(opened)}，本轮下注后对手不可平跟（逼退赏金与道具）`,
            delta: `亮 ${cardText(opened)}`,
            tone: 'gold',
          })
          break
        }
        case 'hook_enemy_skill': {
          if (sj.level < 2 && table.phase === 'preflop') return '翻牌后才可套牢对手（Lv.2 翻前可用）'
          const ableEnemies = liveEnemies.filter((q) => q.chips > 0)
          const eid =
            typeof target === 'number' && ableEnemies.some((q) => q.id === target)
              ? target
              : ableEnemies.sort((a, b) => b.chips - a.chips)[0]?.id
          if (eid === undefined) return '无有筹码对手可套牢'
          const isTargetBoss = Boolean(botMeta.get(eid)?.isBoss)
          const bossMaxCall = isTargetBoss ? Math.max(table.currentBig * 5, Math.round(table.amount * 1.5)) : undefined
          const hooked = table.cheatHookEnemy(human, eid, spec.name, bossMaxCall)
          run.stats.hookWins++
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'lock', target: hooked.seat },
            detail: isTargetBoss
              ? `钩住 Boss ${hooked.name}：本轮 ≤${bossMaxCall} 筹下注他必须跟注、禁止弃牌！`
              : `死死钩住 ${hooked.name}：本轮你下注后他必须跟注、禁止弃牌！`,
            delta: '强制跟注',
            tone: 'gold',
          })
          break
        }
        case 'disarm_enemy_skill': {
          const eligible = liveEnemies.filter((q) => q.cards.length >= 2)
          const eid =
            typeof target === 'number' && eligible.some((q) => q.id === target)
              ? target
              : eligible.sort((a, b) => b.chips - a.chips)[0]?.id
          if (eid === undefined) return '无至少 2 张底牌的对手'
          const { burned, target: enemy } = table.cheatBurnEnemyHole(human, eid, sj.level >= 2, spec.name)
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'burn', target: enemy.seat },
            detail: `烧毁 ${enemy.name} 的底牌 ${cardText(burned)}（对手仅剩 ${enemy.cards.length} 张！）`,
            delta: `烧 ${cardText(burned)}`,
            tone: 'gold',
          })
          break
        }
        case 'skip_street_skill': {
          if (sj.level < 2 && table.phase !== 'turn') return '转牌圈才可提前摊牌（Lv.2 翻牌可用）'
          if (table.choices().call > 0) return '需先跟注当前下注才可提前摊牌'
          sj.wait = jokerCooldownFor(sj)
          run.stats.skillsUsed += 1
          table.markHumanUsedSkill()
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'rush' },
            detail: '跳过后续发牌，立刻提前摊牌结算！',
            delta: '提前摊牌',
            tone: 'gold',
          })
          table.cheatEarlyShowdown(human, spec.name)
          syncBuffs()
          return undefined
        }
        case 'poison_enemy_skill': {
          const aliveBotCount = table.players.filter((p) => p.bot && p.chips > 0).length
          const targets = sj.level >= 2 ? Math.max(1, aliveBotCount) : 1
          const hasLowball = lowballActive || run.squad.some((j) => j.id === 'ch_lowball')
          const poisonCards = hasLowball ? ['As', 'Kh', 'Qd'] : ['2c', '3d', '4c']
          for (let k = 0; k < targets; k++) {
            run.poisonQueue.push(poisonCards[k % poisonCards.length])
          }
          // When Lowball is active this hand, redraw human's HIGHEST non-wild card (never toss a golden 2/3!)
          const pickIdx = lowballActive
            ? human.cards.reduce(
                (m, c, i) =>
                  (isWildCard(c) ? -1 : RANKS.indexOf(c[0])) >
                  (isWildCard(human.cards[m]) ? -1 : RANKS.indexOf(human.cards[m][0]))
                    ? i
                    : m,
                0,
              )
            : human.cards.reduce(
                (m, c, i) =>
                  (isWildCard(c) ? 99 : RANKS.indexOf(c[0])) <
                  (isWildCard(human.cards[m]) ? 99 : RANKS.indexOf(human.cards[m][0]))
                    ? i
                    : m,
                0,
              )
          const old = human.cards[pickIdx]
          const fresh = table.cheatSwapHole(
            human,
            pickIdx,
            spec.name,
            false,
            lowballActive
              ? (c) => isAllowedForHuman(c) && !isWildCard(c) && RANKS.indexOf(c[0]) <= 6
              : isAllowedForHuman,
          )
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'cut' },
            detail: `往对手下局发牌塞入 ${targets} 张${hasLowball ? '高牌（倒置联动）' : '废牌'}，己方 ${cardText(old)} → ${cardText(fresh)}`,
            delta: hasLowball ? `塞高×${targets}` : `塞废×${targets}`,
            tone: 'good',
          })
          break
        }
        case 'scissor_shred': {
          if (run.deck.length <= MIN_DECK_SIZE) return `牌库已达最小张数（${MIN_DECK_SIZE} 张）`
          const idx = Math.max(0, Math.min(human.cards.length - 1, Number(target ?? 0)))
          const old = human.cards[idx]
          const fresh = table.cheatSwapHole(
            human,
            idx,
            spec.name,
            false,
            sj.level >= 2
              ? (c) => isAllowedForHuman(c) && (isWildCard(c) || RANKS.indexOf(c[0]) >= 5)
              : isAllowedForHuman,
          )
          const dIdx = run.deck.indexOf(old)
          if (dIdx >= 0 && run.deck.length > MIN_DECK_SIZE) {
            run.deck.splice(dIdx, 1)
            run.gildedCards = run.gildedCards.filter((c) => c !== old)
          }
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'cut' },
            detail: `永久撕掉 ${cardText(old)} 并重抽 ${cardText(fresh)}（牌库剩余 ${run.deck.length} 张）`,
            delta: `删 ${cardText(old)}`,
            tone: 'gold',
          })
          break
        }
        case 'enchant_hole_skill': {
          const idx = Math.max(0, Math.min(human.cards.length - 1, Number(target ?? 0)))
          const card = human.cards[idx]
          if (isWildCard(card)) return '鬼牌本身已是全能，无需贴标'
          addTagToCard(run, card, 'dual_suit')
          addTagToCard(run, card, 'float_rank')
          if (sj.level >= 2 && !run.gildedCards.includes(card)) {
            run.gildedCards.push(card)
            run.gold += 15
            run.stats.goldEarned += 15
          }
          table.logEffect({
            source: 'skill',
            title: spec.name,
            cue: { kind: 'stamp' },
            detail: `给 ${cardText(card)} 永久贴上「双花色」与「浮动±1」${sj.level >= 2 ? '并镀金 +15 金' : ''}`,
            delta: `贴标 ${cardText(card)}`,
            tone: 'gold',
          })
          break
        }
      }
      if (sk.skillId === 'pyro_burn_skill' && sj.level >= 2 && pyroUsesThisHand < 2) {
        sj.wait = 0
      } else {
        sj.wait = jokerCooldownFor(sj)
      }
      run.stats.skillsUsed += 1
      table.markHumanUsedSkill()
      syncBuffs()
      return undefined
    } catch (e) {
      return e instanceof Error ? e.message : '技能发动失败'
    }
  }

  const resolvePendingSkill = (choice: string): string | undefined => {
    if (!pendingSkill) return '当前没有待结算技能'
    const pending = pendingSkill
    const sj = run.squad.find((j) => j.id === pending.jokerId)
    const spec = getChallengeJokerSpec(pending.jokerId)
    try {
      if (pending.skillId === 'moon_scry') {
        const pickIdx = choice === 'keep' ? 0 : choice === 'burn' ? Math.min(1, pending.cards.length - 1) : Number(choice)
        const { chosen, burned } = table.cheatScryTop3Resolve(human, Number.isFinite(pickIdx) ? pickIdx : 0, spec.name)
        table.logEffect({
          source: 'skill',
          title: spec.name,
          cue: { kind: 'peek' },
          detail: `控顶锁定下一张公牌为 ${cardText(chosen)}（烧掉 ${burned.map(cardText).join(' ') || '无'}）`,
          delta: cardText(chosen),
          tone: 'gold',
        })
      }
      pendingSkill = undefined
      if (sj) sj.wait = jokerCooldownFor(sj)
      run.stats.skillsUsed += 1
      table.markHumanUsedSkill()
      syncBuffs()
      return undefined
    } catch (e) {
      pendingSkill = undefined
      return e instanceof Error ? e.message : '技能抉择失败'
    }
  }

  const useItem = (slot: number, target?: string | number): string | undefined => {
    if (table.idle || table.current !== human) return '当前不是你的行动回合'
    if (pendingSkill) return '请先完成当前技能抉择'
    const itemId = run.items[slot]
    if (!itemId) return '该槽位没有道具'
    const spec = CHALLENGE_ITEMS[itemId]
    const liveEnemies = table.players.filter((q) => q.bot && !q.folded && q.cards.length >= 1)
    const pickEnemyId = () =>
      typeof target === 'number'
        ? target
        : typeof target === 'string' && /^\d+$/.test(target)
          ? Number(target)
          : liveEnemies.sort((a, b) => b.chips - a.chips)[0]?.id

    try {
      switch (itemId) {
        case 'swap_hole': {
          const idx = Math.max(0, Math.min(human.cards.length - 1, Number(target ?? 0)))
          const old = human.cards[idx]
          const fresh = table.cheatSwapHole(human, idx, '换牌手套', false, isAllowedForHuman)
          table.logEffect({
            source: 'item',
            title: spec.name,
            cue: { kind: 'redraw' },
            detail: `暗换底牌 ${cardText(old)} → ${cardText(fresh)}`,
            delta: cardText(fresh),
            tone: 'info',
          })
          break
        }
        case 'mulligan_hand': {
          const fresh = table.cheatMulliganHand(human, spec.name, isAllowedForHuman)
          table.logEffect({
            source: 'item',
            title: spec.name,
            cue: { kind: 'redraw' },
            detail: `整手重洗，新底牌：${fresh.map(cardText).join(' ')}`,
            delta: '全手重抽',
            tone: 'gold',
          })
          break
        }
        case 'board_swap_item': {
          let hIdx = 0
          let bIdx = 0
          if (typeof target === 'string' && target.includes(':')) {
            const [a, b] = target.split(':').map(Number)
            hIdx = Number.isFinite(a) ? Math.max(0, Math.min(human.cards.length - 1, a)) : 0
            bIdx = Number.isFinite(b) ? Math.max(0, Math.min(table.board.length - 1, b)) : 0
          } else {
            const best = pickBestHoleBoardSwap()
            hIdx = best.hIdx
            bIdx = best.bIdx
          }
          const { holeCard, boardCard } = table.cheatSwapHoleWithBoard(human, hIdx, bIdx, spec.name)
          table.logEffect({
            source: 'item',
            title: spec.name,
            cue: { kind: 'swap', board: bIdx },
            detail: `偷天换日：底牌 ${cardText(holeCard)} ↔ 公牌 ${cardText(boardCard)}`,
            delta: cardText(boardCard),
            tone: 'gold',
          })
          break
        }
        case 'burn_board': {
          if (table.phase === 'preflop') return '翻牌后才可使用焚牌火柴'
          if (table.board.length < 1) return '桌面已无公牌可烧'
          const bIdx =
            target !== undefined && /^\d+$/.test(String(target))
              ? Math.max(0, Math.min(table.board.length - 1, Number(target)))
              : table.board.length - 1
          const { old } = table.cheatBurnBoardCard(human, bIdx, spec.name)
          table.logEffect({
            source: 'item',
            title: spec.name,
            cue: { kind: 'burn', board: bIdx },
            detail: `彻底烧毁公牌 ${cardText(old)}（桌面余 ${table.board.length} 张）`,
            delta: `烧 ${cardText(old)}`,
            tone: 'info',
          })
          break
        }
        case 'paint_suit': {
          const preferredIdx =
            target !== undefined && /^\d+$/.test(String(target)) ? Number(target) : undefined
          const { targetSuit } = table.cheatPaintAllHoleSuits(human, 0, spec.name, preferredIdx)
          table.logEffect({
            source: 'item',
            title: spec.name,
            cue: { kind: 'paint' },
            detail: `将全部底牌染为 ${SUIT_GLYPH[targetSuit]} 同花色`,
            delta: `全${SUIT_GLYPH[targetSuit]}`,
            tone: 'gold',
          })
          break
        }
        case 'mirror_hole': {
          const { targetCard } = table.cheatMirrorExactCard(human, false, spec.name)
          table.logEffect({
            source: 'item',
            title: spec.name,
            cue: { kind: 'copy' },
            detail: `将最低底牌完全克隆为 ${cardText(targetCard)}（同点同花）`,
            delta: `×2 ${cardText(targetCard)}`,
            tone: 'gold',
          })
          break
        }
        case 'inject_wild': {
          const idx = typeof target === 'number' ? target : undefined
          const old = table.cheatTurnHoleWild(human, idx, spec.name)
          const wIdx = human.cards.findLastIndex(isWildCard)
          if (wIdx >= 0) tempWildCardsThisHand.add(wIdx)
          table.logEffect({
            source: 'item',
            title: spec.name,
            cue: { kind: 'wild' },
            detail: `将底牌 ${cardText(old)} 临时变为万能鬼牌（鬼★）！`,
            delta: '鬼★',
            tone: 'gold',
          })
          break
        }
        case 'peek_enemy': {
          const eid = pickEnemyId()
          if (eid === undefined) return '无在局对手'
          const enemy = liveEnemies.find((q) => q.id === eid)
          const cards = table.cheatPeekEnemy(human, eid, spec.name)
          xrayedBotIds.add(eid)
          table.logEffect({
            source: 'item',
            title: spec.name,
            cue: { kind: 'peek', target: enemy?.seat },
            detail: `看穿 ${enemy?.name ?? '对手'} 全手底牌：${cards.map(cardText).join(' ')}`,
            delta: cards.map(cardText).join(' '),
            tone: 'info',
          })
          break
        }
        case 'hook_call': {
          if (table.phase === 'preflop') return '翻牌后才可使用套牢铁钩'
          const ableEnemies = liveEnemies.filter((q) => q.chips > 0)
          const eid =
            typeof target === 'number' && ableEnemies.some((q) => q.id === target)
              ? target
              : ableEnemies.sort((a, b) => b.chips - a.chips)[0]?.id
          if (eid === undefined) return '无有筹码对手可套牢'
          const isTargetBoss = Boolean(botMeta.get(eid)?.isBoss)
          const bossMaxCall = isTargetBoss ? Math.max(table.currentBig * 5, Math.round(table.amount * 1.5)) : undefined
          const hooked = table.cheatHookEnemy(human, eid, spec.name, bossMaxCall)
          run.stats.hookWins++
          table.logEffect({
            source: 'item',
            title: spec.name,
            cue: { kind: 'lock', target: hooked.seat },
            detail: isTargetBoss
              ? `铁钩锁住 Boss ${hooked.name}：本轮 ≤${bossMaxCall} 筹下注必须跟注！`
              : `铁钩锁死 ${hooked.name}：本轮你下注后他必须跟注，禁止弃牌！`,
            delta: '强制跟注',
            tone: 'gold',
          })
          break
        }
        case 'freeze_street': {
          if (table.phase === 'preflop') return '翻牌后才可冰封和牌'
          if (!table.forceFreezeCurrentStreet(human, '冰封和牌 · 本轮禁止再加注')) {
            return '本轮已经冻结加注'
          }
          table.logEffect({
            source: 'item',
            title: spec.name,
            cue: { kind: 'freeze' },
            detail: '冻结本街加注，全员只能过牌或平跟',
            delta: '禁加注',
            tone: 'info',
          })
          break
        }
        case 'flip_lowball': {
          if (lowballActive) return '本手已开启倒置审判'
          lowballActive = true
          table.logEffect({
            source: 'item',
            title: spec.name,
            cue: { kind: 'reverse' },
            detail: '翻转沙漏！本手摊牌改为牌型越小越赢！',
            delta: '比小反转',
            tone: 'gold',
          })
          break
        }
        case 'reset_cd': {
          for (const sj of run.squad) sj.wait = 0
          pyroUsesThisHand = 0
          maxHands += 1
          table.logEffect({
            source: 'item',
            title: spec.name,
            cue: { kind: 'charge' },
            detail: `全队小丑冷却立刻清零，且本关手数上限 +1（共 ${maxHands} 手）`,
            delta: '全清零+1手',
            tone: 'gold',
          })
          break
        }
      }
      run.items.splice(slot, 1)
      run.stats.itemsUsed += 1
      table.markHumanUsedSkill()
      syncBuffs()
      return undefined
    } catch (e) {
      return e instanceof Error ? e.message : '道具使用失败'
    }
  }

  const playCurrentBot = () => {
    const actor = table.current
    if (!actor || !actor.bot) return
    const meta = botMeta.get(actor.id)
    const crown = currentCrownRule()
    playChallengeBot(table, {
      persona: meta?.persona ?? 'balanced_pro',
      bossPower: meta?.bossPower,
      isBoss: meta?.isBoss,
      luluStance: crown?.stance,
      rand: () => nextRand(run),
    })
  }

  const finalizeStageIfDone = (): ChallengeTableView['stageOutcome'] => {
    if (stageFinalized) return stageOutcome
    if (table.phase !== 'result') return undefined
    const botsLeft = table.players.filter((p) => p.bot && p.chips > 0).length
    const clearedByKo = botsLeft === 0 && human.chips > 0
    const clearedByTarget = human.chips >= stage.targetChips
    const busted = human.chips <= 0
    const outOfHands = table.hand >= maxHands

    if (!clearedByKo && !clearedByTarget && !busted && !outOfHands) return undefined

    stageFinalized = true
    // Always clear stale squad cooldowns between stages / retries!
    for (const sj of run.squad) sj.wait = 0
    pyroUsesThisHand = 0
    if (clearedByKo || clearedByTarget) {
      const surplus = Math.max(0, human.chips - stage.targetChips)
      const surplusGold = Math.min(35, Math.floor(surplus / 150) * 5)
      const handsSaved = Math.max(0, maxHands - table.hand)
      const speedGold = Math.min(28, handsSaved * 4) + (clearedByKo ? 25 : 0)
      const interestGold = 0
      const baseGold = stage.clearGold
      const totalGold = baseGold + surplusGold + speedGold + interestGold
      run.gold += totalGold
      run.stats.goldEarned += totalGold
      run.stats.stagesCleared += 1
      run.nextStageTargetBoost = 0

      // Post-stage passive Joker & Relic triggers
      if (run.squad.some((j) => j.id === 'ch_wild_joker')) {
        addWildToDeck(run, 1)
      }
      if (run.relics.includes('slim_box')) {
        for (let k = 0; k < 2 && run.deck.length > MIN_DECK_SIZE; k++) {
          dropLowestUntaggedNonWild(run)
        }
      }
      if (run.relics.includes('wild_amulet')) {
        addWildToDeck(run, 1)
      }
      if (run.relics.includes('print_press')) {
        pushPrintedCard(run, highestNonWildCard(run.deck))
      }
      if (run.relics.includes('gadget_pouch') && run.items.length < MAX_ITEM_SLOTS) {
        run.items.push(pickOne(run, Object.keys(CHALLENGE_ITEMS) as ChallengeItemId[]))
      }

      const isFinalVictory = run.act === 3 && run.stage === 3
      run.lastClearReport = {
        stageName: stage.name,
        clearedByKo,
        finalChips: human.chips,
        targetChips: stage.targetChips,
        handsUsed: table.hand,
        maxHands,
        baseGold,
        surplusGold,
        speedGold,
        interestGold,
        totalGold,
        isFinalVictory,
      }
      if (isFinalVictory) {
        stageOutcome = 'run_won'
        run.phase = 'victory'
      } else {
        stageOutcome = 'cleared'
        run.rewardOptions = generateStageRewards(run, stage)
        run.phase = 'reward'
      }
      return stageOutcome
    }

    run.lives -= 1
    run.retryCount += 1
    if (run.lives <= 0) {
      stageOutcome = 'run_lost'
      run.phase = 'defeat'
    } else {
      if (run.items.length < MAX_ITEM_SLOTS) {
        run.items.push(pickOne(run, Object.keys(CHALLENGE_ITEMS) as ChallengeItemId[]))
      }
      stageOutcome = 'life_lost'
    }
    return stageOutcome
  }

  const buildHud = (): ChallengeTableView => {
    const blindInfo = stageBlindForHand(stage, Math.max(1, table.hand))
    const ante = Math.max(5, Math.round((blindInfo.big * (stage.mutators.includes('heavy_ante') ? 0.5 : 0.2)) / 5) * 5)
    const enemyPersonas: Record<number, ChallengeEnemyPersonaView> = {}
    for (const p of table.players) {
      if (!p.bot) continue
      const meta = botMeta.get(p.id)
      const pSpec = CHALLENGE_BOT_PERSONAS[meta?.persona ?? 'balanced_pro']
      enemyPersonas[p.seat] = {
        persona: pSpec.id,
        label: pSpec.label,
        tip: pSpec.tip,
        isBoss: meta?.isBoss,
      }
    }
    const crown = currentCrownRule()
    const wildCount = run.deck.filter(isWildCard).length
    return {
      ascension: run.ascension,
      act: run.act,
      stage: run.stage,
      stageName: stage.name,
      stageKind: stage.kind,
      bossName: stage.bossName,
      bossTitle: stage.bossTitle,
      bossPowerId: stage.bossPowerId,
      bossPowerText:
        stage.bossPowerId === 'lulu_crown' && run.ascension >= 4 && stage.bossPowerText
          ? stage.bossPowerText.replace('3 张底牌', '4 张底牌')
          : stage.bossPowerText,
      bossActiveRule: crown ? `${crown.name}：${crown.desc}` : undefined,
      targetChips: stage.targetChips,
      hand: table.hand,
      maxHands,
      ante,
      nextBlindHand: blindInfo.nextHand,
      nextBig: blindInfo.nextBig,
      lives: run.lives,
      maxLives: run.maxLives,
      gold: run.gold,
      mutators: stage.mutators,
      squad: run.squad.map((j) => ({ ...j })),
      activeSkills: buildActiveSkills(),
      pendingSkill,
      relics: run.relics.slice(),
      maxRelics: MAX_RELICS,
      items: run.items.map((id, slot) => ({ slot, id })),
      deckSize: run.deck.length,
      gildedCards: run.gildedCards.slice(),
      cardTags: { ...run.cardTags },
      bannedRanks: run.bannedRanks.slice(),
      bannedSuits: run.bannedSuits.slice(),
      exclusiveBoard: exclusiveBoard.slice(),
      stashedCard: run.stashedCard,
      lowballActive,
      hookedSeat: table.getHookedSeat(),
      radarSummary,
      oracleCards: oracleCards.slice(),
      activeBuffs: activeBuffs.slice(),
      activeCombos: detectActiveCombos({
        squad: run.squad,
        relics: run.relics,
        items: run.items,
        deckSize: run.deck.length,
        wildCount,
        bannedCount: run.bannedRanks.length + run.bannedSuits.length,
        taggedCount: Object.keys(run.cardTags).length,
      }),
      lastBonusNotes: lastBonusNotes.slice(),
      enemyPersonas,
      playerArt: humanArt,
      stageOutcome,
    }
  }

  return {
    table,
    human,
    stage,
    get maxHands() {
      return maxHands
    },
    get bossTriggersThisStage() {
      return bossTriggersThisStage
    },
    useSquadSkill,
    resolvePendingSkill,
    useItem,
    playCurrentBot,
    buildHud,
    finalizeStageIfDone,
    getLastBonusNotes: () => lastBonusNotes.slice(),
    getEffectLog: () => table.view(human.seat).effectLog ?? [],
  }
}
