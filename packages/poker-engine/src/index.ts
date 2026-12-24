import {
  betweenHands,
  boardRevealMs,
  TABLE_TIMING_MS,
  DEFAULT_JOKER,
  HISTORY_LIMIT,
  JOKER_RECOVERY,
  JOKER_SKILLS,
  SKILL_JOKERS,
  STREETS,
  THROW_MS,
  type ItemThrow,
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
import type { BotPosition, RangeAction, Responses } from './bot-ranges'
import { cardText, jokerOffer, skillFor, skillResult, skillReads, type Read } from './jokers'

export class RuleError extends Error {}
export function ensure(value: unknown, message: string): asserts value {
  if (!value) throw new RuleError(message)
}

const newHand = () => ({
  foldOnTurn: false,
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
  shown: [] as Card[],
  jokerPrivate: undefined as string | undefined,
})
export function player(seat: number, profile: Profile, chips: number, bot = false, id = seat) {
  return {
    ...newHand(), ...profile, id, seat, chips, bot, online: true, left: false, away: false, jokerWait: 0,
    handsPlayed: 0, sessionNet: 0,
  }
}
export type Player = ReturnType<typeof player>
const live = (p: Player) => p.cards.length > 0 && !p.folded
const able = (p: Player) => live(p) && p.chips > 0
const eligible = (p: Player) => p.online && !p.left && !p.away && (p.chips > 0 || p.bot)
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
  private rangeActions: RangeAction[] = []
  private reads: Read[] = []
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
  private challenge?: { from: Player; to: Player; type: 'call' | 'check' | 'ice' }
  private jokerNotice?: string
  private itemThrow?: ItemThrow
  constructor(public rules: Rules) {}

  get idle() {
    return betweenHands(this.phase)
  }
  get revealDelayMs() {
    return boardRevealMs(this.boardBeforeAction, this.board.length)
  }
  get nextHandDelayMs() {
    if (this.phase !== 'result' || !this.rules.nextHandSeconds) return 0
    const ready = this.players.filter(eligible)
    if (ready.length < 2 || !ready.some((p) => !p.bot)) return 0
    const reveal = this.revealDelayMs
    const presentation = reveal + TABLE_TIMING_MS.gap + TABLE_TIMING_MS.settlement
    return Math.max(this.rules.nextHandSeconds * 1000, presentation)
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
  private handPublic(p: Player) {
    return p.shown.length === 2 || (this.showdown && live(p))
  }
  private get activeThrow() {
    const event = this.itemThrow
    return event && Date.now() < event.startedAt + THROW_MS[event.item] ? event : undefined
  }
  throwItem(from: Player, to: number, item: ThrowItem) {
    ensure(!this.draft && from.online && !from.left && this.players.includes(from), '当前无法投掷')
    ensure(!this.activeThrow, '请等道具动画结束')
    const target = this.players.find((p) => p.id === to)
    ensure(target?.online && !target.left && target !== from, '请选择其他在线玩家')
    this.itemThrow = { from: from.id, to, item, startedAt: Date.now() }
  }
  showHand(p: Player) {
    ensure(this.phase !== 'draft' && p.cards.length === 2, '当前没有可展示的手牌')
    if (this.handPublic(p)) return
    p.shown = p.cards.slice()
    this.record(p.name + ' · 亮牌 ' + p.shown.map(cardText).join(' '))
  }

  add(profile: Profile, bot = false) {
    ensure(this.players.length < this.rules.limit, '房间已满')
    let seat = 0
    while (this.players.some((p) => p.seat === seat)) seat++
    // In skills rooms only the draft may assign a non-default Joker.
    const seatProfile = this.rules.mode === 'skills' ? { ...profile, joker: DEFAULT_JOKER } : profile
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
    if (!away) return
    if (this.draft) {
      this.draft.participants = this.draft.participants.filter((q) => q !== p)
      this.draft.offers.delete(p)
      this.draft.picks.delete(p)
      this.finishDraft()
      return
    }
    // Returning before the turn cannot undo a fold or affect all-in eligibility.
    if (!this.idle && able(p)) {
      p.foldOnTurn = true
      if (this.current === p) this.move(p.seat, { type: 'fold' })
    }
  }
  leave(p: Player) {
    p.online = false
    p.left = true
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
    this.showdown = false
    this.bet = 0
    this.small = this.big = -1
    this.jokerNotice = undefined
    this.challenge = undefined
    this.swapped = false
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
    for (const p of participants) {
      if (p.chips === 0 && p.bot) p.chips = this.rules.stack
      if (p.jokerWait > 0) p.jokerWait--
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
    return bettingChoices(p, this.bet, this.lastRaise, this.players.some((o) => o !== p && able(o)))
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
      cards: this.current!.cards.slice(),
      big: this.rules.big,
      bet: this.bet,
      lastRaise: this.lastRaise,
      actions: this.rangeActions.slice(),
      reads: this.reads.filter((read) => read.viewer === undefined || read.viewer === this.actor),
      skillWait: this.rules.mode === 'skills' ? this.current!.jokerWait : undefined,
    }
  }
  private opponent(p: Player) {
    return this.after(p.seat).find((q) => q !== p && live(q))
  }
  private availableSkill(p: Player): Snapshot['skill'] {
    if (this.rules.mode !== 'skills' || p.joker === DEFAULT_JOKER || p.jokerWait || this.current !== p)
      return
    const { call, minTo } = this.choices()
    return skillFor(p.joker, {
      phase: this.phase,
      cards: p.cards,
      shown: p.shown,
      board: this.board,
      other: this.opponent(p),
      headsUp: this.players.filter(live).length === 2,
      chips: p.chips,
      bet: this.bet,
      call,
      minTo,
      unacted: this.players.filter(able).every((q) => q.actedAt < 0),
      swapped: this.swapped,
      canContinue: p.chips > call && this.players.some((q) => q !== p && able(q)),
    })
  }
  activateSkill(p: Player, choice?: string) {
    const skill = this.availableSkill(p)
    const id = p.joker
    ensure(skill && id !== DEFAULT_JOKER && id !== 'lulu' && id !== 'duo' && id !== 'glacier', '现在无法发动技能')
    ensure(skill.options ? skill.options.some((o) => o.value === choice) : choice === undefined, '请选择有效的技能选项')
    const other = this.opponent(p)
    if (id === 'negative') {
      this.useSkill(p, '把首次行动交给 ' + other!.name)
      this.swapped = true
      this.actor = other!.seat
      this.turn++
      if (other!.foldOnTurn) this.move(other!.seat, { type: 'fold' })
      return
    }
    if (id === 'captain') {
      const mine = this.reveal(p, p.cards[Number(choice)])
      const theirs = this.reveal(other!, other!.cards[Math.floor(Math.random() * 2)])
      this.useSkill(p, '亮出 ' + mine + '，' + other!.name + ' 亮出 ' + theirs)
      return
    }
    if (id === 'blaze') {
      this.reads.push(...skillReads(id, choice, p, [], this.board, this.deck))
      p.jokerPrivate = JOKER_SKILLS[id].name + ' · 河牌是 ' + cardText(this.deck[1])
      this.useSkill(p, '亮出 ' + this.reveal(p, p.cards[Math.floor(Math.random() * 2)]))
      return
    }
    const opponents = this.after(p.seat).filter((q) => q !== p && live(q))
    if (id === 'mime' || id === 'diamond' || id === 'spade') {
      const bettor = this.rangeActions.findLast((a) => a.raise && a.street === this.board.length)
      const target = opponents.find((q) => q.seat === bettor?.seat)
      ensure(target, '没有可查验的下注者')
      opponents.splice(0, opponents.length, target)
    }
    const result = skillResult(id, choice, p.cards, opponents, this.board, this.deck)
    this.reads.push(...skillReads(id, choice, p, opponents, this.board, this.deck))
    if (result.private) p.jokerPrivate = JOKER_SKILLS[id].name + ' · ' + result.private
    this.useSkill(p, result.public)
  }
  move(seat: number, move: Move) {
    const p = this.current
    ensure(p && seat === p.seat && !this.idle, '尚未轮到你')
    const { call, minTo, maxTo, canRaise } = this.choices()
    const challenge = this.challenge?.to === p ? this.challenge : undefined
    const opening = this.bet === 0
    const facingBet = call > 0 && (this.board.length > 0 || this.bet > this.rules.big)
    const canOpen = !this.board.length && this.bet === this.rules.big && canRaise
    switch (move.type) {
      case 'fold':
        p.folded = true
        p.last = '弃牌'
        break
      case 'check':
        ensure(call === 0, '请先跟注')
        ensure(!move.joker || this.availableSkill(p)?.check, '现在无法发动过牌技能')
        p.last = '过牌'
        break
      case 'call':
        ensure(call > 0, '当前可以过牌')
        ensure(move.show === undefined || challenge?.type === 'call', '这次跟注无需亮牌')
        ensure(challenge?.type !== 'call' || p.bot || move.show !== undefined, '请选一张底牌亮出并跟注')
        this.rangeActions.push({ seat, street: this.board.length, weight: call / (this.amount + call) })
        this.pay(p, call)
        p.last = p.chips ? '跟注 ' + call : '全下 ' + p.bet
        break
      case 'raise': {
        ensure(
          canRaise && Number.isSafeInteger(move.to) && move.to >= minTo && move.to <= maxTo,
          '加注金额无效',
        )
        if (move.show !== undefined)
          ensure(move.to <= (this.availableSkill(p)?.betMax ?? 0), '现在无法亮牌并下注')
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
    if (challenge) {
      this.challenge = undefined
      if (challenge.type === 'ice' && move.type === 'raise') {
        this.reads.push(...skillReads('glacier', undefined, challenge.from, [p], this.board, this.deck))
        const suited = p.cards[0][1] === p.cards[1][1]
        this.announce(challenge.from, '冰封 · ' + p.name + '的底牌' + (suited ? '同花色' : '花色不同'))
      }
      if (challenge.type === 'call' && move.type === 'call')
        this.announce(p, '跟注亮出 ' + this.reveal(p, p.cards[move.show ?? 0]))
      if (challenge.type === 'check' && move.type === 'check') {
        const a = this.reveal(challenge.from, challenge.from.cards[Math.floor(Math.random() * 2)])
        const b = this.reveal(p, p.cards[Math.floor(Math.random() * 2)])
        this.announce(challenge.from, '谢幕亮出 ' + a + '，' + p.name + ' 亮出 ' + b)
      }
    }
    if (move.type === 'raise' && move.show !== undefined) {
      this.challenge = { from: p, to: this.opponent(p)!, type: 'call' }
      this.useSkill(p, '亮出 ' + this.reveal(p, p.cards[move.show]))
    } else if (move.type === 'check' && move.joker) {
      const ice = p.joker === 'glacier'
      this.challenge = { from: p, to: this.opponent(p)!, type: ice ? 'ice' : 'check' }
      this.useSkill(p, ice ? '对手下注时，查验底牌是否同花色' : '对手也过牌时，双方各亮一张')
    }
    this.boardBeforeAction = this.board.length
    this.advance(seat)
  }
  timeout() {
    if (this.current) this.move(this.actor, { type: this.choices().call ? 'fold' : 'check' })
  }
  private advance(after: number) {
    this.actor = -1
    this.turn++
    if (this.players.filter(live).length === 1) {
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
      if (next.foldOnTurn) this.move(next.seat, { type: 'fold' })
      return
    }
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
    const players = this.active.map((p) => {
      const net = p.won - p.invested
      p.handsPlayed++
      p.sessionNet += net
      return { id: p.id, bot: p.bot, name: p.name, seat: p.seat, won: p.won, net }
    })
    this.history.unshift({
      hand: this.hand,
      board: this.board,
      amount: this.amount,
      pots: this.pots,
      players,
      log: this.log.slice(),
    })
    this.history.length = Math.min(this.history.length, HISTORY_LIMIT)
  }
  view(me: number): Omit<Snapshot, 'code' | 'host' | 'now' | 'deadline'> {
    let ownBestCards: Card[] | undefined
    const players = this.players.map((p): PlayerView => {
      const own = p.seat === me
      const visible = own || (this.showdown && live(p))
      const cards = (visible ? p.cards : p.shown).slice()
      const hand = visible && cards.length && this.board.length >= 3 && !p.folded
        ? solve([...cards, ...this.board])
        : undefined
      const best = hand?.cards.slice(0, 5).map(({ value, suit }) => (value === '1' ? 'A' : value) + suit)
      if (own) ownBestCards = best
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
        last: p.last,
        lastMove: p.lastMove,
        cards,
        jokerWait: this.rules.mode === 'skills' && p.joker !== DEFAULT_JOKER ? p.jokerWait : undefined,
        won: p.won,
        net: this.phase === 'result' ? p.won - p.invested : 0,
        rank: hand && label(hand),
        bestCards: this.phase === 'result' && this.showdown && p.won ? best : undefined,
      }
    })
    const viewer = this.players.find((p) => p.seat === me)
    return {
      me,
      players,
      itemThrow: this.activeThrow,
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
      canShowHand: viewer?.cards.length === 2 && !this.draft ? !this.handPublic(viewer) : undefined,
      pots: this.pots,
      draft: this.draft && {
        options: (viewer && this.draft.offers.get(viewer)) ?? [],
        remaining: this.draft.offers.size,
      },
      skill: viewer && this.availableSkill(viewer),
      showOnCall: viewer === this.current && this.challenge?.to === viewer && this.challenge?.type === 'call',
      jokerNotice: this.jokerNotice,
      jokerPrivate: viewer?.jokerPrivate,
    }
  }
}
