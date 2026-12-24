import type { Move } from '@deveek/protocol'
import { bettingChoices, owesAction, uncalled, type BettingSeat } from './betting'
import { dealSampler, type BotPosition, type DealSample } from './bot-ranges'
import { styleStrategy, type BotProfile } from './bot-styles'
import { potLayers } from './cards'

interface Seat extends BettingSeat {
  index: number
  left: boolean
}

interface Round {
  players: Seat[]
  actor: number
  bet: number
  lastRaise: number
  raises: number
  big: number
  preflop: boolean
}

interface Decision {
  state: Round
  moves: Move[]
  information: Map<number, InformationSet>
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

const canAct = (p: Seat) => !p.folded && p.chips > 0

function decision(state: Round): Decision {
  const { players, actor, bet, lastRaise, big, preflop, raises } = state
  const p = players[actor]
  if (p.left) return { state, moves: [{ type: 'fold' }], information: new Map(), children: [] }
  const opponents = players.filter((q) => q !== p && canAct(q))
  const { call, minTo, maxTo, canRaise } = bettingChoices(p, bet, lastRaise, opponents.length > 0)
  const moves: Move[] = call ? [{ type: 'fold' }, { type: 'call' }] : [{ type: 'check' }]
  if (canRaise && raises < 2) {
    const pot = players.reduce((sum, q) => sum + q.invested, 0) + call
    const effective = Math.max(...opponents.map((q) => q.bet + q.chips))
    const cap = Math.min(maxTo, Math.max(minTo, effective))
    const sizes =
      preflop && bet === big ? [2.5 * big, Math.max(4 * big, bet + pot)] : [bet + pot / 2, bet + pot]
    if (cap - bet <= pot * 2) sizes.push(cap)
    for (const to of new Set(sizes.map((size) => Math.min(cap, Math.max(minTo, Math.round(size))))))
      moves.push({ type: 'raise', to })
  }
  return { state, moves, information: new Map(), children: [] }
}

function afterMove(node: Decision, move: Move): Node {
  const { actor, big, preflop } = node.state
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
      if (canAct(players[next]) && owesAction(players[next], bet, ableCount))
        return decision({ players, actor: next, bet, lastRaise, raises, big, preflop })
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
  for (const { amount, eligible } of node.pots) {
    if (!eligible.includes(seat)) continue
    if (eligible.length === 1) {
      value += amount
      continue
    }
    const ranks = deal.ranks()
    const rank = ranks[seat]
    let ties = 0
    let before = 0
    let beaten = false
    for (const rival of eligible) {
      if (ranks[rival] < rank) {
        beaten = true
        break
      }
      if (ranks[rival] === rank) {
        ties++
        if (rival < seat) before++
      }
    }
    if (!beaten) value += Math.floor(amount / ties) + Number(before < amount % ties)
  }
  return value
}

function informationAt(node: Decision, bucket: number) {
  let information = node.information.get(bucket)
  if (!information) {
    const size = node.moves.length
    information = {
      regrets: new Float64Array(size),
      strategy: new Float64Array(size).fill(1 / size),
    }
    node.information.set(bucket, information)
  }
  return information
}

function updateStrategy({ regrets, strategy }: InformationSet) {
  const total = regrets.reduce((sum, regret) => sum + Math.max(0, regret), 0)
  if (!total) {
    strategy.fill(1 / strategy.length)
    return
  }
  for (let i = 0; i < strategy.length; i++) strategy[i] = Math.max(0, regrets[i]) / total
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

function visit(node: Node, deal: DealSample, seat: number, random: () => number): number {
  if ('pots' in node) return payoff(node, deal, seat)
  const { actor } = node.state
  const step = (i: number) => visit((node.children[i] ??= afterMove(node, node.moves[i])), deal, seat, random)
  if (node.moves.length === 1) return step(0)
  const information = informationAt(node, deal.buckets[actor])
  const { regrets, strategy } = information
  if (actor !== seat) return step(drawIndex(strategy, random()))
  const values = strategy.map((_, i) => step(i))
  const expected = strategy.reduce((sum, probability, i) => sum + probability * values[i], 0)
  for (let i = 0; i < regrets.length; i++) regrets[i] += (values[i] - expected) * deal.weight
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
  const { actor, bet, lastRaise, big, board } = position
  const root = decision({ players, actor, bet, lastRaise, big, raises: 0, preflop: board.length === 0 })
  if (root.moves.length === 1) return [{ move: root.moves[0], probability: 1 }]
  const random = seededRandom(seed)
  const deals = dealSampler(position, random)
  const traversers = players.filter((p) => canAct(p) && !p.left)
  const average = new Float64Array(root.moves.length)
  const iterations = 768
  for (let i = 0; i < iterations; i++) {
    const deal = deals.next()
    if (i >= iterations / 4 && deal.buckets[position.actor] === deals.bucket) {
      const { strategy } = informationAt(root, deals.bucket)
      for (let j = 0; j < average.length; j++) average[j] += strategy[j] * deal.weight
    }
    visit(root, deal, traversers[i % traversers.length].index, random)
  }
  const total = average.reduce((sum, weight) => sum + weight, 0)
  const probabilities = total
    ? average.map((weight) => weight / total)
    : informationAt(root, deals.bucket).strategy
  return root.moves.map((move, i) => ({ move, probability: probabilities[i] }))
}

export function chooseMove(position: BotPosition, profile?: BotProfile): Move {
  const [seed, roll] = crypto.getRandomValues(new Uint32Array(2))
  const strategy = styleStrategy(solveStrategy(position, seed), profile)
  const index = drawIndex(
    Float64Array.from(strategy, (item) => item.probability),
    roll / 2 ** 32,
  )
  return strategy[index].move
}
