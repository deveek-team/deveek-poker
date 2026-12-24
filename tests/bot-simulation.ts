import assert from 'node:assert/strict'
import { botRebuyFloor, Table } from '@deveek/poker-engine'
import { DEFAULT_RULES, type Move } from '@deveek/protocol'
import { chooseMove } from '../packages/poker-engine/src/bot-strategy'
import { practiceBotOrder } from '../packages/poker-engine/src/bot-styles'
import { pack } from './oracle'

const hands = Number(process.env.HANDS ?? 100)
const seats = Number(process.env.SEATS ?? 4)
const seed = Number(process.env.SEED ?? 241222)
const stack = process.env.STACK === '1000' ? 1000 : 2000
const style = process.env.STYLE ?? 'mixed'
assert(Number.isSafeInteger(hands) && hands > 0 && Number.isSafeInteger(seed))
assert(Number.isInteger(seats) && seats >= 2 && seats <= 8)
assert(['passive', 'mixed', 'pressure', 'steal', 'solver', 'shove'].includes(style))

function random(initial: number) {
  let state = initial
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

function playerMove(table: Table, roll: number): Move {
  const { call, canRaise, minTo, maxTo } = table.choices()
  const pre = !table.board.length
  if (style === 'shove' && pre) {
    if (canRaise) return { type: 'raise', to: maxTo }
    return { type: call ? 'call' : 'check' }
  }
  const opening = pre ? table.bet === table.rules.big : table.bet === 0
  const pressure = style === 'pressure' || style === 'steal'
  if (canRaise && opening && (pressure || (style === 'mixed' && roll < 0.35))) {
    const target = pre ? (style === 'steal' ? 13 : 3) * table.rules.big : table.amount * 0.6
    return { type: 'raise', to: Math.max(minTo, Math.min(maxTo, Math.round(target))) }
  }
  if (style !== 'passive' && call && !opening && roll < 0.25 + call / (table.amount + call))
    return { type: 'fold' }
  return { type: call ? 'call' : 'check' }
}

const result = {
  seats,
  stack,
  style,
  hands,
  seed,
  botMoves: 0,
  preAllIn: 0,
  prePush: 0,
  playerShove: 0,
  shoveDefended: 0,
  shortPush: 0,
  preRaise: 0,
  wonPre: 0,
  flop: 0,
  turn: 0,
  river: 0,
  latePressure: 0,
  multiStreet: 0,
  checkRaise: 0,
  postPush: 0,
  showdown: 0,
  netBB: 0,
}
for (let start = 0; start < hands; start += 50) {
  const table = new Table({ ...DEFAULT_RULES, stack })
  const profiles = practiceBotOrder(random(seed + start))
  const hero = table.add({ name: 'Player', joker: 'classic' })
  for (const { name } of profiles.slice(0, seats - 1)) table.add({ name, joker: 'classic' }, true)
  for (let h = start; h < Math.min(hands, start + 50); h++) {
    // Keep deals independent of the number of actions in previous hands.
    const deal = random(seed + h * 13457)
    const decision = random(seed + h * 47237)
    const player = random(seed + h * 74231)
    const deck = pack.slice()
    for (let i = deck.length - 1; i; i--) {
      const j = Math.floor(deal() * (i + 1))
      ;[deck[i], deck[j]] = [deck[j], deck[i]]
    }
    if (!hero.chips) table.rebuy(hero)
    const before = hero.chips
    // Posting a short blind can settle the hand inside start().
    const floor = botRebuyFloor(table.rules)
    const money = table.players.reduce((s, p) => s + (p.bot && p.chips < floor ? stack : p.chips), 0)
    table.start(deck)
    const flags = new Set<keyof typeof result>()
    const pressure = new Set<number>()
    const checked = new Set<string>()
    let actions = 0
    while (table.current) {
      assert(++actions < 512)
      const p = table.current
      const street = table.board.length
      const { call, maxTo } = table.choices()
      let move: Move
      if (p === hero) {
        if (street) flags.add(street === 3 ? 'flop' : street === 4 ? 'turn' : 'river')
        if (call && (street || table.bet > table.rules.big)) pressure.add(street)
        if (call && street >= 4) flags.add('latePressure')
        move =
          style === 'solver'
            ? chooseMove(
                table.botPosition(),
                undefined,
                Uint32Array.from([player(), player()], (v) => v * 2 ** 32),
              )
            : playerMove(table, player())
        if (!street && move.type === 'raise' && move.to === maxTo) flags.add('playerShove')
      } else {
        const rolls = Uint32Array.from([decision(), decision()], (v) => v * 2 ** 32)
        move = chooseMove(table.botPosition(), profiles[p.seat - 1], rolls)
        result.botMoves++
        if (!street && flags.has('playerShove') && (move.type === 'call' || move.type === 'raise'))
          flags.add('shoveDefended')
        const key = street + '-' + p.seat
        if (move.type === 'check') checked.add(key)
        if (move.type === 'raise') {
          if (!street) flags.add('preRaise')
          if (checked.has(key)) flags.add('checkRaise')
          if (move.to === maxTo) {
            flags.add(street ? 'postPush' : 'prePush')
            if (!street && maxTo <= 12 * table.rules.big) flags.add('shortPush')
          }
        }
        if (
          !street &&
          ((move.type === 'raise' && move.to === maxTo) || (move.type === 'call' && call === p.chips))
        )
          flags.add('preAllIn')
      }
      table.move(p.seat, move)
    }
    assert.equal(table.phase, 'result')
    assert.equal(
      table.players.reduce((s, p) => s + p.chips, 0),
      money,
    )
    if (pressure.size >= 2) flags.add('multiStreet')
    if (!table.board.length && hero.won) flags.add('wonPre')
    if (!hero.folded && table.active.filter((p) => !p.folded).length > 1) flags.add('showdown')
    result.netBB += (hero.chips - before) / table.rules.big
    for (const key of flags) if (key !== 'style') result[key]++
  }
}
console.log(JSON.stringify(result))
