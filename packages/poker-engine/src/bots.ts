import { RANKS, type Card, type JokerId, type Move } from '@deveek/protocol'
import { chooseMove } from './bot-strategy'
import { botProfileByJoker, botProfileByName } from './bot-styles'
import { scoreCards } from './cards'
import type { Table } from './index'

// Match pokersolver's 1-based hand rank (1=High Card .. 9=Straight/Royal Flush).
const handRank = (score: number) => (score >>> 20) + 1

export const BOT_THINK_MS = 1375

const rankIdx = (c: Card) => RANKS.indexOf(c[0])

function preflopValue(cards: Card[]) {
  const [a, b] = cards.map(rankIdx)
  const high = Math.max(a, b)
  const low = Math.min(a, b)
  if (high === low) return 0.55 + high * 0.036
  const suited = cards[0][1] === cards[1][1]
  return 0.03 + high * 0.042 + low * 0.018 + Number(suited) * 0.1 + (12 - high + low) * 0.005
}

function hasFlushDraw(cards: Card[], board: Card[]) {
  if (board.length >= 5) return false
  const all = [...cards, ...board]
  return cards.some((c) => all.filter((x) => x[1] === c[1]).length === 4)
}

function hasStraightDraw(cards: Card[], board: Card[]) {
  if (board.length >= 5) return false
  const toSet = (cs: Card[]) => {
    const s = new Set(cs.map((c) => rankIdx(c) + 2))
    if (s.has(14)) s.add(1)
    return s
  }
  const all = toSet([...cards, ...board])
  const pub = toSet(board)
  for (let low = 1; low <= 10; low++) {
    let count = 0
    let pubCount = 0
    for (let r = low; r < low + 5; r++) {
      count += Number(all.has(r))
      pubCount += Number(pub.has(r))
    }
    if (count === 4 && pubCount < 4) return true
  }
  return false
}

const hasAnyDraw = (cards: Card[], board: Card[]) => hasFlushDraw(cards, board) || hasStraightDraw(cards, board)

function cardKeepScore(card: Card, other: Card, board: Card[]) {
  const r = rankIdx(card)
  let score = r
  if (board.some((b) => b[0] === card[0])) score += 18
  if (card[0] === other[0]) score += 20
  const suitCount = [...board, card, other].filter((c) => c[1] === card[1]).length
  if (suitCount >= 4 && board.length < 5) score += 14
  if (board.some((b) => Math.abs(rankIdx(b) - r) <= 2) && board.length < 5) score += 3
  return score
}

function flushThreat(cards: Card[], board: Card[], added?: Card) {
  const allBoard = added ? [...board, added] : board
  const suits = new Map<string, number>()
  for (const c of allBoard) suits.set(c[1], (suits.get(c[1]) ?? 0) + 1)
  for (const [s, count] of suits) {
    if (count >= 3 && cards.filter((c) => c[1] === s).length + count < 5) return true
  }
  return false
}

function decideHeart(cards: Card[], drawn: Card): '0' | '1' | 'skip' {
  const base = preflopValue(cards)
  const opt0 = preflopValue([drawn, cards[1]])
  const opt1 = preflopValue([cards[0], drawn])
  if (opt0 <= base && opt1 <= base) return 'skip'
  return opt0 >= opt1 ? '0' : '1'
}

function decideMoon(cards: Card[], board: Card[], nextCard: Card): 'keep' | 'burn' {
  const nowRank = handRank(scoreCards([...cards, ...board]))
  const afterRank = handRank(scoreCards([...cards, ...board, nextCard]))
  if (afterRank > nowRank) return 'keep'
  const scareFlush = flushThreat(cards, board, nextCard) && !flushThreat(cards, board)
  if (scareFlush && nowRank < 6) return 'burn'
  if (nowRank === 1) {
    // On Turn -> River, burn a brick to get a fresh shot; on Flop keep if it gives a draw or big overcard
    if (board.length === 4) return 'burn'
    return hasAnyDraw(cards, [...board, nextCard]) ? 'keep' : 'burn'
  }
  return 'keep'
}

function decideSakura(cards: Card[], board: Card[], offered: Card): '0' | '1' | 'skip' {
  const currentRank = handRank(scoreCards([...cards, ...board]))
  const score0 = scoreCards([offered, cards[1], ...board])
  const score1 = scoreCards([cards[0], offered, ...board])
  const upgrades = (optRank: number, nextCards: Card[]) =>
    optRank > currentRank ||
    (currentRank === 1 && board.length < 5 && hasAnyDraw(nextCards, board) && !hasAnyDraw(cards, board))
  const ok0 = upgrades(handRank(score0), [offered, cards[1]])
  const ok1 = upgrades(handRank(score1), [cards[0], offered])
  if (!ok0 && !ok1) return 'skip'
  if (ok0 && !ok1) return '0'
  if (ok1 && !ok0) return '1'
  return score0 >= score1 ? '0' : '1'
}

function diamondChoice(board: Card[]) {
  const counts = new Map<string, number>()
  for (const c of board) counts.set(c[0], (counts.get(c[0]) ?? 0) + 1)
  const paired = [...counts].find(([, n]) => n >= 2)?.[0]
  if (paired) return paired
  const high = board.reduce((a, b) => (rankIdx(a) > rankIdx(b) ? a : b))
  return rankIdx(high) >= 8 ? high[0] : 'A'
}

function shouldActivate(
  id: JokerId,
  board: Card[],
  cards: Card[],
  call: number,
  pot: number,
  big: number,
  phase: string,
): { fire: boolean; choice?: string } {
  if (id === 'heart') {
    return { fire: preflopValue(cards) < 0.52 }
  }
  const rank = board.length >= 3 ? handRank(scoreCards([...cards, ...board])) : 0
  const pocketPair = cards[0][0] === cards[1][0]
  const draw = board.length >= 3 && hasAnyDraw(cards, board)
  const keep0 = cardKeepScore(cards[0], cards[1], board)
  const keep1 = cardKeepScore(cards[1], cards[0], board)
  const weakIdx = keep0 <= keep1 ? 0 : 1
  const strongIdx = 1 - weakIdx
  const pressure = call > 0 || pot >= 4 * big

  switch (id) {
    case 'scarlet':
      return {
        fire: Boolean(
          rank &&
            !pocketPair &&
            !draw &&
            (rank === 1 ||
              (rank === 2 && rankIdx(cards[weakIdx]) <= 7 && !board.some((b) => b[0] === cards[weakIdx][0]))),
        ),
        choice: String(weakIdx),
      }
    case 'arcade':
      return {
        fire: Boolean(
          rank &&
            !pocketPair &&
            !draw &&
            (rank === 1 || (rank === 2 && phase === 'river' && call >= 2 * big)),
        ),
        choice: String(strongIdx),
      }
    case 'pond':
      return {
        fire: Boolean(rank === 1 && !draw),
      }
    case 'clock': {
      if (!rank) return { fire: false }
      const last = board[board.length - 1]
      const scary = board.length >= 4 && flushThreat(cards, board) && !flushThreat(cards, board.slice(0, -1))
      const boardPaired = board.slice(0, -1).some((b) => b[0] === last[0])
      const over = rank === 2 && rankIdx(last) >= 10 && !cards.some((c) => c[0] === last[0])
      return {
        fire:
          (rank === 1 && !draw) ||
          (rank === 2 && (scary || over || (board.length >= 4 && boardPaired))) ||
          (rank < 6 && scary),
      }
    }
    case 'sakura':
      return { fire: Boolean(rank && rank <= 2) }
    case 'moon':
      return { fire: pressure || phase === 'turn' || Math.random() < 0.72 }
    case 'honey': {
      const topBoard = Math.max(...board.map(rankIdx))
      const strongPair =
        rank === 2 &&
        (pocketPair ? rankIdx(cards[0]) >= topBoard : cards.some((c) => rankIdx(c) === topBoard))
      return { fire: Boolean(rank && (rank >= 3 || strongPair || Math.random() < 0.22)) }
    }
    case 'mask':
      return { fire: call > 0 || (pot >= 3 * big && Math.random() < 0.8) }
    case 'sundae':
      return { fire: Boolean(rank === 1 && !draw) }
    case 'negative':
      return { fire: Math.random() < 0.85 }
    case 'gold':
      return { fire: Math.random() < 0.85 }
    case 'orbit':
      return { fire: Math.random() < 0.88 }
    case 'blaze':
      return {
        fire: Boolean(
          rank &&
            rank < 5 &&
            (draw || (phase === 'turn' && call >= 2 * big) || call >= 3 * big),
        ),
        choice: String(weakIdx),
      }
    case 'captain':
      return { fire: pressure || Math.random() < 0.72, choice: String(weakIdx) }
    case 'prism':
      return { fire: pressure || Math.random() < 0.85 }
    case 'spade':
      return { fire: Math.random() < 0.92 }
    case 'diamond':
      return { fire: call > 0 || (pot >= 3 * big && Math.random() < 0.8), choice: diamondChoice(board) }
    case 'mime':
      return { fire: pressure || Math.random() < 0.82 }
    case 'mint':
      return { fire: Math.random() < 0.92 }
    default:
      return { fire: false }
  }
}

export function playBot(table: Table, rolls?: Uint32Array<ArrayBuffer>) {
  const p = table.current!
  let view = table.view(p.seat)
  const profile = botProfileByJoker(p.joker) ?? botProfileByName(p.name)
  const skill = view.skill

  if (skill && !skill.betMax && !skill.dareBetMax && !skill.freezeBet && !skill.check) {
    const decision = shouldActivate(
      p.joker,
      view.board,
      p.cards,
      view.choices!.call,
      view.amount,
      view.rules.big,
      view.phase,
    )
    if (decision.fire) {
      table.activateSkill(p, decision.choice)
      if (table.current !== p) return
      view = table.view(p.seat)
      if (view.skillPending) {
        const pendingChoice =
          view.skillPending.id === 'moon'
            ? decideMoon(p.cards, view.board, view.skillPending.card)
            : view.skillPending.id === 'heart'
              ? decideHeart(p.cards, view.skillPending.card)
              : decideSakura(p.cards, view.board, view.skillPending.card)
        table.activateSkill(p, pendingChoice)
        view = table.view(p.seat)
      }
    }
  }

  const keep0 = view.board.length >= 3 ? cardKeepScore(p.cards[0], p.cards[1], view.board) : rankIdx(p.cards[0])
  const keep1 = view.board.length >= 3 ? cardKeepScore(p.cards[1], p.cards[0], view.board) : rankIdx(p.cards[1])
  const show = keep0 <= keep1 ? 0 : 1
  const rank = view.board.length >= 3 ? handRank(scoreCards([...p.cards, ...view.board])) : 0
  const draw = view.board.length >= 3 && hasAnyDraw(p.cards, view.board)
  const liveCount = view.players.filter((q) => q.status === 'playing' || q.status === 'allin').length
  const liveSkill = view.skill
  const choices = view.choices!
  let move: Move | undefined

  // Targeted +EV proactive triggers for move-coupled skills (never blasting pure air into 4 players!)
  if (liveSkill && rank) {
    const size = (frac: number, cap: number) =>
      Math.min(cap, Math.max(choices.minTo, Math.round(view.amount * frac)))
    if (liveSkill.dareBetMax) {
      // Polarized Raise-or-Fold: trap with Two Pair+, or semi-bluff/bluff in heads-up!
      if ((rank >= 3 && Math.random() < 0.7) || ((draw || liveCount === 2) && rank === 1 && Math.random() < 0.35)) {
        move = { type: 'raise', to: size(rank >= 3 ? 0.45 : 0.6, liveSkill.dareBetMax), joker: true }
      }
    } else if (liveSkill.freezeBet) {
      // Compact block-bet with draws or decent pair (avoid spewing OOP with weak bottom pair into 4 players)
      const topBoard = Math.max(...view.board.map(rankIdx))
      const topPair = rank === 2 && (p.cards[0][0] === p.cards[1][0] ? rankIdx(p.cards[0]) >= topBoard : p.cards.some((c) => rankIdx(c) === topBoard))
      if ((draw && Math.random() < 0.55) || (topPair && Math.random() < 0.45)) {
        move = { type: 'raise', to: size(0.4, choices.maxTo), joker: true }
      }
    } else if (liveSkill.betMax) {
      if (rank >= 3 && Math.random() < 0.5) {
        move = { type: 'raise', to: size(0.55, liveSkill.betMax), show }
      }
    } else if (liveSkill.check && !view.mustBet) {
      // Check-Roar trap ONLY with real monsters (for Check-Raise!) — otherwise let solver pick check naturally
      if (rank >= 3 && Math.random() < 0.55) {
        move = { type: 'check', joker: true }
      }
    }
  }

  if (!move) {
    move = chooseMove(table.botPosition(), profile, rolls)
    // In Squid Game danger (0 squids with <= 2 zero-squid players left), bots fight slightly harder to win a squid!
    if (
      table.squidActive &&
      p.squids === 0 &&
      (view.squidDangerSeats?.includes(p.seat) ?? false)
    ) {
      if (move.type === 'fold' && choices.call > 0 && choices.call <= 3 * view.rules.big && Math.random() < 0.35) {
        move = { type: 'call' }
      } else if (move.type === 'check' && choices.canRaise && Math.random() < 0.25) {
        const to = Math.min(choices.maxTo, Math.max(choices.minTo, Math.round(view.amount * 0.5)))
        move = { type: 'raise', to }
      }
    }
    if (view.showOnCall && move.type === 'call') move = { ...move, show }
    if (liveSkill?.betMax && move.type === 'raise' && move.to <= liveSkill.betMax) move = { ...move, show }
    if (liveSkill?.dareBetMax && move.type === 'raise' && move.to <= liveSkill.dareBetMax && (!rank || rank !== 2)) {
      move = { ...move, joker: true }
    }
    if (liveSkill?.freezeBet && move.type === 'raise' && rank && rank <= 2) {
      const cap = Math.max(choices.minTo, Math.min(move.to, Math.round(view.amount * 0.6)))
      move = { type: 'raise', to: cap, joker: true }
    }
    if (liveSkill?.check && move.type === 'check' && Math.random() < 0.85) move = { ...move, joker: true }
  }
  table.move(p.seat, move)
}
