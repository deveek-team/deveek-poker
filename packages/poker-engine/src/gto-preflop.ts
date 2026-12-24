import { RANKS, type Card, type Move } from '@deveek/protocol'
import { bettingChoices, type BettingSeat } from './betting'
import type { RangeAction } from './bot-ranges'
import { BOT_STYLES, type ActionFrequency, type BotProfile } from './bot-styles'

export type PreflopPositionName =
  | 'UTG'
  | 'UTG+1'
  | 'LJ'
  | 'HJ'
  | 'CO'
  | 'BTN'
  | 'SB'
  | 'BB'
  | 'BTN/SB'

export const POSITION_ZH: Record<PreflopPositionName, string> = {
  UTG: 'UTG（枪口位）',
  'UTG+1': 'UTG+1（枪口+1）',
  LJ: 'LJ（前中位）',
  HJ: 'HJ（中后位）',
  CO: 'CO（关煞位）',
  BTN: 'BTN（庄位）',
  SB: 'SB（小盲）',
  BB: 'BB（大盲）',
  'BTN/SB': 'BTN/SB（单挑庄位）',
}

// Players array is ordered clockwise starting immediately after the dealer
// (matching Table.after(dealer)).
const SEAT_MAPS: Record<number, readonly PreflopPositionName[]> = {
  2: ['BB', 'BTN/SB'],
  3: ['SB', 'BB', 'BTN'],
  4: ['SB', 'BB', 'CO', 'BTN'],
  5: ['SB', 'BB', 'HJ', 'CO', 'BTN'],
  6: ['SB', 'BB', 'UTG', 'HJ', 'CO', 'BTN'],
  7: ['SB', 'BB', 'UTG', 'LJ', 'HJ', 'CO', 'BTN'],
  8: ['SB', 'BB', 'UTG', 'UTG+1', 'LJ', 'HJ', 'CO', 'BTN'],
}

export function seatPositionName(playerCount: number, indexFromDealerLeft: number): PreflopPositionName {
  const map = SEAT_MAPS[Math.min(8, Math.max(2, playerCount))]
  return map[indexFromDealerLeft] ?? 'UTG'
}

// Canonical 169-hand code like "AKs", "QQ", "72o".
export function canonicalHandCode(cards: readonly Card[]): string {
  const r0 = RANKS.indexOf(cards[0][0])
  const r1 = RANKS.indexOf(cards[1][0])
  const hi = Math.max(r0, r1)
  const lo = Math.min(r0, r1)
  const a = RANKS[hi]
  const b = RANKS[lo]
  if (hi === lo) return a + b
  return a + b + (cards[0][1] === cards[1][1] ? 's' : 'o')
}

export function allHandCodes(): string[] {
  const codes: string[] = []
  for (let hi = 12; hi >= 0; hi--) {
    for (let lo = hi; lo >= 0; lo--) {
      if (hi === lo) codes.push(RANKS[hi] + RANKS[lo])
      else {
        codes.push(RANKS[hi] + RANKS[lo] + 's')
        codes.push(RANKS[hi] + RANKS[lo] + 'o')
      }
    }
  }
  return codes
}

type RangeMap = Map<string, number>

function parseRange(spec: string): RangeMap {
  const map: RangeMap = new Map()
  if (!spec.trim()) return map
  for (const raw of spec.split(',')) {
    const token = raw.trim()
    if (!token) continue
    const [expr, wStr] = token.split(':')
    const weight = wStr !== undefined ? Number(wStr) : 1
    if (expr.includes('-')) {
      const [start, end] = expr.split('-')
      expandSpan(start, end, weight, map)
    } else if (expr.endsWith('+')) {
      expandPlus(expr.slice(0, -1), weight, map)
    } else {
      map.set(expr, weight)
    }
  }
  return map
}

function expandPlus(base: string, weight: number, map: RangeMap) {
  const r0 = RANKS.indexOf(base[0])
  const r1 = RANKS.indexOf(base[1])
  const suffix = base[2] ?? ''
  if (r0 === r1) {
    for (let r = r0; r <= 12; r++) map.set(RANKS[r] + RANKS[r], weight)
  } else {
    for (let r = r1; r < r0; r++) map.set(RANKS[r0] + RANKS[r] + suffix, weight)
  }
}

function expandSpan(start: string, end: string, weight: number, map: RangeMap) {
  const s0 = RANKS.indexOf(start[0])
  const s1 = RANKS.indexOf(start[1])
  const e0 = RANKS.indexOf(end[0])
  const e1 = RANKS.indexOf(end[1])
  const suffix = start[2] ?? end[2] ?? ''
  if (s0 === s1 && e0 === e1) {
    const lo = Math.min(s0, e0)
    const hi = Math.max(s0, e0)
    for (let r = lo; r <= hi; r++) map.set(RANKS[r] + RANKS[r], weight)
    return
  }
  if (s0 === e0) {
    const lo = Math.min(s1, e1)
    const hi = Math.max(s1, e1)
    for (let r = lo; r <= hi; r++) map.set(RANKS[s0] + RANKS[r] + suffix, weight)
    return
  }
  // Diagonal suited connector span like T9s-54s
  const gap = s0 - s1
  const lo = Math.min(s1, e1)
  const hi = Math.max(s1, e1)
  for (let r = lo; r <= hi; r++) map.set(RANKS[r + gap] + RANKS[r] + suffix, weight)
}

function mergeRanges(...maps: RangeMap[]): RangeMap {
  const out: RangeMap = new Map()
  for (const m of maps) {
    for (const [k, v] of m) out.set(k, Math.max(out.get(k) ?? 0, v))
  }
  return out
}

// Standard 100 BB NLHE GTO RFI (Raise First In) opening ranges by position.
const RFI_RANGES: Record<Exclude<PreflopPositionName, 'BB'>, RangeMap> = {
  UTG: parseRange(
    '77+, ATs+, A5s, KJs+, QJs, JTs, T9s, AJo+, KQo, ' +
      '66:0.75, 55:0.35, A9s:0.55, A4s:0.45, KTs:0.8, QTs:0.55, 98s:0.4, ATo:0.3',
  ),
  'UTG+1': parseRange(
    '66+, A9s+, A5s-A4s, KTs+, QTs+, JTs, T9s, AJo+, KQo, ' +
      '55:0.7, 44:0.3, A8s:0.4, K9s:0.45, J9s:0.4, 98s:0.65, 87s:0.35, ATo:0.55, KJo:0.4',
  ),
  LJ: parseRange(
    '55+, A8s+, A5s-A3s, K9s+, QTs+, JTs, T9s, 98s, ATo+, KJo+, ' +
      '44:0.65, 33:0.3, A7s-A6s:0.45, A2s:0.4, Q9s:0.55, J9s:0.6, T8s:0.4, 87s:0.65, 76s:0.45, QJo:0.5',
  ),
  HJ: parseRange(
    '44+, A2s+, K9s+, Q9s+, J9s+, T9s, 98s, 87s, ATo+, KJo+, QJo, ' +
      '33:0.65, 22:0.4, K8s-K7s:0.45, T8s:0.65, 97s:0.35, 76s:0.75, 65s:0.6, 54s:0.4, A9o:0.35, KTo:0.55, QTo:0.35, JTo:0.35',
  ),
  CO: parseRange(
    '22+, A2s+, K7s+, Q8s+, J8s+, T8s+, 98s, 87s, 76s, 65s, A9o+, KTo+, QTo+, JTo, ' +
      'K6s-K4s:0.55, K3s-K2s:0.25, Q7s-Q6s:0.4, J7s:0.35, 97s:0.65, 86s:0.55, 75s:0.45, 54s:0.7, A8o:0.45, A5o:0.35, K9o:0.4, Q9o:0.3, J9o:0.3',
  ),
  BTN: parseRange(
    '22+, A2s+, K2s+, Q5s+, J7s+, T7s+, 96s+, 86s+, 75s+, 64s+, 54s, A4o+, K9o+, Q9o+, J9o+, T9o, ' +
      'Q4s-Q2s:0.65, J6s-J4s:0.45, T6s:0.45, 85s:0.45, 74s:0.35, 53s:0.55, 43s:0.5, A3o-A2o:0.7, K8o-K7o:0.5, Q8o:0.4, J8o:0.4, T8o:0.4, 98o:0.55, 87o:0.35',
  ),
  SB: parseRange(
    '22+, A2s+, K2s+, Q6s+, J7s+, T7s+, 97s+, 86s+, 76s, 65s, 54s, A7o+, A5o, K9o+, Q9o+, J9o+, T9o, ' +
      'Q5s-Q3s:0.5, J6s:0.4, T6s:0.35, 96s:0.45, 75s:0.55, 64s:0.45, 53s:0.35, A6o:0.5, A4o-A3o:0.45, K8o:0.45, Q8o:0.3, J8o:0.3, 98o:0.4',
  ),
  'BTN/SB': parseRange(
    '22+, A2s+, K2s+, Q2s+, J2s+, T2s+, 92s+, 83s+, 73s+, 63s+, 52s+, 43s, ' +
      'A2o+, K2o+, Q4o+, J6o+, T6o+, 96o+, 86o+, 75o+, 65o, 54o, ' +
      '82s:0.6, 72s:0.5, 62s:0.5, 42s:0.55, 32s:0.4, Q3o-Q2o:0.65, J5o-J4o:0.6, T5o:0.5, 95o:0.45, 85o:0.5, 74o:0.35, 64o:0.45, 53o:0.35',
  ),
}

// SB unopened limp-complete hands (mixed with raise/fold in GTO SB play).
const SB_LIMP_MIX = parseRange(
  'Q5s-Q2s:0.35, J6s-J4s:0.35, T6s:0.35, 96s:0.3, 85s:0.35, 75s:0.3, 64s:0.3, 53s:0.3, 43s:0.35, ' +
    'A6o-A2o:0.3, K8o-K6o:0.3, Q8o:0.3, J8o:0.3, T8o:0.3, 98o:0.3, 87o:0.3',
)

// BB check vs ISO raise when facing limpers (never folds when check is free).
const BB_ISO_VALUE = parseRange('99+, AJs+, KQs, AQo+, 88:0.6, ATs:0.7, KJs:0.6, QJs:0.5, AJo:0.6, KQo:0.65')
const BB_ISO_BLUFF = parseRange('A5s-A4s:0.55, 76s:0.45, 65s:0.45, 54s:0.4, K8s-K7s:0.35, Q9s:0.35')

// Facing open: 3-bet and call ranges bucketed by opener tightness (early / middle / late).
type OpenerTier = 'early' | 'middle' | 'late'

function openerTierOf(pos: PreflopPositionName): OpenerTier {
  if (pos === 'UTG' || pos === 'UTG+1' || pos === 'LJ') return 'early'
  if (pos === 'HJ' || pos === 'CO') return 'middle'
  return 'late'
}

const FACING_OPEN_IP: Record<OpenerTier, { threeBet: RangeMap; call: RangeMap }> = {
  early: {
    threeBet: parseRange('QQ+, AKs, AKo, JJ:0.55, AQs:0.65, A5s:0.65, A4s:0.45, KQs:0.45, AQo:0.3'),
    call: parseRange('JJ-66, AQs-ATs, KQs-KJs, QJs, JTs, T9s, AQo, 55:0.5, 98s:0.45, KTs:0.45, AJo:0.35, KQo:0.45'),
  },
  middle: {
    threeBet: parseRange(
      'JJ+, AQs+, AKo, A5s:0.65, A4s:0.5, KQs:0.75, TT:0.45, AJs:0.5, AQo:0.55, KJs:0.45, KTs:0.35, QJs:0.4, JTs:0.35, AJo:0.35, KQo:0.4',
    ),
    call: parseRange(
      'TT-44, AJs-A9s, A5s-A4s, KJs-KTs, QJs-QTs, JTs, T9s, 98s, 87s, AQo-AJo, KQo, ' +
        '33-22:0.45, A8s:0.4, K9s:0.45, Q9s:0.4, J9s:0.4, 76s:0.55, 65s:0.45, ATo:0.35, KJo:0.4',
    ),
  },
  late: {
    threeBet: parseRange(
      'TT+, AJs+, KQs, AQo+, A5s:0.7, A4s:0.6, A3s:0.45, KJs:0.65, QJs:0.6, JTs:0.5, 99:0.5, ATs:0.55, KTs:0.5, QTs:0.4, AJo:0.5, KQo:0.65, 87s:0.35, 76s:0.35',
    ),
    call: parseRange(
      '99-22, ATs-A7s, KJs-K9s, QJs-Q9s, JTs-J9s, T9s-T8s, 98s, 87s, 76s, 65s, AJo-ATo, KQo-KJo, QJo, ' +
        'A6s-A2s:0.55, K8s:0.45, Q8s:0.4, 54s:0.55, KTo:0.45, QTo:0.35, JTo:0.4',
    ),
  },
}

// SB facing open uses modern GTO 3-bet-or-fold (very few flat calls).
const FACING_OPEN_SB: Record<OpenerTier, { threeBet: RangeMap; call: RangeMap }> = {
  early: {
    threeBet: parseRange('JJ+, AQs+, AKo, A5s:0.65, A4s:0.45, KQs:0.65, TT:0.45, AJs:0.45, AQo:0.45, KJs:0.35, QJs:0.3'),
    call: parseRange('TT-77:0.35, AJs:0.25, KQs:0.2, QJs:0.25, JTs:0.25'),
  },
  middle: {
    threeBet: parseRange(
      'TT+, AJs+, KQs, AQo+, A5s-A4s, KJs:0.7, QJs:0.65, 99:0.5, ATs:0.6, KTs:0.5, QTs:0.45, JTs:0.55, T9s:0.4, AJo:0.45, KQo:0.65',
    ),
    call: parseRange('99-66:0.3, ATs:0.25, KTs:0.25, QTs:0.25, JTs:0.25, T9s:0.25, 98s:0.25'),
  },
  late: {
    threeBet: parseRange(
      '88+, A9s+, A5s-A2s, KTs+, QTs+, JTs, AJo+, KJo+, ' +
        '77-66:0.6, A8s-A6s:0.45, K9s:0.6, Q9s:0.5, J9s:0.5, T9s:0.65, 98s:0.5, 87s:0.45, 76s:0.4, ATo:0.6, KTo:0.45, QJo:0.6',
    ),
    call: parseRange('77-55:0.25, 98s:0.25, 87s:0.25, 76s:0.25, 65s:0.3'),
  },
}

// BB facing open gets pot odds discount and closes preflop action.
const FACING_OPEN_BB: Record<OpenerTier, { threeBet: RangeMap; call: RangeMap }> = {
  early: {
    threeBet: parseRange('QQ+, AKs, AKo, JJ:0.5, AQs:0.55, A5s:0.6, A4s:0.4, KQs:0.4, JTs:0.35, 76s:0.3'),
    call: parseRange(
      'JJ-22, AQs-A2s, KQs-K8s, QJs-Q9s, JTs-J9s, T9s-T8s, 98s, 87s, 76s, 65s, 54s, AQo-ATo, KQo-KJo, QJo, ' +
        'K7s-K5s:0.55, Q8s:0.5, J8s:0.45, 97s:0.45, 86s:0.45, 75s:0.4, KTo:0.45, QTo:0.35, JTo:0.4',
    ),
  },
  middle: {
    threeBet: parseRange(
      'JJ+, AQs+, AKo, A5s:0.65, A4s:0.5, KQs:0.6, TT:0.4, AJs:0.45, KJs:0.4, QJs:0.35, AQo:0.45, KQo:0.35, K8s-K7s:0.3, 76s:0.35, 65s:0.35',
    ),
    call: parseRange(
      'TT-22, AJs-A2s, KQs-K2s, QJs-Q6s, JTs-J7s, T9s-T7s, 98s-97s, 87s-86s, 76s-75s, 65s-64s, 54s, ' +
        'AQo-A9o, KQo-KTo, QJo-QTo, JTo, ' +
        'Q5s-Q2s:0.55, J6s-J5s:0.45, T6s:0.45, 96s:0.5, 53s:0.5, 43s:0.45, A8o-A7o:0.5, A5o:0.45, K9o:0.55, Q9o:0.45, J9o:0.45, T9o:0.55, 98o:0.35',
    ),
  },
  late: {
    threeBet: parseRange(
      '99+, AJs+, KQs, AQo+, A5s:0.65, A4s:0.55, A3s:0.45, A2s:0.35, KJs:0.55, QJs:0.5, JTs:0.45, ATs:0.45, KTs:0.4, KQo:0.55, AJo:0.4, ' +
        'K7s-K5s:0.35, Q8s:0.3, 87s:0.35, 76s:0.35, 65s:0.35, 54s:0.35',
    ),
    call: parseRange(
      '88-22, ATs-A2s, KJs-K2s, QJs-Q2s, JTs-J4s, T9s-T5s, 98s-95s, 87s-85s, 76s-74s, 65s-63s, 54s-53s, 43s, ' +
        'AJo-A2o, KQo-K6o, QJo-Q7o, JTo-J8o, T9o-T8o, 98o, 87o, 76o, ' +
        'J3s-J2s:0.55, T4s-T2s:0.45, 94s:0.4, 84s:0.4, 42s:0.4, 32s:0.35, K5o-K4o:0.5, Q6o:0.4, J7o:0.4, T7o:0.4, 97o:0.4, 86o:0.35, 65o:0.4',
    ),
  },
}

// Facing 3-Bet: 4-Bet (Value + Blocker Bluffs) and Call ranges.
const FACING_3BET_IP = {
  fourBet: parseRange('KK+, AKs, QQ:0.75, AKo:0.7, A5s:0.65, A4s:0.45, JJ:0.25, AQs:0.25, KQs:0.25, AQo:0.25'),
  call: parseRange(
    'QQ:0.25, JJ:0.75, TT-77, AQs:0.75, AJs-ATs, KQs:0.75, KJs-KTs, QJs-QTs, JTs, T9s, 98s, AQo:0.6, AKo:0.3, ' +
      '66:0.6, 55:0.35, 87s:0.55, 76s:0.45, AJo:0.35, KQo:0.45',
  ),
}
const FACING_3BET_OOP = {
  fourBet: parseRange('QQ+, AKs, AKo:0.85, JJ:0.4, A5s:0.6, A4s:0.4, AQs:0.35, KQs:0.3, KQo:0.25'),
  call: parseRange(
    'JJ:0.6, TT-88, AQs:0.65, AJs, KQs:0.7, KJs, QJs, JTs, T9s, AKo:0.15, AQo:0.55, ' +
      '77:0.6, 66:0.3, ATs:0.55, KTs:0.45, QTs:0.4, 98s:0.45, KQo:0.35',
  ),
}

// Short-stack Nash Push score (approx max effective BB for profitable HU shove, 1..25 scale).
// Scaled downward as more opponents remain behind to act.
function nashPushMaxBB(cards: readonly Card[]): number {
  const r0 = RANKS.indexOf(cards[0][0]) + 2
  const r1 = RANKS.indexOf(cards[1][0]) + 2
  const hi = Math.max(r0, r1)
  const lo = Math.min(r0, r1)
  const suited = cards[0][1] === cards[1][1]
  if (hi === lo) {
    // All pairs push easily at <= 15 BB; small pairs still solid 15+ BB HU.
    return 18 + (hi - 2) * 1.4
  }
  if (hi === 14) {
    return suited ? 19 + lo * 0.7 : 13 + lo * 0.85
  }
  if (hi === 13) {
    return suited ? 11 + lo * 0.9 : 5.5 + lo * 0.95
  }
  if (hi === 12) {
    return suited ? 8 + lo * 0.85 : 3 + lo * 0.85
  }
  if (hi === 11) {
    return suited ? 6.5 + lo * 0.8 : 2 + lo * 0.75
  }
  const gap = hi - lo
  const connBonus = gap === 1 ? 3.2 : gap === 2 ? 1.8 : gap === 3 ? 0.7 : 0
  return (suited ? 4.5 : 0.8) + (hi - 4) * 0.65 + (lo - 2) * 0.35 + connBonus
}

// Estimate hand prior weight for opponent range sampling in preflop equity checks.
export function preflopRangeWeights(tier: 'shove-tight' | 'shove-wide' | '4bet' | '3bet' | 'open-early' | 'open-late' | 'call'): RangeMap {
  switch (tier) {
    case '4bet':
      return parseRange('QQ+, AKs, AKo, JJ:0.4, AQs:0.3, A5s:0.4, A4s:0.25')
    case 'shove-tight':
      return parseRange('TT+, AQs+, AKo, 99:0.5, AJs:0.5, AQo:0.65, KQs:0.4')
    case 'shove-wide':
      return parseRange('22+, A2s+, K5s+, Q8s+, J8s+, T8s+, 98s, 87s, A7o+, K9o+, QTo+, JTo')
    case '3bet':
      return mergeRanges(FACING_OPEN_IP.middle.threeBet, FACING_OPEN_SB.middle.threeBet)
    case 'open-early':
      return RFI_RANGES.LJ
    case 'open-late':
      return RFI_RANGES.BTN
    case 'call':
      return FACING_OPEN_BB.middle.call
  }
}

export interface PreflopInput {
  players: (BettingSeat & { shown: Card[]; left: boolean })[]
  actor: number
  cards: Card[]
  big: number
  bet: number
  lastRaise: number
  actions: RangeAction[]
}

export interface PreflopDecision {
  position: PreflopPositionName
  spotLabel: string
  handCode: string
  effectiveBB: number
  opponentRangeTier: 'shove-tight' | 'shove-wide' | '4bet' | '3bet' | 'open-early' | 'open-late' | 'call'
  /** Actions with normalized probabilities summing to 1. */
  actions: { move: Move; sizeTag?: string; frequency: number }[]
  summary: string
}

function clampRaise(target: number, minTo: number, maxTo: number): number {
  return Math.min(maxTo, Math.max(minTo, Math.round(target)))
}

function normalizePreflopActions(
  entries: { move: Move; sizeTag?: string; frequency: number }[],
): { move: Move; sizeTag?: string; frequency: number }[] {
  // Merge identical moves (e.g. two raises clamped to same all-in amount).
  const merged: { move: Move; sizeTag?: string; frequency: number }[] = []
  for (const item of entries) {
    if (item.frequency <= 0) continue
    const same = merged.find(
      (m) => m.move.type === item.move.type && (m.move.type !== 'raise' || (item.move.type === 'raise' && m.move.to === item.move.to)),
    )
    if (same) same.frequency += item.frequency
    else merged.push({ ...item })
  }
  const total = merged.reduce((s, a) => s + a.frequency, 0)
  if (!total) return merged
  // Drop tiny noise < 2% if another option dominates, then renormalize.
  const filtered = merged.filter((m) => m.frequency / total >= 0.02)
  const list = filtered.length ? filtered : [merged.reduce((a, b) => (b.frequency > a.frequency ? b : a))]
  const sum = list.reduce((s, a) => s + a.frequency, 0)
  return list
    .map((m) => ({ ...m, frequency: m.frequency / sum }))
    .sort((a, b) => b.frequency - a.frequency)
}

function sizeTagForPreflop(to: number, maxTo: number, big: number, pot: number, bet: number): string {
  if (to >= maxTo) return '全下'
  const bb = +(to / big).toFixed(1)
  if (bet <= big) return `${bb} BB`
  const mult = +(to / bet).toFixed(1)
  if (mult >= 2 && mult <= 5) return `${mult}x（${bb} BB）`
  const pct = Math.round(((to - bet) / Math.max(1, pot)) * 100)
  return `${bb} BB（${pct}% 池）`
}

export function solvePreflopGto(
  input: PreflopInput,
  computeEquityVsRange: (tier: PreflopDecision['opponentRangeTier']) => number,
): PreflopDecision {
  const { players, actor, cards, big, bet, lastRaise, actions } = input
  const hero = players[actor]
  const position = seatPositionName(players.length, actor)
  const handCode = canonicalHandCode(cards)
  const opponents = players.filter((p, i) => i !== actor && !p.folded && p.chips > 0)
  const liveOpponents = players.filter((p, i) => i !== actor && !p.folded)
  const choices = bettingChoices(hero, bet, lastRaise, opponents.length > 0)
  const { call, minTo, maxTo, canRaise } = choices
  const heroStack = hero.bet + hero.chips
  const maxOppStack = liveOpponents.length
    ? Math.max(...liveOpponents.map((p) => p.bet + p.chips))
    : heroStack
  const effectiveChips = Math.min(heroStack, maxOppStack)
  const effectiveBB = Math.max(1, Math.round((effectiveChips / big) * 10) / 10)
  const pot = players.reduce((s, p) => s + p.invested, 0)
  const preActions = actions.filter((a) => a.street === 0)
  const preRaises = preActions.filter((a) => a.raise)
  const preCalls = preActions.filter((a) => !a.raise)
  const facingAllIn =
    call > 0 && liveOpponents.some((q) => !q.chips && q.bet === bet) && (!canRaise || opponents.length === 0)
  const bigOpenAllIn = call > 0 && liveOpponents.some((q) => !q.chips && q.bet === bet)

  // Helper: remaining active players acting after Hero preflop.
  const preOrder = players.length === 2
    ? [1, 0]
    : [...Array.from({ length: players.length - 2 }, (_, k) => k + 2), 0, 1]
  const myPreIdx = preOrder.indexOf(actor)
  const playersBehind = preOrder
    .slice(myPreIdx + 1)
    .filter((idx) => !players[idx].folded && players[idx].chips > 0).length

  // Case 1: Facing an All-In or 4-Bet+ (equity vs range + pot odds governs GTO).
  if (preRaises.length >= 3 || facingAllIn || (bigOpenAllIn && bet >= 6 * big)) {
    const shoverStackBB = bet / big
    const tier: PreflopDecision['opponentRangeTier'] =
      preRaises.length >= 3
        ? '4bet'
        : shoverStackBB <= 15
          ? 'shove-wide'
          : shoverStackBB <= 35
            ? '3bet'
            : 'shove-tight'
    const eq = computeEquityVsRange(tier)
    const callCost = Math.min(hero.chips, call)
    const potOdds = callCost / Math.max(1, pot + callCost)
    // Require extra equity margin when additional players remain behind to act.
    const behindPenalty = playersBehind * 0.045
    const threshold = potOdds + behindPenalty
    const spotLabel = bigOpenAllIn
      ? `面对全下（${Math.round(shoverStackBB)} BB）`
      : `面对 ${preRaises.length + 1}-Bet · ${Math.round(effectiveBB)} BB`

    const callMove: Move = { type: 'call' }
    const foldMove: Move = { type: 'fold' }
    const diff = eq - threshold

    let list: { move: Move; sizeTag?: string; frequency: number }[]
    let summary: string
    if (canRaise && preRaises.length >= 3 && !facingAllIn) {
      // Facing 4-Bet with room to 5-Bet shove
      const jam = clampRaise(maxTo, minTo, maxTo)
      if (diff >= 0.14 || handCode === 'AA' || handCode === 'KK') {
        list = [{ move: { type: 'raise', to: jam }, sizeTag: '全下', frequency: 1 }]
        summary = `超强牌对 4-Bet 范围胜率领先，直接 5-Bet 全下最大化价值。`
      } else if (diff >= 0.04) {
        list = [
          { move: { type: 'raise', to: jam }, sizeTag: '全下', frequency: 0.6 },
          { move: callMove, frequency: 0.4 },
        ]
        summary = `牌力对对手范围占优，以 5-Bet 全下为主、部分跟注保留底池。`
      } else if (diff >= -0.025) {
        list = [
          { move: callMove, frequency: 0.5 },
          { move: foldMove, frequency: 0.5 },
        ]
        summary = `胜率与底池赔率接近盈亏平衡点，可混合跟注与弃牌。`
      } else {
        list = [{ move: foldMove, frequency: 1 }]
        summary = `面对极紧的 ${preRaises.length + 1}-Bet 范围胜率不足，直接弃牌止损。`
      }
    } else if (diff >= 0.035) {
      list = [{ move: callMove, frequency: 1 }]
      summary = `对对手推全下范围胜率显著高于底池赔率（${Math.round(potOdds * 100)}%），应坚定跟注。`
    } else if (diff >= -0.025) {
      const callFreq = Math.min(0.85, Math.max(0.15, 0.5 + diff * 12))
      list = [
        { move: callMove, frequency: callFreq },
        { move: foldMove, frequency: 1 - callFreq },
      ]
      summary = `胜率接近底池赔率（${Math.round(potOdds * 100)}%），处于盈亏边界可混合防守。`
    } else {
      list = [{ move: foldMove, frequency: 1 }]
      summary = `面对全下所需赔率 ${Math.round(potOdds * 100)}% 过高，当前底牌胜率不足应弃牌。`
    }

    return {
      position,
      spotLabel,
      handCode,
      effectiveBB,
      opponentRangeTier: tier,
      actions: normalizePreflopActions(list),
      summary,
    }
  }

  // Case 2: Unopened pot (RFI) or Limped pot (no preflop raises yet).
  if (preRaises.length === 0) {
    const limpers = preCalls.length

    // 2a. BB checking or isolating limpers (free check available -> never fold).
    if (call === 0) {
      const valFreq = BB_ISO_VALUE.get(handCode) ?? 0
      const bluffFreq = BB_ISO_BLUFF.get(handCode) ?? 0
      const isoFreq = Math.min(1, Math.max(valFreq, bluffFreq))
      const isoTo = clampRaise((3.5 + limpers) * big, minTo, maxTo)
      const list: { move: Move; sizeTag?: string; frequency: number }[] = []
      if (canRaise && isoFreq > 0) {
        list.push({
          move: { type: 'raise', to: isoTo },
          sizeTag: sizeTagForPreflop(isoTo, maxTo, big, pot, bet),
          frequency: isoFreq,
        })
      }
      if (1 - isoFreq > 0 || !canRaise) {
        list.push({ move: { type: 'check' }, frequency: canRaise ? 1 - isoFreq : 1 })
      }
      const spotLabel = limpers > 0 ? `大盲面对 ${limpers} 人平跟` : `大盲免费看翻牌`
      const summary =
        isoFreq >= 0.65
          ? `牌力领先平跟范围，大盲位隔离加注做大底池并夺取主动权。`
          : isoFreq > 0
            ? `可与过牌混合，适度隔离加注惩罚弱平跟范围。`
            : `免费看翻牌无需冒风险，直接过牌进入翻牌圈。`
      return {
        position,
        spotLabel,
        handCode,
        effectiveBB,
        opponentRangeTier: 'call',
        actions: normalizePreflopActions(list),
        summary,
      }
    }

    // 2b. Short-stack Nash Push/Fold (<= 15 BB unopened).
    if (limpers === 0 && effectiveBB <= 15 && canRaise) {
      const pushScore = nashPushMaxBB(cards)
      // Scale threshold tightly when more players remain behind.
      const behindScale =
        playersBehind <= 1 ? 1 : playersBehind === 2 ? 0.72 : playersBehind === 3 ? 0.56 : 0.45
      const adjustedMax = pushScore * behindScale
      const jam = clampRaise(maxTo, minTo, maxTo)
      const margin = adjustedMax - effectiveBB
      let pushFreq = 0
      if (margin >= 1.5) pushFreq = 1
      else if (margin >= -1.2) pushFreq = Math.min(0.85, Math.max(0.15, (margin + 1.2) / 2.7))

      const list: { move: Move; sizeTag?: string; frequency: number }[] = []
      if (pushFreq > 0) list.push({ move: { type: 'raise', to: jam }, sizeTag: '全下', frequency: pushFreq })
      if (1 - pushFreq > 0) list.push({ move: { type: 'fold' }, frequency: 1 - pushFreq })
      const summary =
        pushFreq >= 0.75
          ? `短码 ${Math.round(effectiveBB)} BB 下进入 Nash 推全下范围，直接全下施压盲注。`
          : pushFreq > 0
            ? `短码边界起手牌，可在全下与弃牌间混合。`
            : `虽为短码但牌力不足以支撑全下弃牌率，建议弃牌等待更好机会。`
      return {
        position,
        spotLabel: `短码率先行动 · ${Math.round(effectiveBB)} BB`,
        handCode,
        effectiveBB,
        opponentRangeTier: 'call',
        actions: normalizePreflopActions(list),
        summary,
      }
    }

    // 2c. Standard RFI or ISO vs limpers.
    const posKey = position === 'BB' ? 'BTN' : position
    // Tighten slightly when isolating limpers.
    const effectivePos: Exclude<PreflopPositionName, 'BB'> =
      limpers === 0
        ? posKey
        : posKey === 'BTN'
          ? 'CO'
          : posKey === 'CO'
            ? 'HJ'
            : posKey === 'HJ'
              ? 'LJ'
              : posKey === 'SB'
                ? 'HJ'
                : posKey
    const raiseFreq = RFI_RANGES[effectivePos].get(handCode) ?? 0
    const openMult =
      limpers > 0
        ? (position === 'SB' ? 4 : 3) + limpers
        : position === 'SB'
          ? 3
          : effectiveBB <= 25
            ? 2.2
            : 2.5
    const raiseTo = clampRaise(openMult * big, minTo, maxTo)
    const sbLimp = limpers === 0 && position === 'SB' ? (SB_LIMP_MIX.get(handCode) ?? 0) : 0
    const overlimp =
      limpers > 0 && raiseFreq < 0.5 && (RFI_RANGES.BTN.get(handCode) ?? 0) >= 0.7 && (position === 'BTN' || position === 'SB')
        ? 0.45
        : 0
    const callFreq = Math.min(1 - raiseFreq, Math.max(sbLimp, overlimp))
    const foldFreq = Math.max(0, 1 - raiseFreq - callFreq)

    const list: { move: Move; sizeTag?: string; frequency: number }[] = []
    if (canRaise && raiseFreq > 0) {
      list.push({
        move: { type: 'raise', to: raiseTo },
        sizeTag: sizeTagForPreflop(raiseTo, maxTo, big, pot, bet),
        frequency: raiseFreq,
      })
    }
    if (callFreq > 0) list.push({ move: { type: 'call' }, frequency: callFreq })
    if (foldFreq > 0 || list.length === 0) list.push({ move: { type: 'fold' }, frequency: list.length ? foldFreq : 1 })

    const spotLabel =
      limpers > 0
        ? `面对 ${limpers} 人平跟 · ${Math.round(effectiveBB)} BB`
        : `率先开池 · ${Math.round(effectiveBB)} BB`
    const summary =
      raiseFreq >= 0.75
        ? limpers > 0
          ? `${position} 强起手牌，加注至 ${+(raiseTo / big).toFixed(1)} BB 隔离平跟玩家。`
          : `${position} 标准开池范围内的起手牌，推荐加注至 ${+(raiseTo / big).toFixed(1)} BB 夺取主动权。`
        : raiseFreq > 0
          ? `处于 ${position} 开池范围边缘，建议以混合频率加注平衡范围。`
          : callFreq >= 0.4
            ? `手牌有一定翻后可玩性，适合低成本平跟看翻牌。`
            : `${position} 位置下该手牌长期期望为负，标准 GTO 建议直接弃牌。`

    return {
      position,
      spotLabel,
      handCode,
      effectiveBB,
      opponentRangeTier: 'call',
      actions: normalizePreflopActions(list),
      summary,
    }
  }

  // Case 3: Facing 1 Raise (Facing Open -> 3-Bet / Call / Fold).
  if (preRaises.length === 1) {
    const openerSeat = preRaises[0].seat
    const openerIdx = players.findIndex((p) => p.seat === openerSeat)
    const openerPos = openerIdx >= 0 ? seatPositionName(players.length, openerIdx) : 'HJ'
    const tier = openerTierOf(openerPos)
    const table =
      position === 'BB'
        ? FACING_OPEN_BB[tier]
        : position === 'SB'
          ? FACING_OPEN_SB[tier]
          : FACING_OPEN_IP[tier]

    let threeBetFreq = table.threeBet.get(handCode) ?? 0
    let callFreq = table.call.get(handCode) ?? 0
    const openBB = bet / big

    // Tighten defense against unusually large opens (> 3.5 BB) so GTO never cold-calls 8 BB opens with trash.
    if (openBB > 3.5) {
      const tighten = Math.min(1, (openBB - 3.5) / 6.5)
      const premium = (FACING_OPEN_IP.early.threeBet.get(handCode) ?? 0) >= 0.5
      if (!premium) {
        callFreq *= Math.max(0.08, 1 - tighten * 0.85)
        threeBetFreq *= Math.max(0.15, 1 - tighten * 0.65)
      }
    }
    // Against multiple callers (squeeze spot), shift flatting toward squeeze or fold.
    const callersAfterOpen = preActions.slice(preActions.findIndex((a) => a.raise) + 1).filter((a) => !a.raise).length
    if (callersAfterOpen > 0 && position !== 'BB') {
      callFreq *= 0.65
    }

    // Ensure 3-bet + call <= 1.
    if (threeBetFreq + callFreq > 1) {
      callFreq = Math.max(0, 1 - threeBetFreq)
    }
    const foldFreq = Math.max(0, 1 - threeBetFreq - callFreq)

    const inPos = openerIdx >= 0 && actor > openerIdx
    const threeBetMult = (inPos ? 3 : 4) + callersAfterOpen
    let threeBetTo = clampRaise(bet * threeBetMult, minTo, maxTo)
    // If 3-bet commits >= 45% of effective stack, shove instead.
    if (threeBetTo >= effectiveChips * 0.45 && canRaise) threeBetTo = maxTo

    const list: { move: Move; sizeTag?: string; frequency: number }[] = []
    if (canRaise && threeBetFreq > 0) {
      list.push({
        move: { type: 'raise', to: threeBetTo },
        sizeTag: sizeTagForPreflop(threeBetTo, maxTo, big, pot, bet),
        frequency: threeBetFreq,
      })
    } else if (!canRaise && threeBetFreq > 0) {
      callFreq += threeBetFreq
    }
    if (callFreq > 0) list.push({ move: { type: 'call' }, frequency: callFreq })
    if (foldFreq > 0 || list.length === 0) list.push({ move: { type: 'fold' }, frequency: list.length ? foldFreq : 1 })

    const oppTier: PreflopDecision['opponentRangeTier'] = tier === 'early' ? 'open-early' : 'open-late'
    const spotLabel =
      callersAfterOpen > 0
        ? `面对 ${openerPos} 开池与跟注（挤压位）`
        : `面对 ${openerPos} 开池（${+(bet / big).toFixed(1)} BB）`
    const summary =
      threeBetFreq >= 0.55
        ? `面对 ${openerPos} 开池，推荐 3-Bet 至 ${+(threeBetTo / big).toFixed(1)} BB 拿取价值并争夺主动权。`
        : callFreq >= 0.5
          ? position === 'BB'
            ? `大盲享有底池赔率折扣，牌力足以跟注防守进入翻牌圈。`
            : `手牌翻后可玩性良好，适合平跟保留对手范围里的弱牌。`
          : threeBetFreq + callFreq >= 0.35
            ? `处于防守范围边界，可按频率混合防守与弃牌。`
            : `面对 ${openerPos} 开池范围牌力落后，直接弃牌避免不利底池。`

    return {
      position,
      spotLabel,
      handCode,
      effectiveBB,
      opponentRangeTier: oppTier,
      actions: normalizePreflopActions(list),
      summary,
    }
  }

  // Case 4: Facing 3-Bet (preRaises.length === 2 -> 4-Bet / Call / Fold).
  const raiserSeat = preRaises[preRaises.length - 1].seat
  const raiserIdx = players.findIndex((p) => p.seat === raiserSeat)
  const inPos = raiserIdx >= 0 && actor > raiserIdx
  const table3b = inPos ? FACING_3BET_IP : FACING_3BET_OOP
  let fourBetFreq = table3b.fourBet.get(handCode) ?? 0
  let callFreq = table3b.call.get(handCode) ?? 0
  // If 3-bet is huge (> 18 BB), shrink flat calls.
  if (bet > 18 * big) {
    callFreq *= Math.max(0.15, 1 - (bet / big - 18) / 25)
  }
  if (fourBetFreq + callFreq > 1) callFreq = Math.max(0, 1 - fourBetFreq)
  const foldFreq = Math.max(0, 1 - fourBetFreq - callFreq)

  let fourBetTo = clampRaise(bet * (inPos ? 2.25 : 2.5), minTo, maxTo)
  if (fourBetTo >= effectiveChips * 0.45 && canRaise) fourBetTo = maxTo

  const list: { move: Move; sizeTag?: string; frequency: number }[] = []
  if (canRaise && fourBetFreq > 0) {
    list.push({
      move: { type: 'raise', to: fourBetTo },
      sizeTag: sizeTagForPreflop(fourBetTo, maxTo, big, pot, bet),
      frequency: fourBetFreq,
    })
  } else if (!canRaise && fourBetFreq > 0) {
    callFreq += fourBetFreq
  }
  if (callFreq > 0) list.push({ move: { type: 'call' }, frequency: callFreq })
  if (foldFreq > 0 || list.length === 0) list.push({ move: { type: 'fold' }, frequency: list.length ? foldFreq : 1 })

  const summary =
    fourBetFreq >= 0.55
      ? `面对 3-Bet 的核心 4-Bet 牌，主动反加建立大底池价值。`
      : callFreq >= 0.5
        ? `${inPos ? '具备位置优势' : '牌力足以防守'}，平跟 3-Bet 保留对手诈唬与弱牌。`
        : fourBetFreq + callFreq >= 0.3
          ? `面对 3-Bet 处于边缘防守带，适合按比例混合。`
          : `面对紧实的 3-Bet 范围胜率不足，果断弃牌保护筹码。`

  return {
    position,
    spotLabel: `面对 3-Bet（${+(bet / big).toFixed(1)} BB）`,
    handCode,
    effectiveBB,
    opponentRangeTier: '3bet',
    actions: normalizePreflopActions(list),
    summary,
  }
}

const RFI_LADDER: readonly Exclude<PreflopPositionName, 'BB'>[] = [
  'UTG',
  'UTG+1',
  'LJ',
  'HJ',
  'CO',
  'SB',
  'BTN',
  'BTN/SB',
]

const clamp01 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v)

export interface BotPreflopInput extends PreflopInput {
  players: (BettingSeat & { shown: Card[]; left: boolean; frequentOpener?: boolean })[]
  skillWait?: number
  frozen?: boolean
  forbidCall?: boolean
  mustBetSeat?: number
}

function toActionFrequencies(
  entries: { move: Move; frequency: number }[],
): readonly ActionFrequency[] {
  const normalized = normalizePreflopActions(entries)
  return normalized.map(({ move, frequency }) => ({ move, probability: frequency }))
}

/**
 * Position-aware GTO preflop strategy tilted by a Joker bot's PreflopStyle.
 * Returns undefined in exploitative / short-stack / special-rule spots so the
 * MCCFR solver (with shove/steal adaptation and skill reads) takes over.
 */
export function solveBotPreflopGto(
  input: BotPreflopInput,
  profile?: BotProfile,
): readonly ActionFrequency[] | undefined {
  const { players, actor, cards, big, bet, lastRaise, actions, skillWait, frozen, forbidCall, mustBetSeat } = input
  const hero = players[actor]
  if (hero.left || frozen || forbidCall || mustBetSeat !== undefined) return undefined

  const opponents = players.filter((p, i) => i !== actor && !p.folded && p.chips > 0)
  const liveOpponents = players.filter((p, i) => i !== actor && !p.folded)
  const choices = bettingChoices(hero, bet, lastRaise, opponents.length > 0)
  const { call, minTo, maxTo, canRaise } = choices
  const heroStack = hero.bet + hero.chips
  const maxOppStack = liveOpponents.length
    ? Math.max(...liveOpponents.map((p) => p.bet + p.chips))
    : heroStack
  const cap = Math.min(maxTo, Math.max(minTo, maxOppStack))
  const effectiveChips = Math.min(heroStack, maxOppStack)
  const effectiveBB = effectiveChips / big
  const pot = players.reduce((s, p) => s + p.invested, 0)
  const avoidDeepOpenJam = heroStack > 30 * big && hero.actedAt < 0 && pot <= 6 * big

  // Short-stack push/fold and all-in spots stay with MCCFR so shove-defense & rebuy thresholds stay tight.
  if (effectiveBB <= 15) return undefined
  const facingAllIn = call > 0 && liveOpponents.some((q) => !q.chips && q.bet === bet)
  if (facingAllIn) return undefined

  const preActions = actions.filter((a) => a.street === 0)
  const preRaises = preActions.filter((a) => a.raise)
  const preCalls = preActions.filter((a) => !a.raise)

  // Delegate 4-Bet+ spots, huge/steal opens, and huge 3-bets to MCCFR opponent adaptation.
  if (preRaises.length >= 3) return undefined
  if (preRaises.length === 1) {
    const opener = players.find((q) => q.seat === preRaises[0].seat)
    if (bet > 5 * big || (opener?.frequentOpener && bet > 3.5 * big)) return undefined
  }
  if (preRaises.length === 2 && bet > 22 * big) return undefined

  const position = seatPositionName(players.length, actor)
  const handCode = canonicalHandCode(cards)
  const styleSpec = profile ? BOT_STYLES[profile.style].preflop : undefined
  const strength = profile ? Math.min(1, profile.influence / 0.42) : 0
  const openShift = (styleSpec?.openShift ?? 0) * strength
  const openSizeMult = 1 + ((styleSpec?.openSizeMult ?? 1) - 1) * strength
  const threeBetBias = (styleSpec?.threeBetBias ?? 0) * strength
  const callBias = (styleSpec?.callBias ?? 0) * strength

  // Case A: Unopened or Limped pot.
  if (preRaises.length === 0) {
    const limpers = preCalls.length
    const safeOpenCap = Math.min(cap, Math.max(minTo, Math.round(effectiveChips * 0.35)))

    if (call === 0) {
      const baseIso = Math.min(1, Math.max(BB_ISO_VALUE.get(handCode) ?? 0, BB_ISO_BLUFF.get(handCode) ?? 0))
      const coWeight = RFI_RANGES.CO.get(handCode) ?? 0
      const isoDelta = openShift * 0.35 + threeBetBias * 0.25
      const isoFreq = clamp01(
        isoDelta >= 0
          ? baseIso + (Math.max(baseIso, coWeight * 0.75) - baseIso) * isoDelta
          : baseIso * Math.max(0.25, 1 + isoDelta),
      )
      const isoTo = clampRaise((3.5 + limpers) * openSizeMult * big, minTo, safeOpenCap)
      const list: { move: Move; frequency: number }[] = []
      if (canRaise && isoFreq > 0) list.push({ move: { type: 'raise', to: isoTo }, frequency: isoFreq })
      if (!canRaise || 1 - isoFreq > 0) list.push({ move: { type: 'check' }, frequency: canRaise ? 1 - isoFreq : 1 })
      return toActionFrequencies(list)
    }

    const posKey = position === 'BB' ? 'BTN' : position
    const effectivePos: Exclude<PreflopPositionName, 'BB'> =
      limpers === 0
        ? posKey
        : posKey === 'BTN'
          ? 'CO'
          : posKey === 'CO'
            ? 'HJ'
            : posKey === 'HJ'
              ? 'LJ'
              : posKey === 'SB'
                ? 'HJ'
                : posKey
    const ladderIdx = RFI_LADDER.indexOf(effectivePos)
    const baseRaise = RFI_RANGES[effectivePos].get(handCode) ?? 0
    let raiseFreq = baseRaise
    if (openShift > 0) {
      const wider =
        ladderIdx < RFI_LADDER.length - 1
          ? (RFI_RANGES[RFI_LADDER[ladderIdx + 1]].get(handCode) ?? 0)
          : Math.min(1, baseRaise + (baseRaise > 0 ? 0.25 : 0.12))
      raiseFreq = clamp01(baseRaise + (wider - baseRaise) * openShift)
    } else if (openShift < 0) {
      const tighter =
        ladderIdx > 0
          ? (RFI_RANGES[RFI_LADDER[ladderIdx - 1]].get(handCode) ?? 0)
          : (FACING_OPEN_IP.early.threeBet.get(handCode) ?? 0) * 0.5 + baseRaise * 0.5
      raiseFreq = clamp01(baseRaise + (baseRaise - tighter) * openShift)
    }

    const baseMult =
      limpers > 0
        ? (position === 'SB' ? 4 : 3) + limpers
        : position === 'SB'
          ? 3
          : effectiveBB <= 25
            ? 2.2
            : 2.5
    const raiseTo = clampRaise(baseMult * openSizeMult * big, minTo, safeOpenCap)

    // Zero-rake SB gets 3:1 pot odds and completes wider than in raked cash games.
    const sbLimp =
      limpers === 0 && position === 'SB'
        ? Math.max(SB_LIMP_MIX.get(handCode) ?? 0, (RFI_RANGES['BTN/SB'].get(handCode) ?? 0) * 0.55)
        : 0
    const overlimp =
      limpers > 0 && raiseFreq < 0.5 && (RFI_RANGES.BTN.get(handCode) ?? 0) >= 0.7 && (position === 'BTN' || position === 'SB')
        ? 0.45
        : 0
    let callFreq = Math.max(sbLimp, overlimp)
    if (callBias > 0 && (limpers > 0 || position === 'SB' || position === 'BTN')) {
      const playable = RFI_RANGES.BTN.get(handCode) ?? 0
      callFreq = Math.max(callFreq, playable * callBias * 0.45)
    } else if (callBias < 0) {
      callFreq *= Math.max(0, 1 + callBias * 1.2)
    }
    callFreq = Math.min(1 - raiseFreq, Math.max(0, callFreq))
    const foldFreq = Math.max(0, 1 - raiseFreq - callFreq)

    const list: { move: Move; frequency: number }[] = []
    if (canRaise && raiseFreq > 0 && !(avoidDeepOpenJam && raiseTo >= maxTo)) {
      list.push({ move: { type: 'raise', to: raiseTo }, frequency: raiseFreq })
    }
    if (callFreq > 0) list.push({ move: { type: 'call' }, frequency: callFreq })
    if (foldFreq > 0 || list.length === 0) list.push({ move: { type: 'fold' }, frequency: list.length ? foldFreq : 1 })
    return toActionFrequencies(list)
  }

  const isSuperPremium = handCode === 'AA' || handCode === 'KK' || handCode === 'QQ' || handCode === 'AKs'
  const isStackOff = isSuperPremium || handCode === 'AKo' || handCode === 'JJ'

  // Case B: Facing 1 standard open (3-Bet / Call / Fold).
  if (preRaises.length === 1) {
    const openerSeat = preRaises[0].seat
    const openerIdx = players.findIndex((p) => p.seat === openerSeat)
    const openerPos = openerIdx >= 0 ? seatPositionName(players.length, openerIdx) : 'HJ'
    const tier = openerTierOf(openerPos)
    const widerTier: OpenerTier = tier === 'early' ? 'middle' : 'late'
    const table =
      position === 'BB'
        ? FACING_OPEN_BB[tier]
        : position === 'SB'
          ? FACING_OPEN_SB[tier]
          : FACING_OPEN_IP[tier]
    const widerTable =
      position === 'BB'
        ? FACING_OPEN_BB[widerTier]
        : position === 'SB'
          ? FACING_OPEN_SB[widerTier]
          : FACING_OPEN_IP[widerTier]
    const widerCallMap =
      position === 'BB' ? FACING_OPEN_BB[widerTier].call : FACING_OPEN_BB[tier].call

    let threeBetFreq = table.threeBet.get(handCode) ?? 0
    let callFreq = table.call.get(handCode) ?? 0
    const openBB = bet / big

    if (openBB > 3.5) {
      const tighten = Math.min(1, (openBB - 3.5) / 6.5)
      const premium = (FACING_OPEN_IP.early.threeBet.get(handCode) ?? 0) >= 0.5
      if (!premium) {
        callFreq *= Math.max(0.08, 1 - tighten * 0.85)
        threeBetFreq *= Math.max(0.15, 1 - tighten * 0.65)
      }
    }
    const callersAfterOpen = preActions.slice(preActions.findIndex((a) => a.raise) + 1).filter((a) => !a.raise).length
    if (callersAfterOpen > 0 && position !== 'BB') callFreq *= 0.65

    if (threeBetBias > 0) {
      const wider3b = Math.max(threeBetFreq, widerTable.threeBet.get(handCode) ?? 0, callFreq * 0.55)
      threeBetFreq = clamp01(threeBetFreq + (wider3b - threeBetFreq) * threeBetBias)
    } else if (threeBetBias < 0) {
      const demote = threeBetFreq * Math.min(0.85, -threeBetBias * 1.1)
      threeBetFreq = Math.max(0, threeBetFreq - demote)
      if (callBias > 0) callFreq = clamp01(callFreq + demote)
    }

    if (callBias > 0) {
      const widerCall = Math.max(callFreq, widerCallMap.get(handCode) ?? 0)
      callFreq = clamp01(callFreq + (widerCall - callFreq) * callBias)
    } else if (callBias < 0) {
      callFreq *= Math.max(0.25, 1 + callBias)
    }
    // Zero-rake BB (and short-handed BTN) get better pot odds to realize equity on the flop.
    if (position === 'BB' && openBB <= 3.5) {
      const zeroRakeCall = Math.max(callFreq, (FACING_OPEN_BB.late.call.get(handCode) ?? 0) * 0.85)
      callFreq = clamp01(callFreq + (zeroRakeCall - callFreq) * 0.55)
    } else if (players.length <= 4 && position === 'BTN' && openBB <= 3.5) {
      const zeroRakeCall = Math.max(callFreq, (FACING_OPEN_BB[tier].call.get(handCode) ?? 0) * 0.7)
      callFreq = clamp01(callFreq + (zeroRakeCall - callFreq) * 0.25)
    }

    if (threeBetFreq + callFreq > 1) callFreq = Math.max(0, 1 - threeBetFreq)

    const inPos = openerIdx >= 0 && actor > openerIdx
    const threeBetMult = ((inPos ? 3 : 4) + callersAfterOpen) * (1 + (openSizeMult - 1) * 0.5)
    let threeBetTo = clampRaise(bet * threeBetMult, minTo, cap)
    const wouldJam = threeBetTo >= effectiveChips * 0.52 || threeBetTo >= cap
    if (wouldJam) {
      if ((skillWait !== undefined && !isSuperPremium) || !isStackOff || (avoidDeepOpenJam && cap >= maxTo)) {
        callFreq = clamp01(callFreq + threeBetFreq)
        threeBetFreq = 0
      } else if (canRaise) {
        threeBetTo = cap
      }
    } else if (skillWait !== undefined && !isSuperPremium && threeBetTo > heroStack / 2) {
      callFreq = clamp01(callFreq + threeBetFreq)
      threeBetFreq = 0
    }

    const foldFreq = Math.max(0, 1 - threeBetFreq - callFreq)
    const list: { move: Move; frequency: number }[] = []
    if (canRaise && threeBetFreq > 0) {
      list.push({ move: { type: 'raise', to: threeBetTo }, frequency: threeBetFreq })
    } else if (!canRaise && threeBetFreq > 0) {
      callFreq += threeBetFreq
    }
    if (callFreq > 0) list.push({ move: { type: 'call' }, frequency: callFreq })
    if (foldFreq > 0 || list.length === 0) list.push({ move: { type: 'fold' }, frequency: list.length ? foldFreq : 1 })
    return toActionFrequencies(list)
  }

  // Case C: Facing 3-Bet (4-Bet / Call / Fold).
  const raiserSeat = preRaises[preRaises.length - 1].seat
  const raiserIdx = players.findIndex((p) => p.seat === raiserSeat)
  const inPos = raiserIdx >= 0 && actor > raiserIdx
  const table3b = inPos ? FACING_3BET_IP : FACING_3BET_OOP
  let fourBetFreq = table3b.fourBet.get(handCode) ?? 0
  let callFreq = table3b.call.get(handCode) ?? 0

  if (bet > 18 * big) {
    callFreq *= Math.max(0.15, 1 - (bet / big - 18) / 25)
  }

  if (threeBetBias > 0) {
    const wider4b = Math.max(fourBetFreq, callFreq * 0.45)
    fourBetFreq = clamp01(fourBetFreq + (wider4b - fourBetFreq) * threeBetBias * 0.6)
  } else if (threeBetBias < 0) {
    const demote = fourBetFreq * Math.min(0.75, -threeBetBias)
    fourBetFreq = Math.max(0, fourBetFreq - demote)
    if (callBias > 0) callFreq = clamp01(callFreq + demote)
  }

  if (callBias > 0) {
    const extraCall = FACING_OPEN_IP.middle.call.get(handCode) ?? 0
    callFreq = clamp01(callFreq + Math.max(0, extraCall - callFreq) * callBias * 0.35)
  } else if (callBias < 0) {
    callFreq *= Math.max(0.3, 1 + callBias)
  }

  if (fourBetFreq + callFreq > 1) callFreq = Math.max(0, 1 - fourBetFreq)

  let fourBetTo = clampRaise(bet * (inPos ? 2.25 : 2.5), minTo, cap)
  const wouldJam = fourBetTo >= effectiveChips * 0.52 || fourBetTo >= cap
  if (wouldJam) {
    if (skillWait !== undefined) {
      if (!isSuperPremium) {
        callFreq = clamp01(callFreq + fourBetFreq)
        fourBetFreq = 0
      } else if (canRaise) {
        fourBetTo = cap
      }
    } else if (effectiveBB <= 60) {
      if (!isStackOff) {
        callFreq = clamp01(callFreq + fourBetFreq)
        fourBetFreq = 0
      } else if (!isSuperPremium) {
        // Keep JJ/AKo mixed on 50 BB so preflop all-in frequency stays disciplined.
        const shift = fourBetFreq * 0.55
        fourBetFreq -= shift
        callFreq = clamp01(callFreq + shift)
        if (canRaise) fourBetTo = cap
      } else if (canRaise) {
        fourBetTo = cap
      }
    } else if (isStackOff && canRaise) {
      fourBetTo = cap
    } else {
      callFreq = clamp01(callFreq + fourBetFreq * 0.7)
      fourBetFreq *= 0.3
      if (canRaise) fourBetTo = cap
    }
  } else if (skillWait !== undefined && !isSuperPremium && fourBetTo > heroStack / 2) {
    callFreq = clamp01(callFreq + fourBetFreq)
    fourBetFreq = 0
  }

  const foldFreq = Math.max(0, 1 - fourBetFreq - callFreq)
  const list: { move: Move; frequency: number }[] = []
  if (canRaise && fourBetFreq > 0) {
    list.push({ move: { type: 'raise', to: fourBetTo }, frequency: fourBetFreq })
  } else if (!canRaise && fourBetFreq > 0) {
    callFreq += fourBetFreq
  }
  if (callFreq > 0) list.push({ move: { type: 'call' }, frequency: callFreq })
  if (foldFreq > 0 || list.length === 0) list.push({ move: { type: 'fold' }, frequency: list.length ? foldFreq : 1 })
  return toActionFrequencies(list)
}
