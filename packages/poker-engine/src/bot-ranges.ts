import { RANKS, SUITS, isWildCard, type Card, type ChallengeHandMods, type Phase } from '@deveek/protocol'
import type { BettingSeat } from './betting'
import { cardIndexOf, scoreIndices } from './cards'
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
  phase?: Phase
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
  hooked?: boolean
  lowball?: boolean
  superMods?: ChallengeHandMods
}

const deck = [...SUITS].flatMap((suit) => [...RANKS].map((rank) => rank + suit))
const combinations = deck.flatMap((_, a) =>
  deck.slice(a + 1).map((_, offset) => ({
    a,
    b: a + offset + 1,
  })),
)
const comboA = Uint8Array.from(combinations, (c) => c.a)
const comboB = Uint8Array.from(combinations, (c) => c.b)
const comboSuitA = Uint8Array.from(combinations, (c) => (c.a / 13) | 0)
const comboSuitB = Uint8Array.from(combinations, (c) => (c.b / 13) | 0)
const comboRankMask = Uint16Array.from(combinations, (c) => {
  const ra = (c.a % 13) + 1
  const rb = (c.b % 13) + 1
  return (1 << ra) | (1 << rb) | (ra === 13 || rb === 13 ? 1 : 0)
})
const pop5 = Uint8Array.from({ length: 32 }, (_, m) =>
  (m & 1) + ((m >>> 1) & 1) + ((m >>> 2) & 1) + ((m >>> 3) & 1) + ((m >>> 4) & 1),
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
const preflopBuckets = Uint8Array.from(preflop, (s) => Math.min(9, Math.floor(s * 10)) * 2)

interface BoardCache {
  strengths: Float32Array
  buckets: Uint8Array
}
const recentBoards = new Map<string, BoardCache>()
const strengthEvalBuf = new Int32Array(7)
const boardMaskBuf = new Uint8Array(52)
const boardSuitBuf = new Uint8Array(4)

function boardMetrics(board: Card[]): BoardCache {
  if (!board.length) return { strengths: preflop, buckets: preflopBuckets }
  const key = board.join('')
  const cached = recentBoards.get(key)
  if (cached) return cached

  const boardLen = board.length
  boardMaskBuf.fill(0)
  boardSuitBuf.fill(0)
  let boardRankMask = 0
  for (let i = 0; i < boardLen; i++) {
    const id = cardIndexOf(board[i])
    strengthEvalBuf[i] = id
    boardMaskBuf[id] = 1
    boardSuitBuf[(id / 13) | 0]++
    const r = (id % 13) + 1
    boardRankMask |= 1 << r
    if (r === 13) boardRankMask |= 1
  }

  const remainingIndices = new Int32Array(combinations.length)
  const remainingScores = new Int32Array(combinations.length)
  let count = 0
  for (let index = 0; index < combinations.length; index++) {
    const a = comboA[index]
    const b = comboB[index]
    if (boardMaskBuf[a] || boardMaskBuf[b]) continue
    strengthEvalBuf[boardLen] = a
    strengthEvalBuf[boardLen + 1] = b
    remainingIndices[count] = index
    remainingScores[count] = scoreIndices(strengthEvalBuf, boardLen + 2)
    count++
  }

  // Sort indices descending by score (strongest first) using typed-array order.
  const order = new Int32Array(count)
  for (let i = 0; i < count; i++) order[i] = i
  order.sort((x, y) => remainingScores[y] - remainingScores[x])

  const strengths = new Float32Array(combinations.length)
  for (let start = 0; start < count;) {
    const score = remainingScores[order[start]]
    let end = start + 1
    while (end < count && remainingScores[order[end]] === score) end++
    const percentile = 1 - (start + end) / (2 * count)
    for (let i = start; i < end; i++) strengths[remainingIndices[order[i]]] = percentile
    start = end
  }

  const checkDraw = boardLen === 3 || boardLen === 4
  const buckets = new Uint8Array(combinations.length)
  for (let index = 0; index < combinations.length; index++) {
    const a = comboA[index]
    const b = comboB[index]
    let draw = 0
    if (checkDraw && !boardMaskBuf[a] && !boardMaskBuf[b]) {
      const sa = comboSuitA[index]
      const sb = comboSuitB[index]
      if (sa === sb ? boardSuitBuf[sa] === 2 : boardSuitBuf[sa] === 3 || boardSuitBuf[sb] === 3) {
        draw = 1
      } else {
        const allMask = boardRankMask | comboRankMask[index]
        for (let shift = 0; shift < 10; shift++) {
          if (pop5[(allMask >>> shift) & 31] === 4 && pop5[(boardRankMask >>> shift) & 31] < 4) {
            draw = 1
            break
          }
        }
      }
    }
    buckets[index] = Math.min(9, Math.floor(strengths[index] * 10)) * 2 + draw
  }

  const entry = { strengths, buckets }
  if (recentBoards.size >= 12) recentBoards.delete(recentBoards.keys().next().value!)
  recentBoards.set(key, entry)
  return entry
}

interface Holding {
  a: number
  b: number
  bucket: number
  weight: number
}

interface Range {
  holdings: Holding[]
  cumulative: Float64Array
  total: number
}

function distribution(holdings: Holding[]): Range {
  let total = 0
  const cumulative = new Float64Array(holdings.length)
  for (let i = 0; i < holdings.length; i++) cumulative[i] = total += holdings[i].weight
  return { holdings, cumulative, total }
}

function sample(range: Range, reserved: Uint8Array, own0: number, own1: number, random: () => number) {
  const { holdings, cumulative, total } = range
  const last = holdings.length - 1
  for (;;) {
    const draw = random() * total
    let low = 0
    let high = last
    while (low < high) {
      const mid = (low + high) >>> 1
      if (draw < cumulative[mid]) high = mid
      else low = mid + 1
    }
    const holding = holdings[low]
    const a = holding.a
    const b = holding.b
    if ((!reserved[a] || a === own0 || a === own1) && (!reserved[b] || b === own0 || b === own1))
      return holding
  }
}

export interface DealSample {
  buckets: Uint8Array
  ranks: () => Uint8Array
}

export function dealSampler(position: BotPosition, random: () => number) {
  const { players, actor, board } = position
  const playerCount = players.length
  const shown = players.map((p) => p.shown.filter((c) => !isWildCard(c)).map(cardIndexOf).filter((id) => id >= 0 && id < 52))
  const own0 = new Int8Array(playerCount).fill(-1)
  const own1 = new Int8Array(playerCount).fill(-1)
  const known = new Uint8Array(52)
  const boardIds = new Int32Array(board.length)
  for (let i = 0; i < board.length; i++) {
    const id = cardIndexOf(board[i])
    boardIds[i] = id
    known[id] = 1
  }
  if (position.deadCards) {
    for (let i = 0; i < position.deadCards.length; i++) known[cardIndexOf(position.deadCards[i])] = 1
  }
  for (let s = 0; s < playerCount; s++) {
    const cards = shown[s]
    if (cards.length > 0) {
      own0[s] = cards[0]
      known[cards[0]] = 1
    }
    if (cards.length > 1) {
      own1[s] = cards[1]
      known[cards[1]] = 1
    }
  }
  const { buckets } = boardMetrics(board)
  const hero0 = cardIndexOf(position.cards[0])
  const hero1 = cardIndexOf(position.cards[1])
  const forecasts = position.reads.filter((read) => read.street !== undefined && board.length < 5)
  const runouts: number[][] = []
  if (forecasts.length) {
    const free: number[] = []
    for (let i = 0; i < 52; i++) if (!known[i] && i !== hero0 && i !== hero1) free.push(i)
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
  const exact = { a: hero0, b: hero1, bucket: 20 }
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
      strengths: boardMetrics(board.slice(0, street)).strengths,
    }))
    const s0 = own0[seat]
    const s1 = own1[seat]
    const hasEvidence = evidenceOnHand.length > 0
    const priorLen = priors.length
    const holdings: Holding[] = []
    for (let index = 0; index < combinations.length; index++) {
      const a = comboA[index]
      const b = comboB[index]
      if (
        (known[a] && a !== s0 && a !== s1) ||
        (known[b] && b !== s0 && b !== s1) ||
        (s0 >= 0 && s0 !== a && s0 !== b) ||
        (s1 >= 0 && s1 !== a && s1 !== b)
      )
        continue
      let logWeight = 0
      // Retain a small fallback mass so conflicting sampled blockers cannot
      // leave a later seat with no available combination.
      if (hasEvidence) {
        const pair = [deck[a], deck[b]]
        for (let e = 0; e < evidenceOnHand.length; e++) {
          if (!evidenceOnHand[e].matches(pair)) {
            logWeight -= 4
            break
          }
        }
      }
      for (let pr = 0; pr < priorLen; pr++) logWeight += priors[pr].weight * (priors[pr].strengths[index] - 0.5)
      holdings.push({ a, b, bucket: buckets[index], weight: Math.exp(2 * logWeight) })
    }
    return distribution(holdings)
  })

  const order: number[] = [actor]
  for (let i = 0; i < playerCount; i++) if (i !== actor && !players[i].folded) order.push(i)
  const orderLen = order.length

  // Reusable scratch buffers for zero-allocation deal sampling and ranking.
  const reserved = new Uint8Array(52)
  const availBuf = new Int32Array(52)
  const evalBuf = new Int32Array(7)
  const seatScores = new Int32Array(orderLen)
  const sortOrder = new Int32Array(orderLen)

  return {
    bucket: exact.bucket,
    next(focused: boolean): DealSample {
      reserved.set(known)
      const future = (focused || hasPublicForecast) && runouts.length
        ? runouts[Math.floor(random() * runouts.length)]
        : undefined
      if (future) for (let i = 0; i < future.length; i++) reserved[future[i]] = 1
      const dealBuckets = new Uint8Array(playerCount)
      const handA = new Uint8Array(playerCount)
      const handB = new Uint8Array(playerCount)
      for (let k = 0; k < orderLen; k++) {
        const seat = order[k]
        const hand = focused && seat === actor ? exact : sample(ranges[seat], reserved, own0[seat], own1[seat], random)
        handA[seat] = hand.a
        handB[seat] = hand.b
        dealBuckets[seat] = hand.bucket
        reserved[hand.a] = 1
        reserved[hand.b] = 1
      }
      let ranks: Uint8Array | undefined
      return {
        buckets: dealBuckets,
        ranks() {
          if (ranks) return ranks
          let len = boardIds.length
          for (let i = 0; i < len; i++) evalBuf[i] = boardIds[i]
          if (future) {
            for (let i = 0; i < future.length; i++) evalBuf[len++] = future[i]
          }
          if (len < 5) {
            let availLen = 0
            for (let i = 0; i < 52; i++) if (!reserved[i]) availBuf[availLen++] = i
            while (len < 5) {
              const idx = Math.floor(random() * availLen)
              evalBuf[len++] = availBuf[idx]
              availBuf[idx] = availBuf[--availLen]
            }
          }
          for (let k = 0; k < orderLen; k++) {
            const seat = order[k]
            evalBuf[5] = handA[seat]
            evalBuf[6] = handB[seat]
            seatScores[k] = scoreIndices(evalBuf, 7)
            sortOrder[k] = k
          }
          // Insertion sort descending by score (orderLen <= 8).
          for (let i = 1; i < orderLen; i++) {
            const cur = sortOrder[i]
            const curScore = seatScores[cur]
            let j = i - 1
            while (j >= 0 && seatScores[sortOrder[j]] < curScore) {
              sortOrder[j + 1] = sortOrder[j]
              j--
            }
            sortOrder[j + 1] = cur
          }
          ranks = new Uint8Array(playerCount)
          for (let i = 0; i < orderLen; i++) {
            const k = sortOrder[i]
            const seat = order[k]
            ranks[seat] = i > 0 && seatScores[k] === seatScores[sortOrder[i - 1]]
              ? ranks[order[sortOrder[i - 1]]]
              : i
          }
          return ranks
        },
      }
    },
  }
}
