import {
  RANKS,
  SUIT_GLYPH,
  rankLabel,
  type Card,
  type SkillJoker,
  type Snapshot,
} from '@deveek/protocol'
import { cardIndexOf, scoreIndices, scoreLabel } from './cards'

export const cardText = (card: Card) => rankLabel(card) + SUIT_GLYPH[card[1]]
const ranks = [...RANKS].map((value) => ({ value, label: rankLabel(value) }))
const rank = (card: Card) => RANKS.indexOf(card[0])

export interface Read {
  viewer?: number
  target?: number
  dependsOn?: number
  street?: number
  forecastTarget?: 'turn' | 'river'
  boardDependent?: boolean
  matches: (cards: Card[]) => boolean
}

function observed<T>(actual: Card[], measure: (hand: Card[]) => T) {
  const value = measure(actual)
  return (hand: Card[]) => measure(hand) === value
}

export interface SkillContext {
  phase: Snapshot['phase']
  cards: Card[]
  board: Card[]
  shown: Card[]
  other?: { cards: Card[]; chips: number; shown: Card[] }
  bettor?: { cards: Card[]; chips: number; shown: Card[] }
  chips: number
  maxOtherChips: number
  minAbleChips: number
  big: number
  bet: number
  call: number
  minTo: number
  canRaise: boolean
  unacted: boolean
  hasUnactedOpponent: boolean
  swapped: boolean
  hasDeck: boolean
}

export function skillFor(id: SkillJoker, c: SkillContext): Snapshot['skill'] {
  const postflop = c.phase === 'flop' || c.phase === 'turn'
  const afterFlop = c.board.length >= 3
  const target = c.bettor ?? c.other
  switch (id) {
    case 'lulu': {
      const betMax = c.bet === 0 && c.other ? Math.min(c.chips, c.maxOtherChips) - 1 : 0
      return postflop && c.shown.length < 2 && betMax >= c.minTo ? { betMax } : undefined
    }
    case 'glacier':
      return postflop && c.bet === 0 && c.canRaise ? { freezeBet: true } : undefined
    case 'duo': {
      const dareBetMax = c.bet === 0 && c.other ? Math.min(c.chips, c.maxOtherChips) - 1 : 0
      return postflop && c.canRaise && dareBetMax >= c.minTo ? { dareBetMax } : undefined
    }
    case 'lion':
      return postflop && c.bet === 0 && c.hasUnactedOpponent ? { check: true } : undefined
    case 'negative':
      return afterFlop && c.bet === 0 && !c.swapped && c.hasUnactedOpponent ? {} : undefined
    case 'honey':
      return postflop && c.bet === 0 && c.minAbleChips > c.big ? {} : undefined
    case 'heart':
      return c.phase === 'preflop' && c.hasDeck ? {} : undefined
    case 'scarlet':
      return postflop && c.hasDeck ? { hole: true } : undefined
    case 'sakura':
    case 'moon':
      return postflop && c.hasDeck ? {} : undefined
    case 'arcade':
      return afterFlop && c.call > 0 && c.hasDeck && c.shown.length < 2 ? { hole: true } : undefined
    case 'mask':
      return postflop && target && c.hasDeck ? {} : undefined
    case 'sundae':
      return c.phase === 'flop' && c.other ? {} : undefined
    case 'clock':
      return afterFlop && c.bet === 0 && c.hasDeck ? {} : undefined
    case 'pond':
      return c.phase === 'flop' && c.bet === 0 && c.hasDeck ? {} : undefined
    case 'gold':
    case 'orbit':
      return c.phase === 'flop' ? {} : undefined
    case 'blaze':
      return postflop && c.call > 0 && c.shown.length < 2 ? { hole: true } : undefined
    case 'captain':
      return postflop && c.other && c.shown.length < 2 && c.other.shown.length < 2 ? { hole: true } : undefined
    case 'prism':
      return postflop && c.other ? {} : undefined
    case 'mime':
      return afterFlop && c.other ? {} : undefined
    case 'spade':
      return afterFlop && c.call > 0 && c.bettor ? {} : undefined
    case 'diamond':
      return afterFlop && target ? { options: ranks } : undefined
    case 'mint':
      return afterFlop && c.call > 0 && c.bettor && c.bettor.shown.length < 2 ? {} : undefined
  }
}

export function forecastRead(
  viewer: number | undefined,
  street: number,
  forecastTarget: 'turn' | 'river',
  expected: Card,
): Read {
  const index = forecastTarget === 'river' && street === 3 ? 1 : 0
  return {
    viewer,
    street,
    forecastTarget,
    matches: (future) => future[index] === expected,
  }
}

export function forecastRankRead(
  street: number,
  forecastTarget: 'turn' | 'river',
  expectedRank: string,
): Read {
  const index = forecastTarget === 'river' && street === 3 ? 1 : 0
  return {
    street,
    forecastTarget,
    matches: (future) => future[index]?.[0] === expectedRank,
  }
}

export function cardKnownRead(viewer: number, target: number, card: Card): Read {
  return {
    viewer,
    target,
    matches: (hand) => hand.includes(card),
  }
}

export function handTierRead(target: number, cards: Card[], board: Card[]): { tier: string; read: Read } {
  const n = board.length
  const buf = new Int32Array(n + 2)
  for (let i = 0; i < n; i++) buf[i] = cardIndexOf(board[i])
  buf[n] = cardIndexOf(cards[0])
  buf[n + 1] = cardIndexOf(cards[1])
  const tier = scoreLabel(scoreIndices(buf, n + 2))
  return {
    tier,
    read: {
      target,
      boardDependent: true,
      matches: (hand) => {
        buf[n] = cardIndexOf(hand[0])
        buf[n + 1] = cardIndexOf(hand[1])
        return scoreLabel(scoreIndices(buf, n + 2)) === tier
      },
    },
  }
}

export function rankPresenceRead(target: number, cards: Card[], choice: string): { has: boolean; read: Read } {
  const has = cards.some((c) => c[0] === choice)
  return {
    has,
    read: {
      target,
      matches: observed(cards, (hand) => hand.some((c) => c[0] === choice)),
    },
  }
}

export function highRankRead(viewer: number, target: number, cards: Card[]): { highRank: string; read: Read } {
  const high = Math.max(...cards.map(rank))
  return {
    highRank: rankLabel(RANKS[high]),
    read: {
      viewer,
      target,
      matches: (hand) => Math.max(...hand.map(rank)) === high,
    },
  }
}

export function handCompareReads(
  p: { seat: number; cards: Card[] },
  other: { seat: number; cards: Card[] },
  board: Card[],
): { cmp: number; reads: Read[] } {
  const n = board.length
  const buf = new Int32Array(n + 2)
  for (let i = 0; i < n; i++) buf[i] = cardIndexOf(board[i])
  buf[n] = cardIndexOf(p.cards[0])
  buf[n + 1] = cardIndexOf(p.cards[1])
  const mine = scoreIndices(buf, n + 2)
  buf[n] = cardIndexOf(other.cards[0])
  buf[n + 1] = cardIndexOf(other.cards[1])
  const theirs = scoreIndices(buf, n + 2)
  // Match pokersolver's compare sign: < 0 when mine > theirs, > 0 when mine < theirs.
  const cmp = Math.sign(theirs - mine)
  return {
    cmp,
    reads: [
      {
        viewer: p.seat,
        target: other.seat,
        dependsOn: p.seat,
        boardDependent: true,
        matches: (hand) => {
          buf[n] = cardIndexOf(hand[0])
          buf[n + 1] = cardIndexOf(hand[1])
          return Math.sign(scoreIndices(buf, n + 2) - mine) === cmp
        },
      },
    ],
  }
}

export function jokerOffer(ids: SkillJoker[], _seats: number): SkillJoker[] {
  const pool = [...ids]
  return Array.from({ length: 3 }, () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0])
}
