import { z } from 'zod'
import type { ChallengeTableView } from './challenge.ts'
export * from './challenge.ts'

export const JOKERS = [
  { id: 'lulu', name: '狗尾巴噜噜', color: '#ffb548' },
  { id: 'classic', name: '经典小丑', color: '#61bcff' },
  { id: 'scarlet', name: '红蓝戏法', color: '#ff6558' },
  { id: 'heart', name: '红心笑匠', color: '#ff5954' },
  { id: 'spade', name: '黑桃魔术', color: '#cbdaed' },
  { id: 'gold', name: '日耀小丑', color: '#ffd155' },
  { id: 'prism', name: '幻彩小丑', color: '#ffaddf' },
  { id: 'duo', name: '双面戏剧', color: '#fcfff4' },
  { id: 'negative', name: '底片小丑', color: '#eff279' },
  { id: 'mask', name: '假面舞会', color: '#fa4f55' },
  { id: 'mint', name: '薄荷戏法师', color: '#46efad' },
  { id: 'moon', name: '月夜小丑', color: '#cda2ff' },
  { id: 'diamond', name: '方块马戏', color: '#ffa574' },
  { id: 'lion', name: '醒狮阿福', color: '#ffb138' },
  { id: 'captain', name: '独眼船长', color: '#52baff' },
  { id: 'sakura', name: '樱花舞姬', color: '#ff94b2' },
  { id: 'arcade', name: '霓虹玩家', color: '#58fbe5' },
  { id: 'glacier', name: '冰晶守卫', color: '#95dfff' },
  { id: 'blaze', name: '烈焰赌徒', color: '#ff7544' },
  { id: 'clock', name: '钟表匠', color: '#ffce77' },
  { id: 'pond', name: '荷塘蛙王', color: '#9ee967' },
  { id: 'mime', name: '无声默剧', color: '#ece3ed' },
  { id: 'honey', name: '采蜜小蜂', color: '#ffca41' },
  { id: 'orbit', name: '星环旅人', color: '#ae90ff' },
  { id: 'sundae', name: '草莓圣代', color: '#ff91a8' },
] as const
export type JokerId = (typeof JOKERS)[number]['id']
export const jokerOf = (id: JokerId) => JOKERS.find((j) => j.id === id) ?? JOKERS[0]
export const DEFAULT_JOKER = 'classic' as const
export type SkillJoker = Exclude<JokerId, typeof DEFAULT_JOKER>
export const SKILL_JOKERS = JOKERS.map((j) => j.id).filter((id) => id !== DEFAULT_JOKER)
export type SkillTag = '扩牌' | '变牌' | '改型' | '控牌' | '魔术' | '颠覆' | '控行' | '情报'
export interface SkillSpec {
  name: string
  tag: SkillTag
  cooldown: 2 | 3
  text: string
}
export const JOKER_SKILLS: Record<SkillJoker, SkillSpec> = {
  heart: { name: '第三只手', tag: '扩牌', cooldown: 3, text: '翻牌前或翻牌圈，多摸 1 张底牌并保留至摊牌（共 3 张）。' },
  orbit: { name: '独享星轨', tag: '扩牌', cooldown: 3, text: '翻牌或转牌，暗发 1 张仅你可见且仅你可用的专属公牌。' },
  prism: { name: '幻彩鬼牌', tag: '变牌', cooldown: 3, text: '翻牌或转牌，自选桌上 1 张公共牌点化为万能鬼牌 ★（全桌共享）。' },
  spade: { name: '四牌成神', tag: '改型', cooldown: 3, text: '翻牌或转牌发动，本手仅你 4 张同花即同花、4 张连张即顺子。' },
  blaze: { name: '焚桌烧牌', tag: '控牌', cooldown: 2, text: '翻牌后，自选桌上 1 张公共牌彻底烧毁，本手所有人都无法使用。' },
  sakura: { name: '落樱扩桌', tag: '扩牌', cooldown: 2, text: '翻牌或转牌，立刻额外翻出 1 张公共牌加入牌桌（全桌共享）。' },
  pond: { name: '双河戏法', tag: '控牌', cooldown: 2, text: '翻牌或转牌发动，本手摊牌多跑 1 张平行河牌，底池对半各决胜负。' },
  clock: { name: '时光快进', tag: '控行', cooldown: 2, text: '翻牌或转牌无人下注时，跳过后续发牌与下注，全员直接摊牌。' },
  scarlet: { name: '天地互换', tag: '魔术', cooldown: 2, text: '翻牌或转牌，自选 1 张底牌与桌上 1 张公共牌直接对调位置。' },
  sundae: { name: '换球戏法', tag: '魔术', cooldown: 2, text: '翻牌或转牌，自选 1 张底牌，与指定对手随机 1 张底牌互换。' },
  mime: { name: '借花献佛', tag: '魔术', cooldown: 3, text: '翻牌或转牌，暗中拓印指定对手 1 张随机底牌加入手牌（共 3 张）。' },
  honey: { name: '袖口藏蜜', tag: '魔术', cooldown: 2, text: '任意街次，将 1 张底牌藏进袖口并重抽；下局开局自动带入。' },
  diamond: { name: '点数拨盘', tag: '变牌', cooldown: 2, text: '翻牌或转牌，选 1 张底牌将点数 +1 或 -1（花色不变，2↔A 环绕）。' },
  gold: { name: '点金染花', tag: '变牌', cooldown: 3, text: '翻牌或转牌，选一种花色，本手将你的全部底牌染成该花色。' },
  negative: { name: '倒置审判', tag: '颠覆', cooldown: 3, text: '翻牌或转牌发动，本手摊牌改为「比小」（牌型越小、单牌越低越赢）。' },
  lulu: { name: '摇尾巴', tag: '控行', cooldown: 2, text: '翻牌或转牌，公开 1 张底牌下注；对手跟注须公开 1 张，加注可免。' },
  duo: { name: '强制加戏', tag: '控行', cooldown: 2, text: '翻牌或转牌下注并加戏，本轮对手不可平跟，须加注或弃牌。' },
  glacier: { name: '绝对冰封', tag: '控行', cooldown: 2, text: '翻牌或转牌下注并冰封，本轮全桌禁止再加注，只能跟注或弃牌。' },
  captain: { name: '船长铁钩', tag: '控行', cooldown: 2, text: '翻牌或转牌无人下注时，钩住指定对手下注（≤1 倍底池），其本轮不可弃牌。' },
  lion: { name: '醒狮怒吼', tag: '控行', cooldown: 2, text: '翻牌或转牌过牌并狮吼，下家本轮不可过牌，须下注或弃牌。' },
  arcade: { name: '复活币', tag: '颠覆', cooldown: 2, text: '翻牌后开启护盾：本手若你弃牌，立刻从底池退回已投入筹码的 50%。' },
  mask: { name: '假面换魂', tag: '控牌', cooldown: 2, text: '翻牌或转牌，令指定对手公开弃掉 1 张随机底牌，再暗抽 1 张新牌。' },
  moon: { name: '月夜占卜', tag: '情报', cooldown: 3, text: '翻牌或转牌，私密预览牌库顶 3 张牌，钦定 1 张为下张公牌、弃掉其余 2 张。' },
  mint: { name: '读心冷读', tag: '情报', cooldown: 2, text: '翻牌后，指定 1 名对手，私密偷看其 1 张暗牌，并得知你俩当前谁更大。' },
}
export const JOKER_RECOVERY = 2
export const jokerCooldown = (id: SkillJoker): 2 | 3 => JOKER_SKILLS[id].cooldown
export const JOKER_DRAFT_SECONDS = 30

export const SUPER_TABLE_EVENTS = [
  { id: 'all_three', name: '全员扩容', text: '本手全桌每人起手发 3 张底牌（8 选 5）。' },
  { id: 'six_board', name: '六张公牌', text: '本手翻牌多发 1 张，全桌共享 6 张公共牌。' },
  { id: 'lowball_night', name: '倒置之夜', text: '本手摊牌改为比小：牌型越小、单牌越低越赢！' },
  { id: 'short_made_party', name: '浅水狂欢', text: '本手全员 4 张同花即成同花、4 张连张即成顺子！' },
  { id: 'dual_river_night', name: '双河决战', text: '本手摊牌自动多跑 1 张平行河牌，底池对半各决胜负。' },
  { id: 'full_charge', name: '全员充能', text: '本手开局全桌小丑技能冷却立即清零！' },
  { id: 'ante_surge', name: '狂潮底注', text: '本手开局全员额外投入 2 BB 底注，底池瞬间翻涌。' },
  { id: 'open_party', name: '暗牌狂潮', text: '本手开局全员各自随机公开 1 张底牌，全桌明暗博弈。' },
] as const
export type SuperTableEventId = (typeof SUPER_TABLE_EVENTS)[number]['id']
export const SUPER_EVENT_INTERVAL = 3
const joker = z.enum(JOKERS.map(({ id }) => id))
export const ProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(12)
    .regex(/^[\p{L}\p{M}\p{N}_· -]+$/u),
  joker,
})
export type Profile = z.infer<typeof ProfileSchema>
export const usernameKey = (name: string) => name.trim().normalize('NFKC').toLowerCase().replace(/ +/g, ' ')
export const isTestUser = (name: string) => /^test_[0-9]{4}$/.test(usernameKey(name))
export const LoginSchema = z.object({
  name: ProfileSchema.shape.name,
  joker: joker.optional(),
  password: z.string().min(1).max(128).regex(/\S/),
  legacyKey: z.string().regex(/^[a-f0-9]{32}$/).optional(),
})
export type Login = z.infer<typeof LoginSchema>
export const SessionSchema = z.object({
  name: ProfileSchema.shape.name,
  token: z.string().regex(/^[a-f0-9]{64}$/),
  isTest: z.boolean().optional(),
})
export type Session = z.infer<typeof SessionSchema>
export const SessionProfileSchema = SessionSchema.extend({ joker: joker.optional() })
export const SessionStatusSchema = z.object({
  name: ProfileSchema.shape.name,
  joker: joker.optional(),
  isTest: z.boolean().optional(),
})
export const EMPTY_ROOM_MINUTES = 30
export const MAX_SEATS = 8
export const NEXT_HAND_SECONDS = [3, 5, 10, 0] as const // 0 keeps manual dealing
export const SEVEN_TWO_BOUNTIES = [0, 1, 2, 3, 5] as const // 0 disables 7-2 bounty game
export type SevenTwoBounty = (typeof SEVEN_TWO_BOUNTIES)[number]
export const TABLE_TIMING_MS = { gap: 1000, flop: 1500, turn: 1500, river: 2000, settlement: 2500 } as const
export const BOARD_PEEK_MS = 1000
export const BOARD_REVEAL_STYLES = ['dealer', 'slam', 'joker', 'katana', 'arcade'] as const
export type BoardRevealStyle = (typeof BOARD_REVEAL_STYLES)[number]
export interface BoardCardPeek {
  slot: 0 | 1 | 2 | 3 | 4
  card: Card
  startedAt: number
}

// Include the pause before each street, never replay cards already on the table.
export function boardRevealMs(from: number, to: number) {
  const { gap, flop, turn, river } = TABLE_TIMING_MS
  if (to <= from) return 0
  if (from < 3 && (from > 0 || to < 3)) {
    let total = gap + turn
    if (to >= from + 2) total += gap + river
    if (to > from + 2) total += (to - (from + 2)) * (gap + turn)
    return total
  }
  return (from < 3 && to >= 3 ? gap + flop : 0)
    + (from < 4 && to >= 4 ? gap + turn : 0)
    + (from < 5 && to >= 5 ? gap + river : 0)
}
const nextHandSeconds = z.literal(NEXT_HAND_SECONDS)
const sevenTwoBounty = z.literal(SEVEN_TWO_BOUNTIES)
export const RulesSchema = z.object({
  limit: z.number().int().min(2).max(MAX_SEATS),
  stack: z.union([z.literal(1000), z.literal(2000), z.literal(5000), z.literal(10000)]),
  big: z.union([z.literal(10), z.literal(20), z.literal(50), z.literal(100)]),
  seconds: z.union([z.literal(15), z.literal(30), z.literal(60)]),
  nextHandSeconds: nextHandSeconds.default(3),
  sevenTwoBounty: sevenTwoBounty.default(3),
  squidGame: z.boolean().default(true),
  allowBoardPeek: z.boolean().default(false),
  wildEvents: z.boolean().default(true),
  mode: z.enum(['classic', 'skills']).optional(),
})
export type Rules = z.infer<typeof RulesSchema>
export const DEFAULT_RULES = RulesSchema.parse({ limit: MAX_SEATS, stack: 1000, big: 20, seconds: 30, mode: 'classic' })

export const JoinSchema = z.object({
  profile: ProfileSchema,
  token: SessionSchema.shape.token,
  rules: RulesSchema.optional(),
  compact: z.boolean().optional(),
})
export type JoinOptions = z.infer<typeof JoinSchema>

export const RANKS = '23456789TJQKA'
export const SUITS = 'shdc'
export const WILD_CARD = 'W*' as const
export const isWildCard = (card: Card) => card === WILD_CARD || card[0] === 'W'
export const SUIT_GLYPH: Record<string, string> = { s: '♠', h: '♥', c: '♣', d: '♦', '*': '★' }
export type Card = string
export const rankLabel = (card: Card) => (card[0] === 'W' ? '鬼' : card[0] === 'T' ? '10' : card[0])
export const isSevenTwo = (cards: readonly Card[]) =>
  cards.length === 2 && ((cards[0][0] === '7' && cards[1][0] === '2') || (cards[0][0] === '2' && cards[1][0] === '7'))
export const HAND_NAMES = [
  '高牌',
  '一对',
  '两对',
  '三条',
  '顺子',
  '同花',
  '葫芦',
  '四条',
  '同花顺',
  '皇家同花顺',
  '五条',
  '同花葫芦',
  '同花四条',
  '同花五条',
]
export const STREETS = { preflop: '翻牌前', flop: '翻牌圈', turn: '转牌圈', river: '河牌圈' } as const
export type Street = keyof typeof STREETS
export type Phase = Street | 'waiting' | 'draft' | 'result'
const holeIndex = z.number().int().min(0).max(5)
export const MoveSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('fold') }),
  z.object({
    type: z.literal('check'),
    joker: z.literal(true).optional(),
    jokerId: z.enum(SKILL_JOKERS).optional(),
  }),
  z.object({ type: z.literal('call'), show: holeIndex.optional() }),
  z.object({
    type: z.literal('raise'),
    to: z.number().int().positive().max(1_000_000),
    show: holeIndex.optional(),
    joker: z.literal(true).optional(),
    jokerId: z.enum(SKILL_JOKERS).optional(),
    hookSeat: z.number().int().min(0).max(MAX_SEATS - 1).optional(),
  }),
])
export type Move = z.infer<typeof MoveSchema>
const key = z.number().int().nonnegative()
export const THROW_ITEMS = ['chip', 'bomb', 'poop', 'flower', 'snow', 'egg', 'tomato', 'heart'] as const
export type ThrowItem = typeof THROW_ITEMS[number]
export const THROW_COOLDOWN_MS = 450
export const MAX_ACTIVE_THROWS = 12
export const THROW_MS = {
  chip: 1450, bomb: 2900, poop: 2300, flower: 2200,
  snow: 2600, egg: 2200, tomato: 1950, heart: 2250,
} satisfies Record<ThrowItem, number>
export interface ItemThrow {
  id: number
  from: number
  to: number
  item: ThrowItem
  startedAt: number
}
export type PeekDecision = 'reject' | 'allow' | 'always'
export type PeekState = 'canRequest' | 'canInstant' | 'pending' | 'approved' | 'always' | 'rejected' | 'lockedByBet'
export interface PeekRequest {
  id: number
  hand: number
  fromId: number
  fromSeat: number
  fromName: string
  fromJoker: JokerId
  toId: number
  toSeat: number
}
export type PlayerAura = 'hot' | 'blazing' | 'tilt'
export interface RunoutEquityStage {
  boardCount: 0 | 3 | 4 | 5
  equities: Record<number, number>
  outs?: Record<number, number>
}
export interface RunoutEquity {
  fromBoard: number
  stages: RunoutEquityStage[]
}
export interface HandHighlight {
  kind: 'riverKill' | 'cooler'
  label: string
  winnerSeat: number
  winnerId: number
  loserSeat?: number
  loserId?: number
  beforeEquity?: number
  outs?: number
  riverCard?: Card
  detail: string
}
export interface BountyAward {
  hand: number
  winnerId: number
  winnerSeat: number
  winnerName: string
  cards: Card[]
  perPlayer: number
  total: number
  payers: { id: number; seat: number; amount: number }[]
}
export interface SquidDebtItem {
  toId: number
  toName: string
  amount: number
}
export interface SquidSettlement {
  hand: number
  loserId: number
  loserSeat: number
  loserName: string
  unit: number
  totalOwed: number
  totalPaid: number
  unpaid: number
  transfers: { toId: number; toSeat: number; toName: string; squids: number; paid: number; owed: number }[]
}
export interface SquidRepayment {
  id: number
  fromId: number
  fromName: string
  total: number
  transfers: { toId: number; toName: string; amount: number }[]
}
export interface SideBet {
  id: number
  bettorId: number
  bettorSeat: number
  bettorName: string
  bettorJoker: JokerId
  targetId: number
  targetSeat: number
  targetName: string
  amount: number
}
export interface SideBetSettlement {
  hand: number
  status: 'settled' | 'refunded'
  totalPool: number
  reason?: string
  payouts: { id: number; seat: number; name: string; targetName: string; staked: number; won: number; net: number }[]
}
export const EMOTES = [
  'bluff',
  'catch',
  'spotlight',
  'allin',
  'rich',
  'cry',
  'sweat',
  'gg',
  'sleep',
  'peek',
  'flip',
  'pray',
  'cook',
  'ghost',
  'clown',
  'bonk',
  'rage',
  'run',
  'dead',
  'frozen',
  'shock',
  'laugh',
  'lucky',
  'party',
  'flex',
  'king',
  'kiss',
  'popcorn',
  'tea',
  'question',
  'dizzy',
  'shy',
  'cheers',
  'blue',
  'void',
  'chick',
  'ufo',
  'magic',
  'money',
  'capy-chill',
  'capy-stack',
  'capy-bath',
  'capy-jester',
  'capy-king',
  'capy-chef',
  'capy-wizard',
  'capy-sleep',
  'capy-frog',
  'capy-rich',
  'capy-rage',
  'capy-cry',
] as const
export type Emote = (typeof EMOTES)[number]
export const EMOTE_MS = 3200
export const EMOTE_COOLDOWN_MS = 1500
export interface PlayerEmote {
  emote: Emote
  startedAt: number
}
export const CHAT_MAX_LENGTH = 50
export const CHAT_MS = 4500
export const CHAT_COOLDOWN_MS = 1000
export const CHAT_HISTORY_LIMIT = 100
export interface PlayerChat {
  id: number
  text: string
  startedAt: number
}
export interface ChatMessage {
  id: number
  playerId: number
  name: string
  joker: JokerId
  kind: 'text' | 'emote'
  text?: string
  emote?: Emote
  sentAt: number
}
export const CommandSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('throwItem'), to: key, item: z.enum(THROW_ITEMS) }),
  z.object({ op: z.literal('emote'), emote: z.enum(EMOTES) }),
  z.object({ op: z.literal('chat'), text: z.string().trim().min(1).max(CHAT_MAX_LENGTH) }),
  z.object({ op: z.literal('sitOut'), away: z.boolean() }),
  z.object({ op: z.literal('move'), hand: key, turn: key, maxTo: key.optional(), move: MoveSchema }),
  z.object({ op: z.literal('addBot') }),
  z.object({ op: z.literal('removeBot'), seat: key }),
  z.object({ op: z.literal('start') }),
  z.object({ op: z.literal('settleAfterHand'), hand: key, enabled: z.boolean() }),
  z.object({ op: z.literal('setNextHandSeconds'), seconds: nextHandSeconds }),
  z.object({ op: z.literal('setSevenTwoBounty'), bounty: sevenTwoBounty }),
  z.object({ op: z.literal('setSquidGame'), enabled: z.boolean() }),
  z.object({ op: z.literal('setWildEvents'), enabled: z.boolean() }),
  z.object({ op: z.literal('lobby') }),
  z.object({ op: z.literal('rebuy') }),
  z.object({ op: z.literal('reviewRebuy'), id: key, approve: z.boolean() }),
  z.object({ op: z.literal('giftChips'), to: key, amount: z.number().int().positive(), turn: key }),
  z.object({ op: z.literal('showHand'), hand: key }),
  z.object({
    op: z.literal('peekBoard'),
    hand: key,
    slot: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  }),
  z.object({ op: z.literal('requestPeek'), hand: key, to: key }),
  z.object({ op: z.literal('respondPeek'), id: key, decision: z.enum(['reject', 'allow', 'always']) }),
  z.object({ op: z.literal('revokePeekAlways'), viewerId: key }),
  z.object({ op: z.literal('sideBet'), hand: key, target: key, amount: z.number().int().positive().max(1_000_000) }),
  z.object({ op: z.literal('selectJoker'), turn: key, joker: z.enum(SKILL_JOKERS) }),
  z.object({
    op: z.literal('skill'),
    hand: key,
    turn: key,
    choice: z.string().max(16).optional(),
    jokerId: z.enum(SKILL_JOKERS).optional(),
  }),
  z.object({ op: z.literal('sync') }),
])
export type Command = z.infer<typeof CommandSchema>

export interface Choices {
  call: number
  minTo: number
  maxTo: number
  canRaise: boolean
}
export interface PokerAction {
  kind: Move['type'] | 'bet' | 'allin'
  turn: number
}
export interface PlayerView extends Profile {
  holeCount?: number
  id: number
  handsPlayed: number
  sessionNet: number
  seat: number
  chips: number
  online: boolean
  away: boolean
  bot: boolean
  /** The player left, but their seat is still settling this hand. */
  left?: boolean
  eliminated?: boolean
  status: 'playing' | 'folded' | 'allin' | 'waiting'
  bet: number
  invested: number
  heat?: 'allin'
  aura?: PlayerAura
  winStreak?: number
  leader?: boolean
  last: string
  lastMove?: PokerAction
  emote?: PlayerEmote
  chat?: PlayerChat
  cards: Card[]
  handRevealed?: boolean
  peeked?: boolean
  peekState?: PeekState
  peekAlwaysGranted?: boolean
  jokerWait?: number
  rank?: string
  bestCards?: Card[]
  won: number
  bountyNet?: number
  squidNet?: number
  sideBetNet?: number
  squids?: number
  squidDebt?: number
  squidDebts?: SquidDebtItem[]
  net: number
}
export type DepartedPlayer = Pick<PlayerView, 'id' | 'name' | 'joker' | 'bot' | 'chips' | 'handsPlayed' | 'sessionNet'>
export interface EliminatedPlayer {
  id: number
  name: string
  joker: JokerId
  seat: number
  hand: number
  handsPlayed: number
  sessionNet: number
}
export interface Pot {
  amount: number
  winners: number[]
  rank: string
}
export const HISTORY_LIMIT = 20
export const EFFECT_LOG_LIMIT = 150
export type EffectLogSource =
  | 'skill'
  | 'item'
  | 'relic'
  | 'boss'
  | 'mutator'
  | 'gilded'
  | 'rule'
  | 'summary'
export type EffectLogPhase = 'stage' | 'preflop' | 'flop' | 'turn' | 'river' | 'showdown'
/** Public anchors never contain card values. Only the viewer can receive their own hole index. */
export interface TableCue {
  kind: 'burn' | 'redraw' | 'swap' | 'draw' | 'copy' | 'paint' | 'wild' | 'stamp' | 'stash'
    | 'cut' | 'peek' | 'show' | 'freeze' | 'lock' | 'reverse' | 'split' | 'rush'
    | 'shield' | 'charge' | 'reward' | 'rule'
  target?: number
  board?: number
  hole?: number
}
export interface EffectLogEntry {
  id: number
  hand: number
  phase: EffectLogPhase
  source: EffectLogSource
  title: string
  actor?: string
  cue?: TableCue
  detail: string
  delta?: string
  tone?: 'good' | 'gold' | 'bad' | 'info'
  private?: boolean
}
export interface HandResult {
  id: number
  bot: boolean
  name: string
  seat: number
  net: number
  won: number
  bountyNet?: number
  squidNet?: number
  sideBetNet?: number
  sideBetOnly?: boolean
  /** Highest voluntary preflop action. Null means neither, omitted for untracked hands. */
  preflop?: 'call' | 'raise' | null
  allIn?: boolean
  /** HAND_NAMES index, only for players still in at public showdown. */
  showdownRank?: number
  showdownPair?: 'AA' | 'KK' | 'other'
}
export interface Summary {
  /** Missing on older archives, which cannot reliably distinguish game modes. */
  mode?: Rules['mode']
  hand: number
  amount: number
  board: Card[]
  pots: Pot[]
  players: HandResult[]
  log: string[]
  bounty?: BountyAward
  squidSettlement?: SquidSettlement
  sideBetResult?: SideBetSettlement
  highlight?: HandHighlight
}
export interface RankingStats {
  bestNet: number
  worstNet: number
  longestStreak: number
  biggestPot: number
  mainWins: number
  splits: number
  uncontested: number
  showdowns: number
  showdownRanks: number[]
  pocketPairs: number
  aces: number
  kings: number
  entered: number
  raised: number
  allIns: number
  allInWins: number
  riverKills: number
  coolers: number
  bounties: number
  bountyChips: number
  squidLosses: number
  sideBetWins: number
}
export interface Ranking {
  rank: number
  name: string
  hands: number
  net: number
  joker: JokerId
  stats: RankingStats
}
export interface ChipGift {
  id: number
  from: number
  to: number
  amount: number
}
export interface RebuyRequest {
  id: number
  playerId: number
  status: 'pending' | 'approved' | 'credited' | 'rejected'
}
export type SuperSkillKind =
  | 'instant'
  | 'check'
  | 'bet_show'
  | 'bet_dare'
  | 'bet_freeze'
  | 'bet_hook'
  | 'hole'
  | 'board'
  | 'hole_board'
  | 'target'
  | 'hole_target'
  | 'hole_rank_shift'
  | 'suit'

export interface SuperSkillTarget {
  seat: number
  name: string
  joker: JokerId
  chips: number
}

export interface SuperHandState {
  tableEvent?: { id: SuperTableEventId; name: string; text: string }
  lowball?: boolean
  dualRiver?: boolean
  shortMade?: boolean
  shortMadeSeats?: number[]
  exclusiveCard?: Card
  exclusiveSeats?: number[]
  stashedCard?: Card
  insured?: boolean
  hooked?: boolean
  hookedSeat?: number
}

export interface Snapshot {
  code: string
  me: number
  host: number
  rules: Rules
  players: PlayerView[]
  /** Former room members no longer occupying a seat, keyed by player ID. */
  departedPlayers?: DepartedPlayer[]
  eliminatedPlayers?: EliminatedPlayer[]
  /** Room-wide hold on the next deal, independent of the normal deal interval. */
  settleAfterHand?: boolean
  phase: Phase
  dealer: number
  small: number
  big: number
  board: Card[]
  actor: number
  ownBestCards?: Card[]
  hand: number
  turn: number
  bet: number
  amount: number
  choices?: Choices
  now: number
  deadline: number
  pots: Pot[]
  log: string[]
  effectLog?: EffectLogEntry[]
  history: Summary[]
  chat: ChatMessage[]
  canShowHand?: boolean
  canClaimSevenTwo?: boolean
  canPeekBoard?: boolean
  boardPeeks?: BoardCardPeek[]
  revealStyle?: BoardRevealStyle
  bounty?: BountyAward
  squidActive?: boolean
  squidDangerSeats?: number[]
  squidSettlement?: SquidSettlement
  squidRepayment?: SquidRepayment
  sideBets?: SideBet[]
  canSideBet?: boolean
  sideBetBlockedReason?: 'peeked' | 'lowChips'
  sideBetResult?: SideBetSettlement
  runoutEquity?: RunoutEquity
  highlight?: HandHighlight
  peekRequests?: PeekRequest[]
  chipGift?: ChipGift
  itemThrows?: ItemThrow[]
  rebuy?: RebuyRequest
  pendingRebuys?: RebuyRequest[]
  practiceOutcome?: 'win' | 'loss'
  challenge?: ChallengeTableView
  draft?: { options: SkillJoker[]; remaining: number }
  skill?: {
    kind: SuperSkillKind
    options?: { value: string; label: string }[]
    targets?: SuperSkillTarget[]
    hole?: boolean
    board?: boolean
    betMax?: number
    dareBetMax?: number
    freezeBet?: boolean
    hookBetMax?: number
    check?: boolean
  }
  skillPending?: {
    id: SkillJoker
    card?: Card
    cards?: Card[]
    prompt: string
    options: { value: string; label: string }[]
  }
  superState?: SuperHandState
  showOnCall?: boolean
  mustBet?: boolean
  noCall?: boolean
  streetFrozen?: boolean
  jokerNotice?: string
  jokerPrivate?: string
}
export const betweenHands = (phase: Phase): phase is 'waiting' | 'result' =>
  phase === 'waiting' || phase === 'result'
