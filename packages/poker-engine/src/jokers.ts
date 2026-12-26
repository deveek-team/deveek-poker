import {
  RANKS,
  SUITS,
  SUIT_GLYPH,
  isWildCard,
  rankLabel,
  type Card,
  type ChallengeHandMods,
  type SkillJoker,
  type Snapshot,
  type SuperSkillTarget,
} from '@deveek/protocol'
import { cardIndexOf, scoreIndices } from './cards'
import { evaluateChallengeHand } from './challenge-eval'

export const cardText = (card: Card) => (isWildCard(card) ? '鬼★' : rankLabel(card) + SUIT_GLYPH[card[1]])

export function shiftCardRank(card: Card, delta: 1 | -1): Card {
  if (isWildCard(card)) return card
  const idx = RANKS.indexOf(card[0])
  if (idx < 0) return card
  const next = (idx + delta + RANKS.length) % RANKS.length
  return (RANKS[next] + card[1]) as Card
}

export function recolorCardSuit(card: Card, suit: string): Card {
  if (isWildCard(card) || !SUITS.includes(suit)) return card
  return (card[0] + suit) as Card
}

export interface Read {
  viewer?: number
  target?: number
  dependsOn?: number
  street?: number
  forecastTarget?: 'turn' | 'river'
  boardDependent?: boolean
  matches: (cards: Card[]) => boolean
}

export interface SkillContext {
  phase: Snapshot['phase']
  cards: Card[]
  board: Card[]
  shown: Card[]
  other?: { cards: Card[]; chips: number; shown: Card[] }
  bettor?: { cards: Card[]; chips: number; shown: Card[] }
  targets: SuperSkillTarget[]
  ableTargets: SuperSkillTarget[]
  hiddenTargets: SuperSkillTarget[]
  chips: number
  invested: number
  pot: number
  maxOtherChips: number
  minAbleChips: number
  big: number
  bet: number
  call: number
  minTo: number
  maxTo: number
  canRaise: boolean
  unacted: boolean
  hasUnactedOpponent: boolean
  hasDeck: boolean
  hasExclusive: boolean
  hasShortMade: boolean
  hasStashed: boolean
  lowball: boolean
  dualRiver: boolean
  insured: boolean
}

export function skillFor(id: SkillJoker, c: SkillContext): Snapshot['skill'] {
  const postflop = c.phase === 'flop' || c.phase === 'turn'
  const afterFlop = c.phase !== 'preflop'
  const nonWildCount = c.cards.filter((card) => !isWildCard(card)).length

  switch (id) {
    case 'heart':
      return (c.phase === 'preflop' || c.phase === 'flop') && c.cards.length < 4 && c.hasDeck
        ? { kind: 'instant' }
        : undefined
    case 'orbit':
      return postflop && !c.hasExclusive && c.hasDeck ? { kind: 'instant' } : undefined
    case 'prism':
      return postflop && c.board.length >= 1 && !c.board.some(isWildCard)
        ? { kind: 'board', board: true }
        : undefined
    case 'spade':
      return postflop && !c.hasShortMade ? { kind: 'instant' } : undefined
    case 'blaze':
      return afterFlop && c.board.length >= 1 ? { kind: 'board', board: true } : undefined
    case 'sakura':
      return postflop && c.board.length < 7 && c.hasDeck ? { kind: 'instant' } : undefined
    case 'pond':
      return postflop && !c.dualRiver && c.hasDeck ? { kind: 'instant' } : undefined
    case 'clock':
      return postflop && c.bet === 0 ? { kind: 'instant' } : undefined
    case 'scarlet':
      return postflop && c.board.length >= 1 && c.cards.length >= 1
        ? { kind: 'hole_board', hole: true, board: true }
        : undefined
    case 'sundae':
      return postflop && c.targets.length > 0 && c.cards.length >= 1
        ? { kind: 'hole_target', hole: true, targets: c.targets }
        : undefined
    case 'mime':
      return postflop && c.targets.length > 0 && c.cards.length < 4
        ? { kind: 'target', targets: c.targets }
        : undefined
    case 'honey':
      return nonWildCount >= 1 && !c.hasStashed && c.hasDeck ? { kind: 'hole', hole: true } : undefined
    case 'diamond':
      return postflop && nonWildCount >= 1 ? { kind: 'hole_rank_shift', hole: true } : undefined
    case 'gold':
      return postflop && nonWildCount >= 1
        ? {
            kind: 'suit',
            options: [
              { value: 's', label: '♠ 黑桃' },
              { value: 'h', label: '♥ 红心' },
              { value: 'd', label: '♦ 方块' },
              { value: 'c', label: '♣ 梅花' },
            ],
          }
        : undefined
    case 'negative':
      return postflop && !c.lowball ? { kind: 'instant' } : undefined
    case 'lulu': {
      const betMax = c.bet === 0 && c.other ? Math.min(c.chips, c.maxOtherChips) - 1 : 0
      return postflop && c.shown.length < c.cards.length && betMax >= c.minTo
        ? { kind: 'bet_show', betMax }
        : undefined
    }
    case 'duo': {
      const dareBetMax = c.bet === 0 && c.other ? Math.min(c.chips, c.maxOtherChips) - 1 : 0
      return postflop && c.bet === 0 && c.canRaise && dareBetMax >= c.minTo
        ? { kind: 'bet_dare', dareBetMax }
        : undefined
    }
    case 'glacier':
      return postflop && c.bet === 0 && c.canRaise ? { kind: 'bet_freeze', freezeBet: true } : undefined
    case 'captain': {
      const hookBetMax =
        c.bet === 0 && c.canRaise && c.ableTargets.length > 0
          ? Math.min(c.maxTo, Math.max(c.minTo, c.pot))
          : 0
      return postflop && hookBetMax >= c.minTo
        ? { kind: 'bet_hook', hookBetMax, targets: c.ableTargets }
        : undefined
    }
    case 'lion':
      return postflop && c.bet === 0 && c.hasUnactedOpponent ? { kind: 'check', check: true } : undefined
    case 'arcade':
      return afterFlop && !c.insured && c.invested >= c.big ? { kind: 'instant' } : undefined
    case 'mask':
      return postflop && c.targets.length > 0 && c.hasDeck ? { kind: 'target', targets: c.targets } : undefined
    case 'moon':
      return postflop && c.hasDeck ? { kind: 'instant' } : undefined
    case 'mint':
      return afterFlop && c.hiddenTargets.length > 0 ? { kind: 'target', targets: c.hiddenTargets } : undefined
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

export function cardKnownRead(viewer: number, target: number, card: Card): Read {
  return {
    viewer,
    target,
    matches: (hand) => hand.includes(card),
  }
}

export function handCompareReads(
  p: { seat: number; cards: Card[] },
  other: { seat: number; cards: Card[] },
  board: Card[],
  myMods?: ChallengeHandMods,
  otherMods?: ChallengeHandMods,
  invert = false,
): { cmp: number; reads: Read[] } {
  const standardOnly =
    !invert &&
    !myMods &&
    !otherMods &&
    p.cards.length === 2 &&
    other.cards.length === 2 &&
    board.length >= 3 &&
    board.length <= 5 &&
    !p.cards.some(isWildCard) &&
    !other.cards.some(isWildCard) &&
    !board.some(isWildCard)

  if (standardOnly) {
    const n = board.length
    const buf = new Int32Array(n + 2)
    for (let i = 0; i < n; i++) buf[i] = cardIndexOf(board[i])
    buf[n] = cardIndexOf(p.cards[0])
    buf[n + 1] = cardIndexOf(p.cards[1])
    const mine = scoreIndices(buf, n + 2)
    buf[n] = cardIndexOf(other.cards[0])
    buf[n + 1] = cardIndexOf(other.cards[1])
    const theirs = scoreIndices(buf, n + 2)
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

  const mine = evaluateChallengeHand(p.cards, board, { ...myMods, superHands: true, invertShowdown: invert }).score
  const theirs = evaluateChallengeHand(other.cards, board, { ...otherMods, superHands: true, invertShowdown: invert }).score
  // cmp < 0 means mine wins, cmp > 0 means theirs wins, cmp === 0 means tie.
  const cmp = invert ? Math.sign(mine - theirs) : Math.sign(theirs - mine)
  return { cmp, reads: [] }
}

export function jokerOffer(ids: SkillJoker[], _seats: number): SkillJoker[] {
  const pool = [...ids]
  return Array.from({ length: 3 }, () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0])
}
