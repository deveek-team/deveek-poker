import assert from 'node:assert/strict'
import { availableParallelism } from 'node:os'
import { isMainThread, parentPort, Worker } from 'node:worker_threads'
import { botRebuyFloor, Table } from '@deveek/poker-engine'
import { playBot } from '@deveek/poker-engine/bots'
import { analyzeGto } from '@deveek/poker-engine/gto'
import { DEFAULT_RULES, SKILL_JOKERS, type Move } from '@deveek/protocol'
import { botProfileByJoker, practiceBotOrder } from '../packages/poker-engine/src/bot-styles'
import { evaluateChallengeHand } from '../packages/poker-engine/src/challenge-eval'
import { pack } from './oracle'

type ModeFilter = 'all' | 'classic' | 'exploit' | 'skills'
type Status = 'PASS' | 'WARN' | 'FAIL'

interface Check {
  scene: string
  metric: string
  value: string
  target: string
  status: Status
}

interface ClassicMetrics {
  label: string
  seats: number
  stack: 1000 | 2000
  lineup: 'gto' | 'bots'
  hands: number
  anyPreAllIn: number
  deepOpenPush: number
  calledPreAllIn: number
  shortPush: number
  preRaise: number
  tableFlop: number
  tableTurn: number
  riverDecision: number
  multiStreet: number
  heroFlop: number
  heroMultiStreet: number
  heroLatePressure: number
  checkRaise: number
  flopAllIn: number
  postAllIn: number
}

interface ExploitMetrics {
  style: 'shove' | 'steal'
  seats: number
  stack: 1000 | 2000
  hands: number
  playerShove: number
  shoveDefended: number
  netBB: number
}

interface SkillMetrics {
  seats: number
  hands: number
  preAllIn: number
  deepOpenPush: number
  skillHands: number
  contested: number
  leadChange: number
  river: number
  checkRaise: number
  postAllIn: number
}

type Job =
  | {
      kind: 'classic'
      index: number
      weight: number
      label: string
      seats: number
      stack: 1000 | 2000
      lineup: 'gto' | 'bots'
      start: number
      end: number
      seed: number
    }
  | {
      kind: 'exploit'
      index: number
      weight: number
      style: 'shove' | 'steal'
      seats: number
      stack: 1000 | 2000
      start: number
      end: number
      seed: number
    }
  | {
      kind: 'skills'
      index: number
      weight: number
      seats: number
      offset: number
      end: number
      seed: number
    }

type JobResult =
  | { kind: 'classic'; index: number; metrics: ClassicMetrics }
  | { kind: 'exploit'; index: number; metrics: ExploitMetrics }
  | { kind: 'skills'; index: number; metrics: SkillMetrics }

function rng(initial: number) {
  let state = initial >>> 0
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

function shuffledDeck(random: () => number) {
  const deck = pack.slice()
  for (let i = deck.length - 1; i; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  return deck
}

function gtoMove(table: Table, roll: number): Move {
  const advice = analyzeGto(table.gtoPosition())
  let r = roll
  for (const action of advice.actions) {
    r -= action.frequency
    if (r <= 0) return action.move
  }
  return advice.best.move
}

function exploitMove(table: Table, style: 'shove' | 'steal', roll: number): Move {
  const { call, canRaise, minTo, maxTo } = table.choices()
  const pre = !table.board.length
  if (style === 'shove' && pre) {
    if (canRaise) return { type: 'raise', to: maxTo }
    return { type: call ? 'call' : 'check' }
  }
  const opening = pre ? table.bet === table.rules.big : table.bet === 0
  if (canRaise && opening) {
    const target = pre ? 13 * table.rules.big : table.amount * 0.6
    return { type: 'raise', to: Math.max(minTo, Math.min(maxTo, Math.round(target))) }
  }
  if (call && !opening && roll < 0.25 + call / (table.amount + call)) return { type: 'fold' }
  return { type: call ? 'call' : 'check' }
}

function leaderSeat(t: Table) {
  if (t.board.length < 2) return -1
  const live = t.players.filter((p) => !p.folded && p.cards.length >= 2)
  if (live.length < 2) return -1
  const invert = Boolean(t.view(live[0].seat).superState?.lowball)
  let best = live[0].seat
  let bestScore = evaluateChallengeHand(live[0].cards, t.board, t.superModsForSeat(live[0].seat)).score
  let tied = false
  for (let i = 1; i < live.length; i++) {
    const s = evaluateChallengeHand(live[i].cards, t.board, t.superModsForSeat(live[i].seat)).score
    const beats = invert ? s < bestScore : s > bestScore
    if (beats) {
      bestScore = s
      best = live[i].seat
      tied = false
    } else if (s === bestScore) tied = true
  }
  return tied ? -1 : best
}

function emptyClassic(label: string, seats: number, stack: 1000 | 2000, lineup: 'gto' | 'bots', hands: number): ClassicMetrics {
  return {
    label,
    seats,
    stack,
    lineup,
    hands,
    anyPreAllIn: 0,
    deepOpenPush: 0,
    calledPreAllIn: 0,
    shortPush: 0,
    preRaise: 0,
    tableFlop: 0,
    tableTurn: 0,
    riverDecision: 0,
    multiStreet: 0,
    heroFlop: 0,
    heroMultiStreet: 0,
    heroLatePressure: 0,
    checkRaise: 0,
    flopAllIn: 0,
    postAllIn: 0,
  }
}

function runClassicBlock(job: Extract<Job, { kind: 'classic' }>): ClassicMetrics {
  const { label, seats, stack, lineup, start, end, seed } = job
  const out = emptyClassic(label, seats, stack, lineup, end - start)
  const table = new Table({ ...DEFAULT_RULES, limit: seats, stack })
  const order = practiceBotOrder(rng(seed + start * 31 + seats * 7))
  const hero = lineup === 'gto' ? table.add({ name: 'Player', joker: 'classic' }, false) : undefined
  const botCount = hero ? seats - 1 : seats
  for (const prof of order.slice(0, botCount)) table.add({ name: prof.name, joker: prof.joker }, true)

  for (let h = start; h < end; h++) {
    const deal = rng(seed + h * 13457 + seats * 101)
    const decision = rng(seed + h * 47237 + seats * 211)
    const playerRoll = rng(seed + h * 74231 + seats * 307)
    Math.random = rng(seed + h * 91813 + seats * 409)

    if (hero && !hero.chips) table.rebuy(hero)
    const floor = botRebuyFloor(table.rules)
    const money = table.players.reduce((s, p) => s + (p.bot && p.chips < floor ? stack : p.chips), 0)
    table.start(shuffledDeck(deal))

    let handPreAllIn = false
    let handDeepOpenPush = false
    let handShortPush = false
    let handPreRaise = false
    let handRiverDecision = false
    let handCheckRaise = false
    let handFlopAllIn = false
    let handPostAllIn = false
    let handHeroFlop = false
    let handHeroLate = false
    const betStreets = new Set<number>()
    const heroPressureStreets = new Set<number>()
    const checked = new Set<string>()

    const origMove = table.move.bind(table)
    table.move = (seat: number, move: Move) => {
      const p = table.current!
      const street = table.board.length
      const choices = table.choices()
      const stackBB = (p.chips + p.bet) / table.rules.big
      const isPush = move.type === 'raise' && move.to === choices.maxTo
      const isCallAllIn = move.type === 'call' && choices.call === p.chips
      if (street === 5) handRiverDecision = true
      if (hero && p === hero) {
        if (street >= 3) handHeroFlop = true
        if (choices.call && (street > 0 || table.bet > table.rules.big)) {
          heroPressureStreets.add(street)
          if (street >= 4) handHeroLate = true
        }
      }
      const key = street + '-' + p.seat
      if (move.type === 'check') checked.add(key)
      if (move.type === 'raise') {
        betStreets.add(street)
        if (checked.has(key)) handCheckRaise = true
        if (!street) {
          handPreRaise = true
          if (isPush) {
            if (stackBB > 30 && p.actedAt < 0 && table.amount <= 6 * table.rules.big) handDeepOpenPush = true
            if (stackBB <= 12) handShortPush = true
          }
        }
      }
      if (isPush || isCallAllIn) {
        if (!street) handPreAllIn = true
        else {
          handPostAllIn = true
          if (street === 3) handFlopAllIn = true
        }
      }
      origMove(seat, move)
    }

    let actions = 0
    while (table.current) {
      assert(++actions < 512)
      const p = table.current
      if (hero && p === hero) {
        table.move(p.seat, gtoMove(table, playerRoll()))
      } else {
        const rolls = Uint32Array.from([decision(), decision()], (v) => v * 2 ** 32)
        playBot(table, rolls)
      }
    }
    table.move = origMove

    assert.equal(table.phase, 'result')
    assert.equal(
      table.players.reduce((s, p) => s + p.chips, 0),
      money,
    )

    if (handPreAllIn) {
      out.anyPreAllIn++
      if (table.board.length >= 3) out.calledPreAllIn++
    }
    if (handDeepOpenPush) out.deepOpenPush++
    if (handShortPush) out.shortPush++
    if (handPreRaise) out.preRaise++
    if (table.board.length >= 3) out.tableFlop++
    if (table.board.length >= 4) out.tableTurn++
    if (handRiverDecision) out.riverDecision++
    if (betStreets.size >= 2) out.multiStreet++
    if (handHeroFlop) out.heroFlop++
    if (heroPressureStreets.size >= 2) out.heroMultiStreet++
    if (handHeroLate) out.heroLatePressure++
    if (handCheckRaise) out.checkRaise++
    if (handFlopAllIn) out.flopAllIn++
    if (handPostAllIn) out.postAllIn++
  }
  return out
}

function runExploitBlock(job: Extract<Job, { kind: 'exploit' }>): ExploitMetrics {
  const { style, seats, stack, start, end, seed } = job
  const out: ExploitMetrics = { style, seats, stack, hands: end - start, playerShove: 0, shoveDefended: 0, netBB: 0 }
  const table = new Table({ ...DEFAULT_RULES, limit: seats, stack })
  const order = practiceBotOrder(rng(seed + start))
  const hero = table.add({ name: 'Player', joker: 'classic' }, false)
  for (const prof of order.slice(0, seats - 1)) table.add({ name: prof.name, joker: prof.joker }, true)

  for (let h = start; h < end; h++) {
    const deal = rng(seed + h * 13457)
    const decision = rng(seed + h * 47237)
    const playerRoll = rng(seed + h * 74231)
    Math.random = rng(seed + h * 91813)
    if (!hero.chips) table.rebuy(hero)
    const before = hero.chips
    table.start(shuffledDeck(deal))
    let shoved = false
    let defended = false
    let actions = 0
    while (table.current) {
      assert(++actions < 512)
      const p = table.current
      const street = table.board.length
      const { maxTo } = table.choices()
      if (p === hero) {
        const move = exploitMove(table, style, playerRoll())
        if (!street && move.type === 'raise' && move.to === maxTo) shoved = true
        table.move(p.seat, move)
      } else {
        const rolls = Uint32Array.from([decision(), decision()], (v) => v * 2 ** 32)
        const origMove = table.move.bind(table)
        table.move = (seat: number, move: Move) => {
          if (!street && shoved && (move.type === 'call' || move.type === 'raise')) defended = true
          origMove(seat, move)
        }
        playBot(table, rolls)
        table.move = origMove
      }
    }
    if (shoved) out.playerShove++
    if (defended) out.shoveDefended++
    out.netBB += (hero.chips - before) / table.rules.big
  }
  return out
}

function emptySkills(seats: number, hands: number): SkillMetrics {
  return {
    seats,
    hands,
    preAllIn: 0,
    deepOpenPush: 0,
    skillHands: 0,
    contested: 0,
    leadChange: 0,
    river: 0,
    checkRaise: 0,
    postAllIn: 0,
  }
}

function runSkillBlock(job: Extract<Job, { kind: 'skills' }>): SkillMetrics {
  const { seats, offset, end, seed } = job
  const out = emptySkills(seats, end - offset)
  const t = new Table({ ...DEFAULT_RULES, limit: seats, mode: 'skills' })
  for (let i = 0; i < seats; i++) {
    const joker = SKILL_JOKERS[(Math.floor(offset / 20) * seats + i) % SKILL_JOKERS.length]
    const profile = botProfileByJoker(joker)!
    t.add({ name: profile.name, joker: profile.joker }, true)
  }
  for (let h = offset; h < end; h++) {
    const random = rng(seed + h * 74231 + seats * 17)
    Math.random = rng(seed + h * 47237 + seats * 29)
    t.start(shuffledDeck(random))
    const money = t.players.reduce((sum, p) => sum + p.chips + p.invested, 0)

    const used = new Set<number>()
    const checks = new Set<string>()
    let handPreAllIn = false
    let handDeepOpenPush = false
    let handPostAllIn = false
    let handRiver = false
    let handCheckRaise = false
    let prevLeader = -1
    let leadChanged = false

    const origMove = t.move.bind(t)
    t.move = (seat: number, move: Move) => {
      const p = t.current!
      const street = t.board.length
      const choices = t.choices()
      const stackBB = (p.chips + p.bet) / t.rules.big
      const isPush = move.type === 'raise' && move.to === choices.maxTo
      const isCallAllIn = move.type === 'call' && choices.call === p.chips
      const key = p.seat + '-' + street
      if (move.type === 'check') checks.add(key)
      if (move.type === 'raise' && checks.has(key)) handCheckRaise = true
      if (!street && (isPush || isCallAllIn)) {
        handPreAllIn = true
        if (isPush && stackBB > 30 && p.actedAt < 0 && t.amount <= 6 * t.rules.big) handDeepOpenPush = true
      }
      if (street >= 3 && (isPush || isCallAllIn)) handPostAllIn = true
      origMove(seat, move)
    }

    let actions = 0
    while (t.current) {
      assert(++actions < 512)
      const p = t.current
      const before = p.jokerWait
      if (t.board.length >= 2) {
        const cur = leaderSeat(t)
        if (prevLeader !== -1 && cur !== -1 && cur !== prevLeader) leadChanged = true
        if (cur !== -1) prevLeader = cur
      }
      if (t.phase === 'river') handRiver = true
      playBot(t, Uint32Array.from([random(), random()], (v) => v * 2 ** 32))
      if (!before && p.jokerWait) used.add(p.seat)
    }
    t.move = origMove

    assert.equal(t.phase, 'result')
    assert.equal(
      t.players.reduce((s, p) => s + p.chips, 0),
      money,
    )
    if (t.board.length >= 3) {
      const endLeader = leaderSeat(t)
      if (prevLeader !== -1 && endLeader !== -1 && endLeader !== prevLeader) leadChanged = true
    }
    if (handPreAllIn) out.preAllIn++
    if (handDeepOpenPush) out.deepOpenPush++
    if (used.size) out.skillHands++
    if (used.size > 1) out.contested++
    if (leadChanged) out.leadChange++
    if (handRiver) out.river++
    if (handCheckRaise) out.checkRaise++
    if (handPostAllIn) out.postAllIn++
  }
  return out
}

function executeJob(job: Job): JobResult {
  if (job.kind === 'classic') return { kind: 'classic', index: job.index, metrics: runClassicBlock(job) }
  if (job.kind === 'exploit') return { kind: 'exploit', index: job.index, metrics: runExploitBlock(job) }
  return { kind: 'skills', index: job.index, metrics: runSkillBlock(job) }
}

if (!isMainThread) {
  parentPort!.on('message', (job: Job | null) => {
    if (!job) {
      parentPort!.close()
      return
    }
    parentPort!.postMessage(executeJob(job))
  })
} else {
  const startedAt = Date.now()
  const hands = Number(process.env.HANDS ?? 300)
  const skillHands = Number(process.env.SKILL_HANDS ?? Math.max(120, Math.round(hands * 0.8)))
  const seed = Number(process.env.SEED ?? 241222)
  const mode = (process.env.MODE ?? 'all') as ModeFilter
  const seatsList = (process.env.SEATS ?? '4,6,8').split(',').map((s) => Number(s.trim()))
  const requestedWorkers = process.env.WORKERS ? Number(process.env.WORKERS) : availableParallelism()
  const jsonOnly = process.env.JSON === '1'

  assert(Number.isSafeInteger(hands) && hands > 0 && Number.isSafeInteger(seed))
  assert(Number.isInteger(requestedWorkers) && requestedWorkers >= 1)
  assert(['all', 'classic', 'exploit', 'skills'].includes(mode))
  for (const s of seatsList) assert(Number.isInteger(s) && s >= 2 && s <= 8)

  const classicResults: ClassicMetrics[] = []
  const exploitResults: ExploitMetrics[] = []
  const skillResults: SkillMetrics[] = []
  const jobs: Job[] = []

  if (mode === 'all' || mode === 'classic') {
    for (const seats of seatsList) {
      const gtoIdx = classicResults.push(emptyClassic(`练习100BB(GTO)-${seats}人`, seats, 2000, 'gto', hands)) - 1
      for (let start = 0; start < hands; start += 50) {
        const end = Math.min(hands, start + 50)
        jobs.push({
          kind: 'classic',
          index: gtoIdx,
          weight: (end - start) * seats * seats,
          label: classicResults[gtoIdx].label,
          seats,
          stack: 2000,
          lineup: 'gto',
          start,
          end,
          seed,
        })
      }
      const botsIdx = classicResults.push(emptyClassic(`联机50BB(全陪练)-${seats}人`, seats, 1000, 'bots', hands)) - 1
      for (let start = 0; start < hands; start += 50) {
        const end = Math.min(hands, start + 50)
        jobs.push({
          kind: 'classic',
          index: botsIdx,
          weight: (end - start) * seats * seats,
          label: classicResults[botsIdx].label,
          seats,
          stack: 1000,
          lineup: 'bots',
          start,
          end,
          seed,
        })
      }
    }
  }

  if (mode === 'all' || mode === 'exploit') {
    for (const style of ['shove', 'steal'] as const) {
      const idx = exploitResults.push({ style, seats: 4, stack: 2000, hands, playerShove: 0, shoveDefended: 0, netBB: 0 }) - 1
      for (let start = 0; start < hands; start += 50) {
        const end = Math.min(hands, start + 50)
        jobs.push({
          kind: 'exploit',
          index: idx,
          weight: (end - start) * 8,
          style,
          seats: 4,
          stack: 2000,
          start,
          end,
          seed,
        })
      }
    }
  }

  if (mode === 'all' || mode === 'skills') {
    for (const seats of seatsList) {
      const idx = skillResults.push(emptySkills(seats, skillHands)) - 1
      for (let offset = 0; offset < skillHands; offset += 20) {
        const end = Math.min(skillHands, offset + 20)
        jobs.push({
          kind: 'skills',
          index: idx,
          weight: (end - offset) * seats * seats * 1.3,
          seats,
          offset,
          end,
          seed,
        })
      }
    }
  }

  // Schedule heaviest table blocks first (LPT) so worker threads finish evenly.
  jobs.sort((a, b) => b.weight - a.weight)

  function mergeResult(res: JobResult) {
    if (res.kind === 'classic') {
      const target = classicResults[res.index]
      const m = res.metrics
      target.anyPreAllIn += m.anyPreAllIn
      target.deepOpenPush += m.deepOpenPush
      target.calledPreAllIn += m.calledPreAllIn
      target.shortPush += m.shortPush
      target.preRaise += m.preRaise
      target.tableFlop += m.tableFlop
      target.tableTurn += m.tableTurn
      target.riverDecision += m.riverDecision
      target.multiStreet += m.multiStreet
      target.heroFlop += m.heroFlop
      target.heroMultiStreet += m.heroMultiStreet
      target.heroLatePressure += m.heroLatePressure
      target.checkRaise += m.checkRaise
      target.flopAllIn += m.flopAllIn
      target.postAllIn += m.postAllIn
    } else if (res.kind === 'exploit') {
      const target = exploitResults[res.index]
      target.playerShove += res.metrics.playerShove
      target.shoveDefended += res.metrics.shoveDefended
      target.netBB += res.metrics.netBB
    } else {
      const target = skillResults[res.index]
      const m = res.metrics
      target.preAllIn += m.preAllIn
      target.deepOpenPush += m.deepOpenPush
      target.skillHands += m.skillHands
      target.contested += m.contested
      target.leadChange += m.leadChange
      target.river += m.river
      target.checkRaise += m.checkRaise
      target.postAllIn += m.postAllIn
    }
  }

  const workerCount = Math.min(requestedWorkers, jobs.length)

  async function runPool() {
    if (workerCount <= 1) {
      for (const job of jobs) mergeResult(executeJob(job))
      return
    }
    let nextJob = 0
    const scriptUrl = new URL(import.meta.url)
    await Promise.all(
      Array.from({ length: workerCount }, () => {
        return new Promise<void>((resolve, reject) => {
          const worker = new Worker(scriptUrl)
          const dispatch = () => {
            if (nextJob < jobs.length) worker.postMessage(jobs[nextJob++])
            else worker.postMessage(null)
          }
          worker.on('message', (res: JobResult) => {
            mergeResult(res)
            dispatch()
          })
          worker.on('error', reject)
          worker.on('exit', (code) => {
            if (code === 0) resolve()
            else reject(new Error(`playability worker exited with code ${code}`))
          })
          dispatch()
        })
      }),
    )
  }

  const pct = (n: number, d: number) => (d ? (n / d) * 100 : 0)
  const fmtPct = (v: number) => v.toFixed(1) + '%'

  function checkRange(
    checks: Check[],
    scene: string,
    metric: string,
    value: number,
    target: string,
    opts: { min?: number; max?: number; failMin?: number; failMax?: number },
    format = fmtPct,
  ) {
    let status: Status = 'PASS'
    if (
      (opts.failMin !== undefined && value < opts.failMin) ||
      (opts.failMax !== undefined && value > opts.failMax)
    ) {
      status = 'FAIL'
    } else if (
      (opts.min !== undefined && value < opts.min) ||
      (opts.max !== undefined && value > opts.max)
    ) {
      status = 'WARN'
    }
    checks.push({ scene, metric, value: format(value), target, status })
  }

  await runPool()

  const checks: Check[] = []
  for (const r of classicResults) {
    const isPractice = r.lineup === 'gto'
    checkRange(checks, r.label, '翻前全下率', pct(r.anyPreAllIn, r.hands), isPractice ? '≤3.5%' : '≤5.0%', {
      max: isPractice ? 3.5 : 5.0,
      failMax: isPractice ? 5.0 : 7.0,
    })
    checkRange(checks, r.label, '深码首轮盲推', pct(r.deepOpenPush, r.hands), '0%', { max: 0, failMax: 0 })
    checkRange(checks, r.label, '短码推占比', pct(r.shortPush, r.hands), '≤1.0%', { max: 1.0, failMax: 2.0 })
    checkRange(checks, r.label, '翻前加注活跃', pct(r.preRaise, r.hands), '55%~92%', {
      min: 55,
      max: 92,
      failMin: 45,
      failMax: 96,
    })
    checkRange(checks, r.label, '整桌翻牌到达', pct(r.tableFlop, r.hands), '75%~96%', {
      min: 75,
      max: 96,
      failMin: 65,
    })
    checkRange(checks, r.label, '多街持续博弈', pct(r.multiStreet, r.hands), '≥55%', { min: 55, failMin: 45 })
    checkRange(checks, r.label, '河牌仍有决策', pct(r.riverDecision, r.hands), isPractice ? '≥20%' : '≥18%', {
      min: isPractice ? 20 : 18,
      failMin: isPractice ? 14 : 12,
    })
    checkRange(checks, r.label, '过牌加注率', pct(r.checkRaise, r.hands), '≥10%', { min: 10, failMin: 6 })
    if (isPractice) {
      checkRange(checks, r.label, '进池后街承压', pct(r.heroLatePressure, r.heroFlop), '≥30%', {
        min: 30,
        failMin: 20,
      })
    }
  }

  for (const r of exploitResults) {
    if (r.style === 'shove') {
      checkRange(checks, '反制-无脑全推(4人)', '整桌抵抗率', pct(r.shoveDefended, r.playerShove), '22%~40%', {
        min: 22,
        max: 40,
        failMin: 18,
        failMax: 48,
      })
      checkRange(checks, '反制-无脑全推(4人)', '玩家净盈亏', r.netBB, '<0 BB', { max: -50, failMax: 0 }, (v) =>
        v.toFixed(1) + ' BB',
      )
    } else {
      checkRange(checks, '反制-13BB偷盲(4人)', '玩家净盈亏', r.netBB, '<0 BB', { max: -50, failMax: 0 }, (v) =>
        v.toFixed(1) + ' BB',
      )
    }
  }

  for (const r of skillResults) {
    const label = `超级模式50BB-${r.seats}人`
    checkRange(checks, label, '翻前全下率', pct(r.preAllIn, r.hands), '≤4.0%', { max: 4.0, failMax: 6.0 })
    checkRange(checks, label, '深码首轮盲推', pct(r.deepOpenPush, r.hands), '0%', { max: 0, failMax: 0 })
    checkRange(checks, label, '技能发动率', pct(r.skillHands, r.hands), '≥65%', { min: 65, failMin: 55 })
    checkRange(checks, label, '技能对撞率', pct(r.contested, r.hands), '≥25%', { min: 25, failMin: 18 })
    checkRange(checks, label, '领先权易手率', pct(r.leadChange, r.hands), '≥20%', { min: 20, failMin: 14 })
    checkRange(checks, label, '河牌决策率', pct(r.river, r.hands), '≥18%', { min: 18, failMin: 12 })
  }

  const elapsedSec = (Date.now() - startedAt) / 1000
  const failed = checks.filter((c) => c.status === 'FAIL')
  const warned = checks.filter((c) => c.status === 'WARN')

  if (jsonOnly) {
    console.log(
      JSON.stringify({
        seed,
        hands,
        skillHands,
        workers: workerCount,
        elapsedSec,
        classicResults,
        exploitResults,
        skillResults,
        checks,
      }),
    )
  } else {
    console.log(
      `\n=== Lulu Poker 博弈性评估 (SEED=${seed}, HANDS=${hands}, SKILL_HANDS=${skillHands}, WORKERS=${workerCount}, 耗时 ${elapsedSec.toFixed(1)}s) ===\n`,
    )
    if (classicResults.length) {
      console.log('【普通模式】')
      console.log(
        '| 场景 | 翻前全下 | 深码盲推 | 有效对撞 | 短码推 | 翻前加注 | 翻牌到达 | 多街博弈 | 河牌决策 | 过牌加注 | 进池后街承压 | 翻牌全下 |',
      )
      console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |')
      for (const r of classicResults) {
        const contest = r.anyPreAllIn ? `${fmtPct(pct(r.calledPreAllIn, r.anyPreAllIn))} (${r.calledPreAllIn}/${r.anyPreAllIn})` : '-'
        const late = r.lineup === 'gto' ? fmtPct(pct(r.heroLatePressure, r.heroFlop)) : '-'
        console.log(
          `| ${r.label} | ${fmtPct(pct(r.anyPreAllIn, r.hands))} | ${fmtPct(pct(r.deepOpenPush, r.hands))} | ${contest} | ${fmtPct(pct(r.shortPush, r.hands))} | ${fmtPct(pct(r.preRaise, r.hands))} | ${fmtPct(pct(r.tableFlop, r.hands))} | ${fmtPct(pct(r.multiStreet, r.hands))} | ${fmtPct(pct(r.riverDecision, r.hands))} | ${fmtPct(pct(r.checkRaise, r.hands))} | ${late} | ${fmtPct(pct(r.flopAllIn, r.hands))} |`,
        )
      }
      console.log('')
    }
    if (exploitResults.length) {
      console.log('【极端打法反制（4人 100BB）】')
      for (const r of exploitResults) {
        const extra = r.style === 'shove' ? `，抵抗率 ${fmtPct(pct(r.shoveDefended, r.playerShove))} (${r.shoveDefended}/${r.playerShove})` : ''
        console.log(`- ${r.style}: 玩家净盈亏 ${r.netBB.toFixed(1)} BB${extra}`)
      }
      console.log('')
    }
    if (skillResults.length) {
      console.log('【超级模式（50BB · 24 张小丑轮换）】')
      console.log('| 场景 | 翻前全下 | 深码盲推 | 技能发动 | 技能对撞 | 领先易手 | 河牌决策 | 过牌加注 | 翻后全下 |')
      console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |')
      for (const r of skillResults) {
        console.log(
          `| 超级模式-${r.seats}人 | ${fmtPct(pct(r.preAllIn, r.hands))} | ${fmtPct(pct(r.deepOpenPush, r.hands))} | ${fmtPct(pct(r.skillHands, r.hands))} | ${fmtPct(pct(r.contested, r.hands))} | ${fmtPct(pct(r.leadChange, r.hands))} | ${fmtPct(pct(r.river, r.hands))} | ${fmtPct(pct(r.checkRaise, r.hands))} | ${fmtPct(pct(r.postAllIn, r.hands))} |`,
        )
      }
      console.log('')
    }
    console.log(`校验汇总: ${checks.length - failed.length - warned.length} PASS, ${warned.length} WARN, ${failed.length} FAIL`)
    for (const c of [...failed, ...warned]) {
      console.log(`  [${c.status}] ${c.scene} · ${c.metric}: ${c.value} (目标 ${c.target})`)
    }
  }

  if (failed.length) process.exit(1)
}
