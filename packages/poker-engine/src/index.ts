import {
  betweenHands,
  boardRevealMs,
  BOARD_PEEK_MS,
  BOARD_REVEAL_STYLES,
  TABLE_TIMING_MS,
  CHAT_COOLDOWN_MS,
  CHAT_HISTORY_LIMIT,
  CHAT_MAX_LENGTH,
  CHAT_MS,
  DEFAULT_JOKER,
  EFFECT_LOG_LIMIT,
  EMOTE_COOLDOWN_MS,
  EMOTE_MS,
  HAND_NAMES,
  HISTORY_LIMIT,
  JOKER_SKILLS,
  MAX_ACTIVE_THROWS,
  RANKS,
  SKILL_JOKERS,
  STREETS,
  SUITS,
  SUPER_EVENT_INTERVAL,
  SUPER_TABLE_EVENTS,
  THROW_COOLDOWN_MS,
  THROW_MS,
  WILD_CARD,
  isSevenTwo,
  isWildCard,
  jokerCooldown,
  type BoardCardPeek,
  type BoardRevealStyle,
  type BountyAward,
  type ChallengeHandMods,
  type ChatMessage,
  type EffectLogEntry,
  type EffectLogPhase,
  type EffectLogSource,
  type EliminatedPlayer,
  type Emote,
  type HandHighlight,
  type HandResult,
  type ItemThrow,
  type PeekDecision,
  type PeekRequest,
  type PeekState,
  type PlayerAura,
  type PlayerChat,
  type PlayerEmote,
  type RunoutEquity,
  type SideBet,
  type SideBetSettlement,
  type SquidDebtItem,
  type SquidRepayment,
  type SquidSettlement,
  type SuperHandState,
  type SuperSkillTarget,
  type SuperTableEventId,
  type TableCue,
  type ThrowItem,
  type Move,
  type Choices,
  type Card,
  type Phase,
  type PlayerView,
  type PokerAction,
  type Pot,
  type Profile,
  type Rules,
  type SkillJoker,
  type Snapshot,
  type Street,
  type Summary,
} from '@deveek/protocol'
import { cardIndexOf, distribute, label, potLayers, scoreCards, scoreCategory, shuffled, solve } from './cards'
import { distributeBySeatMods, distributeWithMods, evaluateChallengeHand, hasActiveHandMods } from './challenge-eval'
import { bettingChoices, owesAction, uncalled } from './betting'
import { computeRunoutEquity, detectHighlight } from './equity'
import { checkpointPlayer, readCheckpoint, type TableCheckpoint } from './checkpoint'
import type { BotPosition, RangeAction, Responses } from './bot-ranges'
import type { GtoPosition } from './gto'
import {
  cardKnownRead,
  cardText,
  forecastRead,
  handCompareReads,
  jokerOffer,
  recolorCardSuit,
  shiftCardRank,
  skillFor,
  type Read,
} from './jokers'

export { checkpointPlayer, type TableCheckpoint } from './checkpoint'
export class RuleError extends Error {}
export function ensure(value: unknown, message: string): asserts value {
  if (!value) throw new RuleError(message)
}

const newHand = () => ({
  autoCheckFold: false,
  cards: [] as Card[],
  heldGifts: 0,
  bet: 0,
  invested: 0,
  arcadeRefunded: 0,
  heat: undefined as PlayerView['heat'],
  folded: false,
  last: '',
  lastMove: undefined as PokerAction | undefined,
  preflop: null as HandResult['preflop'],
  actedAt: -1,
  won: 0,
  bountyNet: 0,
  squidNet: 0,
  sideBetNet: 0,
  sawHiddenCards: false,
  shown: [] as Card[],
  voluntaryShown: false,
  jokerPrivate: undefined as string | undefined,
})
export function player(seat: number, profile: Profile, chips: number, bot = false, id = seat) {
  return {
    ...newHand(), ...profile, id, seat, chips, bot, online: true, left: false, away: false, jokerWait: 0,
    handsPlayed: 0, sessionNet: 0, winStreak: 0, tiltHands: 0,
    squids: 0,
    squidDebts: new Map<number, number>(),
    stashedCard: undefined as Card | undefined,
    emote: undefined as PlayerEmote | undefined, chat: undefined as PlayerChat | undefined,
  }
}
export type Player = ReturnType<typeof player>
export interface ChallengeHandEndContext {
  hand: number
  human: Player
  showdown: boolean
  humanWonMainPot: boolean
  humanWonAny: boolean
  humanInvested: number
  humanWon: number
  humanNet: number
  humanFolded: boolean
  humanFoldStreet: number
  humanAllIn: boolean
  humanAllInLost: boolean
  humanHandCategory: number
  humanRaisedAndForcedFold: boolean
  humanCalledToShowdown: boolean
  humanCheckedThenActed: boolean
  humanOverbetForcedFold: boolean
  humanUsedSkillThisHand: boolean
  humanCards: Card[]
  board: Card[]
  potAmount: number
  big: number
  antePaidTotal: number
  newlyEliminatedBots: Player[]
  mainPotWinners: Player[]
  activePlayersCount: number
  lastFoldedOpp?: Player
}

export interface ChallengeEngineHooks {
  ante?: () => number
  bigBlind?: () => number
  customDeck?: (fixed?: Card[]) => Card[]
  humanDrawPile?: (shared: Card[]) => { cards: Card[]; take: (index: number) => Card }
  humanHandMods?: () => ChallengeHandMods | undefined
  forceDealerSeat?: () => number | undefined
  holeCountFor?: (p: Player) => number
  customDealFor?: (p: Player, deck: Card[], count: number) => Card[]
  extraFlopCards?: () => number
  extraRiverCards?: () => number
  extraRiverRunouts?: () => number
  onParallelRiverWon?: (altCard: Card, lineNo: number) => void
  botRecovery?: number
  exposeHumanLowCard?: boolean
  preflopFoldTax?: () => number
  onBeforeDeal?: (table: Table) => void
  onAfterDeal?: (table: Table) => void
  onPostFlopDealt?: (table: Table) => void
  onStreetChanged?: (street: 'flop' | 'turn' | 'river', table: Table) => void
  onPlayerAction?: (actor: Player, move: Move, table: Table) => void
  onHandSettled?: (ctx: ChallengeHandEndContext, table: Table) => void
  onExposedLowCard?: (card: Card) => void
  onPreflopFoldTax?: (paid: number) => void
  riverMiracleAvailable?: () => boolean
  onRiverMiracleUsed?: (oldRiver: Card, freshRiver: Card) => void
}

const eventCues: Record<SuperTableEventId, TableCue['kind']> = {
  all_three: 'draw', six_board: 'draw', lowball_night: 'reverse', short_made_party: 'rule',
  dual_river_night: 'split', full_charge: 'charge', ante_surge: 'reward', open_party: 'show',
}

export interface EffectLogInput {
  hand?: number
  phase?: EffectLogPhase
  source: EffectLogSource
  title: string
  actor?: string
  detail?: string
  delta?: string
  tone?: 'good' | 'gold' | 'bad' | 'info'
  cue?: Omit<TableCue, 'hole'>
  bySeat?: Record<number, { detail: string; delta?: string; private?: boolean; hole?: number }>
}

interface InternalEffectLogEntry extends Omit<EffectLogInput, 'hand' | 'phase'> {
  id: number
  hand: number
  phase: EffectLogPhase
}

export interface TableOptions {
  noRebuy?: boolean
  removeEliminatedBots?: boolean
  challenge?: ChallengeEngineHooks
}
const live = (p: Player) => p.cards.length > 0 && !p.folded
const able = (p: Player) => live(p) && p.chips > 0
export function botRebuyFloor(rules: Pick<Rules, 'stack' | 'big'>) {
  return Math.min(Math.floor(rules.stack * 0.35), 15 * rules.big)
}
const sum = (ps: Player[]) => ps.reduce((n, p) => n + p.invested, 0)
export class Table {
  readonly players: Player[] = []
  phase: Phase = 'waiting'
  dealer = -1
  small = -1
  big = -1
  actor = -1
  hand = 0
  turn = 0
  bet = 0
  lastRaise = 0
  board: Card[] = []
  private boardBeforeAction = 0
  log: string[] = []
  pots: Pot[] = []
  history: Summary[] = []
  chat: ChatMessage[] = []
  private nextChatId = 1
  private rangeActions: RangeAction[] = []
  private reads: Read[] = []
  private publicDead: Card[] = []
  private readonly responses = new WeakMap<Player, Responses>()
  private readonly openings = new WeakMap<Player, { chances: number; raises: number }>()
  private readonly shoves = new WeakMap<Player, number>()
  private nextPlayerId = 0
  private deck: Card[] = []
  private showdown = false
  private reachedFlop = false
  private reachedTurn = false
  private reachedRiver = false
  private draft?: {
    previous: 'waiting' | 'result'
    participants: Player[]
    offers: Map<Player, SkillJoker[]>
    picks: Map<Player, SkillJoker>
    deck: Card[]
  }
  private streetFrozen = false
  private streetFrozenExceptSeat?: number
  private hookedTarget?: { seat: number; phase: Phase; maxCall?: number; betCap?: number }
  private pendingSkill?: { seat: number; id: 'moon'; cards: Card[] }
  private challenge?: { from: Player; to?: Player; type: 'call' | 'dare' | 'taunt'; bet?: number }
  private superTableEvent?: SuperTableEventId
  private lastSuperEvent?: SuperTableEventId
  private superLowball = false
  private superDualRiver = false
  private superDualRiverSource?: 'skill' | 'event'
  private superAllShortMade = false
  private superExtraFlop = 0
  private superShortMadeSeats = new Set<number>()
  private superExclusiveCards = new Map<number, Card>()
  private superInsuredSeats = new Set<number>()
  private forcedSuperEvent?: SuperTableEventId
  private jokerNotice?: string
  private itemThrows: ItemThrow[] = []
  private nextThrowId = 1
  private lastThrowAt = new Map<number, number>()
  private revealStyle: BoardRevealStyle = 'slam'
  private boardPeeks = new Map<number, Map<number, { card: Card; startedAt: number }>>()
  bounty?: BountyAward
  private runoutEquity?: RunoutEquity
  highlight?: HandHighlight
  private nextPeekId = 1
  private peekAlways = new Map<number, Set<number>>()
  private peekAllowed = new Map<number, Set<number>>()
  private peekRejected = new Map<number, Set<number>>()
  private peekPending: PeekRequest[] = []
  private nextSideBetId = 1
  sideBets: SideBet[] = []
  sideBetResult?: SideBetSettlement
  squidSettlement?: SquidSettlement
  private nextRepaymentId = 1
  squidRepayment?: SquidRepayment
  private effectLogs: InternalEffectLogEntry[] = []
  private nextEffectLogId = 1
  readonly noRebuy: boolean
  readonly removeEliminatedBots: boolean
  readonly eliminatedPlayers: EliminatedPlayer[] = []
  settleAfterHand = false
  // Keep the room's own player objects so late settlements and rebuys stay in sync.
  readonly departedPlayers = new Map<number, Player>()
  private readonly challengeHooks?: ChallengeEngineHooks
  private liveBig?: number
  private antePaidTotal = 0
  private humanFoldStreet = -1
  private humanRaisedThisHand = false
  private humanOverbetThisHand = false
  private humanOnlyCalledPostflop = false
  private humanCheckedPostflop = false
  private humanUsedSkillThisHand = false
  private lastFoldedOpp?: Player
  private solvedCache = new Map<string, { rank: string; best: Card[] }>()
  constructor(public rules: Rules, options: TableOptions = {}) {
    this.noRebuy = Boolean(options.noRebuy)
    this.removeEliminatedBots = Boolean(options.removeEliminatedBots ?? (this.noRebuy && !options.challenge))
    this.challengeHooks = options.challenge
  }

  checkpoint(): TableCheckpoint {
    ensure(this.idle, '只能在两手之间保存牌桌')
    const seated = this.players.filter((p) => !p.left)
    const ids = new Set(seated.map((p) => p.id))
    return {
      version: 1,
      rules: { ...this.rules },
      hand: this.hand,
      turn: this.turn,
      dealer: this.dealer,
      small: this.small,
      big: this.big,
      revealStyle: this.revealStyle,
      lastSuperEvent: this.lastSuperEvent,
      nextPlayerId: this.nextPlayerId,
      players: seated.map((p) => checkpointPlayer(p, ids)),
      // A late 7-2 claim can change the latest summary after this call.
      history: structuredClone(this.history.slice(0, HISTORY_LIMIT)),
    }
  }

  static fromCheckpoint(input: unknown): Table {
    const saved = readCheckpoint(input)
    // Always resume in the lobby, even when the last hand had an automatic deal timer.
    const table = new Table(saved.rules)
    table.hand = saved.hand
    table.turn = saved.turn
    table.dealer = saved.dealer
    table.small = saved.small
    table.big = saved.big
    table.revealStyle = saved.revealStyle
    table.lastSuperEvent = saved.lastSuperEvent
    table.nextPlayerId = saved.nextPlayerId
    table.history = saved.history
    for (const p of saved.players) {
      table.players.push({
        ...player(p.seat, p, p.chips, p.bot, p.id),
        ...p,
        online: p.bot,
        squidDebts: new Map(p.squidDebts),
      })
    }
    return table
  }

  get currentBig() {
    return this.liveBig ?? this.rules.big
  }

  private currentEffectPhase(): EffectLogPhase {
    if (this.hand <= 0) return 'stage'
    if (this.phase === 'result') return 'showdown'
    if (this.phase === 'preflop' || this.phase === 'flop' || this.phase === 'turn' || this.phase === 'river') {
      return this.phase
    }
    return this.board.length >= 5
      ? 'river'
      : this.board.length === 4
        ? 'turn'
        : this.board.length >= 3
          ? 'flop'
          : 'preflop'
  }

  logEffect(input: EffectLogInput): EffectLogEntry {
    const entry: InternalEffectLogEntry = {
      id: this.nextEffectLogId++,
      hand: input.hand ?? this.hand,
      phase: input.phase ?? this.currentEffectPhase(),
      source: input.source,
      title: input.title,
      ...(input.actor ? { actor: input.actor } : {}),
      ...(input.detail !== undefined ? { detail: input.detail } : {}),
      ...(input.delta !== undefined ? { delta: input.delta } : {}),
      ...(input.tone ? { tone: input.tone } : {}),
      ...(input.cue ? { cue: input.cue } : {}),
      ...(input.bySeat ? { bySeat: { ...input.bySeat } } : {}),
    }
    this.effectLogs.push(entry)
    if (this.effectLogs.length > EFFECT_LOG_LIMIT) {
      this.effectLogs.splice(0, this.effectLogs.length - EFFECT_LOG_LIMIT)
    }
    return {
      id: entry.id,
      hand: entry.hand,
      phase: entry.phase,
      source: entry.source,
      title: entry.title,
      ...(entry.actor ? { actor: entry.actor } : {}),
      detail: entry.detail ?? '',
      ...(entry.delta !== undefined ? { delta: entry.delta } : {}),
      ...(entry.tone ? { tone: entry.tone } : {}),
      ...(entry.cue ? { cue: entry.cue } : {}),
    }
  }

  effectLogForSeat(seat: number): EffectLogEntry[] {
    const out: EffectLogEntry[] = []
    for (const e of this.effectLogs) {
      const priv = e.bySeat?.[seat]
      if (!priv && e.detail === undefined) continue
      out.push({
        id: e.id,
        hand: e.hand,
        phase: e.phase,
        source: e.source,
        title: e.title,
        ...(e.actor ? { actor: e.actor } : {}),
        detail: priv ? priv.detail : e.detail!,
        ...((priv?.delta ?? e.delta) !== undefined ? { delta: priv?.delta ?? e.delta } : {}),
        ...(e.tone ? { tone: e.tone } : {}),
        ...(e.cue ? { cue: priv?.hole === undefined ? e.cue : { ...e.cue, hole: priv.hole } } : {}),
        ...(priv?.private ? { private: true } : {}),
      })
    }
    return out
  }

  private isEligible(p: Player) {
    return p.online && !p.left && !p.away && (p.chips > 0 || (!this.noRebuy && p.bot))
  }
  private pruneEliminatedSquids() {
    if (!this.noRebuy) return
    let alive = 0
    for (const p of this.players) {
      if (p.chips + p.heldGifts <= 0) {
        p.squids = 0
        p.squidDebts.clear()
      } else if (p.online && !p.left) {
        alive++
      }
    }
    if (alive < 3) {
      for (const p of this.players) p.squids = 0
    }
  }

  get idle() {
    return betweenHands(this.phase)
  }
  get revealDelayMs() {
    return boardRevealMs(this.boardBeforeAction, this.board.length)
  }
  get settleDelayMs() {
    return this.phase === 'result' ? this.revealDelayMs + TABLE_TIMING_MS.gap : 0
  }
  nextHandDelay(elapsedMs = 0) {
    if (this.phase !== 'result' || this.settleAfterHand || !this.rules.nextHandSeconds) return 0
    const ready = this.players.filter((p) => this.isEligible(p))
    if (ready.length < 2 || !ready.some((p) => !p.bot)) return 0
    return Math.max(0, this.settleDelayMs - elapsedMs) + this.rules.nextHandSeconds * 1000
  }
  get nextHandDelayMs() {
    return this.nextHandDelay()
  }
  get active() {
    return this.players.filter((p) => p.cards.length)
  }
  get current() {
    return this.players.find((p) => p.seat === this.actor)
  }
  get amount() {
    return sum(this.players)
  }
  private after(seat: number) {
    return [...this.players.filter((p) => p.seat > seat), ...this.players.filter((p) => p.seat <= seat)]
  }
  private record(line: string) {
    this.log.push(line)
    if (this.log.length > 80) this.log.shift()
  }
  private announce(p: Player, text: string) {
    this.jokerNotice = p.name + ' · ' + text
    this.record(this.jokerNotice)
  }
  private useSkill(p: Player, result = '', overrideId?: SkillJoker) {
    const id = overrideId ?? (p.joker as SkillJoker)
    p.jokerWait = p.bot && this.challengeHooks?.botRecovery !== undefined
      ? this.challengeHooks.botRecovery
      : jokerCooldown(id)
    this.announce(p, JOKER_SKILLS[id].name + (result ? ' · ' + result : ''))
  }
  private reveal(p: Player, card: Card) {
    if (!p.shown.includes(card)) p.shown.push(card)
    return cardText(card)
  }
  private randomHidden(p: Player) {
    const hidden = p.cards.filter((c) => !p.shown.includes(c))
    const pool = hidden.length ? hidden : p.cards
    return pool[(this.hand * 7 + this.turn * 3 + p.seat) % pool.length]
  }
  private discardHole(p: Player, card: Card) {
    const idx = p.shown.indexOf(card)
    if (idx !== -1) {
      p.shown.splice(idx, 1)
      this.publicDead.push(card)
    }
  }
  private clearReadsFor(seat: number) {
    this.reads = this.reads.filter((r) => r.target !== seat && r.dependsOn !== seat)
  }
  private clearBoardReads(forecast?: 'turn' | 'river') {
    this.reads = this.reads.filter((r) => !r.boardDependent && (!forecast || r.forecastTarget !== forecast))
  }
  private handPublic(p: Player) {
    return (p.cards.length > 0 && p.shown.length >= p.cards.length) || (this.showdown && live(p))
  }
  setForcedSuperEvent(event?: SuperTableEventId) {
    this.forcedSuperEvent = event
  }
  get activeSuperEvent() {
    return this.superTableEvent
  }
  superModsForSeat(seat: number): ChallengeHandMods | undefined {
    if (this.rules.mode !== 'skills' || this.challengeHooks) return undefined
    const shortMade = this.superAllShortMade || this.superShortMadeSeats.has(seat)
    const exclusive = this.superExclusiveCards.get(seat)
    if (!shortMade && !exclusive && !this.superLowball) return { superHands: true }
    return {
      superHands: true,
      ...(shortMade ? { fourFlush: true, fourStraight: true } : {}),
      ...(exclusive ? { exclusiveBoard: [exclusive] } : {}),
      ...(this.superLowball ? { invertShowdown: true } : {}),
    }
  }
  private inActiveStreet() {
    return this.phase === 'preflop' || this.phase === 'flop' || this.phase === 'turn' || this.phase === 'river'
  }
  private hasPeekAccess(viewer: Player | undefined, owner: Player) {
    if (!viewer || viewer === owner || owner.cards.length < 2) return false
    if (viewer.bot || live(viewer)) return false
    return Boolean(this.peekAllowed.get(owner.id)?.has(viewer.id))
  }
  private hasSideBet(p: Player) {
    return this.sideBets.some((b) => b.bettorId === p.id)
  }
  private squidPool() {
    return this.players.filter((p) => !p.left && p.online && !p.away && (p.cards.length > 0 || p.squids > 0))
  }
  get squidActive() {
    if (!this.rules.squidGame) return false
    const pool = this.idle
      ? this.players.filter((p) => !p.left && p.online && !p.away && (p.chips > 0 || (!this.noRebuy && p.bot) || p.squids > 0))
      : this.squidPool()
    return pool.length >= 3
  }
  private totalDebtOf(p: Player) {
    let sum = 0
    for (const [creditorId, owed] of p.squidDebts) {
      if (this.players.some((q) => q.id === creditorId && !q.left)) sum += owed
    }
    return sum
  }
  private debtItemsOf(p: Player): SquidDebtItem[] {
    const items: SquidDebtItem[] = []
    for (const [creditorId, amount] of p.squidDebts) {
      const creditor = this.players.find((q) => q.id === creditorId && !q.left)
      if (creditor && amount > 0) items.push({ toId: creditor.id, toName: creditor.name, amount })
    }
    return items
  }
  private repaySquidDebts(debtor: Player) {
    if (!debtor.squidDebts.size || debtor.chips <= 0) return undefined
    const transfers: { toId: number; toName: string; amount: number }[] = []
    let total = 0
    for (const [creditorId, owed] of [...debtor.squidDebts.entries()]) {
      const creditor = this.players.find((q) => q.id === creditorId && !q.left)
      if (!creditor) {
        debtor.squidDebts.delete(creditorId)
        continue
      }
      const paid = Math.min(debtor.chips, owed)
      if (paid <= 0) continue
      debtor.chips -= paid
      debtor.sessionNet -= paid
      creditor.chips += paid
      creditor.sessionNet += paid
      if (paid >= owed) debtor.squidDebts.delete(creditorId)
      else debtor.squidDebts.set(creditorId, owed - paid)
      total += paid
      transfers.push({ toId: creditor.id, toName: creditor.name, amount: paid })
    }
    if (total <= 0) return undefined
    const repayment: SquidRepayment = {
      id: this.nextRepaymentId++,
      fromId: debtor.id,
      fromName: debtor.name,
      total,
      transfers,
    }
    this.squidRepayment = repayment
    this.record(`🦑 ${debtor.name} 补码优先还清鱿鱼欠款 ${total}`)
    this.logEffect({
      source: 'rule',
      title: '鱿鱼还债',
      cue: { kind: 'reward' },
      actor: debtor.name,
      detail: `补码优先偿还鱿鱼欠款（${transfers.map((tr) => `${tr.toName} +${tr.amount}`).join('、')}）`,
      delta: `-${total}筹`,
      tone: 'info',
    })
    return repayment
  }
  setSquidGame(enabled: boolean) {
    this.rules = { ...this.rules, squidGame: enabled }
    if (!enabled) {
      for (const p of this.players) p.squids = 0
    }
  }
  private get activeThrows() {
    const now = Date.now()
    if (this.itemThrows.length) {
      this.itemThrows = this.itemThrows.filter((event) => now < event.startedAt + THROW_MS[event.item])
    }
    return this.itemThrows.length ? this.itemThrows.slice() : undefined
  }
  private activeEmote(p: Player) {
    const event = p.emote
    return event && Date.now() < event.startedAt + EMOTE_MS ? event : undefined
  }
  private activeChat(p: Player) {
    const event = p.chat
    return event && Date.now() < event.startedAt + CHAT_MS ? event : undefined
  }
  private pushChat(entry: ChatMessage) {
    this.chat.push(entry)
    if (this.chat.length > CHAT_HISTORY_LIMIT) {
      this.chat.splice(0, this.chat.length - CHAT_HISTORY_LIMIT)
    }
  }
  throwItem(from: Player, to: number, item: ThrowItem) {
    ensure(!this.draft && from.online && !from.left && this.players.includes(from), '当前无法投掷')
    const target = this.players.find((p) => p.id === to)
    ensure(target?.online && !target.left && target !== from, '请选择其他在线玩家')
    const now = Date.now()
    const prev = this.lastThrowAt.get(from.id)
    ensure(prev === undefined || now >= prev + THROW_COOLDOWN_MS, '丢太快了，请稍候')
    this.itemThrows = this.itemThrows.filter((event) => now < event.startedAt + THROW_MS[event.item])
    if (this.itemThrows.length >= MAX_ACTIVE_THROWS) this.itemThrows.shift()
    const event: ItemThrow = { id: this.nextThrowId++, from: from.id, to, item, startedAt: now }
    this.itemThrows.push(event)
    this.lastThrowAt.set(from.id, now)
    return event
  }
  sendEmote(from: Player, emote: Emote) {
    ensure(!this.draft && from.online && !from.left && this.players.includes(from), '当前无法发送表情')
    const now = Date.now()
    const active = this.activeEmote(from)
    ensure(!active || now >= active.startedAt + EMOTE_COOLDOWN_MS, '发送太快了，请稍候')
    from.emote = { emote, startedAt: now }
    from.chat = undefined
    this.pushChat({
      id: this.nextChatId++,
      playerId: from.id,
      name: from.name,
      joker: from.joker,
      kind: 'emote',
      emote,
      sentAt: now,
    })
  }
  sendChat(from: Player, rawText: string) {
    ensure(!this.draft && from.online && !from.left && this.players.includes(from), '当前无法发送消息')
    const text = rawText.replace(/[\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').trim()
    ensure(text.length > 0 && text.length <= CHAT_MAX_LENGTH, '消息不能为空且不超过 ' + CHAT_MAX_LENGTH + ' 字')
    const now = Date.now()
    const active = this.activeChat(from)
    ensure(!active || now >= active.startedAt + CHAT_COOLDOWN_MS, '发言太快了，请稍候')
    const id = this.nextChatId++
    from.chat = { id, text, startedAt: now }
    from.emote = undefined
    this.pushChat({
      id,
      playerId: from.id,
      name: from.name,
      joker: from.joker,
      kind: 'text',
      text,
      sentAt: now,
    })
  }
  private canClaimSevenTwo(p: Player) {
    return (
      this.phase === 'result' &&
      this.rules.sevenTwoBounty > 0 &&
      !this.bounty &&
      p.cards.length === 2 &&
      isSevenTwo(p.cards) &&
      this.pots[0]?.winners.length === 1 &&
      this.pots[0].winners[0] === p.seat
    )
  }
  private awardSevenTwo(w: Player) {
    if (!this.canClaimSevenTwo(w) || !this.handPublic(w)) return false
    const perPlayer = this.rules.sevenTwoBounty * this.currentBig
    const payers: { id: number; seat: number; amount: number }[] = []
    const newlyBusted: Player[] = []
    let total = 0
    for (const q of this.active) {
      if (q === w) continue
      const paid = Math.min(q.chips, perPlayer)
      if (paid <= 0) continue
      const hadChips = q.chips > 0
      q.chips -= paid
      q.bountyNet -= paid
      q.sessionNet -= paid
      if (this.noRebuy && hadChips && q.chips === 0) newlyBusted.push(q)
      total += paid
      payers.push({ id: q.id, seat: q.seat, amount: paid })
    }
    if (total <= 0) return false
    w.chips += total
    w.bountyNet += total
    w.sessionNet += total
    this.pruneEliminatedSquids()
    this.bounty = {
      hand: this.hand,
      winnerId: w.id,
      winnerSeat: w.seat,
      winnerName: w.name,
      cards: w.cards.slice(),
      perPlayer,
      total,
      payers,
    }
    this.record(`${w.name} · 7-2 赏金！全桌支付共 +${total}`)
    this.logEffect({
      phase: 'showdown',
      source: 'rule',
      title: '7-2 赏金',
      actor: w.name,
      detail: `亮出 ${w.cards.map(cardText).join(' ')} 独赢主池，${payers.length} 位对手支付赏金`,
      delta: `+${total}筹`,
      tone: 'gold',
    })
    this.logEliminations(newlyBusted)
    const latest = this.history[0]
    if (latest && latest.hand === this.hand) {
      latest.bounty = this.bounty
      latest.log = this.log.slice()
      for (const entry of latest.players) {
        const playerObj = this.active.find((q) => q.id === entry.id)
        if (!playerObj) continue
        entry.bountyNet = playerObj.bountyNet || undefined
        entry.net = playerObj.won - playerObj.invested + playerObj.bountyNet + playerObj.squidNet + playerObj.sideBetNet
      }
    }
    return true
  }
  showHand(p: Player) {
    ensure(this.phase !== 'draft' && p.cards.length >= 2, '当前没有可展示的手牌')
    if (p.voluntaryShown && this.handPublic(p)) return false
    p.shown = p.cards.slice()
    p.voluntaryShown = true
    this.record(p.name + ' · 亮牌 ' + p.shown.map(cardText).join(' '))
    return this.awardSevenTwo(p)
  }
  private actionStreet(): number {
    if (this.phase === 'preflop') return 0
    if (this.phase === 'flop') return 3
    if (this.phase === 'turn') return 4
    if (this.phase === 'river') return 5
    return this.board.length
  }

  private futureBoardCard(slot: number): Card | undefined {
    if (this.reachedRiver || this.phase === 'river') return undefined
    if (slot < this.board.length || slot < 0 || slot > 4) return undefined
    let idx: number
    if (!this.reachedFlop) {
      idx = slot < 3 ? slot + 1 : slot === 3 ? 5 : 7
    } else if (!this.reachedTurn) {
      const offset = slot - this.board.length
      if (offset === 0) idx = 1
      else if (offset === 1) idx = 3
      else return undefined
    } else {
      const offset = slot - this.board.length
      if (offset === 0) idx = 1
      else return undefined
    }
    return this.deck[idx]
  }
  private pruneBoardPeeks(slotBelow?: number, exactSlot?: number) {
    for (const [pid, map] of this.boardPeeks) {
      for (const slot of map.keys()) {
        if ((slotBelow !== undefined && slot < slotBelow) || (exactSlot !== undefined && slot === exactSlot)) {
          map.delete(slot)
        }
      }
      if (!map.size) this.boardPeeks.delete(pid)
    }
  }
  peekBoard(p: Player, slot: 0 | 1 | 2 | 3 | 4, now = Date.now()) {
    ensure(this.rules.allowBoardPeek, '本房间未开启偷看公共牌')
    ensure(p.online && !p.left && this.players.includes(p), '当前无法偷看公共牌')
    ensure(this.inActiveStreet() || this.phase === 'result', '当前无法偷看公共牌')
    ensure(slot >= this.board.length && slot < 5, '该张公共牌已翻开')
    if (this.inActiveStreet()) {
      ensure(!live(p), '仍在局中，无法偷看未开公共牌')
      ensure(!this.hasSideBet(p), '参与本手外围对赌后不可再偷看暗牌')
    }
    const card = this.futureBoardCard(slot)
    ensure(card, '当前无法偷看公共牌')
    let map = this.boardPeeks.get(p.id)
    if (!map) {
      map = new Map()
      this.boardPeeks.set(p.id, map)
    }
    map.set(slot, { card, startedAt: now })
    this.logEffect({
      source: 'rule',
      title: '偷看公共牌',
      bySeat: { [p.seat]: { detail: `查看了第 ${slot + 1} 张公共牌`, private: true } },
    })
    if (this.inActiveStreet()) {
      p.sawHiddenCards = true
    }
    return card
  }
  requestPeek(from: Player, toId: number) {
    ensure(this.inActiveStreet(), '仅可在对局进行中申请看牌')
    ensure(from.online && !from.left && this.players.includes(from), '当前无法申请看牌')
    ensure(!live(from), '仍在局中，无法查看他人手牌')
    ensure(!this.hasSideBet(from), '参与本手外围对赌后不可再看牌')
    const target = this.players.find((p) => p.id === toId)
    ensure(target && target !== from && target.online && !target.left && live(target), '只能申请查看仍在场上的玩家')
    if (this.handPublic(target) || this.hasPeekAccess(from, target)) return undefined
    // If target already granted permanent approval, reveal immediately with zero prompt!
    if (this.peekAlways.get(target.id)?.has(from.id)) {
      let allowed = this.peekAllowed.get(target.id)
      if (!allowed) {
        allowed = new Set()
        this.peekAllowed.set(target.id, allowed)
      }
      allowed.add(from.id)
      from.sawHiddenCards = true
      return { instant: true as const, target }
    }
    ensure(!this.peekRejected.get(target.id)?.has(from.id), '对方本手已拒绝看牌申请')
    ensure(!this.peekPending.some((r) => r.fromId === from.id && r.toId === target.id), '已发送申请，请等待对方回应')
    const req: PeekRequest = {
      id: this.nextPeekId++,
      hand: this.hand,
      fromId: from.id,
      fromSeat: from.seat,
      fromName: from.name,
      fromJoker: from.joker,
      toId: target.id,
      toSeat: target.seat,
    }
    this.peekPending.push(req)
    return { instant: false as const, request: req, target }
  }
  respondPeek(owner: Player, requestId: number, decision: PeekDecision) {
    const idx = this.peekPending.findIndex((r) => r.id === requestId && r.toId === owner.id)
    ensure(idx !== -1, '该看牌申请已失效')
    const [req] = this.peekPending.splice(idx, 1)
    if (decision === 'reject') {
      let set = this.peekRejected.get(owner.id)
      if (!set) {
        set = new Set()
        this.peekRejected.set(owner.id, set)
      }
      set.add(req.fromId)
    } else {
      const requester = this.players.find((q) => q.id === req.fromId)
      if (requester && this.hasSideBet(requester)) return req
      let allowed = this.peekAllowed.get(owner.id)
      if (!allowed) {
        allowed = new Set()
        this.peekAllowed.set(owner.id, allowed)
      }
      allowed.add(req.fromId)
      if (requester) requester.sawHiddenCards = true
      if (decision === 'always') {
        let always = this.peekAlways.get(owner.id)
        if (!always) {
          always = new Set()
          this.peekAlways.set(owner.id, always)
        }
        always.add(req.fromId)
      }
    }
    return req
  }
  revokePeekAlways(owner: Player, viewerId: number) {
    this.peekAlways.get(owner.id)?.delete(viewerId)
  }
  placeSideBet(from: Player, targetId: number, amount: number) {
    ensure(this.inActiveStreet(), '外围对赌已封盘')
    ensure(from.online && !from.left && this.players.includes(from), '当前无法参与外围对赌')
    ensure(!live(from), '仍在局中，无法参与外围对赌')
    ensure(!from.sawHiddenCards && !from.jokerPrivate, '已看过暗牌，本手不可参与对赌')
    const livePlayers = this.players.filter(live)
    ensure(livePlayers.length >= 2, '场上不足两位玩家，无法对赌')
    const target = this.players.find((q) => q.id === targetId && live(q) && q.online && !q.left)
    ensure(target, '请选择仍在场上的玩家')
    const existing = this.sideBets.find((b) => b.bettorId === from.id)
    if (existing) {
      ensure(existing.targetId === target.id, '本手已押注 ' + existing.targetName + '，不能同时押两家')
    }
    ensure(
      Number.isSafeInteger(amount) && amount >= this.currentBig,
      `外围下注最少为 ${this.currentBig}（1 BB）`,
    )
    ensure(amount <= from.chips, '筹码不足')
    // Placing a side bet immediately cancels any pending peek requests by this bettor.
    this.peekPending = this.peekPending.filter((r) => r.fromId !== from.id)
    from.chips -= amount
    if (existing) {
      existing.amount += amount
      this.record(`🎲 ${from.name} 追加外围押注 ${target.name} ${amount}（共 ${existing.amount}）`)
      return existing
    }
    const bet: SideBet = {
      id: this.nextSideBetId++,
      bettorId: from.id,
      bettorSeat: from.seat,
      bettorName: from.name,
      bettorJoker: from.joker,
      targetId: target.id,
      targetSeat: target.seat,
      targetName: target.name,
      amount,
    }
    this.sideBets.push(bet)
    this.record(`🎲 ${from.name} 外围押注 ${target.name} 赢 ${amount}`)
    return bet
  }

  add(profile: Profile, bot = false) {
    ensure(this.players.length < this.rules.limit, '房间已满')
    let seat = 0
    while (this.players.some((p) => p.seat === seat)) seat++
    // Humans draft their skill Joker before the first deal; bots keep their assigned SkillJoker.
    const seatProfile =
      this.rules.mode === 'skills' && (!bot || profile.joker === DEFAULT_JOKER)
        ? { ...profile, joker: DEFAULT_JOKER }
        : profile
    const p = player(seat, seatProfile, this.rules.stack, bot, this.nextPlayerId++)
    this.players.push(p)
    this.players.sort((a, b) => a.seat - b.seat)
    return p
  }
  restore(p: Player) {
    if (!this.players.includes(p)) {
      ensure(this.players.length < this.rules.limit, '房间已满')
      Object.assign(p, newHand())
      if (this.players.some((q) => q.seat === p.seat)) {
        p.seat = 0
        while (this.players.some((q) => q.seat === p.seat)) p.seat++
      }
      this.players.push(p)
      this.players.sort((a, b) => a.seat - b.seat)
    }
    this.departedPlayers.delete(p.id)
    p.online = true
    p.left = p.away = false
  }
  sitOut(p: Player, away: boolean) {
    p.away = away
    if (!away) {
      p.autoCheckFold = false
      return
    }
    if (this.draft) {
      this.draft.participants = this.draft.participants.filter((q) => q !== p)
      this.draft.offers.delete(p)
      this.draft.picks.delete(p)
      this.finishDraft()
      return
    }
    // Returning before the turn cannot undo a fold or affect all-in eligibility.
    if (!this.idle && able(p)) {
      p.autoCheckFold = true
      if (this.current === p) this.autoCheckOrFold()
    }
  }
  leave(p: Player) {
    p.online = false
    p.left = true
    p.squids = 0
    p.stashedCard = undefined
    p.emote = undefined
    p.chat = undefined
    this.peekPending = this.peekPending.filter((r) => r.fromId !== p.id && r.toId !== p.id)
    this.sitOut(p, true)
    if (!p.cards.length) this.remove(p)
  }
  rebuy(p: Player) {
    ensure(!this.noRebuy, '单人练习模式不可补充筹码')
    ensure(this.idle || this.phase === 'draft', '请等到本手结束')
    p.chips += this.rules.stack
    this.repaySquidDebts(p)
  }
  giftChips(from: Player, to: number, amount: number) {
    ensure(this.phase !== 'draft', '请等到选牌结束')
    ensure(this.players.includes(from) && from.online && !from.bot && !from.left, '无效的赠送方')
    const recipient = this.players.find((p) => p.id === to)
    ensure(recipient?.online && !recipient.bot && !recipient.left && recipient !== from, '请选择其他在线玩家')
    ensure(Number.isSafeInteger(amount) && amount > 0, '请输入正整数筹码数量')
    ensure(amount < from.chips, '赠送后须至少保留 1 枚筹码')
    ensure(Number.isSafeInteger(recipient.chips + recipient.heldGifts + amount), '对方筹码已达上限')
    from.chips -= amount
    if (!this.idle && live(recipient) && !recipient.chips) {
      // A gift can add to the balance without putting an all-in player back into action.
      recipient.heldGifts += amount
    } else recipient.chips += amount
    return recipient
  }
  private remove(p: Player) {
    const index = this.players.indexOf(p)
    if (index === -1) return
    this.players.splice(index, 1)
    if (p.left) this.departedPlayers.set(p.id, p)
  }
  private recordEliminatedBot(p: Player) {
    if (!this.eliminatedPlayers.some((q) => q.id === p.id)) {
      this.eliminatedPlayers.push({
        id: p.id,
        name: p.name,
        joker: p.joker,
        seat: p.seat,
        hand: this.hand,
        handsPlayed: p.handsPlayed,
        sessionNet: p.sessionNet,
      })
    }
    Object.assign(p, newHand())
    p.squids = 0
    p.squidDebts.clear()
    p.stashedCard = undefined
    p.emote = undefined
    p.chat = undefined
    this.peekAlways.delete(p.id)
    for (const viewers of this.peekAlways.values()) viewers.delete(p.id)
    this.lastThrowAt.delete(p.id)
  }
  private logEliminations(busted: Player[]) {
    if (!busted.length) return
    const remainingBots = this.players.filter((q) => q.bot && !q.left && q.chips + q.heldGifts > 0).length
    for (const p of busted) {
      this.record(`${p.name} · 筹码归零，淘汰出局`)
      this.logEffect({
        phase: 'showdown',
        source: 'rule',
        title: '淘汰出局',
        actor: p.name,
        detail: p.bot
          ? remainingBots > 0
            ? this.removeEliminatedBots
              ? `筹码归零被淘汰，下一手离桌（剩余 ${remainingBots} 位陪练）`
              : `筹码归零被淘汰（剩余 ${remainingBots} 位陪练）`
            : '最后一位陪练筹码归零，全场清台！'
          : '筹码归零，本局挑战结束',
        delta: p.bot ? (remainingBots > 0 ? `剩${remainingBots}位` : '清台') : '出局',
        tone: p.bot ? 'gold' : 'bad',
      })
    }
  }
  lobby() {
    ensure(this.idle, '本手还未结束')
    this.settleAfterHand = false
    for (const p of [...this.players]) {
      if (p.left) {
        this.remove(p)
      } else if (this.removeEliminatedBots && p.bot && p.chips + p.heldGifts === 0) {
        this.recordEliminatedBot(p)
        this.remove(p)
      } else {
        Object.assign(p, newHand())
      }
    }
    this.phase = 'waiting'
    this.board = []
    this.boardBeforeAction = 0
    this.pots = []
    this.log = []
    this.rangeActions = []
    this.reads = []
    this.publicDead = []
    this.showdown = false
    this.reachedFlop = false
    this.reachedTurn = false
    this.reachedRiver = false
    this.bet = 0
    this.small = this.big = -1
    this.jokerNotice = undefined
    this.challenge = undefined
    this.pendingSkill = undefined
    this.streetFrozen = false
    this.streetFrozenExceptSeat = undefined
    this.hookedTarget = undefined
    this.superTableEvent = undefined
    this.superLowball = false
    this.superDualRiver = false
    this.superDualRiverSource = undefined
    this.superAllShortMade = false
    this.superExtraFlop = 0
    this.superShortMadeSeats.clear()
    this.superExclusiveCards.clear()
    this.superInsuredSeats.clear()
    this.boardPeeks.clear()
    this.bounty = undefined
    this.runoutEquity = undefined
    this.highlight = undefined
    this.peekAllowed.clear()
    this.peekRejected.clear()
    this.peekPending = []
    this.sideBets = []
    this.sideBetResult = undefined
    this.squidSettlement = undefined
    this.solvedCache.clear()
  }

  start(deck?: Card[]) {
    ensure(betweenHands(this.phase), '本手还未结束')
    ensure(!this.settleAfterHand, '请先结束总盈亏结算')
    const resolvedDeck = this.challengeHooks?.customDeck?.(deck) ?? deck ?? shuffled()
    const participants = this.players.filter((p) => this.isEligible(p))
    ensure(participants.length >= 2, '需要至少两位有筹码的玩家')
    const unassigned = participants.filter((p) => p.joker === DEFAULT_JOKER)
    if (this.rules.mode === 'skills' && unassigned.length) {
      this.draft = { previous: this.phase, participants, offers: new Map(), picks: new Map(), deck: resolvedDeck }
      for (const p of unassigned) {
        const offer = jokerOffer(SKILL_JOKERS, participants.length)
        if (p.bot) this.draft.picks.set(p, offer[0])
        else this.draft.offers.set(p, offer)
      }
      this.phase = 'draft'
      this.turn++
      this.finishDraft()
      return
    }
    this.deal(participants, resolvedDeck)
  }
  selectJoker(p: Player, id: SkillJoker) {
    const draft = this.draft
    ensure(draft && draft.offers.get(p)?.includes(id), '请选择发给你的小丑牌')
    draft.picks.set(p, id)
    draft.offers.delete(p)
    this.finishDraft()
  }
  expireDraft() {
    if (!this.draft) return
    for (const [p, offer] of this.draft.offers) this.draft.picks.set(p, offer[0])
    this.draft.offers.clear()
    this.finishDraft()
  }
  private finishDraft() {
    const draft = this.draft
    if (!draft || draft.offers.size) return
    this.draft = undefined
    this.phase = draft.previous
    this.turn++
    const participants = draft.participants.filter((p) => this.isEligible(p))
    if (participants.length < 2) return
    for (const [p, id] of draft.picks) p.joker = id
    this.deal(participants, draft.deck)
  }
  private deal(participants: Player[], deck: Card[]) {
    const oldBig = this.big
    this.lobby()
    this.challengeHooks?.onBeforeDeal?.(this)
    this.liveBig = this.challengeHooks?.bigBlind?.()
    this.antePaidTotal = 0
    this.humanFoldStreet = -1
    this.humanRaisedThisHand = false
    this.humanOverbetThisHand = false
    this.humanOnlyCalledPostflop = false
    this.humanCheckedPostflop = false
    this.humanUsedSkillThisHand = false
    this.lastFoldedOpp = undefined
    this.deck = deck.slice()
    this.hand++
    const pool = this.hand > 1 ? BOARD_REVEAL_STYLES.filter((s) => s !== this.revealStyle) : BOARD_REVEAL_STYLES
    this.revealStyle = pool[Math.floor(Math.random() * pool.length)]
    this.phase = 'preflop'
    if (this.noRebuy) {
      for (const p of this.players) {
        if (p.chips <= 0) p.stashedCard = undefined
      }
    }
    const floor = botRebuyFloor({ stack: this.rules.stack, big: this.currentBig as Rules['big'] })
    for (const p of participants) {
      if (!this.noRebuy && p.bot && (p.chips < floor || (p.squidDebts.size > 0 && p.chips < this.rules.stack))) {
        p.chips = this.rules.stack
        this.repaySquidDebts(p)
      }
      if (p.jokerWait > 0) p.jokerWait--
      if (p.tiltHands > 0) p.tiltHands--
    }
    const next = (seat: number) => this.after(seat).find((p) => participants.includes(p))!
    const headsUp = participants.length === 2
    const forcedDealer = this.challengeHooks?.forceDealerSeat?.()
    if (forcedDealer !== undefined && participants.some((p) => p.seat === forcedDealer)) {
      this.dealer = forcedDealer
    } else {
      // When reducing to heads-up, never make the previous big blind pay twice.
      this.dealer = headsUp && oldBig >= 0 ? next(next(oldBig).seat).seat : next(this.dealer).seat
    }
    this.small = headsUp ? this.dealer : next(this.dealer).seat
    this.big = next(this.small).seat
    const order = this.after(this.dealer).filter((p) => participants.includes(p))
    const isSuperRoom = this.rules.mode === 'skills' && !this.challengeHooks
    let superEventSpec: (typeof SUPER_TABLE_EVENTS)[number] | undefined
    if (
      isSuperRoom &&
      (this.forcedSuperEvent !== undefined ||
        ((this.rules.wildEvents ?? true) && this.hand > 0 && this.hand % SUPER_EVENT_INTERVAL === 0))
    ) {
      const eventPool = this.lastSuperEvent
        ? SUPER_TABLE_EVENTS.filter((ev) => ev.id !== this.lastSuperEvent)
        : SUPER_TABLE_EVENTS
      const eventId =
        this.forcedSuperEvent ??
        eventPool[
          (Math.floor(this.hand / SUPER_EVENT_INTERVAL) - 1 + Math.max(0, cardIndexOf(this.deck[0] ?? '2s'))) %
            eventPool.length
        ].id
      this.forcedSuperEvent = undefined
      superEventSpec = SUPER_TABLE_EVENTS.find((ev) => ev.id === eventId)
      if (superEventSpec) {
        this.superTableEvent = superEventSpec.id
        this.lastSuperEvent = superEventSpec.id
        if (superEventSpec.id === 'six_board') this.superExtraFlop = 1
        if (superEventSpec.id === 'lowball_night') this.superLowball = true
        if (superEventSpec.id === 'short_made_party') this.superAllShortMade = true
        if (superEventSpec.id === 'dual_river_night') {
          this.superDualRiver = true
          this.superDualRiverSource = 'event'
        }
        if (superEventSpec.id === 'full_charge') {
          for (const p of participants) p.jokerWait = 0
        }
      }
    }
    if (this.challengeHooks?.holeCountFor || this.challengeHooks?.customDealFor) {
      // Reserve personal hands before opponents can skip past private cards
      // and bias the top of the shoe. Button, blinds and action still use order.
      const dealOrder = this.challengeHooks.humanDrawPile
        ? [...order.filter((p) => !p.bot), ...order.filter((p) => p.bot)]
        : order
      for (const p of dealOrder) {
        const count = Math.max(1, Math.min(6, this.challengeHooks.holeCountFor?.(p) ?? 2))
        const dealt = this.challengeHooks.customDealFor
          ? this.challengeHooks.customDealFor(p, this.deck, count)
          : this.deck.splice(0, count)
        p.cards.push(...dealt)
      }
    } else {
      const baseHoleCount =
        superEventSpec?.id === 'all_three' && this.deck.length >= order.length * 3 + 10 ? 3 : 2
      // Deliver Honey's cross-hand stashed cards first (pulling from deck if present to preserve 52-card uniqueness).
      if (isSuperRoom) {
        for (const p of order) {
          if (!p.stashedCard) continue
          const stashed = p.stashedCard
          p.stashedCard = undefined
          const deckIdx = this.deck.indexOf(stashed)
          if (deckIdx >= 0) this.deck.splice(deckIdx, 1)
          p.cards.push(stashed)
          this.logEffect({
            phase: 'preflop',
            source: 'skill',
            title: '袖口藏蜜 · 带入',
            cue: { kind: 'stash' },
            actor: p.name,
            detail: '从袖口取出上局暗藏的底牌开局',
            bySeat: {
              [p.seat]: {
                detail: `袖口藏牌生效，开局带入 ${cardText(stashed)}`,
                delta: cardText(stashed),
                private: true,
                hole: 0,
              },
            },
            tone: 'gold',
          })
        }
      }
      for (let round = 0; round < baseHoleCount; round++) {
        for (const p of order) {
          if (p.cards.length <= round) p.cards.push(this.deck.shift()!)
        }
      }
    }
    this.record('第 ' + this.hand + ' 手 · 翻牌前')
    if (superEventSpec) {
      this.record(`⚡ 超级异象 · ${superEventSpec.name}：${superEventSpec.text}`)
      this.logEffect({
        phase: 'preflop',
        source: 'mutator',
        title: `超级异象 · ${superEventSpec.name}`,
        cue: { kind: eventCues[superEventSpec.id] },
        detail: superEventSpec.text,
        delta: superEventSpec.name,
        tone: 'gold',
      })
    }
    const blind = (seat: number, amount: number, name: string) => {
      const p = participants.find((p) => p.seat === seat)!
      this.pay(p, Math.min(p.chips, amount))
      p.last = name + ' ' + p.bet
      this.record(p.name + ' · ' + p.last)
    }
    const bigAmt = this.currentBig
    blind(this.small, Math.max(1, Math.floor(bigAmt / 2)), '小盲')
    blind(this.big, bigAmt, '大盲')
    const ante =
      (this.challengeHooks?.ante?.() ?? 0) + (superEventSpec?.id === 'ante_surge' ? 2 * bigAmt : 0)
    if (ante > 0) {
      for (const p of order) {
        const paid = Math.min(p.chips, ante)
        if (paid > 0) {
          p.chips -= paid
          p.invested += paid
          this.antePaidTotal += paid
          if (p.chips === 0) p.heat = 'allin'
        }
      }
      this.record(`全桌底注 · 每人 ${ante}`)
    }
    if (superEventSpec?.id === 'open_party') {
      const revealedParts: string[] = []
      for (const p of order) {
        if (!p.cards.length) continue
        const c = this.randomHidden(p)
        revealedParts.push(`${p.name} ${this.reveal(p, c)}`)
      }
      if (revealedParts.length) {
        this.logEffect({
          phase: 'preflop',
          source: 'mutator',
          title: '暗牌狂潮',
          cue: { kind: 'show' },
          detail: `全员随机公开 1 张底牌：${revealedParts.join('、')}`,
          tone: 'info',
        })
      }
    }
    if (this.challengeHooks?.exposeHumanLowCard) {
      const human = order.find((p) => !p.bot)
      if (human && human.cards.length >= 2) {
        const orderRank = '23456789TJQKA'
        const nonWild = human.cards.filter((c) => !isWildCard(c))
        const sorted = (nonWild.length ? nonWild : human.cards)
          .slice()
          .sort((a, b) => orderRank.indexOf(a[0]) - orderRank.indexOf(b[0]))
        const low = sorted[0]
        this.reveal(human, low)
        this.record(`暗夜明牌 · ${human.name} 公开了 ${cardText(low)}`)
        this.challengeHooks?.onExposedLowCard?.(low)
      }
    }
    this.lastRaise = this.bet = bigAmt
    this.challengeHooks?.onAfterDeal?.(this)
    this.advance(this.big)
  }
  private pay(p: Player, amount: number) {
    p.chips -= amount
    p.invested += amount
    p.bet += amount
    if (p.chips === 0) p.heat = 'allin'
  }
  choices(): Choices {
    const p = this.current!
    const base = bettingChoices(p, this.bet, this.lastRaise, this.players.some((o) => o !== p && able(o)))
    const frozenForActor = this.streetFrozen && this.streetFrozenExceptSeat !== p.seat
    return frozenForActor ? { ...base, canRaise: false } : base
  }
  private frequentOpener(p: Player) {
    const stats = this.openings.get(p)
    return !!stats && (stats.raises + 1) / (stats.chances + 5) > 0.55
  }
  private raiseWeight(p: Player, to: number, canOpen: boolean) {
    const size = (to - this.bet) / (this.amount + to - p.bet)
    if (this.phase !== 'preflop' || to !== p.chips + p.bet || to <= 12 * this.currentBig)
      return (0.5 + size) * (canOpen && this.frequentOpener(p) ? 0.5 : 1)

    // A deep shove initially represents a strong range. Repeated shoves
    // across hands make even weak holdings plausible in the deal sampler.
    const previous = this.shoves.get(p) ?? 0
    this.shoves.set(p, previous + 1)
    const frequency = previous / (p.handsPlayed + 3)
    return Math.min(6, to / (6 * this.currentBig)) * Math.max(0, 1 - 1.5 * frequency)
  }
  botPosition(): BotPosition {
    const players = this.after(this.dealer)
      .filter((p) => p.cards.length)
      .map((p) => ({
        seat: p.seat,
        chips: p.chips,
        bet: p.bet,
        invested: p.invested,
        folded: p.folded,
        actedAt: p.actedAt,
        shown: p.shown.slice(),
        left: p.left,
        responses: { fold: 0, call: 0, raise: 0, ...this.responses.get(p) },
        frequentOpener: this.frequentOpener(p),
      }))
    return {
      players,
      actor: players.findIndex((p) => p.seat === this.actor),
      phase: this.phase,
      board: this.board.slice(),
      deadCards: this.publicDead.filter((c) => !isWildCard(c)),
      cards: this.current!.cards.slice(),
      big: this.currentBig,
      bet: this.bet,
      lastRaise: this.lastRaise,
      actions: this.rangeActions.slice(),
      reads: this.reads.filter((read) => read.viewer === undefined || read.viewer === this.actor),
      skillWait: this.rules.mode === 'skills' ? this.current!.jokerWait : undefined,
      frozen: (this.streetFrozen && this.streetFrozenExceptSeat !== this.current?.seat) || undefined,
      forbidCall: this.current ? this.isNoCall(this.current) || undefined : undefined,
      mustBetSeat: this.challenge?.type === 'taunt' ? this.challenge.to?.seat : undefined,
      hooked: this.current ? this.isHooked(this.current) || undefined : undefined,
      lowball: this.superLowball || undefined,
      superMods: this.current ? this.superModsForSeat(this.current.seat) : undefined,
    }
  }
  gtoPosition(): GtoPosition {
    const players = this.after(this.dealer)
      .filter((p) => p.cards.length)
      .map((p) => ({
        seat: p.seat,
        chips: p.chips,
        bet: p.bet,
        invested: p.invested,
        folded: p.folded,
        actedAt: p.actedAt,
        shown: p.shown.slice(),
        left: p.left,
      }))
    return {
      players,
      actor: players.findIndex((p) => p.seat === this.actor),
      dealerSeat: this.dealer,
      smallSeat: this.small,
      bigSeat: this.big,
      cards: this.current!.cards.slice(),
      board: this.board.slice(),
      deadCards: this.publicDead.filter((c) => !isWildCard(c)),
      big: this.currentBig,
      bet: this.bet,
      lastRaise: this.lastRaise,
      actions: this.rangeActions.slice(),
    }
  }
  private opponent(p: Player) {
    return this.after(p.seat).find((q) => q !== p && live(q))
  }
  private lastBettor(p: Player) {
    const street = this.actionStreet()
    const action = this.rangeActions.findLast((a) => a.raise && a.street === street)
    if (!action) return undefined
    return this.players.find((q) => q.seat === action.seat && q !== p && live(q))
  }
  private hasDeck() {
    const reserved = this.phase === 'preflop' ? 12 : this.phase === 'flop' ? 10 : 5
    return this.deck.length >= reserved
  }
  private isLuluCall(p: Player) {
    return (
      this.challenge?.type === 'call' &&
      this.challenge.bet === this.bet &&
      this.challenge.from !== p &&
      p.shown.length < p.cards.length
    )
  }
  private isNoCall(p: Player) {
    if (this.challenge?.type !== 'dare' || this.challenge.bet !== this.bet || this.challenge.from === p)
      return false
    const { call, canRaise } = this.choices()
    return call > 0 && call < p.chips && canRaise
  }
  private superTargets(p: Player, filter?: (q: Player) => boolean): SuperSkillTarget[] {
    const ordered = this.after(p.seat).filter((q) => q !== p && live(q) && (!filter || filter(q)))
    const bettor = this.lastBettor(p)
    if (bettor && ordered.includes(bettor)) {
      ordered.splice(ordered.indexOf(bettor), 1)
      ordered.unshift(bettor)
    }
    return ordered.map((q) => ({ seat: q.seat, name: q.name, joker: q.joker, chips: q.chips }))
  }
  private buildSkillContext(p: Player) {
    const { call, minTo, maxTo, canRaise } = this.choices()
    const ablePlayers = this.players.filter(able)
    const ableOthers = ablePlayers.filter((q) => q !== p)
    return {
      phase: this.phase,
      cards: p.cards,
      shown: p.shown,
      board: this.board,
      other: this.opponent(p),
      bettor: this.lastBettor(p),
      targets: this.superTargets(p),
      ableTargets: this.superTargets(p, (q) => able(q)),
      hiddenTargets: this.superTargets(p, (q) => q.shown.length < q.cards.length),
      chips: p.chips,
      invested: p.invested,
      pot: this.amount,
      maxOtherChips: ableOthers.reduce((m, q) => Math.max(m, q.chips), 0),
      minAbleChips: ablePlayers.length >= 2 ? Math.min(...ablePlayers.map((q) => q.chips)) : 0,
      big: this.currentBig,
      bet: this.bet,
      call,
      minTo,
      maxTo,
      canRaise,
      unacted: ablePlayers.every((q) => q.actedAt < 0),
      hasUnactedOpponent: ableOthers.some((q) => q.actedAt < 0),
      hasDeck: this.hasDeck(),
      hasExclusive: this.superExclusiveCards.has(p.seat),
      hasShortMade: this.superAllShortMade || this.superShortMadeSeats.has(p.seat),
      hasStashed: Boolean(p.stashedCard),
      lowball: this.superLowball,
      dualRiver: this.superDualRiver,
      insured: this.superInsuredSeats.has(p.seat),
    }
  }
  private availableSkill(p: Player): Snapshot['skill'] {
    if (this.current !== p || this.pendingSkill) return
    if (this.rules.mode !== 'skills' || p.joker === DEFAULT_JOKER || p.jokerWait) return
    return skillFor(p.joker, this.buildSkillContext(p))
  }
  private resolvePending(p: Player, choice?: string) {
    const pending = this.pendingSkill!
    ensure(pending.seat === p.seat, '当前无法发动技能')
    const idx = Number(choice)
    ensure(
      Number.isInteger(idx) && idx >= 0 && idx < pending.cards.length,
      '请选择要钦定的下一张公共牌',
    )
    this.pendingSkill = undefined
    const picked = pending.cards[idx]
    const discarded = pending.cards.filter((_, i) => i !== idx)
    const targetStreet = this.phase === 'flop' ? 'turn' : 'river'
    const streetName = targetStreet === 'turn' ? '转牌' : '河牌'
    this.deck[1] = picked
    this.reads = this.reads.filter((r) => r.forecastTarget !== targetStreet)
    this.reads.push(forecastRead(p.seat, this.board.length, targetStreet, picked))
    this.pruneBoardPeeks(undefined, this.board.length)
    p.jokerPrivate = `月夜占卜 · 钦定${streetName}为 ${cardText(picked)}（暗弃 ${discarded.map(cardText).join('、')}）`
    this.announce(p, `月夜占卜 · 钦定了下一张${streetName}`)
    this.logEffect({
      source: 'skill',
      title: '月夜占卜',
      cue: { kind: 'peek' },
      actor: p.name,
      detail: `从牌库顶三选一钦定了下一张${streetName}，暗弃其余 2 张`,
      bySeat: {
        [p.seat]: {
          detail: `三选一钦定${streetName}为 ${cardText(picked)}（暗弃 ${discarded.map(cardText).join('、')}）`,
          delta: cardText(picked),
          private: true,
        },
      },
      tone: 'info',
    })
    this.turn++
  }
  private resolveTargetSeat(p: Player, targets: SuperSkillTarget[], raw?: string): Player {
    const seatNo = raw === undefined || raw === ''
      ? (targets.length === 1 ? targets[0].seat : Number.NaN)
      : Number(raw)
    ensure(Number.isInteger(seatNo) && targets.some((t) => t.seat === seatNo), '请选择有效的在局对手')
    const target = this.players.find((q) => q.seat === seatNo && q !== p && live(q))
    ensure(target, '请选择有效的在局对手')
    return target
  }
  activateSkill(p: Player, choice?: string, _jokerId?: SkillJoker) {
    if (this.pendingSkill) {
      this.resolvePending(p, choice)
      return
    }
    const id = p.joker
    const skill = this.availableSkill(p)
    ensure(
      skill &&
        id !== DEFAULT_JOKER &&
        id !== 'lulu' &&
        id !== 'glacier' &&
        id !== 'lion' &&
        id !== 'duo' &&
        id !== 'captain',
      '现在无法发动技能',
    )

    const markPendingWait = () => {
      p.jokerWait = p.bot && this.challengeHooks?.botRecovery !== undefined
        ? this.challengeHooks.botRecovery
        : jokerCooldown(id)
    }

    switch (id) {
      case 'heart': {
        ensure(choice === undefined, '无需选择参数')
        const fresh = this.deck.pop()!
        p.cards.push(fresh)
        this.clearReadsFor(p.seat)
        this.solvedCache.clear()
        p.jokerPrivate = `第三只手 · 额外摸到 ${cardText(fresh)}（共 ${p.cards.length} 张底牌）`
        this.useSkill(p, `额外摸了 1 张底牌（现持 ${p.cards.length} 张）`, id)
        this.logEffect({
          source: 'skill',
          title: '第三只手',
          cue: { kind: 'draw' },
          actor: p.name,
          detail: `额外摸 1 张底牌并保留至摊牌（共 ${p.cards.length} 张）`,
          bySeat: {
            [p.seat]: {
              detail: `额外摸得 ${cardText(fresh)}，现持 ${p.cards.map(cardText).join(' ')}`,
              delta: cardText(fresh),
              private: true,
            },
          },
          tone: 'gold',
        })
        this.turn++
        return
      }
      case 'orbit': {
        ensure(choice === undefined, '无需选择参数')
        const card = this.deck.pop()!
        this.superExclusiveCards.set(p.seat, card)
        this.solvedCache.clear()
        p.jokerPrivate = `独享星轨 · 你的专属暗公牌是 ${cardText(card)}`
        this.useSkill(p, '展开 1 张仅自己可用的独享暗公牌', id)
        this.logEffect({
          source: 'skill',
          title: '独享星轨',
          cue: { kind: 'peek' },
          actor: p.name,
          detail: '展开 1 张仅自己可见且可用的专属暗公牌',
          bySeat: {
            [p.seat]: {
              detail: `获得专属暗公牌 ${cardText(card)}（仅你可见并计力）`,
              delta: cardText(card),
              private: true,
            },
          },
          tone: 'gold',
        })
        this.turn++
        return
      }
      case 'prism': {
        const idx = Number(choice)
        ensure(
          Number.isInteger(idx) &&
            idx >= 0 &&
            idx < this.board.length &&
            !this.board.some(isWildCard),
          '请选择要化作鬼牌的公共牌',
        )
        const old = this.board[idx]
        this.board[idx] = WILD_CARD
        this.publicDead.push(old)
        this.clearBoardReads()
        this.solvedCache.clear()
        this.useSkill(p, `将公牌 ${cardText(old)} 点化为万能鬼牌 ★（全桌共享）！`, id)
        this.logEffect({
          source: 'skill',
          title: '幻彩鬼牌',
          cue: { kind: 'wild', board: idx },
          actor: p.name,
          detail: this.superLowball
            ? `将公牌 ${cardText(old)} 点化为万能鬼牌 ★（倒置下自动取最小化牌）！`
            : `将公牌 ${cardText(old)} 点化为万能鬼牌 ★（全桌共享，支持五条等超规牌型）！`,
          delta: `${cardText(old)}→★`,
          tone: 'gold',
        })
        this.turn++
        return
      }
      case 'spade': {
        ensure(choice === undefined, '无需选择参数')
        this.superShortMadeSeats.add(p.seat)
        this.solvedCache.clear()
        this.useSkill(p, '本手仅自己 4 张同花即同花、4 张连张即顺子', id)
        this.logEffect({
          source: 'skill',
          title: '四牌成神',
          cue: { kind: 'rule' },
          actor: p.name,
          detail: '本手仅自己生效：4 张同花即同花、4 张连张即顺子',
          delta: '4牌成牌',
          tone: 'gold',
        })
        this.turn++
        return
      }
      case 'blaze': {
        const idx = Number(choice)
        ensure(
          Number.isInteger(idx) && idx >= 0 && idx < this.board.length,
          '请选择要烧毁的公共牌',
        )
        const [burned] = this.board.splice(idx, 1)
        this.publicDead.push(burned)
        this.clearBoardReads()
        this.solvedCache.clear()
        this.useSkill(p, `彻底烧毁公牌 ${cardText(burned)}`, id)
        this.logEffect({
          source: 'skill',
          title: '焚桌烧牌',
          cue: { kind: 'burn', board: idx },
          actor: p.name,
          detail: `彻底烧毁公牌 ${cardText(burned)}（桌面余 ${this.board.length} 张）`,
          delta: `烧 ${cardText(burned)}`,
          tone: 'bad',
        })
        this.turn++
        return
      }
      case 'sakura': {
        ensure(choice === undefined, '无需选择参数')
        const extra = this.deck.pop()!
        this.board.push(extra)
        this.clearBoardReads()
        this.solvedCache.clear()
        this.useSkill(p, `额外翻出公牌 ${cardText(extra)}（共 ${this.board.length} 张公牌）`, id)
        this.logEffect({
          source: 'skill',
          title: '落樱扩桌',
          cue: { kind: 'draw', board: this.board.length - 1 },
          actor: p.name,
          detail: `额外翻出公牌 ${cardText(extra)} 加入牌桌（现 ${this.board.length} 张公牌）`,
          delta: `+${cardText(extra)}`,
          tone: 'good',
        })
        this.turn++
        return
      }
      case 'pond': {
        ensure(choice === undefined, '无需选择参数')
        this.superDualRiver = true
        this.superDualRiverSource = 'skill'
        this.useSkill(p, '开启双河戏法，摊牌多跑 1 张平行河牌对半分池', id)
        this.logEffect({
          source: 'skill',
          title: '双河戏法',
          cue: { kind: 'split' },
          actor: p.name,
          detail: '开启双跑模式：摊牌多跑 1 张平行河牌，底池一分为二各决胜负',
          delta: '双跑',
          tone: 'gold',
        })
        this.turn++
        return
      }
      case 'clock': {
        ensure(choice === undefined, '无需选择参数')
        this.useSkill(p, '跳过后续发牌与下注，全员立即摊牌！', id)
        this.logEffect({
          source: 'skill',
          title: '时光快进',
          cue: { kind: 'rush' },
          actor: p.name,
          detail: '立即跳过后续发牌与下注，全员提前摊牌结算！',
          delta: '提前摊牌',
          tone: 'gold',
        })
        this.finish()
        this.turn++
        return
      }
      case 'scarlet': {
        const parts = (choice ?? '').split(':')
        ensure(parts.length === 2, '请选择 1 张底牌与 1 张公共牌互换')
        const hIdx = Number(parts[0])
        const bIdx = Number(parts[1])
        ensure(
          Number.isInteger(hIdx) &&
            hIdx >= 0 &&
            hIdx < p.cards.length &&
            Number.isInteger(bIdx) &&
            bIdx >= 0 &&
            bIdx < this.board.length,
          '无效的互换牌位',
        )
        const give = p.cards[hIdx]
        const take = this.board[bIdx]
        p.cards[hIdx] = take
        this.board[bIdx] = give
        p.shown = p.shown.filter((c) => c !== give)
        this.reveal(p, take)
        this.clearReadsFor(p.seat)
        this.clearBoardReads()
        this.solvedCache.clear()
        p.jokerPrivate = `天地互换 · 放入 ${cardText(give)}，收入公牌 ${cardText(take)}`
        this.useSkill(p, `以 ${cardText(give)} 换取公牌 ${cardText(take)}`, id)
        this.logEffect({
          source: 'skill',
          title: '天地互换',
          cue: { kind: 'swap', board: bIdx },
          actor: p.name,
          detail: `将底牌 ${cardText(give)} 放上公共牌，取走公牌 ${cardText(take)}`,
          delta: `${cardText(give)}⇄${cardText(take)}`,
          tone: 'gold',
        })
        this.turn++
        return
      }
      case 'sundae': {
        const parts = (choice ?? '').split(':')
        const hIdx = Number(parts[0])
        ensure(Number.isInteger(hIdx) && hIdx >= 0 && hIdx < p.cards.length, '请选择要送出的底牌')
        const other = this.resolveTargetSeat(p, skill.targets ?? [], parts[1])
        const j = (this.hand * 5 + this.turn * 3 + other.seat) % other.cards.length
        const give = p.cards[hIdx]
        const take = other.cards[j]
        const giveShown = p.shown.includes(give)
        const takeShown = other.shown.includes(take)
        p.cards[hIdx] = take
        other.cards[j] = give
        p.shown = p.shown.filter((c) => c !== give)
        other.shown = other.shown.filter((c) => c !== take)
        if (giveShown) other.shown.push(give)
        if (takeShown) p.shown.push(take)
        this.clearReadsFor(p.seat)
        this.clearReadsFor(other.seat)
        this.rangeActions = this.rangeActions.filter((a) => a.seat !== p.seat && a.seat !== other.seat)
        if (!isWildCard(give)) this.reads.push(cardKnownRead(p.seat, other.seat, give))
        if (!isWildCard(take)) this.reads.push(cardKnownRead(other.seat, p.seat, take))
        this.solvedCache.clear()
        p.jokerPrivate = `换球戏法 · 你送出 ${cardText(give)}，换来 ${other.name} 的 ${cardText(take)}`
        other.jokerPrivate = `被换球 · 你送出 ${cardText(take)}，换来 ${p.name} 的 ${cardText(give)}`
        this.useSkill(p, `自选 1 张底牌与 ${other.name} 互换`, id)
        this.logEffect({
          source: 'skill',
          title: '换球戏法',
          cue: { kind: 'swap', target: other.seat },
          actor: p.name,
          detail: `自选 1 张底牌与 ${other.name} 随机 1 张底牌互换`,
          bySeat: {
            [p.seat]: {
              detail: `与 ${other.name} 互换：送出 ${cardText(give)} → 换来 ${cardText(take)}`,
              delta: cardText(take),
              private: true,
              hole: hIdx,
            },
            [other.seat]: {
              detail: `你的 ${cardText(take)} 被 ${p.name} 换成了 ${cardText(give)}`,
              delta: cardText(give),
              private: true,
              hole: j,
            },
          },
          tone: 'info',
        })
        this.turn++
        return
      }
      case 'mime': {
        const target = this.resolveTargetSeat(p, skill.targets ?? [], choice)
        const copied = this.randomHidden(target)
        p.cards.push(copied)
        if (!isWildCard(copied)) this.reads.push(cardKnownRead(p.seat, target.seat, copied))
        this.clearReadsFor(p.seat)
        this.solvedCache.clear()
        p.jokerPrivate = `借花献佛 · 暗中拓印 ${target.name} 的 ${cardText(copied)} 加入手牌（共 ${p.cards.length} 张）`
        this.useSkill(p, `暗中拓印了 ${target.name} 的 1 张底牌（现持 ${p.cards.length} 张）`, id)
        this.logEffect({
          source: 'skill',
          title: '借花献佛',
          cue: { kind: 'copy', target: target.seat },
          actor: p.name,
          detail: `暗中拓印了 ${target.name} 的 1 张底牌加入手牌（共 ${p.cards.length} 张）`,
          bySeat: {
            [p.seat]: {
              detail: `拓印 ${target.name} 的 ${cardText(copied)} 加入手牌，现持 ${p.cards.map(cardText).join(' ')}`,
              delta: cardText(copied),
              private: true,
            },
          },
          tone: 'gold',
        })
        this.turn++
        return
      }
      case 'honey': {
        const idx = Number(choice)
        ensure(
          Number.isInteger(idx) && idx >= 0 && idx < p.cards.length && !isWildCard(p.cards[idx]),
          '请选择 1 张常规底牌藏入袖口',
        )
        const stashed = p.cards[idx]
        const fresh = this.deck.pop()!
        p.stashedCard = stashed
        const wasShown = p.shown.includes(stashed)
        if (wasShown) p.shown = p.shown.filter((c) => c !== stashed)
        p.cards[idx] = fresh
        this.clearReadsFor(p.seat)
        this.solvedCache.clear()
        p.jokerPrivate = `袖口藏蜜 · 暗藏 ${cardText(stashed)} 至下一手，本手重抽 ${cardText(fresh)}`
        this.useSkill(p, '将 1 张底牌藏入袖口并重抽（下局带入）', id)
        this.logEffect({
          source: 'skill',
          title: '袖口藏蜜',
          cue: { kind: 'stash' },
          actor: p.name,
          detail: '将 1 张底牌藏入袖口并补抽 1 张（下局开局带入）',
          bySeat: {
            [p.seat]: {
              detail: `藏入 ${cardText(stashed)}（下局自动带入），本手补抽 ${cardText(fresh)}`,
              delta: `藏 ${cardText(stashed)}`,
              private: true,
              hole: idx,
            },
          },
          tone: 'gold',
        })
        this.turn++
        return
      }
      case 'diamond': {
        const parts = (choice ?? '').split(':')
        ensure(parts.length === 2 && (parts[1] === '+1' || parts[1] === '-1'), '请选择底牌与 +1 / -1')
        const hIdx = Number(parts[0])
        ensure(
          Number.isInteger(hIdx) && hIdx >= 0 && hIdx < p.cards.length && !isWildCard(p.cards[hIdx]),
          '请选择 1 张常规底牌',
        )
        const delta = parts[1] === '+1' ? 1 : -1
        const old = p.cards[hIdx]
        const nextCard = shiftCardRank(old, delta)
        const wasShown = p.shown.includes(old)
        p.cards[hIdx] = nextCard
        if (wasShown) {
          p.shown = p.shown.filter((c) => c !== old)
          this.reveal(p, nextCard)
        }
        this.clearReadsFor(p.seat)
        this.solvedCache.clear()
        p.jokerPrivate = `点数拨盘 · ${cardText(old)} → ${cardText(nextCard)}`
        this.useSkill(p, `拨动点数拨盘（${delta > 0 ? '+1' : '-1'} 点）`, id)
        this.logEffect({
          source: 'skill',
          title: '点数拨盘',
          cue: { kind: 'paint' },
          actor: p.name,
          detail: `将 1 张底牌点数微调了 ${delta > 0 ? '+1' : '-1'} 点`,
          bySeat: {
            [p.seat]: {
              detail: `底牌 ${cardText(old)} → ${cardText(nextCard)}`,
              delta: cardText(nextCard),
              private: true,
              hole: hIdx,
            },
          },
          tone: 'good',
        })
        this.turn++
        return
      }
      case 'gold': {
        const suit = choice ?? ''
        ensure(SUITS.includes(suit) && suit.length === 1, '请选择目标花色')
        const before = p.cards.slice()
        const shownSet = new Set(p.shown)
        const nextShown: Card[] = []
        for (let i = 0; i < p.cards.length; i++) {
          const old = p.cards[i]
          const dyed = isWildCard(old) ? old : recolorCardSuit(old, suit)
          p.cards[i] = dyed
          if (shownSet.has(old)) nextShown.push(dyed)
        }
        p.shown = nextShown
        this.clearReadsFor(p.seat)
        this.solvedCache.clear()
        p.jokerPrivate = `点金染花 · 全手染为 ${before.map((c) => (isWildCard(c) ? c : recolorCardSuit(c, suit))).map(cardText).join(' ')}`
        this.useSkill(p, '将全部底牌染成了同一花色', id)
        this.logEffect({
          source: 'skill',
          title: '点金染花',
          cue: { kind: 'paint' },
          actor: p.name,
          detail: '将全部底牌染成了指定花色（点数不变）',
          bySeat: {
            [p.seat]: {
              detail: `全手染花：${before.map(cardText).join(' ')} → ${p.cards.map(cardText).join(' ')}`,
              delta: p.cards.map(cardText).join(' '),
              private: true,
            },
          },
          tone: 'gold',
        })
        this.turn++
        return
      }
      case 'negative': {
        ensure(choice === undefined, '无需选择参数')
        this.superLowball = true
        this.solvedCache.clear()
        this.useSkill(p, '本手摊牌彻底反转为「比小」模式！', id)
        this.logEffect({
          source: 'skill',
          title: '倒置审判',
          cue: { kind: 'reverse' },
          actor: p.name,
          detail: '本手摊牌规则彻底反转：牌型越小、单牌越低越赢！',
          delta: '比小反转',
          tone: 'bad',
        })
        this.turn++
        return
      }
      case 'arcade': {
        ensure(choice === undefined, '无需选择参数')
        this.superInsuredSeats.add(p.seat)
        this.useSkill(p, '开启复活币护盾（本手弃牌退回 50% 已投筹码）', id)
        this.logEffect({
          source: 'skill',
          title: '复活币',
          cue: { kind: 'shield' },
          actor: p.name,
          detail: '开启弃牌护盾：本手若弃牌，立刻从底池退回 50% 已投入筹码',
          delta: '50%护盾',
          tone: 'good',
        })
        this.turn++
        return
      }
      case 'mask': {
        const target = this.resolveTargetSeat(p, skill.targets ?? [], choice)
        const idx = (this.hand * 7 + this.turn * 3 + target.seat) % target.cards.length
        const lost = target.cards[idx]
        const gained = this.deck.pop()!
        target.shown = target.shown.filter((c) => c !== lost)
        if (!isWildCard(lost)) this.publicDead.push(lost)
        target.cards[idx] = gained
        this.clearReadsFor(target.seat)
        this.rangeActions = this.rangeActions.filter((a) => a.seat !== target.seat)
        this.solvedCache.clear()
        target.jokerPrivate = `假面换魂 · 被公开弃掉 ${cardText(lost)}，暗抽换得 ${cardText(gained)}`
        this.useSkill(p, `令 ${target.name} 公开弃掉 ${cardText(lost)} 并重抽`, id)
        this.logEffect({
          source: 'skill',
          title: '假面换魂',
          cue: { kind: 'redraw', target: target.seat },
          actor: p.name,
          detail: `迫使 ${target.name} 公开弃掉 ${cardText(lost)}，并从牌库暗抽 1 张新牌`,
          bySeat: {
            [target.seat]: {
              detail: `被迫公开弃掉 ${cardText(lost)}，暗抽换得 ${cardText(gained)}`,
              delta: cardText(gained),
              private: true,
              hole: idx,
            },
          },
          delta: `弃 ${cardText(lost)}`,
          tone: 'bad',
        })
        this.turn++
        return
      }
      case 'moon': {
        ensure(choice === undefined, '无需选择参数')
        markPendingWait()
        const nextScheduled = this.deck[1]
        const cand2 = this.deck.pop()!
        const cand3 = this.deck.pop()!
        this.pendingSkill = { seat: p.seat, id: 'moon', cards: [nextScheduled, cand2, cand3] }
        this.announce(p, '月夜占卜 · 正在预览牌库顶 3 张牌')
        this.turn++
        return
      }
      case 'mint': {
        const target = this.resolveTargetSeat(p, skill.targets ?? [], choice)
        const seen = this.randomHidden(target)
        if (!isWildCard(seen)) this.reads.push(cardKnownRead(p.seat, target.seat, seen))
        const { cmp, reads } = handCompareReads(
          p,
          target,
          this.board,
          this.superModsForSeat(p.seat),
          this.superModsForSeat(target.seat),
          this.superLowball,
        )
        this.reads.push(...reads)
        const cmpShort = cmp === 0 ? '平手' : cmp < 0 ? '你更大' : '对方更大'
        p.jokerPrivate = `读心冷读 · ${target.name} 持有 ${cardText(seen)}，当前牌力${cmpShort}`
        this.useSkill(p, `冷读了 ${target.name} 的 1 张暗牌并比对强弱`, id)
        this.logEffect({
          source: 'skill',
          title: '读心冷读',
          cue: { kind: 'peek', target: target.seat },
          actor: p.name,
          detail: `私密偷看了 ${target.name} 的 1 张暗牌并比对当前牌力`,
          bySeat: {
            [p.seat]: {
              detail: `${target.name} 持有 ${cardText(seen)}，当前牌力：${cmpShort}`,
              delta: `${cardText(seen)} · ${cmpShort}`,
              private: true,
            },
          },
          tone: 'info',
        })
        this.turn++
        return
      }
    }
  }
  move(seat: number, move: Move) {
    const p = this.current
    ensure(p && seat === p.seat && !this.idle, '尚未轮到你')
    ensure(!this.pendingSkill, '请先完成技能选择')
    const { call, minTo, maxTo, canRaise } = this.choices()
    const luluCall = this.isLuluCall(p)
    const noCall = this.isNoCall(p)
    const taunted = this.challenge?.type === 'taunt' && this.challenge.to === p
    const opening = this.bet === 0
    const street = this.actionStreet()
    const facingBet = call > 0 && (this.phase !== 'preflop' || this.bet > this.currentBig)
    const canOpen = this.phase === 'preflop' && this.bet === this.currentBig && canRaise
    const usedSkill = this.availableSkill(p)
    const activeSkillId = p.joker !== DEFAULT_JOKER ? p.joker : undefined
    switch (move.type) {
      case 'fold':
        ensure(!this.isHooked(p), '被套牢钩锁定，本轮不可弃牌')
        p.folded = true
        p.last = '弃牌'
        if (this.superInsuredSeats.has(p.seat) && p.invested >= 2) {
          this.superInsuredSeats.delete(p.seat)
          const refund = Math.floor(p.invested * 0.5)
          if (refund > 0) {
            p.invested -= refund
            p.arcadeRefunded += refund
            p.bet = Math.max(0, p.bet - refund)
            p.chips += refund
            this.record(`复活币 · ${p.name} 弃牌退回 ${refund}`)
            this.logEffect({
              source: 'skill',
              title: '复活币 · 退注',
              cue: { kind: 'reward' },
              actor: p.name,
              detail: `护盾生效：弃牌从底池退回已投入筹码的 50%（${refund}）`,
              delta: `+${refund}筹`,
              tone: 'good',
            })
          }
        }
        if (!p.bot) {
          this.humanFoldStreet = street
          if (this.phase === 'preflop') {
            const tax = this.challengeHooks?.preflopFoldTax?.() ?? 0
            if (tax > 0 && p.chips > 0) {
              const paid = Math.min(p.chips, tax)
              p.chips -= paid
              p.sessionNet -= paid
              this.record(`怯战税 · ${p.name} -${paid}`)
              this.challengeHooks?.onPreflopFoldTax?.(paid)
            }
          }
        } else {
          this.lastFoldedOpp = p
        }
        this.peekPending = this.peekPending.filter((r) => r.toId !== p.id)
        break
      case 'check':
        ensure(call === 0, noCall ? '受加戏压制，本轮不可平跟，须加注或弃牌' : '请先跟注')
        ensure(!taunted, '受狮吼震慑，本轮须下注或弃牌')
        ensure(!move.joker || usedSkill?.check, '现在无法发动过牌技能')
        if (!p.bot && this.phase !== 'preflop') this.humanCheckedPostflop = true
        p.last = '过牌'
        break
      case 'call':
        ensure(call > 0, '当前可以过牌')
        ensure(!noCall, '受加戏压制，本轮不能平跟，须加注或弃牌')
        ensure(move.show === undefined || luluCall, '这次跟注无需亮牌')
        ensure(!luluCall || p.bot || move.show !== undefined, '请选一张底牌亮出并跟注')
        this.rangeActions.push({ seat, street, weight: call / (this.amount + call) })
        if (!p.bot && this.phase !== 'preflop' && !this.humanRaisedThisHand) this.humanOnlyCalledPostflop = true
        this.pay(p, call)
        p.last = p.chips ? '跟注 ' + call : '全下 ' + p.bet
        break
      case 'raise': {
        ensure(
          canRaise && Number.isSafeInteger(move.to) && move.to >= minTo && move.to <= maxTo,
          '加注金额无效',
        )
        ensure(!(move.show !== undefined && move.joker), '无法同时发动两个技能')
        ensure(move.hookSeat === undefined || move.joker, '发动船长铁钩须同时启用技能')
        if (move.show !== undefined) {
          ensure(
            move.to <= (usedSkill?.betMax ?? 0) && move.show >= 0 && move.show < p.cards.length,
            '现在无法亮牌并下注',
          )
        }
        if (move.joker) {
          const canFreeze = Boolean(usedSkill?.freezeBet)
          const canDare = Boolean(usedSkill?.dareBetMax && move.to <= usedSkill.dareBetMax)
          const canHook = Boolean(usedSkill?.hookBetMax && move.to <= usedSkill.hookBetMax)
          ensure(canFreeze || canDare || canHook, '现在无法发动下注技能')
          if (canHook && activeSkillId === 'captain') {
            this.resolveTargetSeat(
              p,
              usedSkill?.targets ?? [],
              move.hookSeat !== undefined ? String(move.hookSeat) : undefined,
            )
          }
        }
        const added = move.to - p.bet
        if (!p.bot) {
          this.humanRaisedThisHand = true
          this.humanOnlyCalledPostflop = false
          if (this.phase !== 'preflop' && added >= this.amount) this.humanOverbetThisHand = true
        }
        this.rangeActions.push({
          seat,
          street,
          raise: true,
          weight: this.raiseWeight(p, move.to, canOpen),
        })
        this.pay(p, added)
        p.last = (p.chips ? (this.bet ? '加注至 ' : '下注 ') : '全下 ') + p.bet
        this.lastRaise = Math.max(this.lastRaise, p.bet - this.bet)
        this.bet = p.bet
        break
      }
    }
    // Swapping cards can invalidate rangeActions, but never the public betting record.
    if (this.phase === 'preflop') {
      if (move.type === 'raise') p.preflop = 'raise'
      else if (move.type === 'call') p.preflop ??= 'call'
    }
    if (canOpen) {
      const stats = this.openings.get(p) ?? { chances: 0, raises: 0 }
      stats.chances++
      if (move.type === 'raise') stats.raises++
      this.openings.set(p, stats)
    }
    if (facingBet && move.type !== 'check') {
      const counts = this.responses.get(p) ?? { fold: 0, call: 0, raise: 0 }
      counts[move.type]++
      this.responses.set(p, counts)
    }
    const kind = p.chips === 0 ? 'allin' : move.type === 'raise' && opening ? 'bet' : move.type
    p.lastMove = { kind, turn: this.turn }
    p.actedAt = this.bet
    this.record(p.name + ' · ' + p.last)

    if (taunted) this.challenge = undefined
    if (this.challenge?.type === 'call') {
      if (move.type === 'raise') this.challenge = undefined
      else if (move.type === 'call' && luluCall) {
        const picked = move.show !== undefined ? p.cards[move.show] : undefined
        const card = picked && !p.shown.includes(picked) ? picked : this.randomHidden(p)
        const revealedText = this.reveal(p, card)
        this.announce(p, '跟注亮出 ' + revealedText)
        this.logEffect({
          source: 'skill',
          title: '摇尾巴 · 亮牌跟注',
          cue: { kind: 'show' },
          actor: p.name,
          detail: `响应摇尾巴跟注，被迫公开 ${revealedText}`,
          delta: revealedText,
          tone: 'info',
        })
      }
    } else if (this.challenge?.type === 'dare' && move.type === 'raise') {
      this.challenge = undefined
    }

    if (move.type === 'raise' && move.show !== undefined) {
      const card = !p.shown.includes(p.cards[move.show]) ? p.cards[move.show] : this.randomHidden(p)
      const revealedText = this.reveal(p, card)
      this.challenge = { from: p, type: 'call', bet: p.bet }
      this.useSkill(p, '亮出 ' + revealedText, activeSkillId)
      this.logEffect({
        source: 'skill',
        title: '摇尾巴',
        cue: { kind: 'show' },
        actor: p.name,
        detail: `亮出 ${revealedText} 下注 ${p.bet}，跟注者须亮牌（加注可免）`,
        delta: revealedText,
        tone: 'gold',
      })
    } else if (move.type === 'raise' && move.joker) {
      if (activeSkillId === 'glacier') {
        this.streetFrozen = true
        this.useSkill(p, '下注 ' + p.bet + '，本轮禁止加注', activeSkillId)
        this.logEffect({
          source: 'skill',
          title: '绝对冰封',
          cue: { kind: 'freeze' },
          actor: p.name,
          detail: `下注 ${p.bet}，本轮全桌禁止再加注`,
          delta: '禁加注',
          tone: 'info',
        })
      } else if (activeSkillId === 'captain') {
        const target = this.resolveTargetSeat(
          p,
          usedSkill?.targets ?? [],
          move.hookSeat !== undefined ? String(move.hookSeat) : undefined,
        )
        this.hookedTarget = {
          seat: target.seat,
          phase: this.phase,
          maxCall: Math.max(0, p.bet - target.bet),
          betCap: p.bet,
        }
        this.useSkill(p, `铁钩套牢 ${target.name} 下注 ${p.bet}（本轮不可弃牌）`, activeSkillId)
        this.logEffect({
          source: 'skill',
          title: '船长铁钩',
          cue: { kind: 'lock', target: target.seat },
          actor: p.name,
          detail: `套牢 ${target.name} 并下注 ${p.bet}，本轮不可弃牌（可加注反击）`,
          delta: `套牢 ${target.name}`,
          tone: 'bad',
        })
      } else {
        this.challenge = { from: p, type: 'dare', bet: p.bet }
        this.useSkill(p, '下注 ' + p.bet + '，对手不能平跟', activeSkillId)
        this.logEffect({
          source: 'skill',
          title: '强制加戏',
          cue: { kind: 'lock' },
          actor: p.name,
          detail: `下注 ${p.bet}，本轮对手不可平跟（须加注或弃牌）`,
          delta: '禁平跟',
          tone: 'bad',
        })
      }
    } else if (move.type === 'check' && move.joker) {
      const target = this.after(p.seat).find((q) => q !== p && able(q) && q.actedAt < 0)!
      this.challenge = { from: p, to: target, type: 'taunt' }
      this.useSkill(p, target.name + ' 本轮须下注或弃牌', activeSkillId)
      this.logEffect({
        source: 'skill',
        title: '醒狮怒吼',
        cue: { kind: 'lock', target: target.seat },
        actor: p.name,
        detail: `过牌震慑 ${target.name}，本轮须下注或弃牌`,
        delta: '禁过牌',
        tone: 'bad',
      })
    }
    this.challengeHooks?.onPlayerAction?.(p, move, this)
    this.boardBeforeAction = this.board.length
    this.advance(seat)
  }
  private autoCheckOrFold() {
    if (!this.current) return
    if (this.pendingSkill?.seat === this.current.seat) {
      this.resolvePending(this.current, '0')
    }
    const taunted = this.challenge?.type === 'taunt' && this.challenge.to === this.current
    const hooked = this.isHooked(this.current)
    const call = this.choices().call
    if (hooked && call > 0) {
      this.move(this.actor, { type: 'call' })
      return
    }
    this.move(this.actor, { type: call || taunted ? 'fold' : 'check' })
  }
  timeout() {
    this.autoCheckOrFold()
  }
  private advance(after: number) {
    this.actor = -1
    this.turn++
    if (this.players.filter(live).length === 1) {
      this.challenge = undefined
      this.streetFrozen = false
      this.streetFrozenExceptSeat = undefined
      this.finish()
      return
    }
    const ableSeats = this.players.filter(able)
    if (ableSeats.length === 1) {
      // A short blind need not be completed when all opponents are already all-in.
      this.bet = Math.max(...this.players.filter(live).map((p) => p.bet))
    }
    const next = this.after(after).find(
      (p) => able(p) && owesAction(p, this.bet, ableSeats.length),
    )
    if (next) {
      this.actor = next.seat
      if (next.autoCheckFold) this.autoCheckOrFold()
      return
    }
    this.challenge = undefined
    this.streetFrozen = false
    this.streetFrozenExceptSeat = undefined
    this.hookedTarget = undefined
    this.refund()
    if (this.phase === 'river') {
      this.finish()
      return
    }
    const street: Street = this.phase === 'preflop' ? 'flop' : this.phase === 'flop' ? 'turn' : 'river'
    this.phase = street
    if (street === 'flop') this.reachedFlop = true
    else if (street === 'turn') this.reachedTurn = true
    else if (street === 'river') this.reachedRiver = true
    this.deck.shift() // burn
    const dealCount =
      street === 'flop'
        ? 3 + (this.challengeHooks?.extraFlopCards?.() ?? 0) + this.superExtraFlop
        : street === 'river'
          ? 1 + (this.challengeHooks?.extraRiverCards?.() ?? 0)
          : 1
    this.board.push(...this.deck.splice(0, Math.min(dealCount, this.deck.length)))
    this.pruneBoardPeeks(this.board.length)
    this.record('· ' + STREETS[street] + ' ·')
    this.bet = 0
    this.lastRaise = this.currentBig
    for (const p of this.players) {
      p.actedAt = -1
      p.bet = 0
      if (able(p)) p.last = ''
    }
    if (street === 'flop') this.challengeHooks?.onPostFlopDealt?.(this)
    this.challengeHooks?.onStreetChanged?.(street, this)
    this.advance(this.dealer)
  }

  // Uncalled chips are never part of a pot or counted as winnings.
  // Use committed total (`invested + arcadeRefunded`) so Arcade's 50% fold refund never slashes an opponent's already-matched pot!
  private refund() {
    const active = this.active
    if (active.length < 2) return
    const { top, excess: diff } = uncalled(
      active.map((p) => ({ p, invested: p.invested + p.arcadeRefunded })),
    )
    const refundable = Math.min(diff, top.p.invested)
    if (refundable <= 0) return
    top.p.invested -= refundable
    top.p.bet = Math.max(0, top.p.bet - refundable)
    top.p.chips += refundable
    this.record(top.p.name + ' · 退回 ' + refundable)
  }
  private settleSideBets() {
    if (!this.sideBets.length) return
    // Spectators can leave and free their seat before the side pot settles.
    const bettorById = (id: number) => this.players.find((p) => p.id === id) ?? this.departedPlayers.get(id)
    const totalPool = this.sideBets.reduce((s, b) => s + b.amount, 0)
    const distinctTargets = new Set(this.sideBets.map((b) => b.targetSeat))
    const mainWinners = new Set(this.pots[0]?.winners ?? [])
    const winningBets = this.sideBets.filter((b) => mainWinners.has(b.targetSeat))
    if (distinctTargets.size < 2 || winningBets.length === 0) {
      const reason = distinctTargets.size < 2 ? '仅单边押注，筹码退回' : '无人押中赢家，筹码退回'
      const payouts = this.sideBets.map((b) => {
        const bettor = bettorById(b.bettorId)
        if (bettor) bettor.chips += b.amount
        return {
          id: b.bettorId,
          seat: b.bettorSeat,
          name: b.bettorName,
          targetName: b.targetName,
          staked: b.amount,
          won: b.amount,
          net: 0,
        }
      })
      this.sideBetResult = { hand: this.hand, status: 'refunded', totalPool, reason, payouts }
      this.record(`🎲 外围对赌 · ${reason}`)
      this.logEffect({
        phase: 'showdown',
        source: 'rule',
        title: '外围退回',
        detail: reason,
        delta: `池 ${totalPool}`,
        tone: 'info',
      })
      return
    }
    const winStake = winningBets.reduce((s, b) => s + b.amount, 0)
    const seatOrder = this.after(this.dealer).map((p) => p.seat)
    const sortedWinners = [...winningBets].sort(
      (a, b) => seatOrder.indexOf(a.bettorSeat) - seatOrder.indexOf(b.bettorSeat),
    )
    const awarded = new Map<number, number>()
    let assigned = 0
    for (const b of sortedWinners) {
      const base = Math.floor((totalPool * b.amount) / winStake)
      awarded.set(b.bettorId, base)
      assigned += base
    }
    let remainder = totalPool - assigned
    for (let i = 0; i < sortedWinners.length && remainder > 0; i++, remainder--) {
      const id = sortedWinners[i].bettorId
      awarded.set(id, (awarded.get(id) ?? 0) + 1)
    }
    const payouts = this.sideBets.map((b) => {
      const won = awarded.get(b.bettorId) ?? 0
      const net = won - b.amount
      const bettor = bettorById(b.bettorId)
      if (bettor) {
        bettor.chips += won
        bettor.sideBetNet += net
        bettor.sessionNet += net
      }
      return {
        id: b.bettorId,
        seat: b.bettorSeat,
        name: b.bettorName,
        targetName: b.targetName,
        staked: b.amount,
        won,
        net,
      }
    })
    this.sideBetResult = { hand: this.hand, status: 'settled', totalPool, payouts }
    const winNames = payouts
      .filter((p) => p.net > 0)
      .map((p) => `${p.name} +${p.net}`)
      .join('、')
    this.record(`🎲 外围开奖（池 ${totalPool}）· ${winNames || '平手分池'}`)
    this.logEffect({
      phase: 'showdown',
      source: 'rule',
      title: '外围开奖',
      detail: winNames || '平手分池',
      delta: `池 ${totalPool}`,
      tone: 'gold',
    })
  }

  private settleSquidGame() {
    if (!this.rules.squidGame) return
    const pool = this.squidPool()
    if (pool.length < 3) return
    const mainWinners = this.pots[0]?.winners
    if (mainWinners?.length === 1) {
      const winner = pool.find((p) => p.seat === mainWinners[0])
      if (winner) {
        winner.squids++
        this.record(`🦑 ${winner.name} 赢得 1 只鱿鱼（共 ${winner.squids} 只）`)
        this.logEffect({
          phase: 'showdown',
          source: 'rule',
          title: '鱿鱼币',
          cue: { kind: 'reward' },
          actor: winner.name,
          detail: `独赢主池获 1 只鱿鱼（现持 ${winner.squids} 只）`,
          delta: '+1鱿',
          tone: 'info',
        })
      }
    }
    const zeroPlayers = pool.filter((p) => p.squids === 0)
    const holders = pool.filter((p) => p.squids > 0)
    if (zeroPlayers.length !== 1 || holders.length < 2) return
    const loser = zeroPlayers[0]
    const orderedHolders = this.after(loser.seat).filter((p) => holders.includes(p))
    const unit = this.currentBig
    const totalOwed = orderedHolders.reduce((s, h) => s + h.squids * unit, 0)
    const available = Math.min(loser.chips, totalOwed)
    const paidMap = new Map<number, number>()
    if (available >= totalOwed) {
      for (const h of orderedHolders) paidMap.set(h.id, h.squids * unit)
    } else if (available > 0) {
      let distributed = 0
      for (const h of orderedHolders) {
        const owed = h.squids * unit
        const share = Math.floor((available * owed) / totalOwed)
        paidMap.set(h.id, share)
        distributed += share
      }
      let rem = available - distributed
      for (const h of orderedHolders) {
        if (rem <= 0) break
        const cur = paidMap.get(h.id) ?? 0
        if (cur < h.squids * unit) {
          paidMap.set(h.id, cur + 1)
          rem--
        }
      }
    }
    const transfers: SquidSettlement['transfers'] = []
    let totalPaid = 0
    for (const h of orderedHolders) {
      const owed = h.squids * unit
      const paid = paidMap.get(h.id) ?? 0
      const unpaid = owed - paid
      if (paid > 0) {
        loser.chips -= paid
        loser.squidNet -= paid
        loser.sessionNet -= paid
        h.chips += paid
        h.squidNet += paid
        h.sessionNet += paid
        totalPaid += paid
      }
      if (unpaid > 0 && !this.noRebuy) {
        loser.squidDebts.set(h.id, (loser.squidDebts.get(h.id) ?? 0) + unpaid)
      }
      transfers.push({ toId: h.id, toSeat: h.seat, toName: h.name, squids: h.squids, paid, owed })
    }
    for (const p of this.players) p.squids = 0
    const unpaid = this.noRebuy ? 0 : totalOwed - totalPaid
    this.squidSettlement = {
      hand: this.hand,
      loserId: loser.id,
      loserSeat: loser.seat,
      loserName: loser.name,
      unit,
      totalOwed,
      totalPaid,
      unpaid,
      transfers,
    }
    this.record(
      unpaid > 0
        ? `🦑 鱿鱼结算！${loser.name} 落单，现付 ${totalPaid}，暂欠 ${unpaid}（补码后优先偿还）`
        : totalPaid > 0
          ? `🦑 鱿鱼结算！${loser.name} 落单，共赔付 ${totalPaid}`
          : `🦑 鱿鱼结算！${loser.name} 落单，筹码已归零`,
    )
    this.logEffect({
      phase: 'showdown',
      source: 'rule',
      title: '鱿鱼结算',
      actor: loser.name,
      detail:
        unpaid > 0
          ? `落单现付 ${totalPaid}，暂欠 ${unpaid}（补码优先还）`
          : totalPaid > 0
            ? `落单向 ${transfers.length} 位持币者赔付（${unit}/只）`
            : '落单，筹码已归零',
      delta: totalPaid > 0 ? `-${totalPaid}筹` : undefined,
      tone: 'bad',
    })
  }

  private classicStats(p: Player): Partial<HandResult> {
    const stats: Partial<HandResult> = {}
    if (p.heat === 'allin') stats.allIn = true
    // Summary is shared with every seat. Never classify mucked or privately viewed cards.
    if (this.showdown && live(p)) {
      stats.showdownRank = scoreCategory(scoreCards([...p.cards, ...this.board]))
      const rank = p.cards[0][0]
      if (rank === p.cards[1][0]) stats.showdownPair = rank === 'A' ? 'AA' : rank === 'K' ? 'KK' : 'other'
    }
    return stats
  }

  private finish() {
    this.actor = -1
    this.refund()
    this.peekPending = []
    this.showdown = this.players.filter(live).length > 1
    const human = this.players.find((p) => !p.bot)
    const humanMods = this.challengeHooks?.humanHandMods?.()
    const useSuperEval = this.rules.mode === 'skills' && !this.challengeHooks
    const useMods = Boolean(this.challengeHooks || (human && hasActiveHandMods(humanMods)))
    const effectiveMods: ChallengeHandMods | undefined = this.challengeHooks
      ? { superHands: true, ...humanMods }
      : humanMods
    const order = this.after(this.dealer).filter((p) => p.cards.length)

    // Relic hook: River Miracle redraws an unfavorable river once when the player is all-in and behind.
    if (
      this.showdown &&
      this.reachedRiver &&
      this.board.length >= 2 &&
      human &&
      live(human) &&
      human.heat === 'allin' &&
      this.deck.length >= 1 &&
      this.challengeHooks?.riverMiracleAvailable?.()
    ) {
      const prelim = useMods
        ? distributeWithMods(order, this.board, potLayers, human.seat, effectiveMods)
        : distribute(order, this.board)
      if (!prelim[0]?.winners.includes(human.seat)) {
        const lastIdx = this.board.length - 1
        const oldRiver = this.board[lastIdx]
        const freshRiver = this.deck.pop()!
        this.publicDead.push(oldRiver)
        this.board[lastIdx] = freshRiver
        this.solvedCache.clear()
        this.challengeHooks.onRiverMiracleUsed?.(oldRiver, freshRiver)
        this.announce(human, `绝境河杀 · 命运重洗河牌 ${cardText(oldRiver)} → ${cardText(freshRiver)}`)
      }
    }

    // Parallel River Runout (`双跑 · 平行河牌`) or Super Mode seat-level evaluation
    let settledPots: Pot[]
    if (useSuperEval) {
      if (this.showdown && this.superExclusiveCards.size > 0) {
        const reveals: string[] = []
        for (const [seatNo, card] of this.superExclusiveCards) {
          const owner = this.players.find((q) => q.seat === seatNo)
          if (owner && live(owner)) reveals.push(`${owner.name} 独享 ${cardText(card)}`)
        }
        if (reveals.length) {
          this.logEffect({
            phase: 'showdown',
            source: 'skill',
            title: '独享星轨 · 摊牌揭晓',
            cue: { kind: 'show' },
            detail: reveals.join('；'),
            tone: 'gold',
          })
        }
      }
      if (this.showdown && this.superDualRiver && this.board.length >= 1 && this.deck.length >= 1) {
        const altRiver = this.deck.pop()!
        const altBoard = [...this.board.slice(0, -1), altRiver]
        const pots1 = distributeBySeatMods(
          order,
          this.board,
          potLayers,
          (s) => this.superModsForSeat(s),
          this.superLowball,
        )
        const pots2 = distributeBySeatMods(
          order,
          altBoard,
          potLayers,
          (s) => this.superModsForSeat(s),
          this.superLowball,
        )
        const combined: Pot[] = []
        for (let i = 0; i < pots1.length; i++) {
          const p1 = pots1[i]
          const p2 = pots2[i]
          const half1 = Math.ceil(p1.amount / 2)
          const half2 = p1.amount - half1
          if (half1 > 0) combined.push({ amount: half1, winners: p1.winners, rank: `河1·${p1.rank}` })
          if (half2 > 0) {
            combined.push({
              amount: half2,
              winners: p2.winners,
              rank: `河2(${cardText(altRiver)})·${p2.rank}`,
            })
          }
        }
        settledPots = combined
        const nameOf = (s: number) => this.players.find((q) => q.seat === s)?.name ?? String(s)
        const w1 = pots1[0]?.winners.map(nameOf).join('/') ?? ''
        const w2 = pots2[0]?.winners.map(nameOf).join('/') ?? ''
        this.logEffect({
          phase: 'showdown',
          source: this.superDualRiverSource === 'event' ? 'mutator' : 'skill',
          title: this.superDualRiverSource === 'event' ? '双河决战 · 摊牌' : '双河戏法 · 摊牌',
          cue: { kind: 'split' },
          detail: `河1(${cardText(this.board.at(-1)!)}) ${w1} 胜（${pots1[0]?.rank}）｜河2(${cardText(altRiver)}) ${w2} 胜（${pots2[0]?.rank}）`,
          delta: cardText(altRiver),
          tone: 'gold',
        })
      } else {
        settledPots = distributeBySeatMods(
          order,
          this.board,
          potLayers,
          (s) => this.superModsForSeat(s),
          this.superLowball,
        )
      }
    } else {
      settledPots = useMods
        ? distributeWithMods(order, this.board, potLayers, human?.seat ?? -1, effectiveMods)
        : distribute(order, this.board)
    }
    const extraLines = this.challengeHooks?.extraRiverRunouts?.() ?? 0
    if (
      this.showdown &&
      this.board.length >= 2 &&
      (this.reachedRiver || this.board.length >= 4) &&
      human &&
      live(human) &&
      extraLines > 0 &&
      !settledPots[0]?.winners.includes(human.seat)
    ) {
      const lastIdx = this.board.length - 1
      const missedAlts: Card[] = []
      let wonLine = false
      for (let lineNo = 1; lineNo <= extraLines; lineNo++) {
        if (!this.deck.length) break
        const altRiver = this.deck.pop()!
        const altBoard = this.board.slice()
        altBoard[lastIdx] = altRiver
        const altPots = distributeWithMods(order, altBoard, potLayers, human.seat, effectiveMods)
        if (altPots[0]?.winners.includes(human.seat)) {
          this.publicDead.push(this.board[lastIdx])
          this.board[lastIdx] = altRiver
          this.solvedCache.clear()
          settledPots = altPots
          wonLine = true
          this.challengeHooks?.onParallelRiverWon?.(altRiver, lineNo)
          this.announce(human, `平行河牌 · 第 ${lineNo + 1} 线翻出 ${cardText(altRiver)} 逆转获胜！`)
          break
        } else {
          missedAlts.push(altRiver)
        }
      }
      if (!wonLine && missedAlts.length) {
        this.logEffect({
          phase: 'showdown',
          source: 'skill',
          title: '平行河牌',
          cue: { kind: 'split' },
          detail: `额外平行跑出 ${missedAlts.map(cardText).join(' / ')}，均未能反超对手`,
          delta: '未逆转',
          tone: 'info',
        })
      }
    }

    this.pots = settledPots
    this.phase = 'result'
    this.bet = 0
    this.hookedTarget = undefined
    for (const p of this.players) {
      p.bet = 0
      p.chips += p.heldGifts
      p.heldGifts = 0
    }
    for (const pot of this.pots) {
      pot.winners.forEach((seat, i) => {
        const p = this.players.find((q) => q.seat === seat)!
        const gain = Math.floor(pot.amount / pot.winners.length) + Number(i < pot.amount % pot.winners.length)
        p.won += gain
        p.chips += gain
        this.record(p.name + ' · 赢得 ' + gain + ' · ' + pot.rank)
      })
    }
    const standardHighlightSafe =
      this.showdown &&
      this.board.length === 5 &&
      !this.superLowball &&
      !this.superDualRiver &&
      !this.superAllShortMade &&
      this.superShortMadeSeats.size === 0 &&
      this.superExclusiveCards.size === 0 &&
      !this.challengeHooks?.humanHandMods?.()?.invertShowdown &&
      !this.board.some(isWildCard) &&
      this.players.filter(live).every((p) => p.cards.length === 2 && !p.cards.some(isWildCard)) &&
      (() => {
        const seen = new Set<Card>(this.board)
        for (const p of this.players.filter(live)) {
          for (const c of p.cards) {
            if (seen.has(c)) return false
            seen.add(c)
          }
        }
        return true
      })()
    if (standardHighlightSafe) {
      const contenders = this.players.filter(live).map((p) => ({ seat: p.seat, id: p.id, cards: p.cards }))
      const allInShowdown = this.players.some((p) => live(p) && p.heat === 'allin')
      this.runoutEquity = computeRunoutEquity(contenders, this.board, this.boardBeforeAction, this.publicDead)
      this.highlight = detectHighlight({
        contenders,
        fullBoard: this.board,
        mainPotWinners: this.pots[0]?.winners ?? [],
        potAmount: this.amount,
        big: this.currentBig,
        allInShowdown,
        deadCards: this.publicDead,
      })
      if (this.highlight) {
        this.record(`★ ${this.highlight.label} · ${this.highlight.detail}`)
        this.logEffect({
          phase: 'showdown',
          source: 'rule',
          title: this.highlight.label,
          detail: this.highlight.detail,
          tone: 'gold',
        })
      }
    }
    this.settleSideBets()
    this.settleSquidGame()
    const bigLossThreshold = Math.max(15 * this.currentBig, Math.floor(this.rules.stack * 0.35))
    const activeIds = new Set(this.active.map((p) => p.id))
    const mode = this.noRebuy || this.challengeHooks ? undefined : this.rules.mode ?? 'classic'
    const players: HandResult[] = this.active.map((p) => {
      const potNet = p.won - p.invested
      p.handsPlayed++
      p.sessionNet += potNet
      if (p.won > 0 && potNet > 0) {
        p.winStreak++
        p.tiltHands = 0
      } else {
        p.winStreak = 0
        if (
          potNet < 0 &&
          (this.highlight?.loserSeat === p.seat ||
            (p.heat === 'allin' && p.won === 0) ||
            potNet <= -bigLossThreshold)
        ) {
          p.tiltHands = 2
        }
      }
      const totalNet = potNet + p.squidNet + p.sideBetNet
      return {
        id: p.id,
        bot: p.bot,
        name: p.name,
        seat: p.seat,
        won: p.won,
        preflop: p.preflop,
        ...(mode === 'classic' ? this.classicStats(p) : {}),
        ...(p.squidNet ? { squidNet: p.squidNet } : {}),
        ...(p.sideBetNet ? { sideBetNet: p.sideBetNet } : {}),
        net: totalNet,
      }
    })
    // Include any non-dealt (waiting) player who participated in settled side bets so history net stays 0-sum.
    for (const p of this.players) {
      if (!activeIds.has(p.id) && p.sideBetNet) {
        players.push({
          id: p.id,
          bot: p.bot,
          name: p.name,
          seat: p.seat,
          won: 0,
          sideBetOnly: true,
          sideBetNet: p.sideBetNet,
          net: p.sideBetNet,
        })
      }
    }
    this.history.unshift({
      mode,
      hand: this.hand,
      board: this.board,
      amount: this.amount,
      pots: this.pots,
      players,
      log: this.log.slice(),
      ...(this.squidSettlement ? { squidSettlement: this.squidSettlement } : {}),
      ...(this.sideBetResult ? { sideBetResult: this.sideBetResult } : {}),
      ...(this.highlight ? { highlight: this.highlight } : {}),
    })
    this.history.length = Math.min(this.history.length, HISTORY_LIMIT)
    // Auto-award 7-2 bounty immediately when the sole winner is already revealed at showdown.
    const mainWinners = this.pots[0]?.winners
    const bustedBeforeBounty = this.noRebuy
      ? this.active.filter((p) => p.chips === 0)
      : []
    if (bustedBeforeBounty.length) {
      this.logEliminations(bustedBeforeBounty)
      const latest = this.history[0]
      if (latest && latest.hand === this.hand) latest.log = this.log.slice()
    }
    if (mainWinners?.length === 1) {
      const winner = this.players.find((q) => q.seat === mainWinners[0])
      if (winner) this.awardSevenTwo(winner)
    }
    this.pruneEliminatedSquids()

    if (this.challengeHooks?.onHandSettled && human && human.cards.length >= 1) {
      const humanHandCategory =
        !human.folded && this.board.length >= 1
          ? scoreCategory(
              useMods
                ? evaluateChallengeHand(human.cards, this.board, effectiveMods).score
                : scoreCards([...human.cards, ...this.board]),
            )
          : scoreCategory(evaluateChallengeHand(human.cards, [], effectiveMods).score)
      const humanWonMainPot = Boolean(mainWinners?.includes(human.seat))
      const newlyEliminatedBots = bustedBeforeBounty.filter((p) => p.bot)
      const mainPotWinners = (mainWinners ?? [])
        .map((seatNo) => this.players.find((q) => q.seat === seatNo))
        .filter((q): q is Player => Boolean(q))
      this.challengeHooks.onHandSettled(
        {
          hand: this.hand,
          human,
          showdown: this.showdown,
          humanWonMainPot,
          humanWonAny: human.won > 0,
          humanInvested: human.invested,
          humanWon: human.won,
          humanNet: human.won - human.invested + human.bountyNet + human.squidNet + human.sideBetNet,
          humanFolded: human.folded,
          humanFoldStreet: this.humanFoldStreet,
          humanAllIn: human.heat === 'allin',
          humanAllInLost: human.heat === 'allin' && human.won === 0,
          humanHandCategory,
          humanRaisedAndForcedFold: !this.showdown && humanWonMainPot && this.humanRaisedThisHand,
          humanCalledToShowdown: this.showdown && humanWonMainPot && this.humanOnlyCalledPostflop,
          humanCheckedThenActed: humanWonMainPot && this.humanCheckedPostflop,
          humanOverbetForcedFold: !this.showdown && humanWonMainPot && this.humanOverbetThisHand,
          humanUsedSkillThisHand: this.humanUsedSkillThisHand,
          humanCards: human.cards.slice(),
          board: this.board.slice(),
          potAmount: this.amount,
          big: this.currentBig,
          antePaidTotal: this.antePaidTotal,
          newlyEliminatedBots,
          mainPotWinners,
          activePlayersCount: this.active.length,
          lastFoldedOpp: this.lastFoldedOpp,
        },
        this,
      )
      // Re-sync history log & player net if challenge bonuses modified chips.
      const latest = this.history[0]
      if (latest && latest.hand === this.hand) latest.log = this.log.slice()
    }
  }
  private solvedHand(cards: Card[], isHuman = false, seat?: number): { rank: string; best: Card[] } {
    if (this.rules.mode === 'skills' && !this.challengeHooks && seat !== undefined) {
      const mods = this.superModsForSeat(seat)
      const excl = mods?.exclusiveBoard?.join('') ?? ''
      const key = `S|${seat}|${mods?.fourFlush ? 1 : 0}|${mods?.invertShowdown ? 1 : 0}|${excl}|${cards.join('')}|${this.board.join('')}`
      let cached = this.solvedCache.get(key)
      if (!cached) {
        const ev = evaluateChallengeHand(cards, this.board, mods)
        cached = { rank: ev.rank, best: ev.best }
        this.solvedCache.set(key, cached)
      }
      return cached
    }
    const mods = isHuman ? this.challengeHooks?.humanHandMods?.() : undefined
    const useChallengeEval = Boolean(
      this.challengeHooks ||
        (isHuman && hasActiveHandMods(mods)) ||
        cards.some(isWildCard) ||
        this.board.some(isWildCard),
    )
    const key = (useChallengeEval ? (isHuman ? 'CH|' : 'CB|') : '') + cards.join('') + '|' + this.board.join('')
    let cached = this.solvedCache.get(key)
    if (!cached) {
      if (useChallengeEval) {
        const eff: ChallengeHandMods = isHuman
          ? { superHands: true, ...mods }
          : { superHands: true }
        const ev = evaluateChallengeHand(cards, this.board, eff)
        cached = { rank: ev.rank, best: ev.best }
      } else {
        const hand = solve([...cards, ...this.board])
        cached = {
          rank: label(hand),
          best: hand.cards.slice(0, 5).map(({ value, suit }) => (value === '1' ? 'A' : value) + suit),
        }
      }
      this.solvedCache.set(key, cached)
    }
    return cached
  }

  private isHooked(p: Player): boolean {
    if (!this.hookedTarget || this.hookedTarget.seat !== p.seat || this.hookedTarget.phase !== this.phase) {
      return false
    }
    if (this.hookedTarget.betCap !== undefined && this.bet > this.hookedTarget.betCap) {
      return false
    }
    const callAmt = this.choices().call
    if (callAmt <= 0) return false
    if (this.hookedTarget.maxCall !== undefined && callAmt > this.hookedTarget.maxCall) return false
    return true
  }
  isHookedSeat(seat: number): boolean {
    if (!this.hookedTarget || this.hookedTarget.seat !== seat || this.hookedTarget.phase !== this.phase) {
      return false
    }
    if (this.hookedTarget.betCap !== undefined && this.bet > this.hookedTarget.betCap) {
      return false
    }
    if (this.hookedTarget.maxCall !== undefined && this.current?.seat === seat) {
      const callAmt = this.choices().call
      if (callAmt > this.hookedTarget.maxCall) return false
    }
    return true
  }
  getHookedSeat(): number | undefined {
    return this.hookedTarget && this.hookedTarget.phase === this.phase
      ? this.hookedTarget.seat
      : undefined
  }

  // --- Challenge Mode / Cheat Consumable Engine Helpers ---
  setCustomStack(p: Player, chips: number) {
    p.chips = Math.max(0, Math.floor(chips))
  }
  grantChips(p: Player, delta: number) {
    const amt = Math.round(delta)
    if (amt === 0) return
    p.chips = Math.max(0, p.chips + amt)
    p.sessionNet += amt
  }
  setPrivateNote(p: Player, note: string) {
    p.jokerPrivate = note
  }
  announceNote(text: string) {
    this.jokerNotice = text
    this.record(text)
  }
  peekFutureCard(slot: 0 | 1 | 2 | 3 | 4): Card | undefined {
    return this.futureBoardCard(slot)
  }
  markHumanUsedSkill() {
    this.humanUsedSkillThisHand = true
  }
  getExposedHoleCards(seat: number): Card[] {
    const target = this.players.find((q) => q.seat === seat)
    return target ? target.shown.slice() : []
  }
  forceDareCurrentBet(from: Player, notice?: string): boolean {
    if (this.phase === 'preflop' || this.bet <= 0) return false
    const hasRaiser = this.players.some((q) => q !== from && able(q) && q.chips + q.bet > from.bet)
    if (!hasRaiser) return false
    this.challenge = { from, type: 'dare', bet: from.bet }
    if (notice) this.announce(from, notice)
    return true
  }
  deckRemaining(): number {
    return this.challengeHooks?.humanDrawPile?.(this.deck).cards.length ?? this.deck.length
  }
  private holeDrawPile(p: Player) {
    if (!p.bot && this.challengeHooks?.humanDrawPile) return this.challengeHooks.humanDrawPile(this.deck)
    return { cards: this.deck, take: (i: number) => this.deck.splice(i, 1)[0] }
  }
  forceFreezeCurrentStreet(actor: Player, notice?: string, onlyOpponents = false): boolean {
    if (this.phase === 'preflop') return false
    if (this.streetFrozen && (!onlyOpponents || this.streetFrozenExceptSeat !== actor.seat)) return false
    this.streetFrozen = true
    this.streetFrozenExceptSeat = onlyOpponents ? actor.seat : undefined
    if (notice) this.announce(actor, notice)
    return true
  }
  private scoreCandidateCard(baseCards: readonly Card[], cand: Card, mods: ChallengeHandMods): number {
    if (isWildCard(cand)) return 1e9
    const evScore = evaluateChallengeHand([...baseCards, cand], this.board, mods).score
    // On unfinished boards (preflop/flop/turn), reward live flush/straight/pair draw synergy!
    if (this.reachedRiver || this.board.length >= 5) return evScore
    let bonus = 0
    const cr = RANKS.indexOf(cand[0])
    const cs = cand[1]
    const all = [...baseCards, ...this.board]
    let suitHits = 0
    let nearHits = 0
    for (const c of all) {
      if (isWildCard(c)) continue
      if (c[1] === cs) suitHits++
      const dr = Math.abs(RANKS.indexOf(c[0]) - cr)
      if (dr === 0) bonus += 18000
      else if (dr === 1 || (cr === 12 && c[0] === '2') || (cr === 0 && c[0] === 'A')) nearHits++
      else if (dr === 2) bonus += 900
    }
    if (suitHits >= 1) bonus += suitHits >= 2 ? 9000 : 3500
    if (nearHits >= 1) bonus += nearHits >= 2 ? 7000 : 2400
    if (mods.cardTags?.[cand]?.length) bonus += 2000
    return evScore + bonus
  }
  // Compare positions before committing a draw. Identical faces can belong to
  // different piles, and a rejected private card must never enter the board.
  private drawBestHole(p: Player, rest: Card[], count: number, filter?: (c: Card) => boolean) {
    const { cards, take } = this.holeDrawPile(p)
    ensure(cards.length > 0, '牌库余牌不足')
    const indices: number[] = []
    for (let i = cards.length - 1; i >= 0 && indices.length < count; i--) {
      if (!filter || filter(cards[i])) indices.push(i)
    }
    if (!indices.length) indices.push(cards.length - 1)
    const candidates = indices.map((i) => cards[i])
    const mods = !p.bot ? { superHands: true, ...this.challengeHooks?.humanHandMods?.() } : { superHands: true }
    let best = 0
    if (indices.length > 1) {
      const scores = candidates.map((c) => this.scoreCandidateCard(rest, c, mods))
      best = scores.indexOf(Math.max(...scores))
    }
    return { fresh: take(indices[best]), candidates }
  }
  cheatSwapHole(p: Player, holeIndex: number, label = '老千道具 · 换牌手套', pickBestOf2 = false, filterCard?: (c: Card) => boolean) {
    ensure(this.inActiveStreet() && live(p) && holeIndex >= 0 && holeIndex < p.cards.length, '当前无法换牌')
    const old = p.cards[holeIndex]
    const rest = p.cards.filter((_, i) => i !== holeIndex)
    const { fresh } = this.drawBestHole(p, rest, pickBestOf2 ? 2 : 1, filterCard)
    this.discardHole(p, old)
    p.cards[holeIndex] = fresh
    this.clearReadsFor(p.seat)
    this.solvedCache.clear()
    p.jokerPrivate = `${label} · ${cardText(old)} → ${cardText(fresh)}`
    this.announce(p, label)
    this.turn++
    return fresh
  }
  cheatDrawExtraHole(p: Player, label = '暗抽一手', pickFromCount = 2, filterCard?: (c: Card) => boolean) {
    ensure(this.inActiveStreet() && live(p) && p.cards.length < 5, '手牌已达上限（5 张）')
    const { fresh: bestCard, candidates: cands } = this.drawBestHole(p, p.cards, pickFromCount, filterCard)
    p.cards.push(bestCard)
    this.clearReadsFor(p.seat)
    this.solvedCache.clear()
    p.jokerPrivate = `${label} · ${cands.length}选1择优摸入 ${cardText(bestCard)}`
    this.announce(p, `${label} · 手牌扩容至 ${p.cards.length} 张`)
    this.turn++
    return { fresh: bestCard, candidates: cands }
  }
  cheatBorrowEnemyCard(p: Player, targetId: number, label = '借花献佛') {
    ensure(this.inActiveStreet() && live(p) && this.phase !== 'preflop', '翻牌后才可借牌')
    ensure(p.cards.length < 6, '手牌已达上限')
    const target = this.players.find((q) => q.id === targetId && q !== p && live(q) && q.cards.length >= 1)
    ensure(target, '请选择在局对手')
    const sorted = target.cards
      .slice()
      .sort((a, b) => (isWildCard(b) ? 99 : RANKS.indexOf(b[0])) - (isWildCard(a) ? 99 : RANKS.indexOf(a[0])))
    const copied = sorted[0]
    p.cards.push(copied)
    this.clearReadsFor(p.seat)
    this.solvedCache.clear()
    p.jokerPrivate = `${label} · 借来 ${target.name} 的 ${cardText(copied)}`
    this.announce(p, `${label} · 复制对手 1 张底牌`)
    this.turn++
    return { copied, target }
  }
  cheatSwapHoleWithBoard(p: Player, holeIndex: number, boardIndex: number, label = '天地互换') {
    ensure(this.inActiveStreet() && live(p) && this.phase !== 'preflop' && this.board.length >= 1, '翻牌后才可互换公牌')
    ensure(holeIndex >= 0 && holeIndex < p.cards.length, '底牌索引无效')
    ensure(boardIndex >= 0 && boardIndex < this.board.length, '公牌索引无效')
    const holeCard = p.cards[holeIndex]
    ensure(!this.challengeHooks || !isWildCard(holeCard), '鬼牌不能换入公共牌')
    const boardCard = this.board[boardIndex]
    p.cards[holeIndex] = boardCard
    this.board[boardIndex] = holeCard
    const shownIdx = p.shown.indexOf(holeCard)
    if (shownIdx >= 0) p.shown[shownIdx] = boardCard
    this.clearReadsFor(p.seat)
    this.clearBoardReads()
    this.solvedCache.clear()
    p.jokerPrivate = `${label} · 手牌 ${cardText(holeCard)} ↔ 公牌 ${cardText(boardCard)}`
    this.announce(p, `${label} · 偷换公牌 ${cardText(boardCard)}`)
    this.turn++
    return { holeCard, boardCard }
  }
  cheatSwapHoleWithEnemy(p: Player, targetId: number, holeIndex?: number, label = '顺手牵羊', lowballFlip = false) {
    ensure(this.inActiveStreet() && live(p) && p.cards.length >= 1, '当前无法互换')
    const target = this.players.find((q) => q.id === targetId && q !== p && live(q) && q.cards.length >= 1)
    ensure(target, '请选择在局对手')
    const myIdx =
      holeIndex !== undefined && holeIndex >= 0 && holeIndex < p.cards.length
        ? holeIndex
        : lowballFlip
          ? p.cards.reduce(
              (maxI, c, i) =>
                (isWildCard(c) ? -1 : RANKS.indexOf(c[0])) >
                (isWildCard(p.cards[maxI]) ? -1 : RANKS.indexOf(p.cards[maxI][0]))
                  ? i
                  : maxI,
              0,
            )
          : p.cards.reduce(
              (minI, c, i) =>
                (isWildCard(c) ? 99 : RANKS.indexOf(c[0])) <
                (isWildCard(p.cards[minI]) ? 99 : RANKS.indexOf(p.cards[minI][0]))
                  ? i
                  : minI,
              0,
            )
    const theirIdx = lowballFlip
      ? target.cards.reduce(
          (minI, c, i) =>
            (isWildCard(c) ? 99 : RANKS.indexOf(c[0])) <
            (isWildCard(target.cards[minI]) ? 99 : RANKS.indexOf(target.cards[minI][0]))
              ? i
              : minI,
          0,
        )
      : target.cards.reduce(
          (maxI, c, i) =>
            (isWildCard(c) ? 99 : RANKS.indexOf(c[0])) >
            (isWildCard(target.cards[maxI]) ? 99 : RANKS.indexOf(target.cards[maxI][0]))
              ? i
              : maxI,
          0,
        )
    const myOld = p.cards[myIdx]
    ensure(!this.challengeHooks || !isWildCard(myOld), '鬼牌不能换给对手')
    const theirOld = target.cards[theirIdx]
    p.cards[myIdx] = theirOld
    target.cards[theirIdx] = myOld
    const sMy = p.shown.indexOf(myOld)
    if (sMy >= 0) p.shown[sMy] = theirOld
    const sTh = target.shown.indexOf(theirOld)
    if (sTh >= 0) target.shown[sTh] = myOld
    this.clearReadsFor(p.seat)
    this.clearReadsFor(target.seat)
    this.solvedCache.clear()
    p.jokerPrivate = `${label} · 用 ${cardText(myOld)} 换走 ${target.name} 的 ${cardText(theirOld)}`
    this.announce(p, `${label} · 与 ${target.name} 互换 1 张底牌`)
    this.turn++
    return { gave: myOld, got: theirOld, target }
  }
  cheatBurnBoardCard(p: Player, boardIndex: number, label = '焚牌魔术师') {
    ensure(this.inActiveStreet() && this.phase !== 'preflop', '翻牌后才可烧牌')
    ensure(this.board.length >= 1, '桌面已无公牌可烧')
    ensure(boardIndex >= 0 && boardIndex < this.board.length, '公牌索引无效')
    const old = this.board[boardIndex]
    this.publicDead.push(old)
    this.board.splice(boardIndex, 1)
    this.boardPeeks.clear()
    this.clearBoardReads()
    this.solvedCache.clear()
    this.announce(p, `${label} · 彻底烧毁公牌 ${cardText(old)}`)
    this.turn++
    return { old }
  }
  cheatBurnEnemyHole(p: Player, targetId: number, highestFirst: boolean, label = '缴械射线') {
    ensure(this.inActiveStreet() && live(p) && this.phase !== 'preflop', '翻牌后才可缴械')
    const target = this.players.find((q) => q.id === targetId && q !== p && live(q) && q.cards.length >= 2)
    ensure(target, '请选择至少有 2 张底牌的在局对手')
    let pickIdx = 0
    if (highestFirst) {
      pickIdx = target.cards.reduce(
        (maxI, c, i) =>
          (isWildCard(c) ? 99 : RANKS.indexOf(c[0])) >
          (isWildCard(target.cards[maxI]) ? 99 : RANKS.indexOf(target.cards[maxI][0]))
            ? i
            : maxI,
        0,
      )
    }
    const burned = target.cards.splice(pickIdx, 1)[0]
    this.discardHole(target, burned)
    this.publicDead.push(burned)
    this.clearReadsFor(target.seat)
    this.solvedCache.clear()
    p.jokerPrivate = `${label} · 烧毁了 ${target.name} 的 ${cardText(burned)}`
    this.announce(p, `${label} · 烧毁 ${target.name} 1 张底牌（剩余 ${target.cards.length} 张）`)
    this.turn++
    return { burned, target }
  }
  cheatPaintAllHoleSuits(p: Player, paintBoardCount = 0, label = '染花画师', preferredHoleIndex?: number) {
    ensure(this.inActiveStreet() && live(p) && p.cards.length >= 2, '当前无法染花')
    const nonWild = p.cards.filter((c) => !isWildCard(c))
    ensure(nonWild.length >= 1, '手牌全是鬼牌，无需染花')
    let targetSuit: string
    if (
      preferredHoleIndex !== undefined &&
      preferredHoleIndex >= 0 &&
      preferredHoleIndex < p.cards.length &&
      !isWildCard(p.cards[preferredHoleIndex])
    ) {
      targetSuit = p.cards[preferredHoleIndex][1]
    } else if (this.phase !== 'preflop' && this.board.length >= 1) {
      // Smart default postflop: pick the suit among our non-wild hole cards that appears MOST on the board + hole!
      const holeSuits = [...new Set(nonWild.map((c) => c[1]))]
      holeSuits.sort((a, b) => {
        const score = (s: string) =>
          this.board.filter((c) => !isWildCard(c) && c[1] === s).length * 3 +
          nonWild.filter((c) => c[1] === s).length
        return score(b) - score(a)
      })
      targetSuit = holeSuits[0]
    } else {
      // Preflop: pick suit occurring most in hand (tie -> highest card's suit)
      const holeSuits = [...new Set(nonWild.map((c) => c[1]))]
      holeSuits.sort((a, b) => {
        const diff = nonWild.filter((c) => c[1] === b).length - nonWild.filter((c) => c[1] === a).length
        if (diff !== 0) return diff
        const hiA = Math.max(...nonWild.filter((c) => c[1] === a).map((c) => RANKS.indexOf(c[0])))
        const hiB = Math.max(...nonWild.filter((c) => c[1] === b).map((c) => RANKS.indexOf(c[0])))
        return hiB - hiA
      })
      targetSuit = holeSuits[0]
    }
    let changed = 0
    const nextCards = p.cards.map((c) => {
      if (isWildCard(c) || c[1] === targetSuit) return c
      changed++
      const fresh = c[0] + targetSuit
      const si = p.shown.indexOf(c)
      if (si >= 0) p.shown[si] = fresh
      return fresh
    })
    const boardPainted: Card[] = []
    if (paintBoardCount > 0 && this.phase !== 'preflop' && this.board.length >= 1) {
      for (let bi = this.board.length - 1; bi >= 0 && boardPainted.length < paintBoardCount; bi--) {
        const bc = this.board[bi]
        if (!isWildCard(bc) && bc[1] !== targetSuit) {
          const freshB = bc[0] + targetSuit
          this.board[bi] = freshB
          boardPainted.push(freshB)
          changed++
        }
      }
    }
    ensure(changed > 0, '底牌与可染公牌均已同花色')
    p.cards = nextCards
    this.clearReadsFor(p.seat)
    this.solvedCache.clear()
    p.jokerPrivate = `${label} · 染为 ${SUITS.includes(targetSuit) ? cardText('A' + targetSuit).slice(-1) : targetSuit}${boardPainted.length ? `（公牌亦染为 ${boardPainted.map(cardText).join(' ')}）` : ''}`
    this.announce(p, `${label} · 底牌同花色`)
    this.turn++
    return { targetSuit, changed, boardPainted }
  }
  cheatMirrorExactCard(p: Player, syncTwo = false, label = '镜像变对') {
    ensure(this.inActiveStreet() && live(p) && p.cards.length >= 2, '当前无法镜像克隆')
    const nonWildIdxs = p.cards.map((c, i) => (isWildCard(c) ? -1 : i)).filter((i) => i >= 0)
    ensure(nonWildIdxs.length >= 1, '手牌全是鬼牌，无需克隆')
    // Graceful synergy with Wild Jokers: if holding 1 real card + Wild(s), upgrade that real card to Ace (or push a copy to deck top if already Ace)!
    if (nonWildIdxs.length === 1) {
      const idx = nonWildIdxs[0]
      const old = p.cards[idx]
      const upgraded = 'A' + old[1]
      if (old !== upgraded) {
        p.cards[idx] = upgraded
        const si = p.shown.indexOf(old)
        if (si >= 0) p.shown[si] = upgraded
        this.clearReadsFor(p.seat)
        this.solvedCache.clear()
        p.jokerPrivate = `${label} · 鬼牌共鸣，将 ${cardText(old)} 升格为 ${cardText(upgraded)}`
        this.announce(p, `${label} · 鬼牌共鸣升格 ${cardText(upgraded)}`)
        this.turn++
        return { targetCard: upgraded, count: 1 }
      }
      this.cheatPushDeckTop(old)
      p.jokerPrivate = `${label} · 鬼牌共鸣，将 1 张 ${cardText(old)} 塞到下张公牌顶`
      this.announce(p, `${label} · 鬼牌共鸣塞牌 ${cardText(old)}`)
      this.turn++
      return { targetCard: old, count: 1 }
    }
    nonWildIdxs.sort((a, b) => RANKS.indexOf(p.cards[b][0]) - RANKS.indexOf(p.cards[a][0]))
    const targetCard = p.cards[nonWildIdxs[0]]
    const candidates = nonWildIdxs.slice(1).filter((i) => p.cards[i] !== targetCard).reverse()
    ensure(candidates.length > 0, '手牌已是完全相同的高牌')
    const toReplace = syncTwo ? candidates.slice(0, 2) : candidates.slice(0, 1)
    for (const idx of toReplace) {
      const old = p.cards[idx]
      p.cards[idx] = targetCard
      const si = p.shown.indexOf(old)
      if (si >= 0) p.shown[si] = targetCard
    }
    this.clearReadsFor(p.seat)
    this.solvedCache.clear()
    p.jokerPrivate = `${label} · 克隆出 ${toReplace.length + 1} 张 ${cardText(targetCard)}`
    this.announce(p, `${label} · 镜像复制 ${cardText(targetCard)}`)
    this.turn++
    return { targetCard, count: toReplace.length }
  }
  cheatDialHoleRank(p: Player, holeIndex: number, allCards = false, label = '点数拨盘') {
    ensure(this.inActiveStreet() && live(p) && p.cards.length >= 1, '当前无法拨盘')
    const idxs = allCards ? p.cards.map((_, i) => i) : [holeIndex]
    let changed = 0
    for (const idx of idxs) {
      const c = p.cards[idx]
      if (!c || isWildCard(c)) continue
      const r = RANKS.indexOf(c[0])
      if (r < 0 || r >= 12) continue
      const fresh = RANKS[r + 1] + c[1]
      p.cards[idx] = fresh
      const si = p.shown.indexOf(c)
      if (si >= 0) p.shown[si] = fresh
      changed++
    }
    ensure(changed > 0, '目标底牌已是最高点数 A')
    this.clearReadsFor(p.seat)
    this.solvedCache.clear()
    p.jokerPrivate = `${label} · ${changed} 张底牌点数 +1`
    this.announce(p, `${label} · 底牌升阶 +1`)
    this.turn++
    return changed
  }
  cheatTurnHoleWild(p: Player, holeIndex?: number, label = '万能贴纸') {
    ensure(this.inActiveStreet() && live(p) && p.cards.length >= 1, '当前无法使用万能贴纸')
    const idx =
      holeIndex !== undefined && holeIndex >= 0 && holeIndex < p.cards.length && !isWildCard(p.cards[holeIndex])
        ? holeIndex
        : p.cards.reduce(
            (minI, c, i) =>
              !isWildCard(c) &&
              (isWildCard(p.cards[minI]) || RANKS.indexOf(c[0]) < RANKS.indexOf(p.cards[minI][0]))
                ? i
                : minI,
            0,
          )
    ensure(!isWildCard(p.cards[idx]), '手牌已全是万能鬼牌')
    const old = p.cards[idx]
    p.cards[idx] = WILD_CARD
    const si = p.shown.indexOf(old)
    if (si >= 0) p.shown[si] = WILD_CARD
    this.clearReadsFor(p.seat)
    this.solvedCache.clear()
    p.jokerPrivate = `${label} · ${cardText(old)} → 鬼★（万能牌）`
    this.announce(p, `${label} · 变出一张万能鬼牌！`)
    this.turn++
    return old
  }
  cheatMulliganHand(p: Player, label = '大洗牌券', filterCard?: (c: Card) => boolean) {
    ensure(this.inActiveStreet() && live(p) && p.cards.length >= 1, '当前无法重抽整手')
    const count = p.cards.length
    const { cards, take } = this.holeDrawPile(p)
    ensure(cards.length >= count, '牌库余牌不足')
    const oldCards = p.cards.slice()
    for (const c of oldCards) this.discardHole(p, c)
    const freshCards: Card[] = []
    for (let i = 0; i < count; i++) {
      const idx = filterCard ? cards.findLastIndex(filterCard) : -1
      freshCards.push(take(idx >= 0 ? idx : cards.length - 1))
    }
    p.cards = freshCards
    this.clearReadsFor(p.seat)
    this.solvedCache.clear()
    p.jokerPrivate = `${label} · 新底牌 ${freshCards.map(cardText).join(' ')}`
    this.announce(p, `${label} · 全手底牌重洗`)
    this.turn++
    return freshCards
  }
  cheatScryTop3Peek(p: Player): Card[] {
    ensure(
      this.inActiveStreet() && (this.phase === 'flop' || this.phase === 'turn') && this.deck.length >= 2,
      '翻牌或转牌阶段才可控顶占卜',
    )
    ensure(live(p), '当前无法占卜')
    return this.deck.slice(1, Math.min(4, this.deck.length))
  }
  cheatScryTop3Resolve(p: Player, pickIndex: number, label = '月夜占卜') {
    ensure(
      this.inActiveStreet() && (this.phase === 'flop' || this.phase === 'turn') && this.deck.length >= 2,
      '当前无法完成控顶',
    )
    const choices = this.deck.slice(1, Math.min(4, this.deck.length))
    const safeIdx = Math.max(0, Math.min(choices.length - 1, pickIndex))
    const chosen = choices[safeIdx]
    const burned = choices.filter((_, i) => i !== safeIdx)
    this.deck.splice(1, choices.length, chosen)
    this.publicDead.push(...burned)
    this.pruneBoardPeeks(undefined, this.board.length)
    const streetName = this.phase === 'flop' ? '转牌' : '河牌'
    p.jokerPrivate = `${label} · 锁定下张${streetName}为 ${cardText(chosen)}（烧掉 ${burned.map(cardText).join(' ') || '无'}）`
    this.announce(p, `${label} · 掌控牌库顶，锁定下张${streetName}`)
    this.turn++
    return { chosen, burned }
  }
  cheatPeekDeckTop(count: number): Card[] {
    const out: Card[] = []
    if (this.phase === 'preflop') {
      for (const idx of [1, 2, 3, 5]) {
        if (out.length < count && this.deck[idx]) out.push(this.deck[idx])
      }
    } else if (this.phase === 'flop' && this.deck[1]) {
      out.push(this.deck[1])
    } else if (this.phase === 'turn' && this.deck[1]) {
      out.push(this.deck[1])
    }
    return out
  }
  cheatPushDeckTop(card: Card) {
    if (this.deck.length >= 1) this.deck.splice(1, 0, card)
    else this.deck.push(card)
  }
  cheatDrawExclusiveCard(): Card | undefined {
    if (!this.deck.length) return undefined
    return this.deck.pop()
  }
  cheatHookEnemy(p: Player, targetId: number, label = '套牢钩', maxCall?: number) {
    ensure(this.inActiveStreet() && live(p), '当前无法套牢对手')
    const target = this.players.find((q) => q.id === targetId && q !== p && able(q))
    ensure(target, '请选择有筹码的在局对手')
    this.hookedTarget = { seat: target.seat, phase: this.phase, maxCall }
    this.announce(p, `${label} · 锁定 ${target.name}，本轮禁弃牌！`)
    this.turn++
    return target
  }
  cheatEarlyShowdown(p: Player, label = '时光快进') {
    ensure(this.inActiveStreet() && live(p) && this.phase !== 'preflop', '翻牌后才可提前摊牌')
    ensure(this.choices().call === 0, '需先跟注当前下注才可提前摊牌')
    this.announce(p, `${label} · 跳过后续发牌，立刻摊牌结算！`)
    this.actor = -1
    this.challenge = undefined
    this.streetFrozen = false
    this.streetFrozenExceptSeat = undefined
    this.hookedTarget = undefined
    this.finish()
    this.turn++
  }
  cheatRerollFlopCardByBot(bot: Player, label: string): { oldCard: Card; newCard: Card } | undefined {
    if (!this.inActiveStreet() || this.phase === 'preflop' || this.board.length < 1 || !this.deck.length) return undefined
    const idx = Math.min(2, this.board.length - 1)
    const oldCard = this.board[idx]
    const newCard = this.deck.pop()!
    this.publicDead.push(oldCard)
    this.board[idx] = newCard
    this.clearBoardReads()
    this.solvedCache.clear()
    this.announce(bot, `${label} · ${cardText(oldCard)} → ${cardText(newCard)}`)
    return { oldCard, newCard }
  }
  cheatForceEnemyRedraw(p: Player, targetId: number, label = '逼换底牌', maxRankIdx?: number, allHigh = false) {
    ensure(this.inActiveStreet() && live(p) && this.deck.length >= 1, '当前无法逼换')
    const target = this.players.find((q) => q.id === targetId && q !== p && live(q) && q.cards.length >= 1)
    ensure(target, '请选择在局对手')
    const pullLow = (): Card => {
      if (maxRankIdx !== undefined) {
        const lIdx = this.deck.findLastIndex((c) => !isWildCard(c) && RANKS.indexOf(c[0]) <= maxRankIdx)
        if (lIdx >= 0) return this.deck.splice(lIdx, 1)[0]
      }
      return this.deck.pop()!
    }
    const idxsToSwap = allHigh
      ? target.cards
          .map((c, i) => (!isWildCard(c) && RANKS.indexOf(c[0]) > (maxRankIdx ?? 6) ? i : -1))
          .filter((i) => i >= 0)
      : [
          target.cards.reduce(
            (maxI, c, i) =>
              (isWildCard(c) ? 99 : RANKS.indexOf(c[0])) >
              (isWildCard(target.cards[maxI]) ? 99 : RANKS.indexOf(target.cards[maxI][0]))
                ? i
                : maxI,
            0,
          ),
        ]
    const finalIdxs = idxsToSwap.length ? idxsToSwap : [0]
    let lastOld = target.cards[0]
    let lastFresh = target.cards[0]
    for (const idx of finalIdxs) {
      if (!this.deck.length) break
      const old = target.cards[idx]
      const fresh = pullLow()
      this.discardHole(target, old)
      target.cards[idx] = fresh
      lastOld = old
      lastFresh = fresh
    }
    this.clearReadsFor(target.seat)
    this.solvedCache.clear()
    this.announce(p, `${label} · 强迫 ${target.name} 重抽了 ${finalIdxs.length} 张底牌`)
    this.turn++
    return { old: lastOld, fresh: lastFresh, target, count: finalIdxs.length }
  }
  cheatSwapHoleByBot(bot: Player, target: Player, label: string): { oldCard: Card; newCard: Card } | undefined {
    if (!this.inActiveStreet() || !live(target) || target.cards.length < 1) return undefined
    const { cards, take } = this.holeDrawPile(target)
    if (!cards.length) return undefined
    const idx = target.cards.length - 1
    const oldCard = target.cards[idx]
    const newCard = take(cards.length - 1)
    this.discardHole(target, oldCard)
    target.cards[idx] = newCard
    this.clearReadsFor(target.seat)
    this.solvedCache.clear()
    this.announce(bot, `${label} · 抽换了 ${target.name} 的 ${cardText(oldCard)}`)
    return { oldCard, newCard }
  }
  cheatRadarCheck(human: Player, mods?: ChallengeHandMods): { ahead: boolean; strongerEnemies: number; strongestBot?: Player; humanRank: string } {
    const effHuman: ChallengeHandMods = { superHands: true, ...mods }
    const effBot: ChallengeHandMods = { superHands: true }
    const myEv = evaluateChallengeHand(human.cards, this.board, effHuman)
    const invert = Boolean(effHuman.invertShowdown)
    let strongerEnemies = 0
    let strongestBot: Player | undefined
    let bestBotScore = invert ? Number.POSITIVE_INFINITY : -1
    for (const q of this.players) {
      if (q === human || !live(q)) continue
      const ev = evaluateChallengeHand(q.cards, this.board, effBot)
      const beatsMe = invert ? ev.score < myEv.score : ev.score > myEv.score
      if (beatsMe) strongerEnemies++
      if (invert ? ev.score < bestBotScore : ev.score > bestBotScore) {
        bestBotScore = ev.score
        strongestBot = q
      }
    }
    return { ahead: strongerEnemies === 0, strongerEnemies, strongestBot, humanRank: myEv.rank }
  }
  cheatPaintHoleSuit(p: Player, label = '染花油墨') {
    this.cheatPaintAllHoleSuits(p, 0, label)
    return p.cards[1] ?? p.cards[0] ?? ('As' as Card)
  }
  cheatMirrorHoleRank(p: Player, label = '镜面克隆') {
    const res = this.cheatMirrorExactCard(p, false, label)
    return res.targetCard
  }
  cheatOpenOwnCard(p: Player, label = '明牌施压') {
    ensure(this.inActiveStreet() && live(p) && p.cards.length >= 2, '当前无法主动亮牌')
    const hidden = p.cards.find((c) => !p.shown.includes(c))
    ensure(hidden, '你的底牌已全部公开')
    const labelStr = this.reveal(p, hidden)
    this.announce(p, `${label} · 主动公开 ${labelStr}`)
    this.turn++
    return hidden
  }
  countShownHoleCards(): number {
    let total = 0
    for (const q of this.players) {
      if (!q.folded && q.cards.length > 0) total += q.shown.length
    }
    return total
  }
  cheatRerollBoardByBot(bot: Player, label: string): { oldCard: Card; newCard: Card } | undefined {
    if (!this.inActiveStreet() || this.phase === 'preflop' || this.board.length < 1 || !this.hasDeck()) return undefined
    const idx = this.board.length - 1
    const oldCard = this.board[idx]
    const newCard = this.deck.pop()!
    this.publicDead.push(oldCard)
    this.board[idx] = newCard
    this.clearBoardReads(this.phase === 'turn' ? 'turn' : this.phase === 'river' ? 'river' : undefined)
    this.solvedCache.clear()
    this.announce(bot, `${label} · ${cardText(oldCard)} → ${cardText(newCard)}`)
    return { oldCard, newCard }
  }
  cheatPeekEnemy(p: Player, targetId: number, label = '透视镜') {
    ensure(this.inActiveStreet() && live(p), '当前无法透视对手')
    const target = this.players.find((q) => q.id === targetId && q !== p && live(q) && q.cards.length >= 1)
    ensure(target, '请选择在局对手')
    p.jokerPrivate = `${label} · ${target.name} 底牌是 ${target.cards.map(cardText).join(' ')}`
    this.turn++
    return target.cards.slice()
  }
  cheatPeekEnemyOne(p: Player, targetId: number, label = '透视老千') {
    ensure(this.inActiveStreet() && live(p), '当前无法偷看底牌')
    const target = this.players.find((q) => q.id === targetId && q !== p && live(q) && q.cards.length >= 1)
    ensure(target, '请选择在局对手')
    const hidden = target.cards.filter((c) => !target.shown.includes(c))
    const card = hidden[0] ?? target.cards[0]
    p.jokerPrivate = `${label} · ${target.name} 持有 ${cardText(card)}`
    this.turn++
    return card
  }
  cheatMoonScryPeek(p: Player): Card {
    ensure(
      this.inActiveStreet() && (this.phase === 'flop' || this.phase === 'turn') && this.deck.length >= 2,
      '翻牌或转牌阶段才可占卜下一张公共牌',
    )
    ensure(live(p), '当前无法占卜')
    return this.deck[1]
  }
  cheatMoonScryResolve(p: Player, choice: 'keep' | 'burn', label = '月夜占卜') {
    ensure(
      this.inActiveStreet() && (this.phase === 'flop' || this.phase === 'turn') && this.deck.length >= 2,
      '当前无法完成占卜',
    )
    const nextCard = this.deck[1]
    const streetName = this.phase === 'flop' ? '转牌' : '河牌'
    if (choice === 'keep') {
      p.jokerPrivate = `${label} · ${streetName}是 ${cardText(nextCard)}（已保留）`
      this.announce(p, `${label} · 保留了下一张公共牌`)
    } else {
      ensure(this.deck.length >= 3, '牌库余牌不足以换牌')
      this.publicDead.push(nextCard)
      this.deck[1] = this.deck.pop()!
      this.pruneBoardPeeks(undefined, this.board.length)
      p.jokerPrivate = `${label} · 已烧掉 ${cardText(nextCard)}`
      this.announce(p, `${label} · 烧掉 ${cardText(nextCard)} 重发`)
    }
    this.turn++
  }
  cheatForceShow(p: Player, targetId: number, label = '强制亮牌', showAll = false) {
    ensure(this.inActiveStreet() && live(p), '当前无法强制亮牌')
    const target = this.players.find((q) => q.id === targetId && q !== p && live(q) && q.shown.length < q.cards.length)
    ensure(target, '请选择还有暗牌的对手')
    if (showAll) {
      const hidden = target.cards.filter((c) => !target.shown.includes(c))
      const labels = hidden.map((c) => this.reveal(target, c))
      this.announce(p, `${label} · ${target.name} 被迫亮出全部底牌 ${labels.join(' ')}`)
      this.turn++
      return hidden[0] ?? target.cards[0]
    }
    const card = this.randomHidden(target)
    const labelStr = this.reveal(target, card)
    this.announce(p, `${label} · ${target.name} 被迫亮出 ${labelStr}`)
    this.turn++
    return card
  }
  getBluffingSeats(): number[] {
    if (!this.inActiveStreet() || this.phase === 'preflop') return []
    const street = this.actionStreet()
    const bluffers: number[] = []
    for (const p of this.players) {
      if (!p.bot || !live(p) || p.cards.length !== 2) continue
      const madePostflopRaise = this.rangeActions.some(
        (a) => a.seat === p.seat && a.raise && a.street === street && a.weight >= 0.3,
      )
      if (!madePostflopRaise) continue
      const cat = scoreCategory(scoreCards([...p.cards, ...this.board]))
      if (cat === 0) bluffers.push(p.seat)
    }
    return bluffers
  }
  view(me: number): Omit<Snapshot, 'code' | 'host' | 'now' | 'deadline'> {
    let ownBestCards: Card[] | undefined
    const viewer = this.players.find((p) => p.seat === me)
    let leaderId: number | undefined
    const sideEscrow = new Map<number, number>()
    if (!this.idle) {
      for (const b of this.sideBets) sideEscrow.set(b.bettorId, (sideEscrow.get(b.bettorId) ?? 0) + b.amount)
    }
    if (this.hand > 0 && this.players.length >= 2) {
      let maxChips = 0
      let minChips = Infinity
      let leaders: Player[] = []
      for (const p of this.players) {
        // Compare real hand-entering stacks during active play so mid-hand bets/all-ins never create a fake leader.
        const bal = p.chips + p.heldGifts + (this.idle ? 0 : p.invested + (sideEscrow.get(p.id) ?? 0))
        if (bal < minChips) minChips = bal
        if (bal > maxChips) {
          maxChips = bal
          leaders = [p]
        } else if (bal === maxChips) {
          leaders.push(p)
        }
      }
      if (maxChips > 0 && maxChips > minChips && leaders.length === 1) {
        leaderId = leaders[0].id
      }
    }
    const activeStreet = this.inActiveStreet()
    const viewerHasSideBet = Boolean(viewer && this.hasSideBet(viewer))
    const squidActive = this.squidActive
    let squidDangerSeats: number[] | undefined
    if (squidActive) {
      const pool = this.idle
        ? this.players.filter((p) => !p.left && p.online && !p.away && (p.chips > 0 || (!this.noRebuy && p.bot) || p.squids > 0))
        : this.squidPool()
      const zeros = pool.filter((p) => p.squids === 0)
      if (zeros.length === 2 && pool.some((p) => p.squids > 0)) {
        squidDangerSeats = zeros.map((p) => p.seat)
      }
    }
    const players = this.players.map((p): PlayerView => {
      const own = p.seat === me
      const publicVisible = own || (this.showdown && live(p))
      const peeked = !publicVisible && this.hasPeekAccess(viewer, p)
      const visible = publicVisible || peeked
      const handRevealed = Boolean((this.showdown && live(p)) || p.voluntaryShown || peeked)
      const cards = (visible ? p.cards : p.shown).slice()
      const solved = visible && cards.length && !p.folded
        ? this.board.length >= 1 || this.reachedFlop
          ? this.solvedHand(cards, !p.bot, p.seat)
          : !p.bot && hasActiveHandMods(this.challengeHooks?.humanHandMods?.())
            ? (() => {
                const ev = evaluateChallengeHand(cards, [], this.challengeHooks?.humanHandMods?.())
                return ev.best.length ? { rank: ev.rank, best: ev.best } : undefined
              })()
            : this.rules.mode === 'skills' && !this.challengeHooks && (cards.length > 2 || cards.some(isWildCard))
              ? (() => {
                  const ev = evaluateChallengeHand(cards, [], this.superModsForSeat(p.seat))
                  return ev.score >= 1 << 20 ? { rank: ev.rank, best: ev.best } : undefined
                })()
              : cards.length === 2 && cards[0][0] === cards[1][0]
                ? { rank: HAND_NAMES[1], best: cards.slice() }
                : undefined
        : undefined
      if (own) ownBestCards = solved?.best
      const emote = this.activeEmote(p)
      const chat = this.activeChat(p)
      const aura: PlayerAura | undefined =
        p.winStreak >= 3 ? 'blazing' : p.winStreak === 2 ? 'hot' : p.tiltHands > 0 ? 'tilt' : undefined
      let peekState: PeekState | undefined
      if (
        viewer &&
        !own &&
        activeStreet &&
        !live(viewer) &&
        live(p) &&
        p.online &&
        !p.left &&
        !this.handPublic(p)
      ) {
        if (this.peekAllowed.get(p.id)?.has(viewer.id)) {
          peekState = this.peekAlways.get(p.id)?.has(viewer.id) ? 'always' : 'approved'
        } else if (viewerHasSideBet) {
          peekState = 'lockedByBet'
        } else if (this.peekAlways.get(p.id)?.has(viewer.id)) {
          peekState = 'canInstant'
        } else if (this.peekPending.some((r) => r.fromId === viewer.id && r.toId === p.id)) {
          peekState = 'pending'
        } else if (this.peekRejected.get(p.id)?.has(viewer.id)) {
          peekState = 'rejected'
        } else {
          peekState = 'canRequest'
        }
      }
      const peekAlwaysGranted = Boolean(viewer && !own && this.peekAlways.get(viewer.id)?.has(p.id)) || undefined
      const debt = this.totalDebtOf(p)
      const debts = own && debt > 0 ? this.debtItemsOf(p) : undefined
      const eliminated = this.noRebuy && p.chips + p.heldGifts === 0 && (p.cards.length === 0 || this.phase === 'result')
      return {
        id: p.id,
        handsPlayed: p.handsPlayed,
        sessionNet: p.sessionNet,
        name: p.name,
        joker: p.joker,
        seat: p.seat,
        chips: p.chips + p.heldGifts,
        bot: p.bot,
        online: p.online,
        away: p.away,
        ...(p.left ? { left: true } : {}),
        ...(eliminated ? { eliminated: true } : {}),
        status: !p.cards.length ? 'waiting' : p.folded ? 'folded' : !p.chips ? 'allin' : 'playing',
        bet: p.bet,
        invested: p.invested,
        heat: p.heat,
        ...(aura ? { aura } : {}),
        ...(p.winStreak >= 2 ? { winStreak: p.winStreak } : {}),
        ...(leaderId === p.id ? { leader: true } : {}),
        last: p.last,
        lastMove: p.lastMove,
        ...(emote ? { emote } : {}),
        ...(chat ? { chat } : {}),
        cards,
        ...(p.cards.length && p.cards.length !== 2 ? { holeCount: p.cards.length } : {}),
        ...(handRevealed ? { handRevealed: true } : {}),
        ...(peeked ? { peeked: true } : {}),
        ...(peekState ? { peekState } : {}),
        ...(peekAlwaysGranted ? { peekAlwaysGranted } : {}),
        jokerWait: this.rules.mode === 'skills' && p.joker !== DEFAULT_JOKER ? p.jokerWait : undefined,
        won: p.won,
        ...(p.bountyNet ? { bountyNet: p.bountyNet } : {}),
        ...(p.squidNet ? { squidNet: p.squidNet } : {}),
        ...(p.sideBetNet ? { sideBetNet: p.sideBetNet } : {}),
        ...(p.squids ? { squids: p.squids } : {}),
        ...(debt > 0 ? { squidDebt: debt } : {}),
        ...(debts?.length ? { squidDebts: debts } : {}),
        net: this.phase === 'result' ? p.won - p.invested + p.bountyNet + p.squidNet + p.sideBetNet : 0,
        rank: solved?.rank,
        bestCards: this.phase === 'result' && this.showdown && p.won ? solved?.best : undefined,
      }
    })
    const pending = viewer && this.pendingSkill?.seat === viewer.seat ? this.pendingSkill : undefined
    const skillPending = pending
      ? {
          id: pending.id,
          card: pending.cards[0],
          cards: pending.cards.slice(),
          prompt: `从牌库顶 3 张牌中钦定 1 张作为下一张${this.phase === 'flop' ? '转牌' : '河牌'}（其余暗弃）`,
          options: pending.cards.map((c, idx) => ({
            value: String(idx),
            label: `钦定 ${cardText(c)}`,
          })),
        }
      : undefined
    let superState: SuperHandState | undefined
    if (this.rules.mode === 'skills' && !this.challengeHooks && this.hand > 0) {
      const evSpec = this.superTableEvent
        ? SUPER_TABLE_EVENTS.find((ev) => ev.id === this.superTableEvent)
        : undefined
      const exclCard = viewer ? this.superExclusiveCards.get(viewer.seat) : undefined
      const stashed = viewer?.stashedCard
      const shortMadeSeats = [...this.superShortMadeSeats]
      const exclusiveSeats = [...this.superExclusiveCards.keys()]
      const viewerShortMade = Boolean(viewer && (this.superAllShortMade || this.superShortMadeSeats.has(viewer.seat)))
      const viewerInsured = Boolean(viewer && this.superInsuredSeats.has(viewer.seat))
      const hookedSeat = this.getHookedSeat()
      const viewerHooked = Boolean(viewer && viewer === this.current && this.isHooked(viewer))
      if (
        evSpec ||
        this.superLowball ||
        this.superDualRiver ||
        viewerShortMade ||
        shortMadeSeats.length ||
        exclCard ||
        exclusiveSeats.length ||
        stashed ||
        viewerInsured ||
        hookedSeat !== undefined
      ) {
        superState = {
          ...(evSpec ? { tableEvent: { id: evSpec.id, name: evSpec.name, text: evSpec.text } } : {}),
          ...(this.superLowball ? { lowball: true } : {}),
          ...(this.superDualRiver ? { dualRiver: true } : {}),
          ...(viewerShortMade ? { shortMade: true } : {}),
          ...(shortMadeSeats.length ? { shortMadeSeats } : {}),
          ...(exclCard ? { exclusiveCard: exclCard } : {}),
          ...(exclusiveSeats.length ? { exclusiveSeats } : {}),
          ...(stashed ? { stashedCard: stashed } : {}),
          ...(viewerInsured ? { insured: true } : {}),
          ...(viewerHooked ? { hooked: true } : {}),
          ...(hookedSeat !== undefined ? { hookedSeat } : {}),
        }
      }
    }
    const incomingPeeks = viewer ? this.peekPending.filter((r) => r.toId === viewer.id) : []
    const itemThrows = this.activeThrows
    const liveCount = this.players.filter(live).length
    let canSideBet: boolean | undefined
    let sideBetBlockedReason: 'peeked' | 'lowChips' | undefined
    if (viewer && activeStreet && !live(viewer) && viewer.online && !viewer.left && liveCount >= 2) {
      if (viewer.sawHiddenCards || viewer.jokerPrivate) {
        sideBetBlockedReason = 'peeked'
      } else if (viewer.chips < this.currentBig) {
        sideBetBlockedReason = 'lowChips'
      } else {
        canSideBet = true
      }
    }
    const nowMs = Date.now()
    const viewerPeeks = this.rules.allowBoardPeek && viewer ? this.boardPeeks.get(viewer.id) : undefined
    const boardPeeks: BoardCardPeek[] = []
    if (viewerPeeks) {
      for (const [slot, entry] of viewerPeeks) {
        if (slot < this.board.length || nowMs - entry.startedAt >= BOARD_PEEK_MS) {
          viewerPeeks.delete(slot)
          continue
        }
        boardPeeks.push({ slot: slot as 0 | 1 | 2 | 3 | 4, card: entry.card, startedAt: entry.startedAt })
      }
      if (!viewerPeeks.size && viewer) this.boardPeeks.delete(viewer.id)
      boardPeeks.sort((a, b) => a.slot - b.slot)
    }
    const canPeekBoard =
      this.rules.allowBoardPeek &&
      this.board.length < 5 &&
      !this.reachedRiver &&
      this.futureBoardCard(this.board.length) !== undefined &&
      Boolean(viewer?.online && !viewer.left) &&
      (this.phase === 'result' || (activeStreet && !live(viewer!) && !viewerHasSideBet))
        ? true
        : undefined
    return {
      me,
      players,
      ...(this.departedPlayers.size ? {
        departedPlayers: Array.from(this.departedPlayers.values(), (p) => ({
          id: p.id,
          name: p.name,
          joker: p.joker,
          bot: p.bot,
          chips: p.chips,
          handsPlayed: p.handsPlayed,
          sessionNet: p.sessionNet,
        })),
      } : {}),
      ...(this.eliminatedPlayers.length ? { eliminatedPlayers: this.eliminatedPlayers.slice() } : {}),
      ...(this.settleAfterHand ? { settleAfterHand: true } : {}),
      ...(itemThrows ? { itemThrows } : {}),
      phase: this.phase,
      board: [...this.board],
      ownBestCards,
      bet: this.bet,
      amount: this.amount,
      hand: this.hand,
      dealer: this.dealer,
      small: this.small,
      big: this.big,
      actor: this.actor,
      turn: this.turn,
      rules: this.liveBig ? { ...this.rules, big: this.liveBig as Rules['big'] } : this.rules,
      choices: this.actor === me && this.current ? this.choices() : undefined,
      log: this.log.slice(),
      effectLog: this.effectLogForSeat(me),
      history: this.history.slice(),
      chat: this.chat.slice(),
      canShowHand: viewer && viewer.cards.length >= 2 && !this.draft ? !this.handPublic(viewer) : undefined,
      canClaimSevenTwo: viewer && this.canClaimSevenTwo(viewer) && !this.handPublic(viewer) ? true : undefined,
      ...(canPeekBoard ? { canPeekBoard: true } : {}),
      ...(boardPeeks.length ? { boardPeeks } : {}),
      revealStyle: this.revealStyle,
      ...(this.bounty ? { bounty: this.bounty } : {}),
      ...(squidActive ? { squidActive: true } : {}),
      ...(squidDangerSeats ? { squidDangerSeats } : {}),
      ...(this.squidSettlement ? { squidSettlement: this.squidSettlement } : {}),
      ...(this.squidRepayment ? { squidRepayment: this.squidRepayment } : {}),
      ...(this.sideBets.length ? { sideBets: this.sideBets.map((b) => ({ ...b })) } : {}),
      ...(canSideBet ? { canSideBet: true } : {}),
      ...(sideBetBlockedReason ? { sideBetBlockedReason } : {}),
      ...(this.sideBetResult ? { sideBetResult: this.sideBetResult } : {}),
      ...(this.runoutEquity ? { runoutEquity: this.runoutEquity } : {}),
      ...(this.highlight ? { highlight: this.highlight } : {}),
      ...(incomingPeeks.length ? { peekRequests: incomingPeeks.slice() } : {}),
      pots: this.pots,
      draft: this.draft && {
        options: (viewer && this.draft.offers.get(viewer)) ?? [],
        remaining: this.draft.offers.size,
      },
      skill: viewer && this.availableSkill(viewer),
      skillPending,
      ...(superState ? { superState } : {}),
      showOnCall: Boolean(viewer && viewer === this.current && this.isLuluCall(viewer)),
      mustBet: Boolean(viewer && viewer === this.current && this.challenge?.type === 'taunt' && this.challenge.to === viewer && this.bet === 0),
      noCall: Boolean(viewer && viewer === this.current && this.isNoCall(viewer)),
      streetFrozen: this.streetFrozen || undefined,
      jokerNotice: this.jokerNotice,
      jokerPrivate: viewer?.jokerPrivate,
    }
  }
}
