import { HAND_NAMES, RANKS, SUITS, type Card, type Pot } from '@deveek/protocol'
import solver, { type Hand } from 'pokersolver'

const RANK_LOOKUP = new Int8Array(128).fill(-1)
for (let i = 0; i < RANKS.length; i++) RANK_LOOKUP[RANKS.charCodeAt(i)] = i
const SUIT_LOOKUP = new Int8Array(128).fill(-1)
for (let i = 0; i < SUITS.length; i++) SUIT_LOOKUP[SUITS.charCodeAt(i)] = i

export function cardIndexOf(card: Card): number {
  return SUIT_LOOKUP[card.charCodeAt(1)] * 13 + RANK_LOOKUP[card.charCodeAt(0)]
}

// Precomputed 13-bit rank mask lookup tables (8192 entries each, ~80 KB total).
const POPCOUNT = new Uint8Array(8192)
const MSB = new Uint8Array(8192)
const STRAIGHT_HIGH = new Uint8Array(8192)
const TOP5 = new Int32Array(8192)
const TOP3 = new Int32Array(8192)
const TOP2 = new Int32Array(8192)

for (let mask = 1; mask < 8192; mask++) {
  POPCOUNT[mask] = POPCOUNT[mask >>> 1] + (mask & 1)
  let top = 0
  let t5 = 0
  let t3 = 0
  let t2 = 0
  let found = 0
  for (let r = 12; r >= 0; r--) {
    if ((mask & (1 << r)) === 0) continue
    if (found === 0) top = r
    if (found < 5) t5 |= r << (16 - found * 4)
    if (found < 3) t3 |= r << (12 - found * 4)
    if (found < 2) t2 |= r << (12 - found * 4)
    found++
  }
  MSB[mask] = top
  TOP5[mask] = t5
  TOP3[mask] = t3
  TOP2[mask] = t2
  let sh = 0
  for (let low = 8; low >= 0; low--) {
    if ((mask & (0x1f << low)) === (0x1f << low)) {
      sh = low + 6 // 6..14 (6 = 2..6, 14 = T..A)
      break
    }
  }
  if (!sh && (mask & 0x100f) === 0x100f) sh = 5 // A-2-3-4-5 wheel
  STRAIGHT_HIGH[mask] = sh
}

// Evaluates 5, 6, or 7 card indices (suit * 13 + rank, 0..51) into a strictly monotonic
// 24-bit integer score: (category << 20) | tiebreakers. Zero allocations.
export function scoreIndices(ids: ArrayLike<number>, length: number): number {
  let s0 = 0
  let s1 = 0
  let s2 = 0
  let s3 = 0
  let m1 = 0
  let m2 = 0
  let m3 = 0
  let m4 = 0
  for (let i = 0; i < length; i++) {
    const id = ids[i]
    let suit: number
    let r: number
    if (id < 26) {
      if (id < 13) {
        suit = 0
        r = id
      } else {
        suit = 1
        r = id - 13
      }
    } else if (id < 39) {
      suit = 2
      r = id - 26
    } else {
      suit = 3
      r = id - 39
    }
    const bit = 1 << r
    if (suit === 0) s0 |= bit
    else if (suit === 1) s1 |= bit
    else if (suit === 2) s2 |= bit
    else s3 |= bit
    m4 |= m3 & bit
    m3 |= m2 & bit
    m2 |= m1 & bit
    m1 |= bit
  }

  let fm = 0
  if (POPCOUNT[s0] >= 5) fm = s0
  else if (POPCOUNT[s1] >= 5) fm = s1
  else if (POPCOUNT[s2] >= 5) fm = s2
  else if (POPCOUNT[s3] >= 5) fm = s3

  if (fm) {
    const sf = STRAIGHT_HIGH[fm]
    if (sf) return (8 << 20) | sf
  }
  if (m4) {
    const quad = MSB[m4]
    return (7 << 20) | (quad << 16) | (MSB[m1 ^ m4] << 12)
  }
  if (m3) {
    const trips = MSB[m3]
    const pairMask = m2 ^ (1 << trips)
    if (pairMask) return (6 << 20) | (trips << 16) | (MSB[pairMask] << 12)
  }
  if (fm) return (5 << 20) | TOP5[fm]
  const st = STRAIGHT_HIGH[m1]
  if (st) return (4 << 20) | st
  if (m3) {
    const trips = MSB[m3]
    return (3 << 20) | (trips << 16) | TOP2[m1 ^ (1 << trips)]
  }
  if (m2) {
    const hi = MSB[m2]
    const rest = m2 ^ (1 << hi)
    if (rest) {
      const lo = MSB[rest]
      return (2 << 20) | (hi << 16) | (lo << 12) | (MSB[m1 ^ (1 << hi) ^ (1 << lo)] << 8)
    }
    return (1 << 20) | (hi << 16) | TOP3[m1 ^ (1 << hi)]
  }
  return TOP5[m1]
}

const cardScratch = new Int32Array(16)

export function scoreCards(cards: readonly Card[]): number {
  const n = Math.min(cards.length, cardScratch.length)
  for (let i = 0; i < n; i++) cardScratch[i] = cardIndexOf(cards[i])
  return scoreIndices(cardScratch, n)
}

export function scoreCategory(score: number): number {
  const cat = score >>> 20
  if (cat >= 10) return Math.min(HAND_NAMES.length - 1, cat)
  return cat === 8 && (score & 0xf) === 14 ? 9 : cat
}

export const scoreLabel = (score: number) => HAND_NAMES[scoreCategory(score)]

export function shuffled(): Card[] {
  const deck = [...SUITS].flatMap((s) => [...RANKS].map((r) => r + s))
  const random = new Uint8Array(72)
  let next = random.length
  for (let n = deck.length - 1; n > 0; n--) {
    // Reject the incomplete last bucket to keep every remaining card equally likely.
    const count = n + 1
    const limit = 256 - (256 % count)
    let value
    do {
      if (next === random.length) {
        globalThis.crypto.getRandomValues(random)
        next = 0
      }
      value = random[next++]
    } while (value >= limit)
    const i = value % count
    ;[deck[n], deck[i]] = [deck[i], deck[n]]
  }
  return deck
}
export const solve = (cards: Card[]) => solver.Hand.solve(cards)
export const label = (hand: Hand) =>
  hand.descr === 'Royal Flush' ? HAND_NAMES[9] : HAND_NAMES[hand.rank - 1]
interface Contribution {
  invested: number
  folded: boolean
}

interface Contestant extends Contribution {
  seat: number
  cards: Card[]
}

export function potLayers<T extends Contribution>(order: T[]) {
  const live = order.filter((p) => !p.folded)
  const total = order.reduce((t, p) => t + p.invested, 0)
  if (live.length === 1) return [{ amount: total, eligible: live }]
  const levels = [...new Set(live.map((p) => p.invested))].sort((a, b) => a - b)
  let last = 0,
    remaining = total
  const pots: { amount: number; eligible: T[] }[] = []
  for (const level of levels) {
    const amount =
      level === levels.at(-1)
        ? remaining
        : order.reduce((s, p) => s + Math.max(0, Math.min(level, p.invested) - last), 0)
    const eligible = live.filter((p) => p.invested >= level)
    if (amount) pots.push({ amount, eligible })
    remaining -= amount
    last = level
  }
  return pots
}

// Seats are ordered clockwise after the button, including for odd chips.
export function distribute(order: Contestant[], board: Card[]): Pot[] {
  const layers = potLayers(order)
  if (layers.length === 1 && order.filter((p) => !p.folded).length === 1) {
    const { amount, eligible } = layers[0]
    return [{ amount, winners: [eligible[0].seat], rank: '其余玩家弃牌' }]
  }
  const boardLen = board.length
  const maxHole = order.reduce((m, p) => Math.max(m, p.cards.length), 2)
  const evalIds = new Int32Array(boardLen + maxHole)
  for (let i = 0; i < boardLen; i++) evalIds[i] = cardIndexOf(board[i])
  const scores = new Map<number, number>()
  for (const p of order) {
    if (p.folded) continue
    for (let k = 0; k < p.cards.length; k++) evalIds[boardLen + k] = cardIndexOf(p.cards[k])
    scores.set(p.seat, scoreIndices(evalIds, boardLen + p.cards.length))
  }
  return layers.map(({ amount, eligible }) => {
    let best = -1
    for (const p of eligible) {
      const s = scores.get(p.seat)!
      if (s > best) best = s
    }
    const winners = eligible.filter((p) => scores.get(p.seat) === best).map((p) => p.seat)
    return { amount, winners, rank: scoreLabel(best) }
  })
}
