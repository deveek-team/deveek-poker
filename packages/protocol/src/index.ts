import { z } from 'zod'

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
  lulu: { name: '摇尾巴', text: '单挑翻牌或转牌，亮一张下注。跟注者也要亮一张，加注可免。' },
  scarlet: { name: '对色', text: '翻牌或转牌，公开下家底牌是同色还是一红一黑。' },
  heart: { name: '寻色', text: '翻牌或转牌，选个花色，公开下家有没有。' },
  spade: { name: '验对', text: '翻牌后有人下注，公开最后下注者手里是不是一对。' },
  gold: { name: '追光', text: '翻牌时，向全桌预告转牌点数。' },
  prism: { name: '折光', text: '转牌时，和下家各取较大的底牌，公开比大小。' },
  duo: { name: '谢幕', text: '单挑翻牌或转牌，先过牌。对手也过牌，双方随机各亮一张。' },
  negative: { name: '换位', text: '单挑翻牌或转牌，你先行动时可让对手先动。' },
  mask: { name: '报幕', text: '翻牌或转牌，公开一张底牌的点数，藏住花色。' },
  mint: { name: '冷读', text: '翻牌或转牌，偷看下一张公共牌的花色。' },
  moon: { name: '预感', text: '转牌时，偷看河牌是红色还是黑色。' },
  diamond: { name: '定点', text: '翻牌后有人下注，选个点数，公开最后下注者有没有。' },
  lion: { name: '狮吼', text: '翻牌时，公开还在局中的人有几人拿着' },
  captain: { name: '登船', text: '翻牌时，你选一张亮出，下家随机亮一张。' },
  sakura: { name: '重瓣', text: '翻牌或转牌，偷看下一张是否与公共牌同点。' },
  arcade: { name: '连击', text: '翻牌或转牌，猜下一张大小，猜中还能偷看花色。' },
  glacier: { name: '冰封', text: '单挑翻牌或转牌，先过牌。对手下注就公开其底牌是否同花。' },
  blaze: { name: '引火', text: '转牌时面对下注，随机亮一张底牌，换看河牌。' },
  clock: { name: '报时', text: '转牌时，偷看河牌比转牌大、小还是相同。' },
  pond: { name: '跳石', text: '翻牌或转牌，选一张公共牌，公开下家有没有相邻点数。' },
  mime: { name: '对口型', text: '翻牌后有人下注，公开最后下注者有无底牌与公共牌同点。' },
  honey: { name: '采蜜', text: '翻牌或转牌，选个花色，偷看对手共有几张。' },
  orbit: { name: '双星', text: '翻牌时，偷看转牌和河牌里有几张红牌。' },
  sundae: { name: '双球', text: '转牌时，和下家各取较小的底牌，公开比大小。' },
}
export const JOKER_RECOVERY = 4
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
})
export type Session = z.infer<typeof SessionSchema>
export const SessionProfileSchema = SessionSchema.extend({ joker: joker.optional() })
export const EMPTY_ROOM_MINUTES = 30
export const MAX_SEATS = 8
export const NEXT_HAND_SECONDS = [3, 5, 10, 0] as const // 0 keeps manual dealing
export const TABLE_TIMING_MS = { gap: 1000, flop: 1500, turn: 1500, river: 2000, settlement: 2500 } as const

// Include the pause before each street, never replay cards already on the table.
export function boardRevealMs(from: number, to: number) {
  const { gap, flop, turn, river } = TABLE_TIMING_MS
  return (from < 3 && to >= 3 ? gap + flop : 0)
    + (from < 4 && to >= 4 ? gap + turn : 0)
    + (from < 5 && to >= 5 ? gap + river : 0)
}
const nextHandSeconds = z.literal(NEXT_HAND_SECONDS)
export const RulesSchema = z.object({
  limit: z.number().int().min(2).max(MAX_SEATS),
  stack: z.union([z.literal(1000), z.literal(2000), z.literal(5000), z.literal(10000)]),
  big: z.union([z.literal(10), z.literal(20), z.literal(50), z.literal(100)]),
  seconds: z.union([z.literal(15), z.literal(30), z.literal(60)]),
  nextHandSeconds: nextHandSeconds.default(3),
  mode: z.enum(['classic', 'skills']).optional(),
})
export type Rules = z.infer<typeof RulesSchema>
export const DEFAULT_RULES = RulesSchema.parse({ limit: MAX_SEATS, stack: 1000, big: 20, seconds: 30, mode: 'classic' })

export const JoinSchema = z.object({ profile: ProfileSchema, token: SessionSchema.shape.token, rules: RulesSchema.optional() })
export type JoinOptions = z.infer<typeof JoinSchema>

export const RANKS = '23456789TJQKA'
export const SUITS = 'shdc'
export const SUIT_GLYPH: Record<string, string> = { s: '♠', h: '♥', c: '♣', d: '♦' }
export type Card = string
export const rankLabel = (card: Card) => (card[0] === 'T' ? '10' : card[0])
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
]
export const STREETS = { preflop: '翻牌前', flop: '翻牌圈', turn: '转牌圈', river: '河牌圈' } as const
export type Street = keyof typeof STREETS
export type Phase = Street | 'waiting' | 'draft' | 'result'
const holeIndex = z.union([z.literal(0), z.literal(1)])
export const MoveSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('fold') }),
  z.object({ type: z.literal('check'), joker: z.literal(true).optional() }),
  z.object({ type: z.literal('call'), show: holeIndex.optional() }),
  z.object({
    type: z.literal('raise'),
    to: z.number().int().positive().max(1_000_000),
    show: holeIndex.optional(),
  }),
])
export type Move = z.infer<typeof MoveSchema>
const key = z.number().int().nonnegative()
export const THROW_ITEMS = ['chip', 'bomb', 'poop', 'flower', 'snow', 'egg', 'tomato', 'heart'] as const
export type ThrowItem = typeof THROW_ITEMS[number]
export const THROW_MS = {
  chip: 1450, bomb: 2900, poop: 2300, flower: 2200,
  snow: 2600, egg: 2200, tomato: 1950, heart: 2250,
} satisfies Record<ThrowItem, number>
export interface ItemThrow {
  from: number
  to: number
  item: ThrowItem
  startedAt: number
}
export const CommandSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('throwItem'), to: key, item: z.enum(THROW_ITEMS) }),
  z.object({ op: z.literal('sitOut'), away: z.boolean() }),
  z.object({ op: z.literal('move'), hand: key, turn: key, maxTo: key.optional(), move: MoveSchema }),
  z.object({ op: z.literal('addBot') }),
  z.object({ op: z.literal('removeBot'), seat: key }),
  z.object({ op: z.literal('start') }),
  z.object({ op: z.literal('setNextHandSeconds'), seconds: nextHandSeconds }),
  z.object({ op: z.literal('lobby') }),
  z.object({ op: z.literal('rebuy') }),
  z.object({ op: z.literal('reviewRebuy'), id: key, approve: z.boolean() }),
  z.object({ op: z.literal('giftChips'), to: key, amount: z.number().int().positive(), turn: key }),
  z.object({ op: z.literal('showHand'), hand: key }),
  z.object({ op: z.literal('selectJoker'), turn: key, joker: z.enum(SKILL_JOKERS) }),
  z.object({ op: z.literal('skill'), hand: key, turn: key, choice: z.string().max(1).optional() }),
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
  status: 'playing' | 'folded' | 'allin' | 'waiting'
  bet: number
  invested: number
  heat?: 'burning' | 'allin'
  last: string
  lastMove?: PokerAction
  cards: Card[]
  jokerWait?: number
  rank?: string
  bestCards?: Card[]
  won: number
  net: number
}
export interface Pot {
  amount: number
  winners: number[]
  rank: string
}
export const HISTORY_LIMIT = 20
export interface Summary {
  hand: number
  amount: number
  board: Card[]
  pots: Pot[]
  players: { id: number; bot: boolean; name: string; seat: number; net: number; won: number }[]
  log: string[]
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
  history: Summary[]
  canShowHand?: boolean
  chipGift?: ChipGift
  itemThrow?: ItemThrow
  rebuy?: RebuyRequest
  pendingRebuys?: RebuyRequest[]
  draft?: { options: SkillJoker[]; remaining: number }
  skill?: {
    options?: { value: string; label: string }[]
    betMax?: number
    check?: boolean
  }
  showOnCall?: boolean
  jokerNotice?: string
  jokerPrivate?: string
}
export const betweenHands = (phase: Phase): phase is 'waiting' | 'result' =>
  phase === 'waiting' || phase === 'result'
