import assert from 'node:assert/strict'
import { botRebuyFloor, Table } from '@deveek/poker-engine'
import { playBot } from '@deveek/poker-engine/bots'
import { DEFAULT_RULES, SKILL_JOKERS, JOKER_RECOVERY } from '@deveek/protocol'
import { botProfileByJoker } from '../packages/poker-engine/src/bot-styles'
import { solve } from '../packages/poker-engine/src/cards'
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
  postAllIn: 0,
  bigPot15: 0,
  bigPot30: 0,
  leadChange: 0,
  bluffSteal: 0,
  showdown: 0,
}
for (let offset = 0; offset < hands; offset += 20) {
  const t = new Table({ ...DEFAULT_RULES, mode: 'skills' })
  for (let i = 0; i < seats; i++) {
    // Rotate through the entire pool without draft selection bias.
    const joker = SKILL_JOKERS[((offset / 20) * seats + i) % SKILL_JOKERS.length]
    const profile = botProfileByJoker(joker)!
    t.add({ name: profile.name, joker: profile.joker }, true)
  }
  for (let h = offset; h < Math.min(hands, offset + 20); h++) {
    const random = rng(seed + h * 74231)
    Math.random = rng(seed + h * 47237)
    const deck = pack.slice()
    for (let i = deck.length - 1; i; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[deck[i], deck[j]] = [deck[j], deck[i]]
    }
    const floor = botRebuyFloor(t.rules)
    const money = t.players.reduce((sum, p) => sum + (p.bot && p.chips < floor ? t.rules.stack : p.chips), 0)
    const waits = t.players.map((p) => p.jokerWait)
    t.start(deck)
    for (const p of t.players) assert.equal(p.jokerWait, Math.max(0, waits[p.seat] - 1))
    const used = new Set<number>()
    const checks = new Set<string>()
    const flags = new Set<'river' | 'lateBet' | 'checkRaise' | 'prePush' | 'preAllIn' | 'postAllIn'>()
    const postflopFolds: { cards: string[]; board: string[] }[] = []
    let prevLeader = -1
    let leadChanged = false
    let actions = 0
    while (t.current) {
      assert(++actions < 512)
      const p = t.current
      const before = p.jokerWait
      const street = t.board.length
      if (street >= 3) {
        const cur = leaderSeat(t)
        if (prevLeader !== -1 && cur !== -1 && cur !== prevLeader) leadChanged = true
        if (cur !== -1) prevLeader = cur
      }
      const key = p.seat + '-' + street
      const turn = t.turn
      const canPush = t.choices().canRaise
      if (street === 5) flags.add('river')
      if (street >= 4 && t.choices().call) flags.add('lateBet')
      if (fast) {
        let view = t.view(p.seat)
        const skill = view.skill
        const { minTo } = t.choices()
        if (skill?.betMax) t.move(p.seat, { type: 'raise', to: minTo, show: 0 })
        else if (skill?.freezeBet || skill?.dareBetMax) t.move(p.seat, { type: 'raise', to: minTo, joker: true })
        else if (skill?.check) t.move(p.seat, { type: 'check', joker: true })
        else {
          if (skill) {
            const choice = skill.hole
              ? String(Math.floor(random() * 2))
              : skill.options?.[Math.floor(random() * skill.options.length)]?.value
            t.activateSkill(p, choice)
            if (t.current === p) {
              view = t.view(p.seat)
              if (view.skillPending) {
                const opts = view.skillPending.options
                t.activateSkill(p, opts[Math.floor(random() * opts.length)].value)
              }
            }
          }
          if (t.current === p) {
            const nextChoices = t.choices()
            const roll = random()
            const liveView = t.view(p.seat)
            const mustBet = liveView.mustBet
            const noCall = liveView.noCall
            if (nextChoices.canRaise && (roll < 0.18 || (mustBet && roll < 0.7) || (noCall && roll < 0.55)))
              t.move(p.seat, {
                type: 'raise',
                to: Math.min(nextChoices.maxTo, Math.max(nextChoices.minTo, t.bet + Math.round(t.amount / 2))),
              })
            else if (nextChoices.call)
              t.move(p.seat, {
                type: noCall || roll > 0.78 ? 'fold' : 'call',
                ...(!noCall && roll <= 0.78 && liveView.showOnCall ? { show: 0 } : {}),
              })
            else if (mustBet) t.move(p.seat, { type: 'fold' })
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
      if (street >= 3 && kind === 'allin') flags.add('postAllIn')
      if (street >= 3 && kind === 'fold') postflopFolds.push({ cards: p.cards.slice(), board: t.board.slice() })
      if (kind === 'check') checks.add(key)
      if ((kind === 'raise' || (kind === 'allin' && canPush)) && checks.has(key)) flags.add('checkRaise')
    }
    assert.equal(t.phase, 'result')
    const visibleCards = [...t.board, ...t.active.flatMap((p) => p.cards)]
    assert.equal(new Set(visibleCards).size, visibleCards.length)
    assert.equal(
      t.players.reduce((s, p) => s + p.chips, 0),
      money,
    )
    if (t.board.length >= 3) {
      const endLeader = leaderSeat(t)
      if (prevLeader !== -1 && endLeader !== -1 && endLeader !== prevLeader) leadChanged = true
    }
    const potBB = t.amount / t.rules.big
    if (potBB >= 15) stats.bigPot15++
    if (potBB >= 30) stats.bigPot30++
    if (leadChanged) stats.leadChange++
    stats.actions += actions
    if (used.size) stats.skillHands++
    if (used.size > 1) stats.contested++
    const survivors = t.active.filter((p) => !p.folded)
    if (survivors.length > 1) stats.showdown++
    else if (survivors.length === 1 && postflopFolds.length && t.board.length >= 3) {
      const winner = survivors[0]
      if (postflopFolds.some((f) => solve([...f.cards, ...f.board]).compare(solve([...winner.cards, ...f.board])) < 0))
        stats.bluffSteal++
    }
    for (const flag of flags) stats[flag]++
  }
}
console.log(JSON.stringify({ stats, uses }))
