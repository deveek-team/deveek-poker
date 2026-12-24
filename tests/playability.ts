import assert from 'node:assert/strict'
import { botRebuyFloor, Table } from '@deveek/poker-engine'
import { playBot } from '@deveek/poker-engine/bots'
import { analyzeGto } from '@deveek/poker-engine/gto'
import { DEFAULT_RULES, SKILL_JOKERS, type Move } from '@deveek/protocol'
import { practiceBotOrder } from '../packages/poker-engine/src/bot-styles'
import { solve } from '../packages/poker-engine/src/cards'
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
  if (t.board.length < 3) return -1
  const live = t.players.filter((p) => !p.folded && p.cards.length === 2)
  if (live.length < 2) return -1
  let best = live[0].seat
  let bestHand = solve([...live[0].cards, ...t.board])
  let tied = false
  for (let i = 1; i < live.length; i++) {
    const h = solve([...live[i].cards, ...t.board])
    const cmp = h.compare(bestHand)
    if (cmp < 0) {
      bestHand = h
      best = live[i].seat
      tied = false
    } else if (cmp === 0) tied = true
  }
  return tied ? -1 : best
}

function runClassic(
  label: string,
  seats: number,
  stack: 1000 | 2000,
  lineup: 'gto' | 'bots',
  hands: number,
  seed: number,
): ClassicMetrics {
  const out: ClassicMetrics = {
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
  for (let start = 0; start < hands; start += 50) {
    const table = new Table({ ...DEFAULT_RULES, limit: seats, stack })
    const order = practiceBotOrder(rng(seed + start * 31 + seats * 7))
    const hero = lineup === 'gto' ? table.add({ name: 'Player', joker: 'classic' }, false) : undefined
    const botCount = hero ? seats - 1 : seats
    for (const prof of order.slice(0, botCount)) table.add({ name: prof.name, joker: 'classic' }, true)

    for (let h = start; h < Math.min(hands, start + 50); h++) {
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
  }
  return out
}

function runExploit(style: 'shove' | 'steal', seats: number, stack: 1000 | 2000, hands: number, seed: number): ExploitMetrics {
  const out: ExploitMetrics = { style, seats, stack, hands, playerShove: 0, shoveDefended: 0, netBB: 0 }
  for (let start = 0; start < hands; start += 50) {
    const table = new Table({ ...DEFAULT_RULES, limit: seats, stack })
    const order = practiceBotOrder(rng(seed + start))
    const hero = table.add({ name: 'Player', joker: 'classic' }, false)
    for (const prof of order.slice(0, seats - 1)) table.add({ name: prof.name, joker: 'classic' }, true)

    for (let h = start; h < Math.min(hands, start + 50); h++) {
      const deal = rng(seed + h * 13457)
      const decision = rng(seed + h * 47237)
      const playerRoll = rng(seed + h * 74231)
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
  }
  return out
}

function runSkills(seats: number, hands: number, seed: number): SkillMetrics {
  const out: SkillMetrics = {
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
  for (let offset = 0; offset < hands; offset += 20) {
    const t = new Table({ ...DEFAULT_RULES, limit: seats, mode: 'skills' })
    const order = practiceBotOrder(rng(seed + offset * 37 + seats * 13))
    for (let i = 0; i < seats; i++) {
      const p = t.add({ name: order[i].name, joker: 'classic' }, true)
      p.joker = SKILL_JOKERS[(Math.floor(offset / 20) * seats + i) % SKILL_JOKERS.length]
    }
    for (let h = offset; h < Math.min(hands, offset + 20); h++) {
      const random = rng(seed + h * 74231 + seats * 17)
      Math.random = rng(seed + h * 47237 + seats * 29)
      const floor = botRebuyFloor(t.rules)
      const money = t.players.reduce((sum, p) => sum + (p.bot && p.chips < floor ? t.rules.stack : p.chips), 0)
      t.start(shuffledDeck(random))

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
        if (t.board.length >= 3) {
          const cur = leaderSeat(t)
          if (prevLeader !== -1 && cur !== -1 && cur !== prevLeader) leadChanged = true
          if (cur !== -1) prevLeader = cur
        }
        if (t.board.length === 5) handRiver = true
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
  }
  return out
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

const hands = Number(process.env.HANDS ?? 300)
const skillHands = Number(process.env.SKILL_HANDS ?? Math.max(120, Math.round(hands * 0.8)))
const seed = Number(process.env.SEED ?? 241222)
const mode = (process.env.MODE ?? 'all') as ModeFilter
const seatsList = (process.env.SEATS ?? '4,6,8').split(',').map((s) => Number(s.trim()))
const jsonOnly = process.env.JSON === '1'

assert(Number.isSafeInteger(hands) && hands > 0 && Number.isSafeInteger(seed))
assert(['all', 'classic', 'exploit', 'skills'].includes(mode))
for (const s of seatsList) assert(Number.isInteger(s) && s >= 2 && s <= 8)

const classicResults: ClassicMetrics[] = []
const exploitResults: ExploitMetrics[] = []
const skillResults: SkillMetrics[] = []
const checks: Check[] = []

if (mode === 'all' || mode === 'classic') {
  for (const seats of seatsList) {
    const gto100 = runClassic(`练习100BB(GTO)-${seats}人`, seats, 2000, 'gto', hands, seed)
    classicResults.push(gto100)
    checkRange(checks, gto100.label, '翻前全下率', pct(gto100.anyPreAllIn, hands), '≤3.5%', { max: 3.5, failMax: 5.0 })
    checkRange(checks, gto100.label, '深码首轮盲推', pct(gto100.deepOpenPush, hands), '0%', { max: 0, failMax: 0 })
    checkRange(checks, gto100.label, '短码推占比', pct(gto100.shortPush, hands), '≤1.0%', { max: 1.0, failMax: 2.0 })
    checkRange(checks, gto100.label, '翻前加注活跃', pct(gto100.preRaise, hands), '55%~92%', { min: 55, max: 92, failMin: 45, failMax: 96 })
    checkRange(checks, gto100.label, '整桌翻牌到达', pct(gto100.tableFlop, hands), '75%~96%', { min: 75, max: 96, failMin: 65 })
    checkRange(checks, gto100.label, '多街持续博弈', pct(gto100.multiStreet, hands), '≥55%', { min: 55, failMin: 45 })
    checkRange(checks, gto100.label, '河牌仍有决策', pct(gto100.riverDecision, hands), '≥20%', { min: 20, failMin: 14 })
    checkRange(checks, gto100.label, '过牌加注率', pct(gto100.checkRaise, hands), '≥10%', { min: 10, failMin: 6 })
    checkRange(
      checks,
      gto100.label,
      '进池后街承压',
      pct(gto100.heroLatePressure, gto100.heroFlop),
      '≥30%',
      { min: 30, failMin: 20 },
    )

    const bots50 = runClassic(`联机50BB(全陪练)-${seats}人`, seats, 1000, 'bots', hands, seed)
    classicResults.push(bots50)
    checkRange(checks, bots50.label, '翻前全下率', pct(bots50.anyPreAllIn, hands), '≤5.0%', { max: 5.0, failMax: 7.0 })
    checkRange(checks, bots50.label, '深码首轮盲推', pct(bots50.deepOpenPush, hands), '0%', { max: 0, failMax: 0 })
    checkRange(checks, bots50.label, '短码推占比', pct(bots50.shortPush, hands), '≤1.0%', { max: 1.0, failMax: 2.0 })
    checkRange(checks, bots50.label, '翻前加注活跃', pct(bots50.preRaise, hands), '55%~92%', { min: 55, max: 92, failMin: 45, failMax: 96 })
    checkRange(checks, bots50.label, '整桌翻牌到达', pct(bots50.tableFlop, hands), '75%~96%', { min: 75, max: 96, failMin: 65 })
    checkRange(checks, bots50.label, '多街持续博弈', pct(bots50.multiStreet, hands), '≥55%', { min: 55, failMin: 45 })
    checkRange(checks, bots50.label, '河牌仍有决策', pct(bots50.riverDecision, hands), '≥18%', { min: 18, failMin: 12 })
    checkRange(checks, bots50.label, '过牌加注率', pct(bots50.checkRaise, hands), '≥10%', { min: 10, failMin: 6 })
  }
}

if (mode === 'all' || mode === 'exploit') {
  const shove = runExploit('shove', 4, 2000, hands, seed)
  exploitResults.push(shove)
  checkRange(checks, '反制-无脑全推(4人)', '整桌抵抗率', pct(shove.shoveDefended, shove.playerShove), '22%~40%', {
    min: 22,
    max: 40,
    failMin: 18,
    failMax: 48,
  })
  checkRange(checks, '反制-无脑全推(4人)', '玩家净盈亏', shove.netBB, '<0 BB', { max: -50, failMax: 0 }, (v) => v.toFixed(1) + ' BB')

  const steal = runExploit('steal', 4, 2000, hands, seed)
  exploitResults.push(steal)
  checkRange(checks, '反制-13BB偷盲(4人)', '玩家净盈亏', steal.netBB, '<0 BB', { max: -50, failMax: 0 }, (v) => v.toFixed(1) + ' BB')
}

if (mode === 'all' || mode === 'skills') {
  for (const seats of seatsList) {
    const sk = runSkills(seats, skillHands, seed)
    skillResults.push(sk)
    const label = `超级模式50BB-${seats}人`
    checkRange(checks, label, '翻前全下率', pct(sk.preAllIn, skillHands), '≤4.0%', { max: 4.0, failMax: 6.0 })
    checkRange(checks, label, '深码首轮盲推', pct(sk.deepOpenPush, skillHands), '0%', { max: 0, failMax: 0 })
    checkRange(checks, label, '技能发动率', pct(sk.skillHands, skillHands), '≥65%', { min: 65, failMin: 55 })
    checkRange(checks, label, '技能对撞率', pct(sk.contested, skillHands), '≥25%', { min: 25, failMin: 18 })
    checkRange(checks, label, '领先权易手率', pct(sk.leadChange, skillHands), '≥20%', { min: 20, failMin: 14 })
    checkRange(checks, label, '河牌决策率', pct(sk.river, skillHands), '≥18%', { min: 18, failMin: 12 })
  }
}

const failed = checks.filter((c) => c.status === 'FAIL')
const warned = checks.filter((c) => c.status === 'WARN')

if (jsonOnly) {
  console.log(JSON.stringify({ seed, hands, skillHands, classicResults, exploitResults, skillResults, checks }))
} else {
  console.log(`\n=== Lulu Poker 博弈性评估 (SEED=${seed}, HANDS=${hands}, SKILL_HANDS=${skillHands}) ===\n`)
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
