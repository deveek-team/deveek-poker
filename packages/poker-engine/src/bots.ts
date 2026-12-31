import {
  RANKS,
  SUITS,
  isWildCard,
  type Card,
  type ChallengeHandMods,
  type JokerId,
  type Move,
  type SuperSkillTarget,
} from '@deveek/protocol'
import { chooseMove } from './bot-strategy'
import { BOT_STYLES, botProfileByJoker, botProfileByName } from './bot-styles'
import { scoreCategory } from './cards'
import { evaluateChallengeHand } from './challenge-eval'
import { recolorCardSuit, shiftCardRank } from './jokers'
import type { Table } from './index'

export const BOT_THINK_MS = 1375

const rankIdx = (c: Card) => (isWildCard(c) ? 12 : RANKS.indexOf(c[0]))

function evalScore(cards: Card[], board: Card[], mods?: ChallengeHandMods) {
  return evaluateChallengeHand(cards, board, { ...mods, superHands: true })
}

function handCat(cards: Card[], board: Card[], mods?: ChallengeHandMods) {
  return scoreCategory(evalScore(cards, board, mods).score)
}

function hasFlushDraw(cards: Card[], board: Card[], need = 4) {
  if (board.length >= 5) return false
  const all = [...cards, ...board].filter((c) => !isWildCard(c))
  return cards.some((c) => !isWildCard(c) && all.filter((x) => x[1] === c[1]).length >= need)
}

function hasStraightDraw(cards: Card[], board: Card[]) {
  if (board.length >= 5) return false
  const toSet = (cs: Card[]) => {
    const s = new Set(cs.filter((c) => !isWildCard(c)).map((c) => rankIdx(c) + 2))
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

const hasAnyDraw = (cards: Card[], board: Card[], fourFlush = false) =>
  hasFlushDraw(cards, board, fourFlush ? 3 : 4) || hasStraightDraw(cards, board)

function cardKeepScore(card: Card, others: Card[], board: Card[]) {
  if (isWildCard(card)) return 999
  const r = rankIdx(card)
  let score = r
  if (board.some((b) => !isWildCard(b) && b[0] === card[0])) score += 18
  if (others.some((o) => !isWildCard(o) && o[0] === card[0])) score += 20
  const suitCount = [...board, card, ...others].filter((c) => !isWildCard(c) && c[1] === card[1]).length
  if (suitCount >= 4 && board.length < 5) score += 14
  if (board.some((b) => !isWildCard(b) && Math.abs(rankIdx(b) - r) <= 2) && board.length < 5) score += 3
  return score
}

function flushThreat(cards: Card[], board: Card[]) {
  const suits = new Map<string, number>()
  for (const c of board) if (!isWildCard(c)) suits.set(c[1], (suits.get(c[1]) ?? 0) + 1)
  for (const [s, count] of suits) {
    if (count >= 3 && cards.filter((c) => !isWildCard(c) && c[1] === s).length + count < 5) return true
  }
  return false
}

function decideMoonScry(cards: Card[], board: Card[], candidates: Card[], mods?: ChallengeHandMods): string {
  const lowball = Boolean(mods?.invertShowdown)
  let bestIdx = 0
  let bestMetric = lowball ? Number.POSITIVE_INFINITY : -1
  for (let i = 0; i < candidates.length; i++) {
    const nextBoard = [...board, candidates[i]]
    const ev = evalScore(cards, nextBoard, mods)
    if (lowball) {
      if (ev.score < bestMetric) {
        bestMetric = ev.score
        bestIdx = i
      }
    } else {
      const threatPenalty = flushThreat(cards, nextBoard) && scoreCategory(ev.score) < 5 ? 0.5 : 0
      const metric = ev.score - threatPenalty * (1 << 19)
      if (metric > bestMetric) {
        bestMetric = metric
        bestIdx = i
      }
    }
  }
  return String(bestIdx)
}

function pickHoleWeakStrong(cards: Card[], board: Card[]) {
  const scores = cards.map((c, i) =>
    board.length >= 1
      ? cardKeepScore(c, cards.filter((_, j) => j !== i), board)
      : rankIdx(c) + (cards.filter((x) => x[0] === c[0]).length > 1 ? 15 : 0),
  )
  let weakIdx = 0
  let strongIdx = 0
  for (let i = 1; i < scores.length; i++) {
    if (scores[i] < scores[weakIdx]) weakIdx = i
    if (scores[i] > scores[strongIdx]) strongIdx = i
  }
  return { weakIdx, strongIdx }
}

function pickTargetSeat(targets: SuperSkillTarget[] | undefined): string | undefined {
  if (!targets?.length) return undefined
  // targets[0] is already prioritized by Table.superTargets (last bettor first, then clockwise)
  return String(targets[0].seat)
}

function shouldActivate(
  id: JokerId,
  view: ReturnType<Table['view']>,
  cards: Card[],
  mods?: ChallengeHandMods,
): { fire: boolean; choice?: string } {
  const board = view.board
  const skill = view.skill
  const choices = view.choices!
  const call = choices.call
  const pot = view.amount
  const big = view.rules.big
  const phase = view.phase
  const lowball = Boolean(mods?.invertShowdown)
  const ev = board.length >= 1 ? evalScore(cards, board, mods) : undefined
  const cat = ev ? scoreCategory(ev.score) : 0
  const draw = board.length >= 3 && hasAnyDraw(cards, board, Boolean(mods?.fourFlush))
  const { weakIdx, strongIdx } = pickHoleWeakStrong(cards, board)
  const pressure = call > 0 || pot >= 4 * big
  const firstTarget = pickTargetSeat(skill?.targets)

  switch (id) {
    case 'heart':
      // Extra 3rd hole card kept to showdown — huge preflop or flop!
      return { fire: phase === 'preflop' ? Math.random() < 0.72 : Math.random() < 0.85 }

    case 'orbit':
      // Private 6th community card — almost always worth firing on flop/turn!
      return { fire: pressure || phase === 'turn' || Math.random() < 0.78 }

    case 'prism': {
      // Turn the least-helpful board brick into a shared Wild Card when our hole cards leverage it into a monster!
      if (lowball) return { fire: false }
      const pocketPair = cards.length >= 2 && cards.some((a, i) => cards.some((b, j) => i !== j && a[0] === b[0]))
      let bestIdx = -1
      let bestCat = cat
      let bestScore = ev!.score
      for (let i = 0; i < board.length; i++) {
        const nextBoard = board.slice()
        nextBoard[i] = 'W*'
        const cand = evalScore(cards, nextBoard, mods)
        const candCat = scoreCategory(cand.score)
        if (candCat > bestCat || (candCat === bestCat && cand.score > bestScore)) {
          bestCat = candCat
          bestScore = cand.score
          bestIdx = i
        }
      }
      // Fire when board wild launches us into Flush/FullHouse/Quads/Five-of-a-Kind, or when holding a pocket pair/strong draw
      const worthIt = bestIdx >= 0 && (bestCat >= 5 || (bestCat >= 3 && (pocketPair || pressure)))
      return worthIt ? { fire: true, choice: String(bestIdx) } : { fire: false }
    }

    case 'spade': {
      if (lowball) return { fire: false }
      const boostedCat = handCat(cards, board, { ...mods, fourFlush: true, fourStraight: true })
      const upgrades = boostedCat > cat
      const has3Flush = hasFlushDraw(cards, board, 3)
      return {
        fire: upgrades || (phase === 'flop' && has3Flush && (pressure || Math.random() < 0.72)),
      }
    }

    case 'blaze': {
      if (board.length < 1) return { fire: false }
      // Pick the board card whose removal helps us most (or destroys opponent flush/pair threats while preserving our hand)
      let bestIdx = -1
      let bestGain = 0
      const baseScore = ev!.score
      const baseThreat = flushThreat(cards, board)
      for (let i = 0; i < board.length; i++) {
        const reduced = board.filter((_, j) => j !== i)
        const nextEv = evalScore(cards, reduced, mods)
        const nextCat = scoreCategory(nextEv.score)
        const clearsThreat = baseThreat && !flushThreat(cards, reduced)
        const breaksBoardPair =
          board.filter((b) => b[0] === board[i][0]).length >= 2 &&
          !cards.some((c) => c[0] === board[i][0])
        let gain = 0
        if (lowball) {
          if (nextEv.score < baseScore) gain = 20
        } else {
          if (nextCat >= cat && clearsThreat) gain += 18
          if (nextCat >= cat && breaksBoardPair) gain += 14
          if (nextCat === cat && nextEv.score >= baseScore && call > 0) gain += 6
        }
        if (gain > bestGain) {
          bestGain = gain
          bestIdx = i
        }
      }
      return bestIdx >= 0 ? { fire: true, choice: String(bestIdx) } : { fire: false }
    }

    case 'sakura':
      // Extra community card when chasing a draw, holding a mediocre hand, or facing pressure on flop/turn
      return {
        fire:
          !lowball &&
          (draw ||
            (cat === 0 && (call > 0 || Math.random() < 0.55)) ||
            (cat === 1 && (pressure || Math.random() < 0.4))),
      }

    case 'pond':
      // Run It Twice when pot is big or facing real action with solid hand / draw
      return {
        fire:
          (pot >= 4 * big || call >= 2 * big) &&
          (cat >= 2 || draw || (lowball && cat === 0) || Math.random() < 0.42),
      }

    case 'clock': {
      // Skip remaining streets & go straight to showdown when ahead in a real contested pot!
      const minPot = phase === 'flop' ? 4 * big : 2 * big
      if (pot < minPot) return { fire: false }
      if (lowball) return { fire: cat === 0 }
      const topBoard = Math.max(...board.map(rankIdx), 0)
      const strongPair = cat === 1 && ((ev!.score >>> 16) & 15) >= topBoard
      return {
        fire:
          cat >= 2 ||
          (strongPair && (phase === 'turn' || flushThreat(cards, board) || Math.random() < 0.45)),
      }
    }

    case 'scarlet': {
      // Sabotage swap: pull the most threatening board card (board pair / 3rd flush suit / A-K-Q) into our hand
      // and dump our deadest low brick card onto the board so opponents lose their pairs/flushes while we keep ours!
      if (lowball) {
        // In lowball, steal a low brick off the board and dump an Ace/King/pair onto the board!
        const hiHole = strongIdx
        let bestB = -1
        let minRank = 99
        for (let b = 0; b < board.length; b++) {
          const r = rankIdx(board[b])
          if (r < minRank) {
            minRank = r
            bestB = b
          }
        }
        return bestB >= 0 && rankIdx(cards[hiHole]) > minRank + 3
          ? { fire: true, choice: `${hiHole}:${bestB}` }
          : { fire: false }
      }
      const suitCount = new Map<string, number>()
      const rankCount = new Map<string, number>()
      for (const b of board) {
        if (isWildCard(b)) continue
        suitCount.set(b[1], (suitCount.get(b[1]) ?? 0) + 1)
        rankCount.set(b[0], (rankCount.get(b[0]) ?? 0) + 1)
      }
      let bestB = -1
      let bestThreat = 0
      for (let b = 0; b < board.length; b++) {
        const card = board[b]
        if (isWildCard(card)) continue
        let threat = rankIdx(card) >= 10 ? rankIdx(card) - 6 : 0
        if ((rankCount.get(card[0]) ?? 0) >= 2) threat += 10
        if ((suitCount.get(card[1]) ?? 0) >= 3) threat += 12
        if (threat > bestThreat) {
          bestThreat = threat
          bestB = b
        }
      }
      // Dump our lowest card that doesn't match the board's flush suit or high pair
      let dumpH = weakIdx
      let lowestDanger = 999
      for (let h = 0; h < cards.length; h++) {
        const c = cards[h]
        if (isWildCard(c)) continue
        const danger = rankIdx(c) + ((suitCount.get(c[1]) ?? 0) >= 2 ? 8 : 0) + ((rankCount.get(c[0]) ?? 0) >= 1 ? 8 : 0)
        if (danger < lowestDanger) {
          lowestDanger = danger
          dumpH = h
        }
      }
      const fire = bestB >= 0 && bestThreat >= 6 && lowestDanger < bestThreat + 2 && (pressure || Math.random() < 0.7)
      return fire ? { fire: true, choice: `${dumpH}:${bestB}` } : { fire: false }
    }

    case 'sundae': {
      if (!firstTarget) return { fire: false }
      const dumpIdx = lowball ? strongIdx : weakIdx
      const shouldFire = lowball
        ? cat >= 1
        : (cat === 0 && !draw) || (cat === 1 && pressure && Math.random() < 0.45)
      return shouldFire ? { fire: true, choice: `${dumpIdx}:${firstTarget}` } : { fire: false }
    }

    case 'mime':
      // Copy opponent card into 3rd hole card — huge value + info!
      return firstTarget && (pressure || phase === 'turn' || Math.random() < 0.72)
        ? { fire: true, choice: firstTarget }
        : { fire: false }

    case 'honey': {
      // Stash a premium card (Q/K/A) for next hand when current spot is weak or facing heavy bet
      const nonWilds = cards.map((c, i) => ({ c, i })).filter(({ c }) => !isWildCard(c))
      if (!nonWilds.length) return { fire: false }
      const bestStash = nonWilds.reduce((a, b) => (rankIdx(b.c) > rankIdx(a.c) ? b : a))
      if (phase === 'preflop') {
        const pocketPair = cards.length >= 2 && cards[0][0] === cards[1][0]
        return !pocketPair && rankIdx(bestStash.c) >= 11 && Math.random() < 0.25
          ? { fire: true, choice: String(bestStash.i) }
          : { fire: false }
      }
      const weakSpot = lowball ? cat >= 1 : cat === 0 && !draw
      return rankIdx(bestStash.c) >= 10 && (weakSpot || call >= 3 * big)
        ? { fire: true, choice: String(bestStash.i) }
        : { fire: false }
    }

    case 'diamond': {
      // Test every (holeIdx, +1/-1) rank dial for the best upgrade
      const baseScore = ev!.score
      let bestChoice: string | undefined
      let bestScore = baseScore
      let bestCat = cat
      for (let h = 0; h < cards.length; h++) {
        if (isWildCard(cards[h])) continue
        for (const delta of [1, -1] as const) {
          const nextHole = cards.slice()
          nextHole[h] = shiftCardRank(cards[h], delta)
          const cand = evalScore(nextHole, board, mods)
          const candCat = scoreCategory(cand.score)
          const better = lowball
            ? cand.score < bestScore
            : candCat > bestCat || (candCat === bestCat && cand.score > bestScore + (2 << 16))
          if (better) {
            bestScore = cand.score
            bestCat = candCat
            bestChoice = `${h}:${delta > 0 ? '+1' : '-1'}`
          }
        }
      }
      return bestChoice ? { fire: true, choice: bestChoice } : { fire: false }
    }

    case 'gold': {
      if (lowball) return { fire: false }
      let bestSuit: string | undefined
      let bestCat = cat
      let bestScore = ev!.score
      for (const suit of SUITS) {
        const nextHole = cards.map((c) => (isWildCard(c) ? c : recolorCardSuit(c, suit)))
        const cand = evalScore(nextHole, board, mods)
        const candCat = scoreCategory(cand.score)
        if (candCat > bestCat || (candCat === bestCat && cand.score > bestScore)) {
          bestCat = candCat
          bestScore = cand.score
          bestSuit = suit
        }
      }
      if (bestSuit && bestCat > cat) return { fire: true, choice: bestSuit }
      // On Flop/Turn, paint all hole cards to match a 2-suited board for an instant 4-card flush draw!
      if (board.length < 5 && cat <= 1) {
        const suitCounts = new Map<string, number>()
        for (const b of board) if (!isWildCard(b)) suitCounts.set(b[1], (suitCounts.get(b[1]) ?? 0) + 1)
        const twoSuit = [...suitCounts.entries()].find(([, n]) => n >= 2)?.[0]
        if (twoSuit && cards.some((c) => !isWildCard(c) && c[1] !== twoSuit)) {
          return { fire: true, choice: twoSuit }
        }
      }
      return { fire: false }
    }

    case 'negative': {
      // Flip to Lowball when we hold unpaired High Card (especially low high-card or facing a big bet!)
      if (cat === 0) {
        const topHole = Math.max(...cards.map(rankIdx))
        return { fire: topHole <= 9 || pressure || Math.random() < 0.55 }
      }
      return { fire: false }
    }

    case 'arcade': {
      // Arm fold-refund shield when invested meaningfully and facing pressure with vulnerable/bluff hand
      const invested = view.players.find((q) => q.seat === view.me)?.invested ?? 0
      return {
        fire:
          invested >= 3 * big &&
          ((call > 0 && (lowball ? cat >= 1 : cat <= 1)) || (phase === 'turn' && invested >= 6 * big)),
      }
    }

    case 'mask': {
      // Only fire Mask if we are actually contesting this pot (don't burn CD right before folding air!)
      const contesting = lowball ? cat === 0 || call <= 2 * big : cat >= 1 || draw || call <= 2 * big
      return firstTarget && contesting && (call > 0 || (pot >= 3 * big && Math.random() < 0.72))
        ? { fire: true, choice: firstTarget }
        : { fire: false }
    }

    case 'moon':
      return { fire: pressure || phase === 'turn' || Math.random() < 0.74 }

    case 'mint':
      return firstTarget && (call > 0 || (pot >= 3 * big && Math.random() < 0.78))
        ? { fire: true, choice: firstTarget }
        : { fire: false }

    default:
      return { fire: false }
  }
}

function botProfile(p: { joker: JokerId; name: string }) {
  return botProfileByJoker(p.joker) ?? botProfileByName(p.name)
}

export function botStyle(p: { joker: JokerId; name: string }) {
  const profile = botProfile(p)
  return profile && BOT_STYLES[profile.style]
}

export function playBot(table: Table, rolls?: Uint32Array<ArrayBuffer>) {
  const p = table.current!
  let view = table.view(p.seat)
  const profile = botProfile(p)
  const skill = view.skill
  const mods = table.superModsForSeat(p.seat)

  if (
    skill &&
    !skill.betMax &&
    !skill.dareBetMax &&
    !skill.freezeBet &&
    !skill.hookBetMax &&
    !skill.check
  ) {
    const decision = shouldActivate(p.joker, view, p.cards, mods)
    if (decision.fire) {
      table.activateSkill(p, decision.choice)
      if (table.current !== p) return
      view = table.view(p.seat)
      if (view.skillPending) {
        const pendingCards = view.skillPending.cards ?? (view.skillPending.card ? [view.skillPending.card] : [])
        const pendingChoice = decideMoonScry(
          p.cards,
          view.board,
          pendingCards,
          table.superModsForSeat(p.seat),
        )
        table.activateSkill(p, pendingChoice)
        view = table.view(p.seat)
      }
    }
  }

  const liveMods = table.superModsForSeat(p.seat)
  const lowball = Boolean(liveMods?.invertShowdown)
  const { weakIdx } = pickHoleWeakStrong(p.cards, view.board)
  const show = weakIdx
  const cat = view.board.length >= 1 ? handCat(p.cards, view.board, liveMods) : 0
  const draw = view.board.length >= 3 && hasAnyDraw(p.cards, view.board, Boolean(liveMods?.fourFlush))
  const liveCount = view.players.filter((q) => q.status === 'playing' || q.status === 'allin').length
  const liveSkill = view.skill
  const choices = view.choices!
  let move: Move | undefined

  if (liveSkill && view.board.length >= 1) {
    const size = (frac: number, cap: number) =>
      Math.min(cap, Math.max(choices.minTo, Math.round(view.amount * frac)))
    const strong = lowball ? cat === 0 : cat >= 2
    if (liveSkill.hookBetMax && liveSkill.targets?.length) {
      // Captain Hook: lock an opponent in with strong made hands for guaranteed pot value!
      if ((strong && Math.random() < 0.78) || (!lowball && cat === 1 && Math.random() < 0.25)) {
        move = {
          type: 'raise',
          to: size(strong ? 0.85 : 0.55, liveSkill.hookBetMax),
          joker: true,
          hookSeat: liveSkill.targets[0].seat,
        }
      }
    } else if (liveSkill.dareBetMax) {
      if ((strong && Math.random() < 0.7) || ((draw || liveCount === 2) && !strong && Math.random() < 0.35)) {
        move = { type: 'raise', to: size(strong ? 0.5 : 0.65, liveSkill.dareBetMax), joker: true }
      }
    } else if (liveSkill.freezeBet) {
      const topBoard = Math.max(...view.board.map(rankIdx), 0)
      const topPair =
        !lowball &&
        cat === 1 &&
        ((evalScore(p.cards, view.board, liveMods).score >>> 16) & 15) >= topBoard
      if ((draw && Math.random() < 0.55) || (topPair && Math.random() < 0.48)) {
        move = { type: 'raise', to: size(0.4, choices.maxTo), joker: true }
      }
    } else if (liveSkill.betMax) {
      if ((strong && Math.random() < 0.68) || (!lowball && cat === 1 && Math.random() < 0.25)) {
        move = { type: 'raise', to: size(0.55, liveSkill.betMax), show }
      }
    } else if (liveSkill.check && !view.mustBet) {
      if ((strong && Math.random() < 0.68) || (cat === 1 && Math.random() < 0.28)) {
        move = { type: 'check', joker: true }
      }
    }
  }

  if (!move) {
    move = chooseMove(table.botPosition(), profile, rolls)
    // In Squid Game danger, fight slightly harder — ALWAYS respecting noCall / hooked / mustBet!
    if (
      table.squidActive &&
      p.squids === 0 &&
      (view.squidDangerSeats?.includes(p.seat) ?? false)
    ) {
      if (
        move.type === 'fold' &&
        choices.call > 0 &&
        !view.noCall &&
        choices.call <= 3 * view.rules.big &&
        Math.random() < 0.35
      ) {
        move = { type: 'call' }
      } else if (move.type === 'check' && choices.canRaise && Math.random() < 0.25) {
        const to = Math.min(choices.maxTo, Math.max(choices.minTo, Math.round(view.amount * 0.5)))
        move = { type: 'raise', to }
      }
    }
    // Safety net: never attempt illegal fold when hooked or illegal call under Dare
    if (view.superState?.hooked && move.type === 'fold') {
      move = view.noCall && choices.canRaise ? { type: 'raise', to: choices.minTo } : { type: 'call' }
    }
    if (view.noCall && move.type === 'call') {
      move = choices.canRaise && Math.random() < 0.4 ? { type: 'raise', to: choices.minTo } : { type: 'fold' }
    }
    if (view.showOnCall && move.type === 'call') move = { ...move, show }
    if (liveSkill?.betMax && move.type === 'raise' && move.to <= liveSkill.betMax) move = { ...move, show }
    if (liveSkill?.dareBetMax && move.type === 'raise' && move.to <= liveSkill.dareBetMax && cat !== 1) {
      move = { ...move, joker: true }
    }
    if (liveSkill?.freezeBet && move.type === 'raise' && cat <= 1) {
      const cap = Math.max(choices.minTo, Math.min(move.to, Math.round(view.amount * 0.6)))
      move = { type: 'raise', to: cap, joker: true }
    }
    if (liveSkill?.hookBetMax && liveSkill.targets?.length && move.type === 'raise' && move.to <= liveSkill.hookBetMax) {
      move = { ...move, joker: true, hookSeat: liveSkill.targets[0].seat }
    }
    if (liveSkill?.check && move.type === 'check' && Math.random() < 0.85) move = { ...move, joker: true }
  }
  table.move(p.seat, move)
}
