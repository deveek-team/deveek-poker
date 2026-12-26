import {
  RANKS,
  isWildCard,
  type BossPowerId,
  type Card,
  type ChallengeBotPersonaId,
  type Move,
} from '@deveek/protocol'
import { chooseMove } from './bot-strategy'
import type { BotProfile } from './bot-styles'
import { scoreCategory } from './cards'
import { CHALLENGE_BOT_PERSONAS } from './challenge-catalog'
import { evaluateChallengeHand } from './challenge-eval'
import type { Player, Table } from './index'

const rankIdx = (c: Card) => (isWildCard(c) ? 13 : RANKS.indexOf(c[0]))

export interface ChallengeBotDecisionContext {
  persona: ChallengeBotPersonaId
  bossPower?: BossPowerId
  isBoss?: boolean
  /** Optional deterministic RNG in [0, 1). Falls back to Math.random if omitted. */
  rand?: () => number
  /** Current rotating stance for Awakened Lulu. */
  luluStance?: 'aggro' | 'trap'
}

function preflopStrength(cards: readonly Card[]): number {
  if (cards.length < 1) return 0.2
  if (cards.some(isWildCard)) return 0.96
  if (cards.length === 1) return 0.12 + rankIdx(cards[0]) * 0.03
  let best = 0.1
  for (let i = 0; i < cards.length; i++) {
    for (let j = i + 1; j < cards.length; j++) {
      const a = rankIdx(cards[i])
      const b = rankIdx(cards[j])
      const hi = Math.max(a, b)
      const lo = Math.min(a, b)
      let s: number
      if (hi === lo) s = 0.56 + hi * 0.034
      else {
        const suited = cards[i][1] === cards[j][1]
        const gap = hi - lo
        s = 0.04 + hi * 0.04 + lo * 0.018 + (suited ? 0.09 : 0) + (gap <= 2 ? 0.04 : 0)
      }
      if (s > best) best = s
    }
  }
  // Extra hole cards naturally raise realized equity.
  if (cards.length >= 3) best = Math.min(0.98, best + 0.08 * (cards.length - 2))
  return best
}

function hasDraw(cards: readonly Card[], board: readonly Card[], phase?: string): boolean {
  if (board.length < 2 || phase === 'river' || board.length >= 5) return false
  if (cards.some(isWildCard) || board.some(isWildCard)) return true
  const all = [...cards, ...board]
  if (cards.some((c) => all.filter((x) => x[1] === c[1]).length === 4)) return true
  const ranks = new Set(all.map((c) => rankIdx(c) + 2))
  if (ranks.has(14)) ranks.add(1)
  for (let low = 1; low <= 10; low++) {
    let cnt = 0
    for (let r = low; r < low + 5; r++) if (ranks.has(r)) cnt++
    if (cnt === 4) return true
  }
  return false
}

function clampRaise(to: number, minTo: number, maxTo: number): number {
  return Math.max(minTo, Math.min(maxTo, Math.round(to)))
}

function fallbackBotMove(
  cat: number,
  preStr: number,
  preflop: boolean,
  draw: boolean,
  c: { call: number; minTo: number; maxTo: number; canRaise: boolean },
  pot: number,
  big: number,
  rand: () => number,
): Move {
  const callFrac = c.call / Math.max(1, pot + c.call)
  if (preflop) {
    if (c.call === 0) {
      if (c.canRaise && (preStr >= 0.52 || rand() < 0.25)) {
        return { type: 'raise', to: clampRaise(big * 3, c.minTo, c.maxTo) }
      }
      return { type: 'check' }
    }
    if (preStr >= 0.72 && c.canRaise && rand() < 0.6) {
      return { type: 'raise', to: clampRaise(c.minTo + big * 2, c.minTo, c.maxTo) }
    }
    if (preStr >= 0.42 || (callFrac <= 0.28 && preStr >= 0.3)) return { type: 'call' }
    return { type: 'fold' }
  }
  if (cat >= 3) {
    if (c.canRaise && rand() < 0.78) {
      return { type: 'raise', to: clampRaise(Math.round(pot * 0.75 + c.minTo * 0.3), c.minTo, c.maxTo) }
    }
    return c.call > 0 ? { type: 'call' } : { type: 'check' }
  }
  if (cat >= 1) {
    if (c.call === 0) {
      if (c.canRaise && (cat >= 2 || rand() < 0.45)) {
        return { type: 'raise', to: clampRaise(Math.round(pot * 0.55), c.minTo, c.maxTo) }
      }
      return { type: 'check' }
    }
    if (cat >= 2 || callFrac <= 0.42) return { type: 'call' }
    return { type: 'fold' }
  }
  if (draw && c.call > 0 && callFrac <= 0.34) return { type: 'call' }
  if (c.call === 0) {
    if (c.canRaise && rand() < (draw ? 0.3 : 0.16)) {
      return { type: 'raise', to: clampRaise(Math.round(pot * 0.55), c.minTo, c.maxTo) }
    }
    return { type: 'check' }
  }
  return { type: 'fold' }
}

/**
 * Ensures any persona override strictly obeys table rules (noCall, mustBet, streetFrozen, hookedTarget, min/max raise).
 */
function sanitizeMove(table: Table, p: Player, proposed: Move): Move {
  const view = table.view(p.seat)
  const c = view.choices
  if (!c) return { type: 'fold' }
  const noCall = Boolean(view.noCall && c.call > 0)
  const mustBet = Boolean(view.mustBet && c.call === 0)
  const hooked = table.isHookedSeat(p.seat) && c.call > 0

  if (proposed.type === 'fold' && hooked) {
    if (!noCall) return { type: 'call' }
    if (c.canRaise) return { type: 'raise', to: c.minTo }
    return { type: 'call' }
  }
  if (proposed.type === 'call') {
    if (c.call === 0) return mustBet && c.canRaise ? { type: 'raise', to: c.minTo } : { type: 'check' }
    if (noCall) return c.canRaise ? { type: 'raise', to: c.minTo } : hooked ? { type: 'call' } : { type: 'fold' }
    return { type: 'call' }
  }
  if (proposed.type === 'check') {
    if (c.call > 0) return noCall ? (hooked && c.canRaise ? { type: 'raise', to: c.minTo } : { type: 'fold' }) : { type: 'call' }
    if (mustBet) return c.canRaise ? { type: 'raise', to: c.minTo } : { type: 'fold' }
    return { type: 'check' }
  }
  if (proposed.type === 'raise') {
    if (!c.canRaise || c.minTo > c.maxTo) {
      if (c.call > 0) return noCall && !hooked ? { type: 'fold' } : { type: 'call' }
      return { type: 'check' }
    }
    return { type: 'raise', to: clampRaise(proposed.to, c.minTo, c.maxTo) }
  }
  return proposed
}

/**
 * Dedicated Solo Challenge AI decision engine:
 * Gives each stage and Boss a genuinely distinct, readable, and exploitable poker identity
 * and safely supports multi-card hands (3+ hole cards), 6+ board cards, Wilds, duplicates, and Hook Call.
 */
export function chooseChallengeBotMove(
  table: Table,
  p: Player,
  ctx: ChallengeBotDecisionContext,
): Move {
  const rand = ctx.rand ?? Math.random
  const view = table.view(p.seat)
  const c = view.choices
  if (!c) return { type: 'fold' }

  const effectivePersonaId: ChallengeBotPersonaId =
    ctx.bossPower === 'lulu_crown' && ctx.luluStance
      ? ctx.luluStance === 'aggro'
        ? 'maniac_aggro'
        : 'trap_master'
      : ctx.persona

  const spec = CHALLENGE_BOT_PERSONAS[effectivePersonaId]
  const preflop = view.phase === 'preflop'
  const big = Math.max(1, table.currentBig)
  const pot = Math.max(big, view.amount)
  const callFrac = c.call / (pot + c.call)
  const ev = evaluateChallengeHand(p.cards, view.board, { superHands: true })
  const cat = scoreCategory(ev.score)
  const preStr = preflopStrength(p.cards)
  const draw = !preflop && hasDraw(p.cards, view.board, view.phase)
  const noCall = Boolean(view.noCall && c.call > 0)

  const canUseGtoSolver =
    p.cards.length === 2 &&
    ((preflop && view.board.length === 0) || (!preflop && view.board.length >= 3 && view.board.length <= 5)) &&
    !p.cards.some(isWildCard) &&
    !view.board.some(isWildCard) &&
    new Set([...p.cards, ...view.board]).size === p.cards.length + view.board.length

  let move: Move
  if (canUseGtoSolver) {
    const syntheticProfile: BotProfile = {
      name: p.name,
      joker: p.joker === 'classic' ? 'lulu' : p.joker,
      style: spec.baseStyle,
      influence: spec.influence,
    }
    const rolls = ctx.rand
      ? new Uint32Array([
          Math.floor(rand() * 0xffffffff) >>> 0,
          Math.floor(rand() * 0xffffffff) >>> 0,
          Math.floor(rand() * 0xffffffff) >>> 0,
          Math.floor(rand() * 0xffffffff) >>> 0,
        ])
      : undefined
    move = chooseMove(table.botPosition(), syntheticProfile, rolls)
  } else {
    move = fallbackBotMove(cat, preStr, preflop, draw, c, pot, big, rand)
  }

  // --- 1. Boss Preflop Presence & Tactical Exploits (only reads PUBLIC info!) ---
  if (ctx.isBoss && preflop && c.call > 0 && !noCall && move.type === 'fold') {
    if (c.call <= big * 4 && p.chips > c.call * 2 && preStr >= 0.28 && rand() < 0.8) {
      move = { type: 'call' }
    }
  }

  if (ctx.bossPower === 'mind_drain' && !preflop) {
    const human = table.players.find((q) => !q.bot && !q.folded)
    const exposed = human ? table.getExposedHoleCards(human.seat) : []
    if (exposed.length > 0 && !isWildCard(exposed[0])) {
      const expCard = exposed[0]
      const humanHitPair = view.board.some((b) => b[0] === expCard[0])
      const humanFlushDanger = view.board.filter((b) => b[1] === expCard[1]).length >= 3
      if (!humanHitPair && !humanFlushDanger) {
        if (c.call === 0 && c.canRaise && (cat >= 1 || rand() < 0.42)) {
          move = { type: 'raise', to: clampRaise(Math.round(pot * 0.65), c.minTo, c.maxTo) }
        } else if (c.call > 0 && !noCall && cat >= 1 && callFrac < 0.4 && rand() < 0.5) {
          move = { type: 'call' }
        }
      } else if (humanHitPair && cat === 0 && c.call > big * 2 && rand() < 0.65) {
        move = { type: 'fold' }
      }
    }
  }

  if (ctx.bossPower === 'iron_tax' && !preflop && c.call === 0 && c.canRaise) {
    if ((cat >= 1 && rand() < 0.72) || (cat === 0 && draw && rand() < 0.5) || (cat === 0 && rand() < 0.28)) {
      move = { type: 'raise', to: clampRaise(Math.round(pot * 0.6), c.minTo, c.maxTo) }
    }
  }

  if (ctx.bossPower === 'frost_lock' && view.phase === 'flop' && c.call === 0 && c.canRaise) {
    if ((cat >= 1 || draw) && rand() < 0.68) {
      move = { type: 'raise', to: clampRaise(Math.round(pot * 0.42), c.minTo, c.maxTo) }
    }
  }

  if (ctx.bossPower === 'blood_frenzy' && c.canRaise && c.call === 0) {
    if ((preflop && preStr >= 0.42 && rand() < 0.65) || (!preflop && (cat >= 1 || draw || rand() < 0.35))) {
      move = { type: 'raise', to: clampRaise(preflop ? big * 3 : Math.round(pot * 0.68), c.minTo, c.maxTo) }
    }
  }

  // --- 2. Distinct Persona Behavioral Overrides ---
  if (effectivePersonaId === 'fish_caller') {
    if (move.type === 'fold' && c.call > 0 && !noCall) {
      if (preflop && preStr >= 0.36 && c.call <= big * 5 && rand() < 0.72) {
        move = { type: 'call' }
      } else if (!preflop && (cat >= 1 || draw) && callFrac <= 0.48 && rand() < 0.75) {
        move = { type: 'call' }
      }
    } else if (move.type === 'raise' && cat < 2 && rand() < 0.65) {
      move = c.call > 0 && !noCall ? { type: 'call' } : { type: 'check' }
    }
  } else if (effectivePersonaId === 'nit_shark') {
    if (c.call > 0 && move.type !== 'fold') {
      const bigBet = callFrac >= 0.32 || c.call >= big * 3
      if (preflop && preStr < 0.56 && c.call >= big * 3 && rand() < 0.68) {
        move = { type: 'fold' }
      } else if (!preflop && bigBet && cat <= 1 && !draw && rand() < 0.62) {
        move = { type: 'fold' }
      }
    } else if (!preflop && move.type === 'raise' && cat === 0 && !draw && rand() < 0.7) {
      move = { type: 'check' }
    }
  } else if (effectivePersonaId === 'maniac_aggro') {
    if (c.canRaise && move.type === 'check' && !preflop) {
      if ((cat >= 1 || draw) && rand() < 0.55) {
        move = { type: 'raise', to: clampRaise(Math.round(pot * 0.72), c.minTo, c.maxTo) }
      } else if (cat === 0 && rand() < spec.bluffRate) {
        move = { type: 'raise', to: clampRaise(Math.round(pot * 0.8), c.minTo, c.maxTo) }
      }
    } else if (preflop && c.canRaise && c.call <= big && preStr >= 0.44 && rand() < 0.52) {
      move = { type: 'raise', to: clampRaise(big * 3, c.minTo, c.maxTo) }
    }
  } else if (effectivePersonaId === 'trap_master') {
    if (!preflop) {
      if (c.call === 0 && cat >= 2 && view.phase !== 'river' && rand() < 0.65) {
        move = { type: 'check' }
      } else if (c.call > 0 && c.canRaise && cat >= 2 && rand() < spec.checkRaiseRate + 0.25) {
        move = { type: 'raise', to: clampRaise(view.bet + Math.round(pot * 0.9), c.minTo, c.maxTo) }
      } else if (c.call > 0 && c.canRaise && draw && rand() < 0.24) {
        move = { type: 'raise', to: clampRaise(view.bet + Math.round(pot * 0.75), c.minTo, c.maxTo) }
      }
    }
  }

  // --- 3. Postflop Anti-Donation Guardrails (stop Guards/Bosses from punting full stacks with pure Air / weak river 1-pair) ---
  if (!preflop && !table.isHookedSeat(p.seat)) {
    const hugeCall = c.call >= Math.max(big * 5, Math.round(pot * 0.6)) || c.call >= Math.round(p.chips * 0.55)
    if (c.call > 0 && move.type !== 'fold') {
      if (cat === 0 && !draw && hugeCall && rand() < 0.92) {
        move = { type: 'fold' }
      } else if (
        view.phase === 'river' &&
        cat === 1 &&
        c.call >= Math.max(big * 6, Math.round(pot * 0.72)) &&
        effectivePersonaId !== 'fish_caller' &&
        rand() < 0.75
      ) {
        move = { type: 'fold' }
      }
    } else if (
      move.type === 'raise' &&
      cat === 0 &&
      !draw &&
      (effectivePersonaId === 'trap_master' || effectivePersonaId === 'balanced_pro') &&
      move.to - p.bet >= Math.max(big * 8, Math.round(p.chips * 0.45))
    ) {
      move = c.call > 0 ? { type: 'fold' } : { type: 'check' }
    }
  }

  return sanitizeMove(table, p, move)
}

export function playChallengeBot(table: Table, ctx: ChallengeBotDecisionContext): Move {
  const p = table.current!
  const move = chooseChallengeBotMove(table, p, ctx)
  table.move(p.seat, move)
  return move
}
