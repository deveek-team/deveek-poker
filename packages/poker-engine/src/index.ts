import {
  betweenHands,
  boardRevealMs,
  TABLE_TIMING_MS,
  CHAT_COOLDOWN_MS,
  CHAT_HISTORY_LIMIT,
  CHAT_MAX_LENGTH,
  CHAT_MS,
  DEFAULT_JOKER,
  EMOTE_COOLDOWN_MS,
  EMOTE_MS,
  HAND_NAMES,
  HISTORY_LIMIT,
  JOKER_RECOVERY,
  JOKER_SKILLS,
  MAX_ACTIVE_THROWS,
  SKILL_JOKERS,
  STREETS,
  THROW_COOLDOWN_MS,
  THROW_MS,
  isSevenTwo,
  rankLabel,
  type BountyAward,
  type ChatMessage,
  type Emote,
  type HandHighlight,
  type ItemThrow,
  type PeekDecision,
  type PeekRequest,
  type PeekState,
  type PlayerAura,
  type PlayerChat,
  type PlayerEmote,
  type RunoutEquity,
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
import { distribute, label, shuffled, solve } from './cards'
import { bettingChoices, owesAction, uncalled } from './betting'
import { computeRunoutEquity, detectHighlight } from './equity'
import type { BotPosition, RangeAction, Responses } from './bot-ranges'
import type { GtoPosition } from './gto'
import {
  cardKnownRead,
  cardText,
  forecastRankRead,
  forecastRead,
  handCompareReads,
  handTierRead,
  highRankRead,
  jokerOffer,
  rankPresenceRead,
  skillFor,
  type Read,
} from './jokers'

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
  heat: undefined as PlayerView['heat'],
  folded: false,
  last: '',
  lastMove: undefined as PokerAction | undefined,
  actedAt: -1,
  won: 0,
  bountyNet: 0,
  shown: [] as Card[],
  jokerPrivate: undefined as string | undefined,
})
export function player(seat: number, profile: Profile, chips: number, bot = false, id = seat) {
  return {
    ...newHand(), ...profile, id, seat, chips, bot, online: true, left: false, away: false, jokerWait: 0,
    handsPlayed: 0, sessionNet: 0, winStreak: 0, tiltHands: 0,
    emote: undefined as PlayerEmote | undefined, chat: undefined as PlayerChat | undefined,
  }
}
export type Player = ReturnType<typeof player>
const live = (p: Player) => p.cards.length > 0 && !p.folded
const able = (p: Player) => live(p) && p.chips > 0
const eligible = (p: Player) => p.online && !p.left && !p.away && (p.chips > 0 || p.bot)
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
  private draft?: {
    previous: 'waiting' | 'result'
    participants: Player[]
    offers: Map<Player, SkillJoker[]>
    picks: Map<Player, SkillJoker>
    deck: Card[]
  }
  private swapped = false
  private streetFrozen = false
  private pendingSkill?: { seat: number; id: 'moon' | 'sakura' | 'heart'; card: Card }
  private challenge?: { from: Player; to?: Player; type: 'call' | 'dare' | 'taunt'; bet?: number }
  private jokerNotice?: string
  private itemThrows: ItemThrow[] = []
  private nextThrowId = 1
  private lastThrowAt = new Map<number, number>()
  private rabbitBoard: Card[] = []
  private rabbitBy?: string
  bounty?: BountyAward
  private runoutEquity?: RunoutEquity
  highlight?: HandHighlight
  private nextPeekId = 1
  private peekAlways = new Map<number, Set<number>>()
  private peekAllowed = new Map<number, Set<number>>()
  private peekRejected = new Map<number, Set<number>>()
  private peekPending: PeekRequest[] = []
  private solvedCache = new Map<string, { rank: string; best: Card[] }>()
  constructor(public rules: Rules) {}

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
    if (this.phase !== 'result' || !this.rules.nextHandSeconds) return 0
    const ready = this.players.filter(eligible)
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
  private useSkill(p: Player, result = '') {
    p.jokerWait = JOKER_RECOVERY
    this.announce(p, JOKER_SKILLS[p.joker as SkillJoker].name + (result ? ' · ' + result : ''))
  }
  private reveal(p: Player, card: Card) {
    if (!p.shown.includes(card)) p.shown.push(card)
    return cardText(card)
  }
  private randomHidden(p: Player) {
    const hidden = p.cards.filter((c) => !p.shown.includes(c))
    const pool = hidden.length ? hidden : p.cards
    return pool[Math.floor(Math.random() * pool.length)]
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
    return p.shown.length === 2 || (this.showdown && live(p))
  }
  private inActiveStreet() {
    return this.phase === 'preflop' || this.phase === 'flop' || this.phase === 'turn' || this.phase === 'river'
  }
  private hasPeekAccess(viewer: Player | undefined, owner: Player) {
    if (!viewer || viewer === owner || viewer.bot || live(viewer) || owner.cards.length !== 2) return false
    if (this.peekAllowed.get(owner.id)?.has(viewer.id)) return true
    if (live(owner) && this.peekAlways.get(owner.id)?.has(viewer.id)) return true
    return false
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
    const perPlayer = this.rules.sevenTwoBounty * this.rules.big
    const payers: { id: number; seat: number; amount: number }[] = []
    let total = 0
    for (const q of this.active) {
      if (q === w) continue
      const paid = Math.min(q.chips, perPlayer)
      if (paid <= 0) continue
      q.chips -= paid
      q.bountyNet -= paid
      q.sessionNet -= paid
      total += paid
      payers.push({ id: q.id, seat: q.seat, amount: paid })
    }
    if (total <= 0) return false
    w.chips += total
    w.bountyNet += total
    w.sessionNet += total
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
    const latest = this.history[0]
    if (latest && latest.hand === this.hand) {
      latest.bounty = this.bounty
      latest.log = this.log.slice()
      for (const entry of latest.players) {
        const playerObj = this.active.find((q) => q.id === entry.id)
        if (!playerObj) continue
        entry.bountyNet = playerObj.bountyNet || undefined
        entry.net = playerObj.won - playerObj.invested + playerObj.bountyNet
      }
    }
    return true
  }
  showHand(p: Player) {
    ensure(this.phase !== 'draft' && p.cards.length === 2, '当前没有可展示的手牌')
    if (this.handPublic(p)) return false
    p.shown = p.cards.slice()
    this.record(p.name + ' · 亮牌 ' + p.shown.map(cardText).join(' '))
    return this.awardSevenTwo(p)
  }
  rabbitHunt(p: Player) {
    ensure(this.phase === 'result', '请等到本手结束')
    ensure(p.online && !p.left && this.players.includes(p), '当前无法偷看余牌')
    ensure(this.board.length < 5, '本手公共牌已全部发出')
    ensure(!this.rabbitBoard.length, '本手余牌已公开')
    const rem = this.deck.slice()
    const extra: Card[] = []
    let len = this.board.length
    if (len === 0) {
      rem.shift()
      extra.push(...rem.splice(0, 3))
      len = 3
    }
    if (len === 3) {
      rem.shift()
      extra.push(...rem.splice(0, 1))
      len = 4
    }
    if (len === 4) {
      rem.shift()
      extra.push(...rem.splice(0, 1))
    }
    this.rabbitBoard = extra
    this.rabbitBy = p.name
    this.record(p.name + ' · 偷看余牌 ' + extra.map(cardText).join(' '))
  }
  requestPeek(from: Player, toId: number) {
    ensure(this.inActiveStreet(), '仅可在对局进行中申请看牌')
    ensure(from.online && !from.left && this.players.includes(from), '当前无法申请看牌')
    ensure(!live(from), '仍在局中，无法查看他人手牌')
    const target = this.players.find((p) => p.id === toId)
    ensure(target && target !== from && target.online && !target.left && live(target), '只能申请查看仍在场上的玩家')
    if (this.handPublic(target) || this.hasPeekAccess(from, target)) return undefined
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
    return { request: req, target }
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
      let allowed = this.peekAllowed.get(owner.id)
      if (!allowed) {
        allowed = new Set()
        this.peekAllowed.set(owner.id, allowed)
      }
      allowed.add(req.fromId)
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
    p.emote = undefined
    p.chat = undefined
    this.peekPending = this.peekPending.filter((r) => r.fromId !== p.id && r.toId !== p.id)
    this.sitOut(p, true)
    if (!p.cards.length) this.remove(p)
  }
  rebuy(p: Player) {
    ensure(this.idle || this.phase === 'draft', '请等到本手结束')
    p.chips += this.rules.stack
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
    if (index !== -1) this.players.splice(index, 1)
  }
  lobby() {
    ensure(this.idle, '本手还未结束')
    for (const p of [...this.players]) {
      if (p.left) this.remove(p)
      else Object.assign(p, newHand())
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
    this.bet = 0
    this.small = this.big = -1
    this.jokerNotice = undefined
    this.challenge = undefined
    this.pendingSkill = undefined
    this.streetFrozen = false
    this.swapped = false
    this.rabbitBoard = []
    this.rabbitBy = undefined
    this.bounty = undefined
    this.runoutEquity = undefined
    this.highlight = undefined
    this.peekAllowed.clear()
    this.peekRejected.clear()
    this.peekPending = []
    this.solvedCache.clear()
  }

  start(deck = shuffled()) {
    ensure(betweenHands(this.phase), '本手还未结束')
    const participants = this.players.filter(eligible)
    ensure(participants.length >= 2, '需要至少两位有筹码的玩家')
    const unassigned = participants.filter((p) => p.joker === DEFAULT_JOKER)
    if (this.rules.mode === 'skills' && unassigned.length) {
      this.draft = { previous: this.phase, participants, offers: new Map(), picks: new Map(), deck }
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
    this.deal(participants, deck)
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
    const participants = draft.participants.filter(eligible)
    if (participants.length < 2) return
    for (const [p, id] of draft.picks) p.joker = id
    this.deal(participants, draft.deck)
  }
  private deal(participants: Player[], deck: Card[]) {
    const oldBig = this.big
    this.lobby()
    this.deck = deck.slice()
    this.hand++
    this.phase = 'preflop'
    const floor = botRebuyFloor(this.rules)
    for (const p of participants) {
      if (p.bot && p.chips < floor) p.chips = this.rules.stack
      if (p.jokerWait > 0) p.jokerWait--
      if (p.tiltHands > 0) p.tiltHands--
    }
    const next = (seat: number) => this.after(seat).find((p) => participants.includes(p))!
    const headsUp = participants.length === 2
    // When reducing to heads-up, never make the previous big blind pay twice.
    this.dealer = headsUp && oldBig >= 0 ? next(next(oldBig).seat).seat : next(this.dealer).seat
    this.small = headsUp ? this.dealer : next(this.dealer).seat
    this.big = next(this.small).seat
    const order = this.after(this.dealer).filter((p) => participants.includes(p))
    for (let round = 0; round < 2; round++) for (const p of order) p.cards.push(this.deck.shift()!)
    this.record('第 ' + this.hand + ' 手 · 翻牌前')
    const blind = (seat: number, amount: number, name: string) => {
      const p = participants.find((p) => p.seat === seat)!
      this.pay(p, Math.min(p.chips, amount))
      p.last = name + ' ' + p.bet
      this.record(p.name + ' · ' + p.last)
    }
    blind(this.small, this.rules.big / 2, '小盲')
    blind(this.big, this.rules.big, '大盲')
    this.lastRaise = this.bet = this.rules.big
    this.advance(this.big)
  }
  private pay(p: Player, amount: number) {
    p.chips -= amount
    p.invested += amount
    p.bet += amount
    if (p.chips === 0) p.heat = 'allin'
    else if (!p.heat && p.invested * 4 > this.rules.stack) p.heat = 'burning'
  }
  choices(): Choices {
    const p = this.current!
    const base = bettingChoices(p, this.bet, this.lastRaise, this.players.some((o) => o !== p && able(o)))
    return this.streetFrozen ? { ...base, canRaise: false } : base
  }
  private frequentOpener(p: Player) {
    const stats = this.openings.get(p)
    return !!stats && (stats.raises + 1) / (stats.chances + 5) > 0.55
  }
  private raiseWeight(p: Player, to: number, canOpen: boolean) {
    const size = (to - this.bet) / (this.amount + to - p.bet)
    if (this.board.length || to !== p.chips + p.bet || to <= 12 * this.rules.big)
      return (0.5 + size) * (canOpen && this.frequentOpener(p) ? 0.5 : 1)

    // A deep shove initially represents a strong range. Repeated shoves
    // across hands make even weak holdings plausible in the deal sampler.
    const previous = this.shoves.get(p) ?? 0
    this.shoves.set(p, previous + 1)
    const frequency = previous / (p.handsPlayed + 3)
    return Math.min(6, to / (6 * this.rules.big)) * Math.max(0, 1 - 1.5 * frequency)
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
      board: this.board.slice(),
      deadCards: this.publicDead.slice(),
      cards: this.current!.cards.slice(),
      big: this.rules.big,
      bet: this.bet,
      lastRaise: this.lastRaise,
      actions: this.rangeActions.slice(),
      reads: this.reads.filter((read) => read.viewer === undefined || read.viewer === this.actor),
      skillWait: this.rules.mode === 'skills' ? this.current!.jokerWait : undefined,
      frozen: this.streetFrozen || undefined,
      forbidCall: this.current ? this.isNoCall(this.current) || undefined : undefined,
      mustBetSeat: this.challenge?.type === 'taunt' ? this.challenge.to?.seat : undefined,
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
      deadCards: this.publicDead.slice(),
      big: this.rules.big,
      bet: this.bet,
      lastRaise: this.lastRaise,
      actions: this.rangeActions.slice(),
    }
  }
  private opponent(p: Player) {
    return this.after(p.seat).find((q) => q !== p && live(q))
  }
  private lastBettor(p: Player) {
    const action = this.rangeActions.findLast((a) => a.raise && a.street === this.board.length)
    if (!action) return undefined
    return this.players.find((q) => q.seat === action.seat && q !== p && live(q))
  }
  private hasDeck() {
    const reserved = this.phase === 'preflop' ? 10 : this.phase === 'flop' ? 9 : 4
    return this.deck.length >= reserved
  }
  private isLuluCall(p: Player) {
    return (
      this.challenge?.type === 'call' &&
      this.challenge.bet === this.bet &&
      this.challenge.from !== p &&
      p.shown.length < 2
    )
  }
  private isNoCall(p: Player) {
    if (this.challenge?.type !== 'dare' || this.challenge.bet !== this.bet || this.challenge.from === p)
      return false
    const { call, canRaise } = this.choices()
    return call > 0 && call < p.chips && canRaise
  }
  private availableSkill(p: Player): Snapshot['skill'] {
    if (
      this.rules.mode !== 'skills' ||
      p.joker === DEFAULT_JOKER ||
      p.jokerWait ||
      this.current !== p ||
      this.pendingSkill
    )
      return
    const { call, minTo, canRaise } = this.choices()
    const ablePlayers = this.players.filter(able)
    const ableOthers = ablePlayers.filter((q) => q !== p)
    return skillFor(p.joker, {
      phase: this.phase,
      cards: p.cards,
      shown: p.shown,
      board: this.board,
      other: this.opponent(p),
      bettor: this.lastBettor(p),
      chips: p.chips,
      maxOtherChips: ableOthers.reduce((m, q) => Math.max(m, q.chips), 0),
      minAbleChips: ablePlayers.length >= 2 ? Math.min(...ablePlayers.map((q) => q.chips)) : 0,
      big: this.rules.big,
      bet: this.bet,
      call,
      minTo,
      canRaise,
      unacted: ablePlayers.every((q) => q.actedAt < 0),
      hasUnactedOpponent: ableOthers.some((q) => q.actedAt < 0),
      swapped: this.swapped,
      hasDeck: this.hasDeck(),
    })
  }
  private resolvePending(p: Player, choice?: string) {
    const pending = this.pendingSkill!
    ensure(pending.seat === p.seat, '当前无法发动技能')
    if (pending.id === 'moon') {
      ensure(choice === 'keep' || choice === 'burn', '请选择保留或烧掉')
      this.pendingSkill = undefined
      const targetStreet = this.phase === 'flop' ? 'turn' : 'river'
      if (choice === 'keep') {
        this.reads.push(forecastRead(p.seat, this.board.length, targetStreet, pending.card))
        p.jokerPrivate = '占月 · ' + (targetStreet === 'turn' ? '转牌' : '河牌') + '是 ' + cardText(pending.card) + '（已保留）'
        this.announce(p, '占月 · 保留了下一张公共牌')
      } else {
        this.reads = this.reads.filter((r) => r.forecastTarget !== targetStreet)
        this.publicDead.push(pending.card)
        this.deck[1] = this.deck.pop()!
        p.jokerPrivate = '占月 · 已公开烧掉 ' + cardText(pending.card)
        this.announce(p, '占月 · 公开烧掉 ' + cardText(pending.card) + '，换为新牌')
      }
      this.turn++
      return
    }
    if (pending.id === 'heart') {
      ensure(choice === '0' || choice === '1' || choice === 'skip', '请选择替换底牌或放弃')
      this.pendingSkill = undefined
      if (choice !== 'skip') {
        const idx = Number(choice)
        this.discardHole(p, p.cards[idx])
        p.cards[idx] = pending.card
        this.clearReadsFor(p.seat)
      }
      p.jokerPrivate = '换心 · 保留 ' + p.cards.map(cardText).join(' ')
      this.announce(p, '换心 · 完成三选二')
      this.turn++
      return
    }
    ensure(choice === '0' || choice === '1' || choice === 'skip', '请选择替换底牌或放弃')
    this.pendingSkill = undefined
    if (choice === 'skip') {
      this.publicDead.push(pending.card)
      this.announce(p, '拾樱 · 放弃 ' + cardText(pending.card))
    } else {
      const idx = Number(choice)
      this.discardHole(p, p.cards[idx])
      p.cards[idx] = pending.card
      this.reveal(p, pending.card)
      this.clearReadsFor(p.seat)
      this.announce(p, '拾樱 · 收入 ' + cardText(pending.card))
    }
    this.turn++
  }
  activateSkill(p: Player, choice?: string) {
    if (this.pendingSkill) {
      this.resolvePending(p, choice)
      return
    }
    const skill = this.availableSkill(p)
    const id = p.joker
    ensure(
      skill &&
        id !== DEFAULT_JOKER &&
        id !== 'lulu' &&
        id !== 'glacier' &&
        id !== 'lion' &&
        id !== 'duo',
      '现在无法发动技能',
    )
    if (skill.hole) ensure(choice === '0' || choice === '1', '请选择一张底牌')
    else ensure(skill.options ? skill.options.some((o) => o.value === choice) : choice === undefined, '请选择有效的技能选项')

    switch (id) {
      case 'negative': {
        const next = this.after(p.seat).find((q) => q !== p && able(q))!
        this.useSkill(p, '跳过自己，改到本轮最后行动')
        this.swapped = true
        this.actor = next.seat
        this.turn++
        if (next.autoCheckFold) this.autoCheckOrFold()
        return
      }
      case 'honey': {
        const contributors = this.players.filter(able)
        const ante = Math.min(4 * this.rules.big, Math.min(...contributors.map((q) => q.chips)) - 1)
        for (const q of contributors) {
          q.chips -= ante
          q.invested += ante
          if (!q.heat && q.invested * 4 > this.rules.stack) q.heat = 'burning'
        }
        this.useSkill(p, '在局者各向底池加投 ' + ante)
        return
      }
      case 'heart': {
        p.jokerWait = JOKER_RECOVERY
        const card = this.deck.pop()!
        this.pendingSkill = { seat: p.seat, id: 'heart', card }
        this.announce(p, '换心 · 多摸了一张底牌')
        this.turn++
        return
      }
      case 'scarlet': {
        const idx = Number(choice)
        this.discardHole(p, p.cards[idx])
        p.cards[idx] = this.deck.pop()!
        this.clearReadsFor(p.seat)
        this.useSkill(p, '暗换了一张底牌')
        return
      }
      case 'arcade': {
        const keep = Number(choice)
        const drop = 1 - keep
        const kept = this.reveal(p, p.cards[keep])
        this.discardHole(p, p.cards[drop])
        p.cards[drop] = this.deck.pop()!
        this.clearReadsFor(p.seat)
        this.useSkill(p, '亮留 ' + kept + '，重抽另一张')
        return
      }
      case 'mask': {
        const target = (this.lastBettor(p) ?? this.opponent(p))!
        const idx = Math.floor(Math.random() * 2)
        const lost = target.cards[idx]
        const gained = this.deck.pop()!
        this.discardHole(target, lost)
        target.cards[idx] = gained
        this.clearReadsFor(target.seat)
        this.rangeActions = this.rangeActions.filter((a) => a.seat !== target.seat)
        target.jokerPrivate = '变脸 · 失去 ' + cardText(lost) + '，换得 ' + cardText(gained)
        this.useSkill(p, '令 ' + target.name + ' 随机重抽了一张底牌')
        return
      }
      case 'sundae': {
        const other = this.opponent(p)!
        const i = Math.floor(Math.random() * 2)
        const j = Math.floor(Math.random() * 2)
        const give = p.cards[i]
        const take = other.cards[j]
        const giveShown = p.shown.includes(give)
        const takeShown = other.shown.includes(take)
        p.cards[i] = take
        other.cards[j] = give
        p.shown = p.shown.filter((c) => c !== give)
        other.shown = other.shown.filter((c) => c !== take)
        if (giveShown) other.shown.push(give)
        if (takeShown) p.shown.push(take)
        this.clearReadsFor(p.seat)
        this.clearReadsFor(other.seat)
        this.rangeActions = this.rangeActions.filter((a) => a.seat !== p.seat && a.seat !== other.seat)
        this.reads.push(cardKnownRead(p.seat, other.seat, give), cardKnownRead(other.seat, p.seat, take))
        p.jokerPrivate = '换球 · 你送出 ' + cardText(give) + '，换来 ' + cardText(take)
        other.jokerPrivate = '被换球 · 你送出 ' + cardText(take) + '，换来 ' + cardText(give)
        this.useSkill(p, '与 ' + other.name + ' 随机互换了一张底牌')
        return
      }
      case 'moon': {
        p.jokerWait = JOKER_RECOVERY
        this.pendingSkill = { seat: p.seat, id: 'moon', card: this.deck[1] }
        this.announce(p, '占月 · 正在查看下一张公共牌')
        this.turn++
        return
      }
      case 'sakura': {
        p.jokerWait = JOKER_RECOVERY
        const card = this.deck.pop()!
        this.pendingSkill = { seat: p.seat, id: 'sakura', card }
        this.announce(p, '拾樱 · 翻出 ' + cardText(card))
        this.turn++
        return
      }
      case 'clock': {
        const prev = this.board[this.board.length - 1]
        const fresh = this.deck.pop()!
        this.publicDead.push(prev)
        this.board[this.board.length - 1] = fresh
        this.clearBoardReads(this.phase === 'turn' ? 'turn' : this.phase === 'river' ? 'river' : undefined)
        this.useSkill(p, cardText(prev) + ' 重发为 ' + cardText(fresh))
        return
      }
      case 'pond': {
        const oldFlop = this.board.slice()
        this.publicDead.push(...oldFlop)
        this.board = [this.deck.pop()!, this.deck.pop()!, this.deck.pop()!]
        this.clearBoardReads()
        this.useSkill(p, '重发翻牌 ' + this.board.map(cardText).join(' '))
        return
      }
      case 'gold': {
        const turnCard = this.deck[1]
        this.reads.push(
          forecastRankRead(3, 'turn', turnCard[0]),
          forecastRead(p.seat, 3, 'turn', turnCard),
        )
        p.jokerPrivate = '追光 · 转牌是 ' + cardText(turnCard)
        this.useSkill(p, '转牌点数是 ' + rankLabel(turnCard))
        return
      }
      case 'orbit': {
        const riverCard = this.deck[3]
        this.reads.push(forecastRead(p.seat, 3, 'river', riverCard))
        p.jokerPrivate = '星轨 · 河牌将是 ' + cardText(riverCard)
        this.useSkill(p)
        return
      }
      case 'blaze': {
        const picked = p.cards[Number(choice)]
        const shownCard = this.reveal(p, !p.shown.includes(picked) ? picked : this.randomHidden(p))
        const nextCard = this.deck[1]
        const targetStreet = this.phase === 'flop' ? 'turn' : 'river'
        this.reads.push(forecastRead(p.seat, this.board.length, targetStreet, nextCard))
        p.jokerPrivate = '引火 · ' + (targetStreet === 'turn' ? '转牌' : '河牌') + '是 ' + cardText(nextCard)
        this.useSkill(p, '亮出 ' + shownCard)
        return
      }
      case 'captain': {
        const other = this.opponent(p)!
        const mine = this.reveal(p, p.cards[Number(choice)])
        const theirs = this.reveal(other, this.randomHidden(other))
        this.useSkill(p, '亮出 ' + mine + '，' + other.name + ' 亮出 ' + theirs)
        return
      }
      case 'prism': {
        const other = this.opponent(p)!
        const { cmp, reads } = handCompareReads(p, other, this.board)
        this.reads.push(...reads)
        p.jokerPrivate =
          '折光 · ' +
          (cmp === 0
            ? '你与 ' + other.name + ' 当前牌力相同'
            : cmp < 0
              ? '你的当前牌力大于 ' + other.name
              : '你的当前牌力小于 ' + other.name)
        this.useSkill(p, '比对了与 ' + other.name + ' 的当前牌力')
        return
      }
      case 'spade': {
        const target = this.lastBettor(p)!
        const { tier, read } = handTierRead(target.seat, target.cards, this.board)
        this.reads.push(read)
        this.useSkill(p, target.name + ' 当前是 ' + tier)
        return
      }
      case 'diamond': {
        const target = (this.lastBettor(p) ?? this.opponent(p))!
        const { has, read } = rankPresenceRead(target.seat, target.cards, choice!)
        this.reads.push(read)
        this.useSkill(p, target.name + (has ? '有' : '没有') + '点数 ' + rankLabel(choice!) + ' 的底牌')
        return
      }
      case 'mime': {
        const other = this.opponent(p)!
        const { highRank, read } = highRankRead(p.seat, other.seat, other.cards)
        this.reads.push(read)
        p.jokerPrivate = '窥点 · ' + other.name + ' 较大底牌是 ' + highRank
        this.useSkill(p, '窥探了 ' + other.name + ' 的较大点数')
        return
      }
      case 'mint': {
        const target = this.lastBettor(p)!
        const seen = this.randomHidden(target)
        this.reads.push(cardKnownRead(p.seat, target.seat, seen))
        p.jokerPrivate = '冷读 · ' + target.name + ' 持有 ' + cardText(seen)
        this.useSkill(p, '偷看了 ' + target.name + ' 的一张底牌')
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
    const facingBet = call > 0 && (this.board.length > 0 || this.bet > this.rules.big)
    const canOpen = !this.board.length && this.bet === this.rules.big && canRaise
    const usedSkill = this.availableSkill(p)
    switch (move.type) {
      case 'fold':
        p.folded = true
        p.last = '弃牌'
        this.peekPending = this.peekPending.filter((r) => r.toId !== p.id)
        break
      case 'check':
        ensure(call === 0, '请先跟注')
        ensure(!taunted, '受狮吼震慑，本轮须下注或弃牌')
        ensure(!move.joker || usedSkill?.check, '现在无法发动过牌技能')
        p.last = '过牌'
        break
      case 'call':
        ensure(call > 0, '当前可以过牌')
        ensure(!noCall, '受加戏压制，本轮不能平跟，须加注或弃牌')
        ensure(move.show === undefined || luluCall, '这次跟注无需亮牌')
        ensure(!luluCall || p.bot || move.show !== undefined, '请选一张底牌亮出并跟注')
        this.rangeActions.push({ seat, street: this.board.length, weight: call / (this.amount + call) })
        this.pay(p, call)
        p.last = p.chips ? '跟注 ' + call : '全下 ' + p.bet
        break
      case 'raise': {
        ensure(
          canRaise && Number.isSafeInteger(move.to) && move.to >= minTo && move.to <= maxTo,
          '加注金额无效',
        )
        ensure(!(move.show !== undefined && move.joker), '无法同时发动两个技能')
        if (move.show !== undefined)
          ensure(move.to <= (usedSkill?.betMax ?? 0), '现在无法亮牌并下注')
        if (move.joker) {
          const canFreeze = Boolean(usedSkill?.freezeBet)
          const canDare = Boolean(usedSkill?.dareBetMax && move.to <= usedSkill.dareBetMax)
          ensure(canFreeze || canDare, '现在无法发动下注技能')
        }
        this.rangeActions.push({
          seat,
          street: this.board.length,
          raise: true,
          weight: this.raiseWeight(p, move.to, canOpen),
        })
        this.pay(p, move.to - p.bet)
        p.last = (p.chips ? (this.bet ? '加注至 ' : '下注 ') : '全下 ') + p.bet
        this.lastRaise = Math.max(this.lastRaise, p.bet - this.bet)
        this.bet = p.bet
        break
      }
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
        this.announce(p, '跟注亮出 ' + this.reveal(p, card))
      }
    } else if (this.challenge?.type === 'dare' && move.type === 'raise') {
      this.challenge = undefined
    }

    if (move.type === 'raise' && move.show !== undefined) {
      const card = !p.shown.includes(p.cards[move.show]) ? p.cards[move.show] : this.randomHidden(p)
      this.challenge = { from: p, type: 'call', bet: p.bet }
      this.useSkill(p, '亮出 ' + this.reveal(p, card))
    } else if (move.type === 'raise' && move.joker) {
      if (p.joker === 'glacier') {
        this.streetFrozen = true
        this.useSkill(p, '下注 ' + p.bet + '，本轮禁止加注')
      } else {
        this.challenge = { from: p, type: 'dare', bet: p.bet }
        this.useSkill(p, '下注 ' + p.bet + '，对手不能平跟')
      }
    } else if (move.type === 'check' && move.joker) {
      const target = this.after(p.seat).find((q) => q !== p && able(q) && q.actedAt < 0)!
      this.challenge = { from: p, to: target, type: 'taunt' }
      this.useSkill(p, target.name + ' 本轮须下注或弃牌')
    }
    this.boardBeforeAction = this.board.length
    this.advance(seat)
  }
  private autoCheckOrFold() {
    if (!this.current) return
    if (this.pendingSkill?.seat === this.current.seat) {
      this.resolvePending(this.current, this.pendingSkill.id === 'moon' ? 'keep' : 'skip')
    }
    const taunted = this.challenge?.type === 'taunt' && this.challenge.to === this.current
    this.move(this.actor, { type: this.choices().call || taunted ? 'fold' : 'check' })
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
    this.refund()
    if (this.phase === 'river') {
      this.finish()
      return
    }
    const street: Street = this.phase === 'preflop' ? 'flop' : this.phase === 'flop' ? 'turn' : 'river'
    this.phase = street
    this.deck.shift() // burn
    this.board.push(...this.deck.splice(0, street === 'flop' ? 3 : 1))
    this.record('· ' + STREETS[street] + ' ·')
    this.swapped = false
    this.bet = 0
    this.lastRaise = this.rules.big
    for (const p of this.players) {
      p.actedAt = -1
      p.bet = 0
      if (able(p)) p.last = ''
    }
    this.advance(this.dealer)
  }

  // Uncalled chips are never part of a pot or counted as winnings.
  private refund() {
    const { top, excess: diff } = uncalled(this.active)
    if (diff <= 0) return
    top.invested -= diff
    top.bet = Math.max(0, top.bet - diff)
    top.chips += diff
    this.record(top.name + ' · 退回 ' + diff)
  }
  private finish() {
    this.refund()
    this.peekPending = []
    this.showdown = this.players.filter(live).length > 1
    this.pots = distribute(
      this.after(this.dealer).filter((p) => p.cards.length),
      this.board,
    )
    this.phase = 'result'
    this.bet = 0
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
    if (this.showdown && this.board.length === 5) {
      const contenders = this.players.filter(live).map((p) => ({ seat: p.seat, id: p.id, cards: p.cards }))
      const allInShowdown = this.players.some((p) => live(p) && p.heat === 'allin')
      this.runoutEquity = computeRunoutEquity(contenders, this.board, this.boardBeforeAction, this.publicDead)
      this.highlight = detectHighlight({
        contenders,
        fullBoard: this.board,
        mainPotWinners: this.pots[0]?.winners ?? [],
        potAmount: this.amount,
        big: this.rules.big,
        allInShowdown,
        deadCards: this.publicDead,
      })
      if (this.highlight) this.record(`★ ${this.highlight.label} · ${this.highlight.detail}`)
    }
    const bigLossThreshold = Math.max(15 * this.rules.big, Math.floor(this.rules.stack * 0.35))
    const players = this.active.map((p) => {
      const net = p.won - p.invested
      p.handsPlayed++
      p.sessionNet += net
      if (p.won > 0 && net > 0) {
        p.winStreak++
        p.tiltHands = 0
      } else {
        p.winStreak = 0
        if (
          net < 0 &&
          (this.highlight?.loserSeat === p.seat ||
            (p.heat === 'allin' && p.won === 0) ||
            net <= -bigLossThreshold)
        ) {
          p.tiltHands = 2
        }
      }
      return { id: p.id, bot: p.bot, name: p.name, seat: p.seat, won: p.won, net }
    })
    this.history.unshift({
      hand: this.hand,
      board: this.board,
      amount: this.amount,
      pots: this.pots,
      players,
      log: this.log.slice(),
      ...(this.highlight ? { highlight: this.highlight } : {}),
    })
    this.history.length = Math.min(this.history.length, HISTORY_LIMIT)
    // Auto-award 7-2 bounty immediately when the sole winner is already revealed at showdown.
    const mainWinners = this.pots[0]?.winners
    if (mainWinners?.length === 1) {
      const winner = this.players.find((q) => q.seat === mainWinners[0])
      if (winner) this.awardSevenTwo(winner)
    }
  }
  private solvedHand(cards: Card[]): { rank: string; best: Card[] } {
    const key = cards.join('') + '|' + this.board.join('')
    let cached = this.solvedCache.get(key)
    if (!cached) {
      const hand = solve([...cards, ...this.board])
      cached = {
        rank: label(hand),
        best: hand.cards.slice(0, 5).map(({ value, suit }) => (value === '1' ? 'A' : value) + suit),
      }
      this.solvedCache.set(key, cached)
    }
    return cached
  }
  view(me: number): Omit<Snapshot, 'code' | 'host' | 'now' | 'deadline'> {
    let ownBestCards: Card[] | undefined
    const viewer = this.players.find((p) => p.seat === me)
    let leaderId: number | undefined
    if (this.hand > 0 && this.players.length >= 2) {
      let maxChips = 0
      let minChips = Infinity
      let leaders: Player[] = []
      for (const p of this.players) {
        // Compare real hand-entering stacks during active play so mid-hand bets/all-ins never create a fake leader.
        const bal = p.chips + p.heldGifts + (this.idle ? 0 : p.invested)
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
    const players = this.players.map((p): PlayerView => {
      const own = p.seat === me
      const publicVisible = own || (this.showdown && live(p))
      const peeked = !publicVisible && this.hasPeekAccess(viewer, p)
      const visible = publicVisible || peeked
      const cards = (visible ? p.cards : p.shown).slice()
      const solved = visible && cards.length && !p.folded
        ? this.board.length >= 3
          ? this.solvedHand(cards)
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
        if (this.peekAlways.get(p.id)?.has(viewer.id)) peekState = 'always'
        else if (this.peekAllowed.get(p.id)?.has(viewer.id)) peekState = 'approved'
        else if (this.peekPending.some((r) => r.fromId === viewer.id && r.toId === p.id)) peekState = 'pending'
        else if (this.peekRejected.get(p.id)?.has(viewer.id)) peekState = 'rejected'
        else peekState = 'canRequest'
      }
      const peekAlwaysGranted = Boolean(viewer && !own && this.peekAlways.get(viewer.id)?.has(p.id)) || undefined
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
        ...(peeked ? { peeked: true } : {}),
        ...(peekState ? { peekState } : {}),
        ...(peekAlwaysGranted ? { peekAlwaysGranted } : {}),
        jokerWait: this.rules.mode === 'skills' && p.joker !== DEFAULT_JOKER ? p.jokerWait : undefined,
        won: p.won,
        ...(p.bountyNet ? { bountyNet: p.bountyNet } : {}),
        net: this.phase === 'result' ? p.won - p.invested + p.bountyNet : 0,
        rank: solved?.rank,
        bestCards: this.phase === 'result' && this.showdown && p.won ? solved?.best : undefined,
      }
    })
    const pending = viewer && this.pendingSkill?.seat === viewer.seat ? this.pendingSkill : undefined
    const skillPending = pending
      ? pending.id === 'moon'
        ? {
            id: pending.id,
            card: pending.card,
            prompt: '下一张公共牌，保留或公开烧掉？',
            options: [
              { value: 'keep', label: '保留这张' },
              { value: 'burn', label: '公开烧掉' },
            ],
          }
        : pending.id === 'heart'
          ? {
              id: pending.id,
              card: pending.card,
              prompt: '多摸了一张底牌，选一张替换或放弃',
              options: [
                { value: '0', label: '换掉 ' + cardText(viewer!.cards[0]) },
                { value: '1', label: '换掉 ' + cardText(viewer!.cards[1]) },
                { value: 'skip', label: '放弃新牌' },
              ],
            }
          : {
              id: pending.id,
              card: pending.card,
              prompt: '选一张底牌替换，或放弃不换',
              options: [
                { value: '0', label: '换掉 ' + cardText(viewer!.cards[0]) },
                { value: '1', label: '换掉 ' + cardText(viewer!.cards[1]) },
                { value: 'skip', label: '放弃不换' },
              ],
            }
      : undefined
    const incomingPeeks = viewer ? this.peekPending.filter((r) => r.toId === viewer.id) : []
    const itemThrows = this.activeThrows
    return {
      me,
      players,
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
      rules: this.rules,
      choices: this.actor === me && this.current ? this.choices() : undefined,
      log: this.log.slice(),
      history: this.history.slice(),
      chat: this.chat.slice(),
      canShowHand: viewer?.cards.length === 2 && !this.draft ? !this.handPublic(viewer) : undefined,
      canClaimSevenTwo: viewer && this.canClaimSevenTwo(viewer) && !this.handPublic(viewer) ? true : undefined,
      canRabbitHunt:
        this.phase === 'result' && this.board.length < 5 && !this.rabbitBoard.length && Boolean(viewer?.online)
          ? true
          : undefined,
      ...(this.rabbitBoard.length ? { rabbitBoard: this.rabbitBoard.slice(), rabbitBy: this.rabbitBy } : {}),
      ...(this.bounty ? { bounty: this.bounty } : {}),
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
      showOnCall: Boolean(viewer && viewer === this.current && this.isLuluCall(viewer)),
      mustBet: Boolean(viewer && viewer === this.current && this.challenge?.type === 'taunt' && this.challenge.to === viewer && this.bet === 0),
      noCall: Boolean(viewer && viewer === this.current && this.isNoCall(viewer)),
      streetFrozen: this.streetFrozen || undefined,
      jokerNotice: this.jokerNotice,
      jokerPrivate: viewer?.jokerPrivate,
    }
  }
}
