import { RANKS, SUITS, type Card } from '@deveek/protocol'
import type { BettingSeat } from './betting'
import { solve } from './cards'
import type { Read } from './jokers'

export interface RangeAction {
  seat: number
  street: number
  weight: number
  raise?: boolean
}

export interface Responses {
  fold: number
  call: number
  raise: number
}

export interface BotPosition {
  players: (BettingSeat & { shown: Card[]; left: boolean; responses: Responses; frequentOpener: boolean })[]
  actor: number
  cards: Card[]
  board: Card[]
  deadCards?: Card[]
  big: number
  bet: number
  lastRaise: number
  actions: RangeAction[]
  reads: Read[]
  skillWait?: number
  frozen?: boolean
  forbidCall?: boolean
  mustBetSeat?: number
}

const deck = [...SUITS].flatMap((suit) => [...RANKS].map((rank) => rank + suit))
const cardIndex = new Map(deck.map((card, index) => [card, index]))
const combinations = deck.flatMap((_, a) =>
  deck.slice(a + 1).map((_, offset) => ({
    a,
    b: a + offset + 1,
  })),
)

// Private-card abstraction for the solve and a soft range prior for observed actions.
function preflopStrength(a: number, b: number) {
  const high = Math.max(a % 13, b % 13)
  const low = Math.min(a % 13, b % 13)
  if (high === low) return 0.55 + high * 0.036
  const suited = Math.floor(a / 13) === Math.floor(b / 13)
  return 0.03 + high * 0.042 + low * 0.018 + Number(suited) * 0.1 + (12 - high + low) * 0.005
}

const preflop = Float32Array.from(combinations, ({ a, b }) => preflopStrength(a, b))
const recentBoards = new Map<string, Float32Array>()

function strengthOn(board: Card[]) {
  if (!board.length) return preflop
  const key = board.join('')
  const cached = recentBoards.get(key)
  if (cached) return cached
  const remaining = combinations.flatMap(({ a, b }, index) => {
    if (board.includes(deck[a]) || board.includes(deck[b])) return []
    return [{ index, rank: solve([...board, deck[a], deck[b]]) }]
  })
  remaining.sort((a, b) => a.rank.compare(b.rank))
  const strengths = new Float32Array(combinations.length)
  for (let start = 0; start < remaining.length;) {
    let end = start + 1
    while (end < remaining.length && remaining[start].rank.compare(remaining[end].rank) === 0) end++
    const percentile = 1 - (start + end) / (2 * remaining.length)
    for (let i = start; i < end; i++) strengths[remaining[i].index] = percentile
    start = end
  }
  if (recentBoards.size >= 12) recentBoards.delete(recentBoards.keys().next().value!)
  recentBoards.set(key, strengths)
  return strengths
}

function hasDraw(board: Card[], a: number, b: number) {
  const cards = [...board, deck[a], deck[b]]
  if ([deck[a][1], deck[b][1]].some((suit) => cards.filter((card) => card[1] === suit).length === 4))
    return true
  const ranks = (cards: Card[]) => {
    const values = new Set(cards.map((card) => RANKS.indexOf(card[0]) + 2))
    if (values.has(14)) values.add(1)
    return values
  }
  const all = ranks(cards)
  const publicRanks = ranks(board)
  for (let low = 1; low <= 10; low++) {
    let count = 0
    let publicCount = 0
    for (let rank = low; rank < low + 5; rank++) {
      count += Number(all.has(rank))
      publicCount += Number(publicRanks.has(rank))
    }
    if (count === 4 && publicCount < 4) return true
  }
  return false
}

interface Holding {
  a: number
  b: number
  bucket: number
  weight: number
}

interface Range {
  holdings: Holding[]
  cumulative: number[]
  total: number
}

function distribution(holdings: Holding[]): Range {
  let total = 0
  const cumulative = holdings.map((holding) => (total += holding.weight))
  return { holdings, cumulative, total }
}

function sample(range: Range, reserved: Uint8Array, own: number[], random: () => number) {
  for (;;) {
    const draw = random() * range.total
    let low = 0
    let high = range.holdings.length - 1
    while (low < high) {
      const mid = (low + high) >>> 1
      if (draw < range.cumulative[mid]) high = mid
      else low = mid + 1
    }
    const holding = range.holdings[low]
    if (
      (!reserved[holding.a] || own.includes(holding.a)) &&
      (!reserved[holding.b] || own.includes(holding.b))
    )
      return holding
  }
}

export interface DealSample {
  buckets: Uint8Array
  ranks: () => Uint8Array
}

export function dealSampler(position: BotPosition, random: () => number) {
  const { players, actor, board } = position
  const shown = players.map((p) => p.shown.map((card) => cardIndex.get(card)!))
  const known = new Uint8Array(deck.length)
  for (const card of board) known[cardIndex.get(card)!] = 1
  for (const card of position.deadCards ?? []) known[cardIndex.get(card)!] = 1
  for (const cards of shown) for (const card of cards) known[card] = 1
  const strengths = strengthOn(board)
  const buckets = Uint8Array.from(combinations, ({ a, b }, index) => {
    const draw =
      (board.length === 3 || board.length === 4) &&
      !board.includes(deck[a]) &&
      !board.includes(deck[b]) &&
      hasDraw(board, a, b)
    return Math.min(9, Math.floor(strengths[index] * 10)) * 2 + Number(draw)
  })
  const hero = position.cards.map((card) => cardIndex.get(card)!)
  const forecasts = position.reads.filter((read) => read.street !== undefined && board.length < 5)
  const runouts: number[][] = []
  if (forecasts.length) {
    const free = deck.flatMap((_, i) => (known[i] || hero.includes(i) ? [] : [i]))
    for (const first of free) {
      for (const second of board.length === 3 ? free : [-1]) {
        if (first === second) continue
        const future = second < 0 ? [first] : [first, second]
        const complete = [...board, ...future.map((i) => deck[i])]
        if (forecasts.every((read) => read.matches(complete.slice(read.street)))) runouts.push(future)
      }
    }
  }
  const hasPublicForecast = forecasts.some((read) => read.viewer === undefined)
  // Reserve a separate information set for the actual holding. Opponents
  // train against the full range and never observe this distinction.
  const exact = { a: hero[0], b: hero[1], bucket: 20 }
  const ranges = players.map((p, seat) => {
    if (p.folded) return distribution([])
    const evidenceOnHand = position.reads.filter((r) => r.target === p.seat)
    const evidence = new Map<number, number>()
    for (const action of position.actions) {
      if (action.seat === p.seat)
        evidence.set(action.street, Math.max(evidence.get(action.street) ?? 0, action.weight))
    }
    const priors = [...evidence].map(([street, weight]) => ({
      weight,
      strengths: strengthOn(board.slice(0, street)),
    }))
    return distribution(
      combinations.flatMap(({ a, b }, index) => {
        const own = shown[seat]
        if (
          (known[a] && !own.includes(a)) ||
          (known[b] && !own.includes(b)) ||
          own.some((card) => card !== a && card !== b)
        )
          return []
        let logWeight = 0
        // Retain a small fallback mass so conflicting sampled blockers cannot
        // leave a later seat with no available combination.
        if (evidenceOnHand.some((r) => !r.matches([deck[a], deck[b]]))) logWeight -= 4
        for (const prior of priors) logWeight += prior.weight * (prior.strengths[index] - 0.5)
        return [{ a, b, bucket: buckets[index], weight: Math.exp(2 * logWeight) }]
      }),
    )
  })
  const order = [actor, ...players.flatMap((p, i) => (i !== actor && !p.folded ? [i] : []))]
  return {
    bucket: exact.bucket,
    next(focused: boolean): DealSample {
      const reserved = known.slice()
      const future = (focused || hasPublicForecast) && runouts.length
        ? runouts[Math.floor(random() * runouts.length)]
        : []
      for (const i of future) reserved[i] = 1
      const buckets = new Uint8Array(players.length)
      const hands: Pick<Holding, 'a' | 'b'>[] = []
      for (const seat of order) {
        const hand = focused && seat === actor ? exact : sample(ranges[seat], reserved, shown[seat], random)
        hands[seat] = hand
        buckets[seat] = hand.bucket
        reserved[hand.a] = reserved[hand.b] = 1
      }
      let ranks: Uint8Array | undefined
      return {
        buckets,
        ranks() {
          if (ranks) return ranks
          const runout = [...board, ...future.map((i) => deck[i])]
          if (runout.length < 5) {
            const available = deck.filter((_, i) => !reserved[i])
            while (runout.length < 5) {
              const index = Math.floor(random() * available.length)
              runout.push(available[index])
              available[index] = available[available.length - 1]
              available.pop()
            }
          }
          const sorted = order
            .map((seat) => {
              const { a, b } = hands[seat]
              return { seat, rank: solve([...runout, deck[a], deck[b]]) }
            })
            .sort((a, b) => a.rank.compare(b.rank))
          ranks = new Uint8Array(players.length)
          for (let i = 0; i < sorted.length; i++) {
            const { seat, rank } = sorted[i]
            ranks[seat] = i > 0 && rank.compare(sorted[i - 1].rank) === 0 ? ranks[sorted[i - 1].seat] : i
          }
          return ranks
        },
      }
    },
  }
}
