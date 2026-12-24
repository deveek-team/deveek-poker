import { RANKS, SUITS, type Card } from '@deveek/protocol'

// Independent test oracle. Encode each category and five ordered tie breakers as base-15 digits.
function value(hand: Card[]) {
  const counts = Array<number>(15).fill(0)
  let high = 0,
    run = 0
  for (const card of hand) counts[RANKS.indexOf(card[0]) + 2]++
  counts[1] = counts[14]
  const groups: number[][] = [[], [], [], [], []]
  for (let r = 14; r >= 1; r--) {
    if (counts[r] && r > 1) groups[counts[r]].push(r)
    run = counts[r] ? run + 1 : 0
    if (run === 5) high = r + 4
  }
  const same = hand.every((c) => c[1] === hand[0][1])
  const [, single, pair, trips, quad] = groups
  function encode(kind: number, ranks: number[]) {
    let score = kind
    for (let i = 0; i < 5; i++) score = score * 15 + (ranks[i] ?? 0)
    return score
  }
  if (same && high) return encode(high === 14 ? 9 : 8, [high])
  if (quad.length) return encode(7, [...quad, ...single])
  if (trips.length && pair.length) return encode(6, [...trips, ...pair])
  if (same) return encode(5, single)
  if (high) return encode(4, [high])
  if (trips.length) return encode(3, [...trips, ...single])
  return encode(pair.length, [...pair, ...single])
}
export function strength(cards: Card[]) {
  let best = -1
  for (let i = 0; i < cards.length - 4; i++)
    for (let j = i + 1; j < cards.length - 3; j++)
      for (let k = j + 1; k < cards.length - 2; k++)
        for (let l = k + 1; l < cards.length - 1; l++)
          for (let m = l + 1; m < cards.length; m++)
            best = Math.max(best, value([cards[i], cards[j], cards[k], cards[l], cards[m]]))
  return best
}
export const category = (score: number) => Math.floor(score / 15 ** 5)
export const pack = [...SUITS].flatMap((s) => [...RANKS].map((r) => r + s))
