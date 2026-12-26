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
export const JOKER_SKILLS: Record<SkillJoker, { name: string; text: string }> = {
  lulu: { name: '摇尾巴', text: '翻牌或转牌亮一张下注，跟注者须亮一张，加注可免。' },
  scarlet: { name: '换牌', text: '翻牌或转牌，暗弃一张底牌并重抽一张。' },
  heart: { name: '换心', text: '翻牌前，多摸一张底牌，三选二保留。' },
  spade: { name: '验牌', text: '翻牌后面对下注，公开最后下注者当前的牌型名称。' },
  gold: { name: '追光', text: '翻牌时，向全桌公开转牌点数，并独享它的花色。' },
  prism: { name: '折光', text: '翻牌或转牌，偷看你与下家当前谁的牌力更大。' },
  duo: { name: '加戏', text: '翻牌或转牌下注，本轮对手不能平跟，须加注或弃牌。' },
  negative: { name: '换位', text: '翻牌后无人下注时跳过自己，改到本轮最后行动。' },
  mask: { name: '变脸', text: '翻牌或转牌，令下注者或下家随机重抽一张底牌。' },
  mint: { name: '冷读', text: '翻牌后面对下注，偷看最后下注者一张随机底牌。' },
  moon: { name: '占月', text: '翻牌或转牌，偷看下张公共牌，保留或公开烧掉换牌。' },
  diamond: { name: '定点', text: '翻牌后，选个点数，公开下注者或下家有没有。' },
  lion: { name: '狮吼', text: '翻牌或转牌过牌并狮吼，下家本轮须下注或弃牌。' },
  captain: { name: '登船', text: '翻牌或转牌，选一张底牌亮出，下家随机亮一张。' },
  sakura: { name: '拾樱', text: '翻牌或转牌，亮出一张牌库牌，可选它替换一张底牌。' },
  arcade: { name: '续命', text: '翻牌后面对下注，亮留一张底牌，重抽另一张。' },
  glacier: { name: '冰封', text: '翻牌或转牌下注并冰封，本轮无人可再加注。' },
  blaze: { name: '引火', text: '翻牌或转牌面对下注，选一张底牌亮出，偷看下张公共牌。' },
  clock: { name: '回溯', text: '翻牌后无人下注时，重发刚翻出的那张公共牌。' },
  pond: { name: '跳石', text: '翻牌无人下注时，将三张翻牌全部重发。' },
  mime: { name: '窥点', text: '翻牌后，偷看下家点数较大的底牌点数。' },
  honey: { name: '采蜜', text: '翻牌或转牌无人下注时，在局者各向底池加投 4 个大盲。' },
  orbit: { name: '星轨', text: '翻牌时，偷看本手最后会翻出的河牌。' },
  sundae: { name: '换球', text: '翻牌时，与下家随机互换一张底牌。' },
}
export const JOKER_RECOVERY = 2
export const JOKER_DRAFT_SECONDS = 30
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
export const CHALLENGE_ALLOWED_USERS = ['tatakai'] as const
export const canPlayChallenge = (name: string, isTest?: boolean) => {
  const key = usernameKey(name)
  return Boolean(isTest) || isTestUser(key) || (CHALLENGE_ALLOWED_USERS as readonly string[]).includes(key)
}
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
  if (from > 0 && from < 3 && to > from) {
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
const holeIndex = z.union([z.literal(0), z.literal(1)])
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
  z.object({ op: z.literal('setNextHandSeconds'), seconds: nextHandSeconds }),
  z.object({ op: z.literal('setSevenTwoBounty'), bounty: sevenTwoBounty }),
  z.object({ op: z.literal('setSquidGame'), enabled: z.boolean() }),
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
    choice: z.string().max(8).optional(),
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
  id: number
  handsPlayed: number
  sessionNet: number
  seat: number
  chips: number
  online: boolean
  away: boolean
  bot: boolean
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
export interface EffectLogEntry {
  id: number
  hand: number
  phase: EffectLogPhase
  source: EffectLogSource
  title: string
  actor?: string
  detail: string
  delta?: string
  tone?: 'good' | 'gold' | 'bad' | 'info'
  private?: boolean
}
export interface Summary {
  hand: number
  amount: number
  board: Card[]
  pots: Pot[]
  players: { id: number; bot: boolean; name: string; seat: number; net: number; won: number; bountyNet?: number; squidNet?: number; sideBetNet?: number }[]
  log: string[]
  bounty?: BountyAward
  squidSettlement?: SquidSettlement
  sideBetResult?: SideBetSettlement
  highlight?: HandHighlight
}
export interface Ranking {
  rank: number
  name: string
  hands: number
  net: number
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
export interface Snapshot {
  code: string
  me: number
  host: number
  rules: Rules
  players: PlayerView[]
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
    options?: { value: string; label: string }[]
    hole?: boolean
    betMax?: number
    dareBetMax?: number
    freezeBet?: boolean
    check?: boolean
  }
  skillPending?: {
    id: SkillJoker
    card: Card
    prompt: string
    options: { value: string; label: string }[]
  }
  showOnCall?: boolean
  mustBet?: boolean
  noCall?: boolean
  streetFrozen?: boolean
  jokerNotice?: string
  jokerPrivate?: string
}
export const betweenHands = (phase: Phase): phase is 'waiting' | 'result' =>
  phase === 'waiting' || phase === 'result'
