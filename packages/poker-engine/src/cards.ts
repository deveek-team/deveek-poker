import { HAND_NAMES, RANKS, SUITS, type Card, type Pot } from '@deveek/protocol'
import solver, { type Hand } from 'pokersolver'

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
  const hands = new Map(order.filter((p) => !p.folded).map((p) => [p.seat, solve([...p.cards, ...board])]))
  return layers.map(({ amount, eligible }) => {
    const best = solver.Hand.winners(eligible.map((p) => hands.get(p.seat)!))
    const winners = eligible.filter((p) => best.includes(hands.get(p.seat)!)).map((p) => p.seat)
    return { amount, winners, rank: label(best[0]) }
  })
}
