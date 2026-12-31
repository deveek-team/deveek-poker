import { RANKS, isWildCard, type Card, type Move } from '@deveek/protocol'
import { bettingChoices, owesAction, uncalled, type BettingSeat } from './betting'
import { dealSampler, type BotPosition, type DealSample, type Responses } from './bot-ranges'
import { styleStrategy, type ActionFrequency, type BotProfile } from './bot-styles'
import { cardIndexOf, potLayers, scoreCategory } from './cards'
import { evaluateChallengeHand } from './challenge-eval'
import { solveBotPreflopGto } from './gto-preflop'

interface Seat extends BettingSeat {
  index: number
  left: boolean
  responses: Responses
}

interface Round {
  players: Seat[]
  actor: number
  bet: number
  lastRaise: number
  raises: number
  big: number
  sizing: 'dry' | 'wet' | 'river' | 'preflop'
  frozen?: boolean
  forbidCall?: boolean
  mustBetSeat?: number
  hookedSeat?: number
}

interface Decision {
  state: Round
  moves: Move[]
  information: (InformationSet | undefined)[]
  children: Node[]
}

interface InformationSet {
  regrets: Float64Array
  strategy: Float64Array
}

interface Settlement {
  committed: number[]
  pots: { amount: number; eligible: number[] }[]
}

type Node = Decision | Settlement

const canAct = (p: BettingSeat) => !p.folded && p.chips > 0

function canDefendShove(seats: number, high: number, low: number, suited: boolean) {
  if (seats === 2) return high === low || high === 14 || (high === 13 && (suited || low >= 7)) || low >= 9
  if (seats <= 5) {
    if (high === low) return low >= 6
    return (high === 14 && low >= (suited ? 9 : 10)) || (high === 13 && low >= (suited ? 11 : 12))
  }
  if (high === low) return low >= 9
  return (high === 14 && low >= (suited ? 11 : 12)) || (suited && high === 13 && low === 12)
}

// The single-round solve can keep escalating as each real raise grows the pot.
// Limit large preflop commitments using only the acting bot's own cards.
function preflopMoves({ cards, players, actor, bet, big, actions, skillWait }: BotPosition, moves: Move[]) {
  const p = players[actor]
  const stack = p.bet + p.chips
  const [a, b] = cards.map((card) => RANKS.indexOf(card[0]) + 2)
  const high = Math.max(a, b)
  const low = Math.min(a, b)
  const pair = high === low
  const raises = actions.filter((a) => a.raise)
  const facingShove = players.some((q) => !q.folded && !q.chips && q.bet === bet)
  // A table has multiple chances to defend. Screen expensive calls by the
  // original table size, even if the earlier seats have already folded.
  if (facingShove) {
    const call = Math.min(stack, bet) - p.bet
    const pot = players.reduce((sum, q) => sum + Math.min(q.invested, stack), 0)
    if (call > 5 * big && call / (pot + call) > 0.3) {
      const suited = cards[0][1] === cards[1][1]
      if (!canDefendShove(players.length, high, low, suited)) return moves.filter((move) => move.type === 'fold')
    }
  }
  const looseOpen = raises.length === 1 && players.some((q) => q.seat === raises[0].seat && q.frequentOpener)
  return moves.filter((move) => {
    if (move.type !== 'raise' && move.type !== 'call') return true
    const to = move.type === 'raise' ? move.to : Math.min(stack, bet)
    if (skillWait !== undefined && move.type === 'raise' && stack > 12 * big && to > stack / 2)
      return pair ? high >= 12 : high === 14 && low === 13 && cards[0][1] === cards[1][1]
    if (move.type === 'call' && (facingShove || bet >= stack)) return true
    // Keep small calls available when most of the chips are already in.
    if (move.type === 'call' && to - p.bet <= p.bet / 2) return true
    if (
      move.type === 'call' &&
      looseOpen &&
      to <= 20 * big &&
      to < stack / 3 &&
      (pair || low >= 10 || (high === 14 && cards[0][1] === cards[1][1]))
    )
      return true
    if (to <= 5 * big || (to <= 12 * big && to < stack / 2)) return true
    if (to <= 12 * big) return pair || high === 14 || (high === 13 && low >= 11)
    if (to <= 25 * big) return pair ? low >= 9 : high === 14 && low >= 12
    return pair ? low >= 11 : high === 14 && low === 13
  })
}

function boardTexture(board: string[]): Round['sizing'] {
  if (!board.length) return 'preflop'
  if (board.length === 5) return 'river'
  const ranks = new Set(board.map((card) => RANKS.indexOf(card[0]) + 2))
  if (ranks.has(14)) ranks.add(1)
  for (let low = 1; low <= 10; low++) {
    if ([...ranks].filter((r) => r >= low && r <= low + 4).length >= 3) return 'wet'
  }
  return new Set(board.map((card) => card[1])).size < board.length ? 'wet' : 'dry'
}

function decision(state: Round): Decision {
  const { players, actor, bet, lastRaise, big, sizing, raises, frozen, forbidCall, mustBetSeat, hookedSeat } = state
  const preflop = sizing === 'preflop'
  const p = players[actor]
  if (p.left) return { state, moves: [{ type: 'fold' }], information: new Array(21), children: [] }
  const opponents = players.filter((q) => q !== p && canAct(q))
  const choices = bettingChoices(p, bet, lastRaise, opponents.length > 0)
  const { call, minTo, maxTo } = choices
  const canRaise = choices.canRaise && !frozen
  const mustBet = !call && mustBetSeat === p.seat
  const noFlatCall = Boolean(forbidCall && call > 0 && call < p.chips && canRaise)
  const isHooked = Boolean(hookedSeat === p.seat && call > 0)
  const moves: Move[] = call
    ? isHooked
      ? noFlatCall
        ? []
        : [{ type: 'call' }]
      : noFlatCall
        ? [{ type: 'fold' }]
        : [{ type: 'fold' }, { type: 'call' }]
    : mustBet
      ? [{ type: 'fold' }]
      : [{ type: 'check' }]
  if (canRaise && (raises < 2 || noFlatCall || isHooked)) {
    const pot = players.reduce((sum, q) => sum + q.invested, 0) + call
    const effective = Math.max(...opponents.map((q) => q.bet + q.chips))
    const cap = Math.min(maxTo, Math.max(minTo, effective))
    // Seats run clockwise from the button's left, including heads-up.
    const inPosition = opponents.every((q) => q.index < actor)
    let sizes = [bet + pot / 2, bet + pot]
    if (preflop) {
      sizes =
        bet === big
          ? [2.5 * big, Math.min(6 * big, Math.max(4 * big, bet + pot))]
          : [bet * (inPosition ? 2.5 : 3), bet + pot]
    } else if (state.sizing !== 'river') {
      if (bet) sizes = [bet + pot / 3, bet + pot * 0.65]
      else if (state.sizing === 'dry') sizes = [pot * (inPosition ? 0.25 : 1 / 3), pot * 0.55]
      else sizes = [pot * (inPosition ? 0.4 : 0.5), pot * 0.75]
    } else if (!bet && inPosition) sizes = [pot / 3, pot * 0.75]
    if (cap - bet <= pot * (preflop ? 2 : state.sizing === 'river' ? 1.25 : 0.85)) sizes.push(cap)
    for (const to of new Set(sizes.map((size) => Math.min(cap, Math.max(minTo, Math.round(size))))))
      moves.push({ type: 'raise', to })
  }
  if (!moves.length) moves.push({ type: call ? 'call' : 'check' })
  return { state, moves, information: new Array(21), children: [] }
}

function afterMove(node: Decision, move: Move): Node {
  const { actor, big, sizing, frozen, forbidCall, mustBetSeat } = node.state
  let { bet, lastRaise, raises } = node.state
  const players = node.state.players.map((p) => ({ ...p }))
  const p = players[actor]
  const nextMustBet = mustBetSeat === p.seat ? undefined : mustBetSeat
  const nextForbidCall = move.type === 'raise' ? false : forbidCall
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
      if (canAct(players[next]) && owesAction(players[next], bet, ableCount))
        return decision({
          players,
          actor: next,
          bet,
          lastRaise,
          raises,
          big,
          sizing,
          frozen,
          forbidCall: nextForbidCall,
          mustBetSeat: nextMustBet,
        })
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

function payoff(node: Settlement, deal: DealSample, seat: number) {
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
    const rank = ranks[seat]
    let ties = 0
    let before = 0
    let beaten = false
    for (let e = 0; e < eligible.length; e++) {
      const rival = eligible[e]
      const r = ranks[rival]
      if (r < rank) {
        beaten = true
        break
      }
      if (r === rank) {
        ties++
        if (rival < seat) before++
      }
    }
    if (!beaten) value += Math.floor(amount / ties) + Number(before < amount % ties)
  }
  return value
}

function informationAt(node: Decision, bucket: number) {
  let information = node.information[bucket]
  if (!information) {
    const size = node.moves.length
    information = {
      regrets: new Float64Array(size),
      strategy: new Float64Array(size).fill(1 / size),
    }
    node.information[bucket] = information
  }
  return information
}

function updateStrategy({ regrets, strategy }: InformationSet) {
  let total = 0
  for (let i = 0; i < regrets.length; i++) {
    if (regrets[i] > 0) total += regrets[i]
  }
  if (!total) {
    strategy.fill(1 / strategy.length)
    return
  }
  for (let i = 0; i < strategy.length; i++) strategy[i] = regrets[i] > 0 ? regrets[i] / total : 0
}

function drawIndex(probabilities: Float64Array, roll: number) {
  let last = 0
  for (let i = 0; i < probabilities.length; i++) {
    if (probabilities[i] > 0) last = i
    roll -= probabilities[i]
    if (roll < 0) return i
  }
  return last
}

function opponentMove(node: Decision, strategy: Float64Array, random: () => number) {
  const { players, actor, bet, sizing, big } = node.state
  const player = players[actor]
  if (player.bet < bet && (sizing !== 'preflop' || bet > big)) {
    const { fold, call, raise } = player.responses
    const total = fold + call + raise
    // Shrink small samples towards the solver, retaining hand-dependent play.
    if (total && random() < (0.5 * total) / (total + 8)) {
      const draw = random() * total
      if (draw < fold) return 0
      if (draw < fold + call || node.moves.length === 2) return 1
      return 2 + Math.floor(random() * (node.moves.length - 2))
    }
  }
  return drawIndex(strategy, random())
}

const visitValues: Float64Array[] = []
function scratchValues(depth: number, size: number) {
  let buf = visitValues[depth]
  if (!buf || buf.length < size) {
    buf = new Float64Array(Math.max(size, 8))
    visitValues[depth] = buf
  }
  return buf
}

function visit(node: Node, deal: DealSample, seat: number, random: () => number, depth = 0): number {
  if ('pots' in node) return payoff(node, deal, seat)
  const { actor } = node.state
  const moveCount = node.moves.length
  if (moveCount === 1) {
    const child = (node.children[0] ??= afterMove(node, node.moves[0]))
    return visit(child, deal, seat, random, depth + 1)
  }
  const information = informationAt(node, deal.buckets[actor])
  const { regrets, strategy } = information
  if (actor !== seat) {
    const i = opponentMove(node, strategy, random)
    const child = (node.children[i] ??= afterMove(node, node.moves[i]))
    return visit(child, deal, seat, random, depth + 1)
  }
  const values = scratchValues(depth, moveCount)
  let expected = 0
  for (let i = 0; i < moveCount; i++) {
    const child = (node.children[i] ??= afterMove(node, node.moves[i]))
    const v = visit(child, deal, seat, random, depth + 1)
    values[i] = v
    expected += strategy[i] * v
  }
  for (let i = 0; i < moveCount; i++) regrets[i] += values[i] - expected
  updateStrategy(information)
  return expected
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

function isPreflopPosition(position: BotPosition): boolean {
  return position.phase ? position.phase === 'preflop' : !position.board.length
}

function positionStreet(position: BotPosition): number {
  if (position.phase === 'preflop') return 0
  if (position.phase === 'flop') return 3
  if (position.phase === 'turn') return 4
  if (position.phase === 'river') return 5
  return position.board.length
}

function needsSuperFallback(position: BotPosition): boolean {
  if (position.lowball) return true
  if (position.cards.length !== 2) return true
  if (!isPreflopPosition(position) && position.board.length < 3) return true
  if (position.board.length === 1 || position.board.length === 2 || position.board.length > 5) return true
  if (
    position.superMods?.fourFlush ||
    position.superMods?.fourStraight ||
    (position.superMods?.exclusiveBoard?.length ?? 0) > 0
  ) {
    return true
  }
  const seen = new Set<number>()
  for (const c of [...position.cards, ...position.board]) {
    if (isWildCard(c)) return true
    const id = cardIndexOf(c)
    if (id < 0 || id >= 52 || seen.has(id)) return true
    seen.add(id)
  }
  return false
}

function superHandStrength(position: BotPosition): number {
  const { cards, board, lowball, superMods } = position
  const effMods = { ...superMods, superHands: true, invertShowdown: Boolean(lowball) }
  if (!board.length) {
    let best = 0.22
    for (let i = 0; i < cards.length; i++) {
      for (let j = i + 1; j < cards.length; j++) {
        const a = isWildCard(cards[i]) ? 12 : RANKS.indexOf(cards[i][0])
        const b = isWildCard(cards[j]) ? 12 : RANKS.indexOf(cards[j][0])
        const hi = Math.max(a, b)
        const lo = Math.min(a, b)
        const val =
          hi === lo
            ? 0.58 + hi * 0.032
            : 0.08 + hi * 0.038 + lo * 0.018 + Number(cards[i][1] === cards[j][1]) * 0.09
        if (val > best) best = val
      }
    }
    if (cards.length >= 3) best = Math.min(0.95, best + 0.08)
    return lowball ? Math.max(0.15, 1 - best) : best
  }
  const ev = evaluateChallengeHand(cards, board, effMods)
  const cat = scoreCategory(ev.score)
  if (lowball) {
    if (cat === 0) {
      const topRank = (ev.score >>> 16) & 15
      return Math.max(0.45, Math.min(0.95, 0.96 - topRank * 0.036))
    }
    if (cat === 1) {
      const pairRank = (ev.score >>> 16) & 15
      return Math.max(0.14, 0.34 - pairRank * 0.014)
    }
    return 0.08
  }
  const byCat = [0.22, 0.52, 0.74, 0.84, 0.88, 0.91, 0.95, 0.97, 0.98, 0.99, 0.995, 0.997, 0.998, 0.999]
  let strength = byCat[Math.min(byCat.length - 1, cat)]
  if (cat === 1) {
    const pairRank = (ev.score >>> 16) & 15
    const topBoard = Math.max(...board.filter((c) => !isWildCard(c)).map((c) => RANKS.indexOf(c[0])), 0)
    if (pairRank >= topBoard) strength = 0.64
    else if (pairRank >= 6) strength = 0.52
    else strength = 0.42
  } else if (cat === 0) {
    const hi = (ev.score >>> 16) & 15
    strength = 0.18 + hi * 0.012
    if (board.length < 5) {
      const all: Card[] = [...cards, ...board, ...(superMods?.exclusiveBoard ?? [])]
      const suitCounts = new Map<string, number>()
      for (const c of all) if (!isWildCard(c)) suitCounts.set(c[1], (suitCounts.get(c[1]) ?? 0) + 1)
      const needFlush = superMods?.fourFlush ? 3 : 4
      if ([...suitCounts.values()].some((n) => n >= needFlush)) strength += 0.22
    }
  }
  // When a shared Wild Card sits on the board, everyone gets inflated hand tiers (1-pair is basically air!)
  if (board.some(isWildCard)) {
    if (cat <= 1) strength -= 0.24
    else if (cat === 2) strength -= 0.16
    else if (cat === 3) strength -= 0.08
  }
  return Math.min(0.99, Math.max(0.05, strength))
}

function solveSuperStrategy(position: BotPosition): ActionFrequency[] {
  const { players, actor, board, bet, lastRaise, big, frozen, forbidCall, mustBetSeat, hooked } = position
  const p = players[actor]
  const opponents = players.filter((q, i) => i !== actor && canAct(q))
  const liveCount = players.filter((q) => !q.folded).length
  const choices = bettingChoices(p, bet, lastRaise, opponents.length > 0)
  const { call, minTo, maxTo } = choices
  const canRaise = choices.canRaise && !frozen
  const mustBet = !call && mustBetSeat === p.seat
  const noFlatCall = Boolean(forbidCall && call > 0 && call < p.chips && canRaise)
  const pot = players.reduce((s, q) => s + q.invested, 0) + call
  const potOdds = call > 0 ? call / Math.max(1, pot + call) : 0
  const stack = p.bet + p.chips
  const preflop = isPreflopPosition(position)
  const rawStrength = superHandStrength(position)
  // Scale hand strength sensibly for multiway tables (2 players vs 6-8 players)
  const multiwayAdj = Math.max(0, liveCount - 2) * (preflop ? 0.025 : 0.035)
  const strength = Math.max(0.05, Math.min(0.99, rawStrength - multiwayAdj))

  const out: ActionFrequency[] = []
  const push = (move: Move, weight: number) => {
    if (weight <= 0) return
    const existing = out.find(
      (a) => a.move.type === move.type && (move.type !== 'raise' || (a.move.type === 'raise' && a.move.to === move.to)),
    )
    if (existing) existing.probability += weight
    else out.push({ move, probability: weight })
  }

  // Strict preflop discipline: never deep-jam preflop (keeps 4/6/8-max preflop all-in <= 3.5%!)
  if (preflop) {
    const raises = position.actions.filter((a) => a.street === 0 && a.raise).length
    const facingShove = players.some((q) => !q.folded && !q.chips && q.bet === bet)
    const openTo = Math.min(maxTo, Math.max(minTo, Math.round(2.5 * big)))
    const threeBetTo = Math.min(maxTo, Math.max(minTo, Math.round(bet * 2.8)))
    const safeRaise =
      canRaise &&
      raises < 2 &&
      !facingShove &&
      (raises === 0 ? openTo < stack * 0.45 : threeBetTo < stack * 0.45 || rawStrength >= 0.88)

    if (call > 0) {
      const expensive = call > 6 * big
      if (facingShove && call > 8 * big) {
        if (rawStrength >= 0.84 || hooked) push({ type: 'call' }, 0.85)
        if (!hooked) push({ type: 'fold' }, rawStrength >= 0.84 ? 0.15 : 0.96)
      } else if (rawStrength >= 0.78 && safeRaise) {
        push({ type: 'raise', to: raises === 0 ? openTo : threeBetTo }, 0.55)
        push({ type: 'call' }, 0.45)
      } else if (strength >= (expensive ? 0.56 : 0.34) || hooked) {
        push({ type: 'call' }, 0.78)
        if (safeRaise && rawStrength >= 0.62) push({ type: 'raise', to: raises === 0 ? openTo : threeBetTo }, 0.14)
        if (!hooked && strength < 0.46) push({ type: 'fold' }, 0.22)
      } else {
        push({ type: 'fold' }, 0.86)
        push({ type: 'call' }, 0.14)
      }
    } else {
      if (rawStrength >= 0.55 && safeRaise) {
        push({ type: 'raise', to: openTo }, 0.62)
        push({ type: 'check' }, 0.38)
      } else {
        push({ type: 'check' }, 0.9)
        if (safeRaise && rawStrength >= 0.42) push({ type: 'raise', to: openTo }, 0.1)
      }
    }
    const total = out.reduce((s, a) => s + a.probability, 0)
    return out.map((a) => ({ move: a.move, probability: a.probability / total }))
  }

  const smallTo = Math.min(maxTo, Math.max(minTo, Math.round(bet + Math.max(big, pot * 0.38))))
  const bigTo = Math.min(maxTo, Math.max(minTo, Math.round(bet + Math.max(big * 2, pot * 0.72))))
  const currentStreet = positionStreet(position)
  const postRaises = position.actions.filter((a) => a.street === currentStreet && a.raise).length
  const allowRaise = canRaise && (postRaises < 2 || noFlatCall || Boolean(hooked))
  const isRiver = position.phase ? position.phase === 'river' : board.length >= 5
  const bigBet = call >= Math.max(4 * big, pot * 0.55)

  if (call > 0) {
    const canFold = !hooked
    // Tighten calling floor against big/river bets so bots don't donate stacks with weak 1-pair
    const defendFloor = potOdds + (isRiver ? 0.16 : 0.08) + (bigBet ? 0.12 : 0)
    if (noFlatCall) {
      if (allowRaise && (strength >= defendFloor + 0.08 || !canFold)) {
        push({ type: 'raise', to: strength >= 0.8 ? bigTo : smallTo }, 0.75)
      }
      if (canFold) push({ type: 'fold' }, strength >= defendFloor + 0.14 ? 0.15 : 0.85)
      if (!out.length) push(canRaise ? { type: 'raise', to: smallTo } : { type: 'call' }, 1)
    } else {
      if (strength >= 0.8 && allowRaise) {
        push({ type: 'raise', to: bigTo }, 0.42)
        push({ type: 'raise', to: smallTo }, 0.18)
        push({ type: 'call' }, 0.4)
      } else if (strength >= defendFloor || !canFold) {
        push({ type: 'call' }, strength >= 0.65 ? 0.74 : 0.62)
        if (allowRaise && strength >= 0.66) push({ type: 'raise', to: smallTo }, 0.16)
        if (canFold && strength < defendFloor + 0.12) push({ type: 'fold' }, 0.3)
      } else {
        push({ type: 'fold' }, 0.86)
        push({ type: 'call' }, bigBet ? 0.06 : 0.12)
        if (allowRaise && !bigBet && strength < 0.25) push({ type: 'raise', to: smallTo }, 0.04)
      }
    }
  } else {
    if (mustBet) {
      if (allowRaise && strength >= 0.34) {
        push({ type: 'raise', to: strength >= 0.74 ? bigTo : smallTo }, 0.85)
        push({ type: 'fold' }, 0.15)
      } else {
        push({ type: 'fold' }, 0.68)
        if (allowRaise) push({ type: 'raise', to: smallTo }, 0.32)
      }
    } else {
      if (strength >= 0.76 && allowRaise) {
        push({ type: 'raise', to: bigTo }, 0.38)
        push({ type: 'raise', to: smallTo }, 0.36)
        push({ type: 'check' }, 0.26)
      } else if (strength >= 0.54 && allowRaise) {
        push({ type: 'raise', to: smallTo }, 0.42)
        push({ type: 'check' }, 0.58)
      } else {
        push({ type: 'check' }, isRiver && strength < 0.2 ? 0.97 : 0.86)
        if (allowRaise && (!isRiver || strength >= 0.2)) push({ type: 'raise', to: smallTo }, 0.14)
      }
    }
  }
  const total = out.reduce((s, a) => s + a.probability, 0)
  return out.map((a) => ({ move: a.move, probability: a.probability / total }))
}

// External-sampling MCCFR over the current betting round. Earlier streets use
// public runouts for showdown values after the modeled betting round closes.
export function solveStrategy(position: BotPosition, seed: number) {
  if (needsSuperFallback(position)) return solveSuperStrategy(position)
  const players = position.players.map((p, index) => ({ ...p, index }))
  const { actor, bet, lastRaise, big, board, frozen, forbidCall, mustBetSeat, hooked } = position
  const sizing = boardTexture(board)
  const root = decision({
    players,
    actor,
    bet,
    lastRaise,
    big,
    raises: 0,
    sizing,
    frozen,
    forbidCall,
    mustBetSeat,
    hookedSeat: hooked ? players[actor].seat : undefined,
  })
  // Control repeated reraises without truncating the opponent's simulated reply.
  if (
    !forbidCall &&
    (sizing === 'wet' || sizing === 'dry') &&
    position.actions.filter((a) => a.street === board.length && a.raise).length >= 2
  )
    root.moves = root.moves.filter((move) => move.type !== 'raise')
  if (!board.length) {
    // A hook can forbid folding even when the preflop range would fold to a shove.
    const preferred = preflopMoves(position, root.moves)
    if (preferred.length) root.moves = preferred
  }
  if (root.moves.length === 1) return [{ move: root.moves[0], probability: 1 }]
  const random = seededRandom(seed)
  const deals = dealSampler(position, random)
  // When calling closes the action against an all-in, compare the sampled
  // payouts (including side pots and refunds) directly with folding.
  if (
    root.moves.length === 2 &&
    root.moves[1].type === 'call' &&
    players.some((q) => !q.folded && !q.chips && q.bet === bet)
  ) {
    const called = afterMove(root, root.moves[1])
    if ('pots' in called) {
      let gain = 0
      for (let i = 0; i < 768; i++) gain += payoff(called, deals.next(true), actor) + players[actor].invested
      return root.moves.map((move) => ({ move, probability: Number((move.type === 'call') === gain > 0) }))
    }
  }
  const traversers = players.filter((p) => canAct(p) && !p.left)
  const average = new Float64Array(root.moves.length)
  const iterations = 768
  let traversal = 0
  for (let i = 0; i < iterations; i++) {
    // Only the acting bot updates its regrets on exact-card samples.
    const focused = i % 3 === 2
    const deal = deals.next(focused)
    if (i >= iterations / 4 && focused) {
      const { strategy } = informationAt(root, deals.bucket)
      for (let j = 0; j < average.length; j++) average[j] += strategy[j]
    }
    visit(root, deal, focused ? actor : traversers[traversal++ % traversers.length].index, random)
  }
  const total = average.reduce((sum, weight) => sum + weight, 0)
  const probabilities = total
    ? average.map((weight) => weight / total)
    : informationAt(root, deals.bucket).strategy
  return root.moves.map((move, i) => ({ move, probability: probabilities[i] }))
}

function blendStrategies(
  a: readonly ActionFrequency[],
  b: readonly ActionFrequency[],
  weightA: number,
): readonly ActionFrequency[] {
  const weightB = 1 - weightA
  const merged: ActionFrequency[] = []
  const add = (move: Move, probability: number) => {
    if (probability <= 0) return
    const existing = merged.find(
      (item) =>
        item.move.type === move.type &&
        (item.move.type !== 'raise' || (move.type === 'raise' && item.move.to === move.to)),
    )
    if (existing) existing.probability += probability
    else merged.push({ move, probability })
  }
  for (const item of a) add(item.move, item.probability * weightA)
  for (const item of b) add(item.move, item.probability * weightB)
  const total = merged.reduce((sum, item) => sum + item.probability, 0)
  return total > 0
    ? merged.map((item) => ({ move: item.move, probability: item.probability / total }))
    : b
}

export function chooseMove(
  position: BotPosition,
  profile?: BotProfile,
  [seed, roll] = crypto.getRandomValues(new Uint32Array(2)),
): Move {
  const actor = position.players[position.actor]
  const opponents = position.players.filter((q, i) => i !== position.actor && canAct(q))
  const effective = opponents.length
    ? Math.max(...opponents.map((q) => q.bet + q.chips))
    : actor.bet + actor.chips
  const allInTo = Math.min(actor.bet + actor.chips, effective)
  const preflop = isPreflopPosition(position)
  const facingBet = position.bet > actor.bet
  const base = styleStrategy(solveStrategy(position, seed), profile, {
    allInTo,
    preflop,
    facingBet,
  })
  const gtoPreflop =
    preflop && !position.reads.length && !needsSuperFallback(position)
      ? solveBotPreflopGto(position, profile)
      : undefined
  // Blend positional GTO + PreflopStyle with zero-rake MCCFR so bots combine
  // authentic positional charts and personality with lively zero-rake flop play.
  const gtoWeight = gtoPreflop
    ? position.skillWait !== undefined
      ? profile?.style === 'gtoBalanced'
        ? 0.26
        : 0.17
      : profile?.style === 'gtoBalanced'
        ? 0.38
        : 0.25
    : 0
  const strategy = gtoPreflop ? blendStrategies(gtoPreflop, base, gtoWeight) : base
  const index = drawIndex(
    Float64Array.from(strategy, (item) => item.probability),
    roll / 2 ** 32,
  )
  return strategy[index].move
}
