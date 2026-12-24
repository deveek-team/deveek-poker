import { RANKS, SUITS, type Card, type Move } from '@deveek/protocol'
import { bettingChoices, owesAction, uncalled, type BettingSeat } from './betting'
import type { RangeAction } from './bot-ranges'
import { cardIndexOf, potLayers, scoreIndices } from './cards'
import {
  POSITION_ZH,
  canonicalHandCode,
  preflopRangeWeights,
  seatPositionName,
  solvePreflopGto,
  type PreflopDecision,
  type PreflopPositionName,
} from './gto-preflop'

export interface GtoPosition {
  players: (BettingSeat & { shown: Card[]; left: boolean })[]
  actor: number
  dealerSeat: number
  smallSeat: number
  bigSeat: number
  cards: Card[]
  board: Card[]
  deadCards?: Card[]
  big: number
  bet: number
  lastRaise: number
  actions: RangeAction[]
}

export interface GtoActionAdvice {
  move: Move
  label: string
  sizeTag?: string
  frequency: number
  evBB?: number
}

export interface GtoAdvice {
  mode: 'preflop-gto' | 'postflop-approx' | 'multiway-approx'
  modeLabel: string
  position: PreflopPositionName
  positionLabel: string
  spotLabel: string
  handCode: string
  equity: number
  potOdds?: number
  effectiveBB: number
  actions: GtoActionAdvice[]
  best: GtoActionAdvice
  summary: string
}

// Precomputed 1,326 2-card combinations (shared, zero-allocation hot loops).
const DECK = [...SUITS].flatMap((suit) => [...RANKS].map((rank) => rank + suit))
const COMBOS = DECK.flatMap((_, a) =>
  DECK.slice(a + 1).map((_, offset) => ({ a, b: a + offset + 1 })),
)
const COMBO_A = Uint8Array.from(COMBOS, (c) => c.a)
const COMBO_B = Uint8Array.from(COMBOS, (c) => c.b)
const COMBO_SUIT_A = Uint8Array.from(COMBOS, (c) => (c.a / 13) | 0)
const COMBO_SUIT_B = Uint8Array.from(COMBOS, (c) => (c.b / 13) | 0)
const COMBO_CODE = COMBOS.map((c) => canonicalHandCode([DECK[c.a], DECK[c.b]]))
const COMBO_RANK_MASK = Uint16Array.from(COMBOS, (c) => {
  const ra = (c.a % 13) + 1
  const rb = (c.b % 13) + 1
  return (1 << ra) | (1 << rb) | (ra === 13 || rb === 13 ? 1 : 0)
})
const POP5 = Uint8Array.from({ length: 32 }, (_, m) =>
  (m & 1) + ((m >>> 1) & 1) + ((m >>> 2) & 1) + ((m >>> 3) & 1) + ((m >>> 4) & 1),
)

function preflopPriorStrength(a: number, b: number) {
  const high = Math.max(a % 13, b % 13)
  const low = Math.min(a % 13, b % 13)
  if (high === low) return 0.56 + high * 0.035
  const suited = ((a / 13) | 0) === ((b / 13) | 0)
  return 0.04 + high * 0.042 + low * 0.018 + Number(suited) * 0.1 + (12 - high + low) * 0.004
}

const PREFLOP_STRENGTHS = Float32Array.from(COMBOS, ({ a, b }) => preflopPriorStrength(a, b))

interface BoardMetricCache {
  strengths: Float32Array
  buckets: Uint8Array // 0..39 (20 strength tiers x 2 draw flags)
}
const boardCache = new Map<string, BoardMetricCache>()
const evalScratch = new Int32Array(7)
const maskScratch = new Uint8Array(52)
const suitScratch = new Uint8Array(4)

function getBoardMetrics(board: readonly Card[]): BoardMetricCache {
  if (!board.length) {
    return {
      strengths: PREFLOP_STRENGTHS,
      buckets: Uint8Array.from(PREFLOP_STRENGTHS, (s) => Math.min(19, Math.floor(s * 20)) * 2),
    }
  }
  const key = board.join('')
  const hit = boardCache.get(key)
  if (hit) return hit

  const boardLen = board.length
  maskScratch.fill(0)
  suitScratch.fill(0)
  let boardRankMask = 0
  for (let i = 0; i < boardLen; i++) {
    const id = cardIndexOf(board[i])
    evalScratch[i] = id
    maskScratch[id] = 1
    suitScratch[(id / 13) | 0]++
    const r = (id % 13) + 1
    boardRankMask |= 1 << r
    if (r === 13) boardRankMask |= 1
  }

  const indices = new Int32Array(COMBOS.length)
  const scores = new Int32Array(COMBOS.length)
  let count = 0
  for (let i = 0; i < COMBOS.length; i++) {
    const a = COMBO_A[i]
    const b = COMBO_B[i]
    if (maskScratch[a] || maskScratch[b]) continue
    evalScratch[boardLen] = a
    evalScratch[boardLen + 1] = b
    indices[count] = i
    scores[count] = scoreIndices(evalScratch, boardLen + 2)
    count++
  }

  const order = new Int32Array(count)
  for (let i = 0; i < count; i++) order[i] = i
  order.sort((x, y) => scores[y] - scores[x])

  const strengths = new Float32Array(COMBOS.length)
  for (let start = 0; start < count; ) {
    const score = scores[order[start]]
    let end = start + 1
    while (end < count && scores[order[end]] === score) end++
    const pct = 1 - (start + end) / (2 * count)
    for (let i = start; i < end; i++) strengths[indices[order[i]]] = pct
    start = end
  }

  const checkDraw = boardLen === 3 || boardLen === 4
  const buckets = new Uint8Array(COMBOS.length)
  for (let i = 0; i < COMBOS.length; i++) {
    const a = COMBO_A[i]
    const b = COMBO_B[i]
    let draw = 0
    if (checkDraw && !maskScratch[a] && !maskScratch[b]) {
      const sa = COMBO_SUIT_A[i]
      const sb = COMBO_SUIT_B[i]
      if (sa === sb ? suitScratch[sa] === 2 : suitScratch[sa] === 3 || suitScratch[sb] === 3) {
        draw = 1
      } else {
        const allMask = boardRankMask | COMBO_RANK_MASK[i]
        for (let shift = 0; shift < 10; shift++) {
          if (POP5[(allMask >>> shift) & 31] === 4 && POP5[(boardRankMask >>> shift) & 31] < 4) {
            draw = 1
            break
          }
        }
      }
    }
    buckets[i] = Math.min(19, Math.floor(strengths[i] * 20)) * 2 + draw
  }

  const entry = { strengths, buckets }
  if (boardCache.size >= 16) boardCache.delete(boardCache.keys().next().value!)
  boardCache.set(key, entry)
  return entry
}

function fmtAmount(amount: number) {
  return amount.toLocaleString('en-US')
}

function positionSeed(pos: GtoPosition): number {
  let h = 2166136261 >>> 0
  const mix = (n: number) => {
    h ^= n >>> 0
    h = Math.imul(h, 16777619) >>> 0
  }
  const mixStr = (s: string) => {
    for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i))
  }
  mix(pos.actor)
  mix(pos.big)
  mix(pos.bet)
  mix(pos.lastRaise)
  for (const c of pos.cards) mixStr(c)
  for (const c of pos.board) mixStr(c)
  for (const p of pos.players) {
    mix(p.seat)
    mix(p.chips)
    mix(p.bet)
    mix(p.invested)
    mix(Number(p.folded))
    for (const c of p.shown) mixStr(c)
  }
  for (const a of pos.actions) {
    mix(a.seat)
    mix(a.street)
    mix(Math.round(a.weight * 1000))
    mix(Number(Boolean(a.raise)))
  }
  return h || 0x9e3779b9
}

function seededRandom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let bits = Math.imul(state ^ (state >>> 15), state | 1)
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61)
    return ((bits ^ (bits >>> 14)) >>> 0) / 2 ** 32
  }
}

function formatMoveLabel(
  move: Move,
  call: number,
  bet: number,
  heroChips: number,
  maxTo: number,
): string {
  switch (move.type) {
    case 'fold':
      return '弃牌'
    case 'check':
      return '过牌'
    case 'call':
      return (call >= heroChips ? '全下 ' : '跟注 ') + fmtAmount(Math.min(call, heroChips))
    case 'raise':
      if (move.to >= maxTo) return '全下 ' + fmtAmount(move.to)
      return (bet ? '加注至 ' : '下注 ') + fmtAmount(move.to)
  }
}

function postflopSizeTag(move: Move, pot: number, bet: number, maxTo: number): string | undefined {
  if (move.type !== 'raise') return undefined
  if (move.to >= maxTo) return '全下'
  if (bet === 0) {
    const pct = Math.round((move.to / Math.max(1, pot)) * 100)
    return `${pct}% 底池`
  }
  const mult = +(move.to / bet).toFixed(1)
  if (mult >= 2 && mult <= 4.5) return `${mult}x 加注`
  const pct = Math.round(((move.to - bet) / Math.max(1, pot + bet)) * 100)
  return `${pct}% 底池`
}

// ---------- Preflop Equity Estimator ----------

function estimatePreflopEquity(
  heroCards: readonly Card[],
  tier: PreflopDecision['opponentRangeTier'],
  seed: number,
): number {
  const hero0 = cardIndexOf(heroCards[0])
  const hero1 = cardIndexOf(heroCards[1])
  const weights = preflopRangeWeights(tier)
  const validA: number[] = []
  const validB: number[] = []
  const cum: number[] = []
  let total = 0
  for (let i = 0; i < COMBOS.length; i++) {
    const a = COMBO_A[i]
    const b = COMBO_B[i]
    if (a === hero0 || a === hero1 || b === hero0 || b === hero1) continue
    const w = weights.get(COMBO_CODE[i]) ?? 0
    if (w <= 0) continue
    validA.push(a)
    validB.push(b)
    total += w
    cum.push(total)
  }
  if (!total) return 0.5

  const rand = seededRandom(seed ^ 0x51f15e)
  const samples = 900
  const avail = new Int32Array(52)
  const heroBuf = new Int32Array(7)
  const oppBuf = new Int32Array(7)
  heroBuf[5] = hero0
  heroBuf[6] = hero1
  let equity = 0

  for (let s = 0; s < samples; s++) {
    const draw = rand() * total
    let lo = 0
    let hi = cum.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (draw < cum[mid]) hi = mid
      else lo = mid + 1
    }
    const oa = validA[lo]
    const ob = validB[lo]
    let n = 0
    for (let c = 0; c < 52; c++) {
      if (c !== hero0 && c !== hero1 && c !== oa && c !== ob) avail[n++] = c
    }
    for (let k = 0; k < 5; k++) {
      const idx = Math.floor(rand() * n)
      const card = avail[idx]
      avail[idx] = avail[--n]
      heroBuf[k] = card
      oppBuf[k] = card
    }
    oppBuf[5] = oa
    oppBuf[6] = ob
    const hs = scoreIndices(heroBuf, 7)
    const os = scoreIndices(oppBuf, 7)
    if (hs > os) equity += 1
    else if (hs === os) equity += 0.5
  }
  return equity / samples
}

// ---------- Pure Postflop CFR+ Solver ----------

interface Seat extends BettingSeat {
  index: number
  left: boolean
}

interface RoundState {
  players: Seat[]
  actor: number
  bet: number
  lastRaise: number
  raises: number
  big: number
  texture: 'dry' | 'wet' | 'turn' | 'river'
}

interface InfoSet {
  regrets: Float64Array
  strategy: Float64Array
  strategySum: Float64Array
}

interface DecisionNode {
  state: RoundState
  moves: Move[]
  info: (InfoSet | undefined)[]
  children: TreeNode[]
}

interface TerminalNode {
  committed: number[]
  pots: { amount: number; eligible: number[] }[]
}

type TreeNode = DecisionNode | TerminalNode

const canAct = (p: BettingSeat) => !p.folded && p.chips > 0
const HERO_EXACT_BUCKET = 40
const BUCKET_SLOTS = 41

function detectPostflopTexture(board: readonly Card[]): {
  texture: RoundState['texture']
  label: string
} {
  const ranks = new Set(board.map((c) => RANKS.indexOf(c[0]) + 2))
  if (ranks.has(14)) ranks.add(1)
  let connected = false
  for (let low = 1; low <= 10; low++) {
    let hit = 0
    for (let r = low; r < low + 5; r++) if (ranks.has(r)) hit++
    if (hit >= 3) {
      connected = true
      break
    }
  }
  const suits = new Map<string, number>()
  for (const c of board) suits.set(c[1], (suits.get(c[1]) ?? 0) + 1)
  const maxSuit = Math.max(...suits.values())
  const paired = new Set(board.map((c) => c[0])).size < board.length
  const wet = maxSuit >= 3 || (board.length === 3 && maxSuit === 2 && connected) || connected
  const textureName =
    maxSuit >= 3 ? '同花面' : paired ? '公对牌面' : wet ? '湿润牌面' : '干燥牌面'

  if (board.length === 5) return { texture: 'river', label: `河牌 · ${textureName}` }
  if (board.length === 4) return { texture: 'turn', label: `转牌 · ${textureName}` }
  return { texture: wet ? 'wet' : 'dry', label: `翻牌 · ${textureName}` }
}

function makeDecision(state: RoundState): DecisionNode {
  const { players, actor, bet, lastRaise, raises, texture } = state
  const p = players[actor]
  if (p.left) return { state, moves: [{ type: 'fold' }], info: new Array(BUCKET_SLOTS), children: [] }
  const opponents = players.filter((q) => q !== p && canAct(q))
  const choices = bettingChoices(p, bet, lastRaise, opponents.length > 0)
  const { call, minTo, maxTo, canRaise } = choices
  const moves: Move[] = call ? [{ type: 'fold' }, { type: 'call' }] : [{ type: 'check' }]

  if (canRaise && raises < 2) {
    const pot = players.reduce((s, q) => s + q.invested, 0) + call
    const effective = Math.max(...opponents.map((q) => q.bet + q.chips))
    const cap = Math.min(maxTo, Math.max(minTo, effective))
    let targets: number[]
    if (bet === 0) {
      if (texture === 'dry') targets = [pot * 0.33, pot * 0.75]
      else if (texture === 'wet') targets = [pot * 0.5, pot * 0.85]
      else if (texture === 'turn') targets = [pot * 0.5, pot * 1.0]
      else targets = [pot * 0.33, pot * 0.75, pot * 1.25]
    } else {
      targets = [Math.max(minTo, bet * 2.5), bet + pot * 0.75]
    }
    const spr = (cap - bet) / Math.max(1, pot)
    if (spr <= (texture === 'river' ? 1.5 : 1.25)) targets.push(cap)

    const unique: number[] = []
    for (const raw of targets) {
      const to = Math.min(cap, Math.max(minTo, Math.round(raw)))
      // Merge nearly identical bet sizes (within 10%) to keep the tree clean.
      if (!unique.some((prev) => Math.abs(prev - to) <= Math.max(state.big * 0.5, prev * 0.1))) {
        unique.push(to)
      }
    }
    unique.sort((a, b) => a - b)
    for (const to of unique) moves.push({ type: 'raise', to })
  }
  return { state, moves, info: new Array(BUCKET_SLOTS), children: [] }
}

function transition(node: DecisionNode, move: Move): TreeNode {
  const { actor, big, texture } = node.state
  let { bet, lastRaise, raises } = node.state
  const players = node.state.players.map((p) => ({ ...p }))
  const p = players[actor]
  if (move.type === 'fold') p.folded = true
  if (move.type === 'call' || move.type === 'raise') {
    const amount = move.type === 'raise' ? move.to - p.bet : Math.min(p.chips, bet - p.bet)
    p.chips -= amount
    p.bet += amount
    p.invested += amount
    if (move.type === 'raise') {
      lastRaise = Math.max(lastRaise, p.bet - bet)
      bet = p.bet
      raises++
    }
  }
  p.actedAt = bet
  const live = players.filter((q) => !q.folded)
  if (live.length > 1) {
    const ableCount = live.filter(canAct).length
    if (ableCount === 1) bet = Math.max(...live.map((q) => q.bet))
    for (let offset = 1; offset <= players.length; offset++) {
      const next = (actor + offset) % players.length
      if (canAct(players[next]) && owesAction(players[next], bet, ableCount)) {
        return makeDecision({ players, actor: next, bet, lastRaise, raises, big, texture })
      }
    }
  }
  const { top, excess } = uncalled(players)
  top.invested -= excess
  return {
    committed: players.map((q) => q.invested),
    pots: potLayers(players).map(({ amount, eligible }) => ({
      amount,
      eligible: eligible.map((q) => q.index),
    })),
  }
}

interface Holding {
  a: number
  b: number
  bucket: number
  weight: number
}

interface RangeDist {
  holdings: Holding[]
  cumulative: Float64Array
  total: number
}

function buildDist(holdings: Holding[]): RangeDist {
  let total = 0
  const cumulative = new Float64Array(holdings.length)
  for (let i = 0; i < holdings.length; i++) cumulative[i] = total += holdings[i].weight
  return { holdings, cumulative, total }
}

function sampleHolding(
  range: RangeDist,
  reserved: Uint8Array,
  own0: number,
  own1: number,
  rand: () => number,
): Holding {
  const { holdings, cumulative, total } = range
  const last = holdings.length - 1
  for (let tries = 0; tries < 64; tries++) {
    const draw = rand() * total
    let lo = 0
    let hi = last
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (draw < cumulative[mid]) hi = mid
      else lo = mid + 1
    }
    const h = holdings[lo]
    if ((!reserved[h.a] || h.a === own0 || h.a === own1) && (!reserved[h.b] || h.b === own0 || h.b === own1)) {
      return h
    }
  }
  // Fallback scan guarantees termination even under extreme blocker overlap.
  for (let i = 0; i < holdings.length; i++) {
    const h = holdings[i]
    if ((!reserved[h.a] || h.a === own0 || h.a === own1) && (!reserved[h.b] || h.b === own0 || h.b === own1)) {
      return h
    }
  }
  return holdings[0]
}

interface SampledDeal {
  buckets: Uint8Array
  ranks: () => Uint8Array
}

function buildPostflopSampler(pos: GtoPosition, rand: () => number) {
  const { players, actor, board } = pos
  const n = players.length
  const shown = players.map((p) => p.shown.map(cardIndexOf))
  const own0 = new Int8Array(n).fill(-1)
  const own1 = new Int8Array(n).fill(-1)
  const known = new Uint8Array(52)
  const boardIds = new Int32Array(board.length)
  for (let i = 0; i < board.length; i++) {
    const id = cardIndexOf(board[i])
    boardIds[i] = id
    known[id] = 1
  }
  if (pos.deadCards) {
    for (const c of pos.deadCards) known[cardIndexOf(c)] = 1
  }
  for (let s = 0; s < n; s++) {
    if (shown[s].length > 0) {
      own0[s] = shown[s][0]
      known[own0[s]] = 1
    }
    if (shown[s].length > 1) {
      own1[s] = shown[s][1]
      known[own1[s]] = 1
    }
  }

  const { buckets } = getBoardMetrics(board)
  const hero0 = cardIndexOf(pos.cards[0])
  const hero1 = cardIndexOf(pos.cards[1])
  const exact: Holding = { a: hero0, b: hero1, bucket: HERO_EXACT_BUCKET, weight: 1 }

  const ranges = players.map((p, seat) => {
    if (p.folded) return buildDist([])
    // Pure range prior derived only from public betting actions within this hand.
    const evidence = new Map<number, number>()
    for (const action of pos.actions) {
      if (action.seat === p.seat) {
        evidence.set(action.street, Math.max(evidence.get(action.street) ?? 0, action.weight))
      }
    }
    const priors = [...evidence].map(([street, weight]) => ({
      weight,
      strengths: getBoardMetrics(board.slice(0, street)).strengths,
    }))
    const s0 = own0[seat]
    const s1 = own1[seat]
    const holdings: Holding[] = []
    for (let idx = 0; idx < COMBOS.length; idx++) {
      const a = COMBO_A[idx]
      const b = COMBO_B[idx]
      if (
        (known[a] && a !== s0 && a !== s1) ||
        (known[b] && b !== s0 && b !== s1) ||
        (s0 >= 0 && s0 !== a && s0 !== b) ||
        (s1 >= 0 && s1 !== a && s1 !== b)
      ) {
        continue
      }
      let logWeight = 0
      for (let pr = 0; pr < priors.length; pr++) {
        logWeight += priors[pr].weight * (priors[pr].strengths[idx] - 0.5)
      }
      holdings.push({ a, b, bucket: buckets[idx], weight: Math.exp(1.8 * logWeight) })
    }
    return buildDist(holdings)
  })

  const order: number[] = [actor]
  for (let i = 0; i < n; i++) if (i !== actor && !players[i].folded) order.push(i)
  const orderLen = order.length

  const reserved = new Uint8Array(52)
  const availBuf = new Int32Array(52)
  const evalBuf = new Int32Array(7)
  const seatScores = new Int32Array(orderLen)
  const sortOrder = new Int32Array(orderLen)

  function next(focused: boolean): SampledDeal {
    reserved.set(known)
    const dealBuckets = new Uint8Array(n)
    const handA = new Uint8Array(n)
    const handB = new Uint8Array(n)
    for (let k = 0; k < orderLen; k++) {
      const seat = order[k]
      const hand =
        focused && seat === actor ? exact : sampleHolding(ranges[seat], reserved, own0[seat], own1[seat], rand)
      handA[seat] = hand.a
      handB[seat] = hand.b
      dealBuckets[seat] = hand.bucket
      reserved[hand.a] = 1
      reserved[hand.b] = 1
    }
    let cachedRanks: Uint8Array | undefined
    return {
      buckets: dealBuckets,
      ranks() {
        if (cachedRanks) return cachedRanks
        let len = boardIds.length
        for (let i = 0; i < len; i++) evalBuf[i] = boardIds[i]
        if (len < 5) {
          let availLen = 0
          for (let i = 0; i < 52; i++) if (!reserved[i]) availBuf[availLen++] = i
          while (len < 5) {
            const pick = Math.floor(rand() * availLen)
            evalBuf[len++] = availBuf[pick]
            availBuf[pick] = availBuf[--availLen]
          }
        }
        for (let k = 0; k < orderLen; k++) {
          const seat = order[k]
          evalBuf[5] = handA[seat]
          evalBuf[6] = handB[seat]
          seatScores[k] = scoreIndices(evalBuf, 7)
          sortOrder[k] = k
        }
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
        cachedRanks = new Uint8Array(n)
        for (let i = 0; i < orderLen; i++) {
          const k = sortOrder[i]
          const seat = order[k]
          cachedRanks[seat] =
            i > 0 && seatScores[k] === seatScores[sortOrder[i - 1]]
              ? cachedRanks[order[sortOrder[i - 1]]]
              : i
        }
        return cachedRanks
      },
    }
  }

  // Exact river heads-up equity or Monte Carlo equity vs opponent range(s).
  function computeEquity(): number {
    if (board.length === 5 && orderLen === 2) {
      const oppSeat = order[1]
      const oppRange = ranges[oppSeat].holdings
      for (let i = 0; i < 5; i++) evalBuf[i] = boardIds[i]
      evalBuf[5] = hero0
      evalBuf[6] = hero1
      const heroScore = scoreIndices(evalBuf, 7)
      let weightedWin = 0
      let totalWeight = 0
      for (let i = 0; i < oppRange.length; i++) {
        const h = oppRange[i]
        if (h.a === hero0 || h.a === hero1 || h.b === hero0 || h.b === hero1) continue
        evalBuf[5] = h.a
        evalBuf[6] = h.b
        const os = scoreIndices(evalBuf, 7)
        totalWeight += h.weight
        if (heroScore > os) weightedWin += h.weight
        else if (heroScore === os) weightedWin += h.weight * 0.5
      }
      return totalWeight > 0 ? weightedWin / totalWeight : 0.5
    }

    const eqSamples = 1200
    let eqSum = 0
    for (let s = 0; s < eqSamples; s++) {
      const deal = next(true)
      const ranks = deal.ranks()
      const myRank = ranks[actor]
      if (myRank === 0) {
        let ties = 0
        for (let k = 0; k < orderLen; k++) if (ranks[order[k]] === 0) ties++
        eqSum += 1 / ties
      }
    }
    return eqSum / eqSamples
  }

  return { next, computeEquity, liveCount: orderLen }
}

function terminalPayoff(node: TerminalNode, deal: SampledDeal, seat: number): number {
  let value = -node.committed[seat]
  const pots = node.pots
  let ranks: Uint8Array | undefined
  for (let p = 0; p < pots.length; p++) {
    const { amount, eligible } = pots[p]
    let inPot = false
    for (let e = 0; e < eligible.length; e++) {
      if (eligible[e] === seat) {
        inPot = true
        break
      }
    }
    if (!inPot) continue
    if (eligible.length === 1) {
      value += amount
      continue
    }
    if (!ranks) ranks = deal.ranks()
    const myRank = ranks[seat]
    let ties = 0
    let before = 0
    let beaten = false
    for (let e = 0; e < eligible.length; e++) {
      const rival = eligible[e]
      const r = ranks[rival]
      if (r < myRank) {
        beaten = true
        break
      }
      if (r === myRank) {
        ties++
        if (rival < seat) before++
      }
    }
    if (!beaten) value += Math.floor(amount / ties) + Number(before < amount % ties)
  }
  return value
}

function getInfo(node: DecisionNode, bucket: number): InfoSet {
  let info = node.info[bucket]
  if (!info) {
    const size = node.moves.length
    info = {
      regrets: new Float64Array(size),
      strategy: new Float64Array(size).fill(1 / size),
      strategySum: new Float64Array(size),
    }
    node.info[bucket] = info
  }
  return info
}

function updateRegretMatching(info: InfoSet) {
  const { regrets, strategy } = info
  let sum = 0
  for (let i = 0; i < regrets.length; i++) sum += regrets[i]
  if (sum <= 0) {
    strategy.fill(1 / strategy.length)
    return
  }
  const inv = 1 / sum
  for (let i = 0; i < strategy.length; i++) strategy[i] = regrets[i] * inv
}

function averageStrategyOf(info: InfoSet): Float64Array {
  const { strategySum, strategy } = info
  let sum = 0
  for (let i = 0; i < strategySum.length; i++) sum += strategySum[i]
  if (sum <= 0) return strategy
  const out = new Float64Array(strategySum.length)
  const inv = 1 / sum
  for (let i = 0; i < out.length; i++) out[i] = strategySum[i] * inv
  return out
}

function drawFrom(probs: Float64Array, roll: number): number {
  let last = 0
  for (let i = 0; i < probs.length; i++) {
    if (probs[i] > 0) last = i
    roll -= probs[i]
    if (roll < 0) return i
  }
  return last
}

const depthScratch: Float64Array[] = []
function scratchAt(depth: number, size: number) {
  let buf = depthScratch[depth]
  if (!buf || buf.length < size) {
    buf = new Float64Array(Math.max(size, 8))
    depthScratch[depth] = buf
  }
  return buf
}

// External-sampling CFR+ with linear averaging.
function traverseCfrPlus(
  node: TreeNode,
  deal: SampledDeal,
  traverser: number,
  weight: number,
  rand: () => number,
  depth = 0,
): number {
  if ('pots' in node) return terminalPayoff(node, deal, traverser)
  const { actor } = node.state
  const moveCount = node.moves.length
  if (moveCount === 1) {
    const child = (node.children[0] ??= transition(node, node.moves[0]))
    return traverseCfrPlus(child, deal, traverser, weight, rand, depth + 1)
  }
  const info = getInfo(node, deal.buckets[actor])
  const { regrets, strategy, strategySum } = info
  if (actor !== traverser) {
    const pick = drawFrom(strategy, rand())
    const child = (node.children[pick] ??= transition(node, node.moves[pick]))
    return traverseCfrPlus(child, deal, traverser, weight, rand, depth + 1)
  }
  const values = scratchAt(depth, moveCount)
  let expected = 0
  for (let i = 0; i < moveCount; i++) {
    const child = (node.children[i] ??= transition(node, node.moves[i]))
    const v = traverseCfrPlus(child, deal, traverser, weight, rand, depth + 1)
    values[i] = v
    expected += strategy[i] * v
  }
  if (weight > 0) {
    for (let i = 0; i < moveCount; i++) strategySum[i] += weight * strategy[i]
  }
  // CFR+: floor instantaneous cumulative regret at 0.
  for (let i = 0; i < moveCount; i++) {
    const next = regrets[i] + (values[i] - expected)
    regrets[i] = next > 0 ? next : 0
  }
  updateRegretMatching(info)
  return expected
}

// Evaluate expected value of a fixed child node under converged average strategies.
function evaluateNode(node: TreeNode, deal: SampledDeal, heroSeat: number, rand: () => number): number {
  if ('pots' in node) return terminalPayoff(node, deal, heroSeat)
  const { actor } = node.state
  const moveCount = node.moves.length
  if (moveCount === 1) {
    const child = (node.children[0] ??= transition(node, node.moves[0]))
    return evaluateNode(child, deal, heroSeat, rand)
  }
  const info = node.info[deal.buckets[actor]]
  const probs = info ? averageStrategyOf(info) : new Float64Array(moveCount).fill(1 / moveCount)
  const pick = drawFrom(probs, rand())
  const child = (node.children[pick] ??= transition(node, node.moves[pick]))
  return evaluateNode(child, deal, heroSeat, rand)
}

function summarizePostflop(
  best: GtoActionAdvice,
  equity: number,
  potOdds: number | undefined,
  call: number,
  liveCount: number,
): string {
  const eqPct = Math.round(equity * 100)
  const poPct = potOdds !== undefined ? Math.round(potOdds * 100) : undefined
  const multi = liveCount >= 3 ? '多人底池下' : ''
  if (best.move.type === 'fold') {
    return `${multi}估算胜率 ${eqPct}% 低于底池赔率 ${poPct}%，建议弃牌止损。`
  }
  if (best.move.type === 'call') {
    if (poPct !== undefined && equity >= (potOdds ?? 0) + 0.08) {
      return `${multi}估算胜率 ${eqPct}% 高于所需赔率 ${poPct}%，适合跟注抓诈唬或控池。`
    }
    return `${multi}估算胜率 ${eqPct}% 满足底池赔率 ${poPct}%，推荐平稳跟注。`
  }
  if (best.move.type === 'check') {
    if (best.frequency < 0.7) {
      return `${multi}中等局面适合混合策略，以过牌控池为主、适度下注平衡范围。`
    }
    if (equity >= 0.65) {
      return `${multi}估算胜率 ${eqPct}%，推荐过牌保护过牌范围并诱导对手下注。`
    }
    return `${multi}当前胜率 ${eqPct}%，过牌免费看牌控制底池规模。`
  }
  // Bet or Raise
  if (call > 0) {
    if (equity >= 0.6) return `${multi}估算胜率 ${eqPct}% 明显领先，推荐加注建立价值底池。`
    return `${multi}结合听牌潜力与弃牌率，推荐半诈唬加注施压对手。`
  }
  if (equity >= 0.62) {
    return `${multi}估算胜率 ${eqPct}% 占优，推荐${best.sizeTag ? ` ${best.sizeTag} ` : ''}下注拿取价值。`
  }
  if (best.frequency < 0.7) {
    return `${multi}牌力处于边界，建议混合下注与过牌保持范围平衡。`
  }
  return `${multi}利用牌面与范围优势主动下注，向对手弱牌施加弃牌压力。`
}

function solvePostflopGto(pos: GtoPosition): GtoAdvice {
  const players: Seat[] = pos.players.map((p, index) => ({ ...p, index }))
  const { actor, bet, lastRaise, big, board } = pos
  const hero = players[actor]
  const position = seatPositionName(players.length, actor)
  const handCode = canonicalHandCode(pos.cards)
  const opponents = players.filter((q) => q !== hero && canAct(q))
  const liveOpponents = players.filter((q) => q !== hero && !q.folded)
  const choices = bettingChoices(hero, bet, lastRaise, opponents.length > 0)
  const { call, maxTo } = choices
  const heroStack = hero.bet + hero.chips
  const maxOppStack = liveOpponents.length
    ? Math.max(...liveOpponents.map((p) => p.bet + p.chips))
    : heroStack
  const effectiveBB = Math.max(1, Math.round((Math.min(heroStack, maxOppStack) / big) * 10) / 10)
  const pot = players.reduce((s, p) => s + p.invested, 0)
  const callCost = Math.min(hero.chips, call)
  const potOdds = call > 0 ? callCost / Math.max(1, pot + callCost) : undefined

  const { texture, label: textureLabel } = detectPostflopTexture(board)
  const seed = positionSeed(pos)
  const rand = seededRandom(seed)
  const sampler = buildPostflopSampler(pos, rand)
  const liveCount = sampler.liveCount
  const multiway = liveCount >= 3

  const root = makeDecision({ players, actor, bet, lastRaise, raises: 0, big, texture })
  const equity = sampler.computeEquity()
  const spotLabel = `${multiway ? `${liveCount} 人底池` : '单挑'} · ${textureLabel}`

  // Only one legal move (e.g. forced check or fold).
  if (root.moves.length === 1) {
    const only: GtoActionAdvice = {
      move: root.moves[0],
      label: formatMoveLabel(root.moves[0], call, bet, hero.chips, maxTo),
      sizeTag: postflopSizeTag(root.moves[0], pot, bet, maxTo),
      frequency: 1,
      evBB: root.moves[0].type === 'fold' ? 0 : undefined,
    }
    return {
      mode: multiway ? 'multiway-approx' : 'postflop-approx',
      modeLabel: multiway ? '多人近似 GTO' : '翻后近似 GTO',
      position,
      positionLabel: POSITION_ZH[position],
      spotLabel,
      handCode,
      equity,
      potOdds,
      effectiveBB,
      actions: [only],
      best: only,
      summary: summarizePostflop(only, equity, potOdds, call, liveCount),
    }
  }

  // Exact/direct terminal comparison when calling closes all action against an all-in.
  if (
    root.moves.length === 2 &&
    root.moves[1].type === 'call' &&
    players.some((q) => !q.folded && !q.chips && q.bet === bet)
  ) {
    const called = transition(root, root.moves[1])
    if ('pots' in called) {
      const trials = 1600
      let callGain = 0
      for (let i = 0; i < trials; i++) {
        callGain += terminalPayoff(called, sampler.next(true), actor) + hero.invested
      }
      const evBB = Math.round((callGain / trials / big) * 10) / 10
      let callFreq: number
      if (evBB >= 0.15) callFreq = 1
      else if (evBB <= -0.15) callFreq = 0
      else callFreq = Math.min(0.85, Math.max(0.15, 0.5 + evBB * 2.5))

      const raw: GtoActionAdvice[] = [
        {
          move: root.moves[1],
          label: formatMoveLabel(root.moves[1], call, bet, hero.chips, maxTo),
          frequency: callFreq,
          evBB,
        },
        {
          move: root.moves[0],
          label: formatMoveLabel(root.moves[0], call, bet, hero.chips, maxTo),
          frequency: 1 - callFreq,
          evBB: 0,
        },
      ]
      for (const a of raw) if (a.frequency < 0.02) a.frequency = 0
      const total = raw.reduce((s, a) => s + a.frequency, 0)
      for (const a of raw) a.frequency = total > 0 ? a.frequency / total : 0.5
      const actions = raw.sort((a, b) => b.frequency - a.frequency || (b.evBB ?? -999) - (a.evBB ?? -999))
      const best = actions[0]
      return {
        mode: multiway ? 'multiway-approx' : 'postflop-approx',
        modeLabel: multiway ? '多人近似 GTO' : '翻后近似 GTO',
        position,
        positionLabel: POSITION_ZH[position],
        spotLabel,
        handCode,
        equity,
        potOdds,
        effectiveBB,
        actions,
        best,
        summary: summarizePostflop(best, equity, potOdds, call, liveCount),
      }
    }
  }

  // Run CFR+ with linear averaging.
  const traversers = players.filter((p) => canAct(p) && !p.left)
  const iterations = multiway ? 2800 : board.length === 5 ? 5000 : 4000
  const warmup = Math.floor(iterations * 0.2)
  let oppCursor = 0
  for (let i = 0; i < iterations; i++) {
    const focused = (i & 1) === 1
    const deal = sampler.next(focused)
    const weight = i >= warmup ? i - warmup + 1 : 0
    const seat = focused ? actor : traversers[oppCursor++ % traversers.length].index
    traverseCfrPlus(root, deal, seat, weight, rand)
  }

  const heroInfo = getInfo(root, HERO_EXACT_BUCKET)
  const rawProbs = averageStrategyOf(heroInfo)

  // Compute incremental EV (in BB relative to folding = 0) for every root move.
  const evalRand = seededRandom(seed ^ 0xa5a5a5a5)
  const evalSampler = buildPostflopSampler(pos, evalRand)
  const evTrials = 900
  const evs = root.moves.map((move, idx) => {
    if (move.type === 'fold') return 0
    const child = (root.children[idx] ??= transition(root, move))
    let totalGain = 0
    for (let t = 0; t < evTrials; t++) {
      totalGain += evaluateNode(child, evalSampler.next(true), actor, evalRand) + hero.invested
    }
    return Math.round((totalGain / evTrials / big) * 10) / 10
  })

  // Zero out sub-3% noise while keeping legal alternatives so players can compare EVs.
  const combined: GtoActionAdvice[] = root.moves.map((move, i) => ({
    move,
    label: formatMoveLabel(move, call, bet, hero.chips, maxTo),
    sizeTag: postflopSizeTag(move, pot, bet, maxTo),
    frequency: call === 0 && move.type === 'fold' ? 0 : rawProbs[i],
    evBB: evs[i],
  }))

  let keptSum = 0
  for (const item of combined) {
    if (item.frequency < 0.03) item.frequency = 0
    else keptSum += item.frequency
  }
  if (keptSum <= 0) {
    const fallback = combined.reduce((a, b) => ((b.evBB ?? -999) > (a.evBB ?? -999) ? b : a))
    fallback.frequency = 1
  } else {
    for (const item of combined) item.frequency /= keptSum
  }

  // Keep only legal non-fold moves when check is free, sorted by frequency then EV.
  const visible = combined
    .filter((a) => !(call === 0 && a.move.type === 'fold'))
    .sort((a, b) => b.frequency - a.frequency || (b.evBB ?? -999) - (a.evBB ?? -999))
  const best = visible[0]

  return {
    mode: multiway ? 'multiway-approx' : 'postflop-approx',
    modeLabel: multiway ? '多人近似 GTO' : '翻后近似 GTO',
    position,
    positionLabel: POSITION_ZH[position],
    spotLabel,
    handCode,
    equity,
    potOdds,
    effectiveBB,
    actions: visible,
    best,
    summary: summarizePostflop(best, equity, potOdds, call, liveCount),
  }
}

export function analyzeGto(pos: GtoPosition): GtoAdvice {
  if (pos.board.length > 0) return solvePostflopGto(pos)

  const { players, actor, cards, big, bet, lastRaise, actions } = pos
  const hero = players[actor]
  const opponents = players.filter((p, i) => i !== actor && !p.folded && p.chips > 0)
  const choices = bettingChoices(hero, bet, lastRaise, opponents.length > 0)
  const { call, maxTo } = choices
  const pot = players.reduce((s, p) => s + p.invested, 0)
  const callCost = Math.min(hero.chips, call)
  const potOdds = call > 0 ? callCost / Math.max(1, pot + callCost) : undefined

  const seed = positionSeed(pos)
  const equityCache = new Map<PreflopDecision['opponentRangeTier'], number>()
  const getEquity = (tier: PreflopDecision['opponentRangeTier']) => {
    let eq = equityCache.get(tier)
    if (eq === undefined) {
      eq = estimatePreflopEquity(cards, tier, seed)
      equityCache.set(tier, eq)
    }
    return eq
  }

  const decision = solvePreflopGto(
    { players, actor, cards, big, bet, lastRaise, actions },
    getEquity,
  )
  const equity = getEquity(decision.opponentRangeTier)
  const adviceActions: GtoActionAdvice[] = decision.actions.map(({ move, sizeTag, frequency }) => ({
    move,
    label: formatMoveLabel(move, call, bet, hero.chips, maxTo),
    sizeTag,
    frequency,
  }))

  return {
    mode: 'preflop-gto',
    modeLabel: '翻前 GTO',
    position: decision.position,
    positionLabel: POSITION_ZH[decision.position],
    spotLabel: decision.spotLabel,
    handCode: decision.handCode,
    equity,
    potOdds,
    effectiveBB: decision.effectiveBB,
    actions: adviceActions,
    best: adviceActions[0],
    summary: decision.summary,
  }
}
