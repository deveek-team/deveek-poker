import {
  HAND_NAMES,
  type Card,
  type HandHighlight,
  type RunoutEquity,
  type RunoutEquityStage,
} from '@deveek/protocol'
import { cardIndexOf, scoreCategory, scoreIndices } from './cards'

export interface EquityContender {
  seat: number
  id: number
  cards: readonly Card[]
}

function roundPercentages(seats: readonly number[], rawShares: readonly number[]): Record<number, number> {
  const total = rawShares.reduce((a, b) => a + b, 0)
  const out: Record<number, number> = {}
  if (total <= 0) {
    const even = Math.floor(100 / Math.max(1, seats.length))
    for (const s of seats) out[s] = even
    return out
  }
  const exact = rawShares.map((v) => (v / total) * 100)
  const floors = exact.map((v) => Math.floor(v))
  let remainder = 100 - floors.reduce((a, b) => a + b, 0)
  const order = exact
    .map((v, i) => ({ i, frac: v - floors[i] }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i)
  for (let k = 0; k < remainder && k < order.length; k++) {
    floors[order[k].i]++
  }
  for (let i = 0; i < seats.length; i++) out[seats[i]] = floors[i]
  return out
}

function makeRng(seed: number) {
  let state = seed >>> 0
  return (bound: number) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return Math.floor((state / 4294967296) * bound)
  }
}

export function evaluateStageEquity(
  contenders: readonly EquityContender[],
  board: readonly Card[],
  deadCards: readonly Card[] = [],
): { stage: RunoutEquityStage; exactOuts: Record<number, number>; rawShares: number[] } {
  const n = contenders.length
  const seats = contenders.map((c) => c.seat)
  const holeIds = contenders.map((c) => [cardIndexOf(c.cards[0]), cardIndexOf(c.cards[1])] as const)
  const boardIds = board.map(cardIndexOf)
  const used = new Uint8Array(52)
  for (const [a, b] of holeIds) {
    used[a] = 1
    used[b] = 1
  }
  for (const b of boardIds) used[b] = 1
  for (const d of deadCards) {
    const id = cardIndexOf(d)
    if (id >= 0 && id < 52) used[id] = 1
  }
  const remaining: number[] = []
  for (let i = 0; i < 52; i++) if (!used[i]) remaining.push(i)

  const shares = new Array<number>(n).fill(0)
  const exactOuts: Record<number, number> = {}
  const buf = new Int32Array(7)
  const scores = new Int32Array(n)

  const accumulate = (boardLen: number) => {
    let best = -1
    let tied = 0
    for (let p = 0; p < n; p++) {
      buf[boardLen] = holeIds[p][0]
      buf[boardLen + 1] = holeIds[p][1]
      const s = scoreIndices(buf, boardLen + 2)
      scores[p] = s
      if (s > best) {
        best = s
        tied = 1
      } else if (s === best) {
        tied++
      }
    }
    const share = 1 / tied
    for (let p = 0; p < n; p++) {
      if (scores[p] === best) shares[p] += share
    }
  }

  for (let i = 0; i < boardIds.length; i++) buf[i] = boardIds[i]

  if (boardIds.length === 5) {
    accumulate(5)
    return {
      stage: { boardCount: 5, equities: roundPercentages(seats, shares) },
      exactOuts,
      rawShares: shares,
    }
  }

  if (boardIds.length === 4) {
    // Compute 6-card turn leader to identify who needs outs.
    let turnBest = -1
    const turnScores = new Int32Array(n)
    for (let p = 0; p < n; p++) {
      buf[4] = holeIds[p][0]
      buf[5] = holeIds[p][1]
      const s = scoreIndices(buf, 6)
      turnScores[p] = s
      if (s > turnBest) turnBest = s
    }
    const winOrTieCounts = new Int32Array(n)
    for (let r = 0; r < remaining.length; r++) {
      buf[4] = remaining[r]
      let best = -1
      let tied = 0
      for (let p = 0; p < n; p++) {
        buf[5] = holeIds[p][0]
        buf[6] = holeIds[p][1]
        const s = scoreIndices(buf, 7)
        scores[p] = s
        if (s > best) {
          best = s
          tied = 1
        } else if (s === best) {
          tied++
        }
      }
      const share = 1 / tied
      for (let p = 0; p < n; p++) {
        if (scores[p] === best) {
          shares[p] += share
          winOrTieCounts[p]++
        }
      }
    }
    const equities = roundPercentages(seats, shares)
    const outs: Record<number, number> = {}
    for (let p = 0; p < n; p++) {
      exactOuts[seats[p]] = winOrTieCounts[p]
      if (turnScores[p] < turnBest && winOrTieCounts[p] > 0) {
        outs[seats[p]] = winOrTieCounts[p]
      }
    }
    return {
      stage: {
        boardCount: 4,
        equities,
        ...(Object.keys(outs).length ? { outs } : {}),
      },
      exactOuts,
      rawShares: shares,
    }
  }

  if (boardIds.length === 3) {
    const m = remaining.length
    for (let i = 0; i < m - 1; i++) {
      buf[3] = remaining[i]
      for (let j = i + 1; j < m; j++) {
        buf[4] = remaining[j]
        accumulate(5)
      }
    }
    return {
      stage: { boardCount: 3, equities: roundPercentages(seats, shares) },
      exactOuts,
      rawShares: shares,
    }
  }

  // Preflop (0 board cards): deterministic seeded Monte Carlo (1000 samples).
  let seed = 0x811c9dc5
  for (const [a, b] of holeIds) {
    seed = Math.imul(seed ^ a, 16777619)
    seed = Math.imul(seed ^ b, 16777619)
  }
  const nextInt = makeRng(seed)
  const deck = remaining.slice()
  const m = deck.length
  const samples = 1000
  for (let s = 0; s < samples; s++) {
    for (let k = 0; k < 5; k++) {
      const pick = k + nextInt(m - k)
      const tmp = deck[k]
      deck[k] = deck[pick]
      deck[pick] = tmp
      buf[k] = deck[k]
    }
    accumulate(5)
  }
  return {
    stage: { boardCount: 0, equities: roundPercentages(seats, shares) },
    exactOuts,
    rawShares: shares,
  }
}

function isStandardEquitySet(contenders: readonly EquityContender[], board: readonly Card[]) {
  const seen = new Set<number>()
  for (const c of board) {
    const id = cardIndexOf(c)
    if (id < 0 || id >= 52 || seen.has(id)) return false
    seen.add(id)
  }
  for (const p of contenders) {
    if (p.cards.length !== 2) return false
    for (const c of p.cards) {
      const id = cardIndexOf(c)
      if (id < 0 || id >= 52 || seen.has(id)) return false
      seen.add(id)
    }
  }
  return true
}

export function computeRunoutEquity(
  contenders: readonly EquityContender[],
  fullBoard: readonly Card[],
  fromBoard: number,
  deadCards: readonly Card[] = [],
): RunoutEquity | undefined {
  if (contenders.length < 2 || fullBoard.length !== 5 || fromBoard >= 5) return undefined
  if (!isStandardEquitySet(contenders, fullBoard)) return undefined
  const counts = ([0, 3, 4, 5] as const).filter((c) => c >= fromBoard)
  const stages = counts.map((count) =>
    evaluateStageEquity(contenders, fullBoard.slice(0, count), deadCards).stage,
  )
  return { fromBoard, stages }
}

export function detectHighlight(params: {
  contenders: readonly EquityContender[]
  fullBoard: readonly Card[]
  mainPotWinners: readonly number[]
  potAmount: number
  big: number
  allInShowdown: boolean
  deadCards?: readonly Card[]
}): HandHighlight | undefined {
  const { contenders, fullBoard, mainPotWinners, potAmount, big, allInShowdown, deadCards = [] } = params
  if (contenders.length < 2 || fullBoard.length !== 5 || mainPotWinners.length !== 1) return undefined
  if (!isStandardEquitySet(contenders, fullBoard)) return undefined
  const winnerSeat = mainPotWinners[0]
  const winner = contenders.find((c) => c.seat === winnerSeat)
  if (!winner) return undefined

  const turnBoard = fullBoard.slice(0, 4)
  const buf = new Int32Array(7)
  for (let i = 0; i < 4; i++) buf[i] = cardIndexOf(turnBoard[i])

  let turnBest = -1
  const turnScores = new Map<number, number>()
  for (const c of contenders) {
    buf[4] = cardIndexOf(c.cards[0])
    buf[5] = cardIndexOf(c.cards[1])
    const s = scoreIndices(buf, 6)
    turnScores.set(c.seat, s)
    if (s > turnBest) turnBest = s
  }

  const winnerTurnScore = turnScores.get(winnerSeat)!
  if (winnerTurnScore < turnBest && (allInShowdown || potAmount >= 6 * big)) {
    const { stage, exactOuts } = evaluateStageEquity(contenders, turnBoard, deadCards)
    const beforeEquity = stage.equities[winnerSeat] ?? 0
    const outs = exactOuts[winnerSeat] ?? 0
    if (beforeEquity <= 22 && outs > 0) {
      const turnLeader = contenders.find((c) => turnScores.get(c.seat) === turnBest)
      const extreme = beforeEquity <= 9 || outs <= 4
      return {
        kind: 'riverKill',
        label: extreme ? '绝境河杀' : '河杀逆转',
        winnerSeat,
        winnerId: winner.id,
        loserSeat: turnLeader?.seat,
        loserId: turnLeader?.id,
        beforeEquity,
        outs,
        riverCard: fullBoard[4],
        detail: extreme
          ? `转牌仅 ${beforeEquity}% 胜率（${outs} 张逆转牌），河牌绝境翻盘！`
          : `转牌仅 ${beforeEquity}% 胜率，河牌一击逆转！`,
      }
    }
  }

  // Check big Cooler: both winner and runner-up make Flush (category >= 5) or better.
  if (allInShowdown || potAmount >= 12 * big) {
    for (let i = 0; i < 5; i++) buf[i] = cardIndexOf(fullBoard[i])
    let winnerCat = 0
    let runnerUp: { c: EquityContender; score: number; cat: number } | undefined
    for (const c of contenders) {
      buf[5] = cardIndexOf(c.cards[0])
      buf[6] = cardIndexOf(c.cards[1])
      const s = scoreIndices(buf, 7)
      const cat = scoreCategory(s)
      if (c.seat === winnerSeat) {
        winnerCat = cat
      } else if (!runnerUp || s > runnerUp.score) {
        runnerUp = { c, score: s, cat }
      }
    }
    if (runnerUp && winnerCat >= 5 && runnerUp.cat >= 5) {
      return {
        kind: 'cooler',
        label: '冤家对撞',
        winnerSeat,
        winnerId: winner.id,
        loserSeat: runnerUp.c.seat,
        loserId: runnerUp.c.id,
        detail: `${HAND_NAMES[winnerCat]} 撞碎 ${HAND_NAMES[runnerUp.cat]}！`,
      }
    }
  }

  return undefined
}
