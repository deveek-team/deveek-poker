import { RANKS, type Move } from '@deveek/protocol'
import { bettingChoices, owesAction, uncalled, type BettingSeat } from './betting'
import { dealSampler, type BotPosition, type DealSample, type Responses } from './bot-ranges'
import { styleStrategy, type ActionFrequency, type BotProfile } from './bot-styles'
import { potLayers } from './cards'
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
  const { players, actor, bet, lastRaise, big, sizing, raises, frozen, forbidCall, mustBetSeat } = state
  const preflop = sizing === 'preflop'
  const p = players[actor]
  if (p.left) return { state, moves: [{ type: 'fold' }], information: new Array(21), children: [] }
  const opponents = players.filter((q) => q !== p && canAct(q))
  const choices = bettingChoices(p, bet, lastRaise, opponents.length > 0)
  const { call, minTo, maxTo } = choices
  const canRaise = choices.canRaise && !frozen
  const mustBet = !call && mustBetSeat === p.seat
  const noFlatCall = Boolean(forbidCall && call > 0 && call < p.chips && canRaise)
  const moves: Move[] = call
    ? noFlatCall
      ? [{ type: 'fold' }]
      : [{ type: 'fold' }, { type: 'call' }]
    : mustBet
      ? [{ type: 'fold' }]
      : [{ type: 'check' }]
  if (canRaise && (raises < 2 || noFlatCall)) {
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

// External-sampling MCCFR over the current betting round. Earlier streets use
// public runouts for showdown values after the modeled betting round closes.
export function solveStrategy(position: BotPosition, seed: number) {
  const players = position.players.map((p, index) => ({ ...p, index }))
  const { actor, bet, lastRaise, big, board, frozen, forbidCall, mustBetSeat } = position
  const sizing = boardTexture(board)
  const root = decision({ players, actor, bet, lastRaise, big, raises: 0, sizing, frozen, forbidCall, mustBetSeat })
  // Control repeated reraises without truncating the opponent's simulated reply.
  if (
    !forbidCall &&
    (sizing === 'wet' || sizing === 'dry') &&
    position.actions.filter((a) => a.street === board.length && a.raise).length >= 2
  )
    root.moves = root.moves.filter((move) => move.type !== 'raise')
  if (!board.length) root.moves = preflopMoves(position, root.moves)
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
  const preflop = !position.board.length
  const facingBet = position.bet > actor.bet
  const base = styleStrategy(solveStrategy(position, seed), profile, {
    allInTo,
    preflop,
    facingBet,
  })
  const gtoPreflop =
    preflop && !position.reads.length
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
