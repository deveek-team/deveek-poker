import assert from 'node:assert/strict'
import { Table } from '@deveek/poker-engine'
import { playBot } from '@deveek/poker-engine/bots'
import { DEFAULT_RULES, SKILL_JOKERS, JOKER_RECOVERY } from '@deveek/protocol'
import { BOT_PROFILES } from '../packages/poker-engine/src/bot-styles'
import { pack } from './oracle'

const hands = Number(process.env.HANDS ?? 240)
const seats = Number(process.env.SEATS ?? 4)
const seed = Number(process.env.SEED ?? 241222)
const fast = process.env.FAST === '1'
assert(Number.isSafeInteger(hands) && hands > 0 && Number.isSafeInteger(seed))
assert(Number.isInteger(seats) && seats >= 2 && seats <= 8)
function rng(initial: number) {
  let state = initial
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}
const uses = Object.fromEntries(SKILL_JOKERS.map((id) => [id, 0]))
const stats = {
  hands,
  seats,
  seed,
  fast,
  actions: 0,
  skillHands: 0,
  contested: 0,
  river: 0,
  checkRaise: 0,
  lateBet: 0,
  prePush: 0,
  preAllIn: 0,
  showdown: 0,
}
for (let offset = 0; offset < hands; offset += 20) {
  const t = new Table({ ...DEFAULT_RULES, mode: 'skills' })
  for (let i = 0; i < seats; i++) {
    const p = t.add({ name: BOT_PROFILES[i].name, joker: 'classic' }, true)
    // Rotate through the entire pool without draft selection bias.
    p.joker = SKILL_JOKERS[((offset / 20) * seats + i) % SKILL_JOKERS.length]
  }
  for (let h = offset; h < Math.min(hands, offset + 20); h++) {
    const random = rng(seed + h * 74231)
    Math.random = rng(seed + h * 47237)
    const deck = pack.slice()
    for (let i = deck.length - 1; i; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[deck[i], deck[j]] = [deck[j], deck[i]]
    }
    const money = t.players.reduce((sum, p) => sum + (p.chips || t.rules.stack), 0)
    const waits = t.players.map((p) => p.jokerWait)
    t.start(deck)
    for (const p of t.players) assert.equal(p.jokerWait, Math.max(0, waits[p.seat] - 1))
    const used = new Set<number>()
    const checks = new Set<string>()
    const flags = new Set<'river' | 'lateBet' | 'checkRaise' | 'prePush' | 'preAllIn'>()
    let actions = 0
    while (t.current) {
      assert(++actions < 512)
      const p = t.current
      const before = p.jokerWait
      const street = t.board.length
      const key = p.seat + '-' + street
      const turn = t.turn
      const canPush = t.choices().canRaise
      if (street === 5) flags.add('river')
      if (street >= 4 && t.choices().call) flags.add('lateBet')
      if (fast) {
        const skill = t.view(p.seat).skill
        const { call, minTo, maxTo, canRaise } = t.choices()
        if (skill?.betMax) t.move(p.seat, { type: 'raise', to: minTo, show: 0 })
        else if (skill?.check) t.move(p.seat, { type: 'check', joker: true })
        else {
          if (skill) t.activateSkill(p, skill.options?.[Math.floor(random() * skill.options.length)]?.value)
          if (t.current === p) {
            const roll = random()
            if (canRaise && roll < 0.18)
              t.move(p.seat, {
                type: 'raise',
                to: Math.min(maxTo, Math.max(minTo, t.bet + Math.round(t.amount / 2))),
              })
            else if (call) t.move(p.seat, { type: roll > 0.78 ? 'fold' : 'call' })
            else t.move(p.seat, { type: 'check' })
          }
        }
      } else
        playBot(
          t,
          Uint32Array.from([random(), random()], (v) => v * 2 ** 32),
        )
      assert(t.turn > turn)
      if (!before && p.jokerWait) {
        assert(!used.has(p.seat))
        assert.equal(p.jokerWait, JOKER_RECOVERY)
        used.add(p.seat)
        uses[p.joker]++
        if (p.jokerPrivate)
          for (const other of t.players) {
            if (other !== p) assert.equal(t.view(other.seat).jokerPrivate, other.jokerPrivate)
          }
      }
      const kind = p.lastMove?.kind
      if (!street && kind === 'allin') {
        flags.add('preAllIn')
        if (canPush) flags.add('prePush')
      }
      if (kind === 'check') checks.add(key)
      if ((kind === 'raise' || (kind === 'allin' && canPush)) && checks.has(key)) flags.add('checkRaise')
    }
    assert.equal(t.phase, 'result')
    assert.equal(
      t.players.reduce((s, p) => s + p.chips, 0),
      money,
    )
    stats.actions += actions
    if (used.size) stats.skillHands++
    if (used.size > 1) stats.contested++
    if (t.active.filter((p) => !p.folded).length > 1) stats.showdown++
    for (const flag of flags) stats[flag]++
  }
}
console.log(JSON.stringify({ stats, uses }))
