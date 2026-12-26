import assert from 'node:assert/strict'
import { Table } from '@deveek/poker-engine'
import { playBot } from '@deveek/poker-engine/bots'
import {
  DEFAULT_RULES,
  JOKER_SKILLS,
  SKILL_JOKERS,
  SUITS,
  isWildCard,
  jokerCooldown,
  type SkillJoker,
} from '@deveek/protocol'
import { botProfileByJoker } from '../packages/poker-engine/src/bot-styles'
import { scoreCategory } from '../packages/poker-engine/src/cards'
import { evaluateChallengeHand } from '../packages/poker-engine/src/challenge-eval'
import { pack } from './oracle'

const hands = Number(process.env.HANDS ?? 480)
const seats = Number(process.env.SEATS ?? 4)
const seed = Number(process.env.SEED ?? 241222)
const fast = process.env.FAST === '1'
const wildEvents = process.env.WILD !== '0'
const noRebuy = process.env.NO_REBUY === '1'
assert(Number.isSafeInteger(hands) && hands > 0 && Number.isSafeInteger(seed))
assert(Number.isInteger(seats) && seats >= 2 && seats <= 8)

function rng(initial: number) {
  let state = initial >>> 0
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 2 ** 32
  }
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

const uses = Object.fromEntries(SKILL_JOKERS.map((id) => [id, 0])) as Record<SkillJoker, number>
const jokerHands = Object.fromEntries(SKILL_JOKERS.map((id) => [id, 0])) as Record<SkillJoker, number>
const jokerNetBB = Object.fromEntries(SKILL_JOKERS.map((id) => [id, 0])) as Record<SkillJoker, number>
const eventCounts: Record<string, number> = {}

const stats = {
  hands,
  seats,
  seed,
  fast,
  wildEvents,
  noRebuy,
  eliminations: 0,
  matchesCompleted: 0,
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
  superHands: 0,
  lowballHands: 0,
  dualRiverHands: 0,
}

const createTable = (tableIndex: number) => {
  const t = new Table(
    {
      ...DEFAULT_RULES,
      limit: seats,
      stack: noRebuy ? 2000 : DEFAULT_RULES.stack,
      mode: 'skills',
      wildEvents,
    },
    { noRebuy },
  )
  for (let i = 0; i < seats; i++) {
    // Rotate through the entire 24-joker pool evenly without draft bias.
    const joker = SKILL_JOKERS[(tableIndex * seats + i) % SKILL_JOKERS.length]
    const profile = botProfileByJoker(joker)!
    t.add({ name: profile.name, joker: profile.joker }, true)
  }
  return t
}

let tableIndex = 0
for (let offset = 0; offset < hands; offset += 20) {
  let t = createTable(tableIndex++)
  for (let h = offset; h < Math.min(hands, offset + 20); h++) {
    if (noRebuy && t.players.filter((p) => p.chips > 0).length < 2) {
      stats.matchesCompleted++
      t = createTable(tableIndex++)
    }
    const random = rng(seed + h * 74231)
    Math.random = rng(seed + h * 47237)
    const deck = pack.slice()
    for (let i = deck.length - 1; i; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[deck[i], deck[j]] = [deck[j], deck[i]]
    }
    const waits = new Map(t.players.map((p) => [p.seat, p.jokerWait]))
    const aliveBefore = new Set(t.players.filter((p) => p.chips > 0).map((p) => p.seat))
    t.start(deck)
    if (noRebuy) assert.equal(t.players.length + t.eliminatedPlayers.length, seats)
    const money = t.players.reduce((sum, p) => sum + p.chips + p.invested, 0)
    const activeEvent = t.activeSuperEvent
    if (activeEvent) eventCounts[activeEvent] = (eventCounts[activeEvent] ?? 0) + 1
    for (const p of t.players) {
      if (!aliveBefore.has(p.seat)) continue
      if (activeEvent === 'full_charge') assert.equal(p.jokerWait, 0)
      else assert.equal(p.jokerWait, Math.max(0, (waits.get(p.seat) ?? 0) - 1))
    }

    const used = new Set<number>()
    const checks = new Set<string>()
    const flags = new Set<'river' | 'lateBet' | 'checkRaise' | 'prePush' | 'preAllIn' | 'postAllIn'>()
    const postflopFolds: { seat: number; cards: string[]; board: string[] }[] = []
    let prevLeader = -1
    let leadChanged = false
    let actions = 0

    while (t.current) {
      assert(++actions < 512)
      const p = t.current
      const before = p.jokerWait
      const street = t.board.length
      if (street >= 2) {
        const cur = leaderSeat(t)
        if (prevLeader !== -1 && cur !== -1 && cur !== prevLeader) leadChanged = true
        if (cur !== -1) prevLeader = cur
      }
      const key = p.seat + '-' + t.phase
      const turn = t.turn
      const canPush = t.choices().canRaise
      if (t.phase === 'river') flags.add('river')
      if ((t.phase === 'turn' || t.phase === 'river') && t.choices().call) flags.add('lateBet')

      if (fast) {
        let view = t.view(p.seat)
        const skill = view.skill
        const { minTo } = t.choices()
        if (skill?.betMax) t.move(p.seat, { type: 'raise', to: minTo, show: 0 })
        else if (skill?.hookBetMax && skill.targets?.length) {
          t.move(p.seat, { type: 'raise', to: minTo, joker: true, hookSeat: skill.targets[0].seat })
        } else if (skill?.freezeBet || skill?.dareBetMax) {
          t.move(p.seat, { type: 'raise', to: minTo, joker: true })
        } else if (skill?.check) t.move(p.seat, { type: 'check', joker: true })
        else {
          if (skill) {
            let choice: string | undefined
            switch (skill.kind) {
              case 'instant':
                choice = undefined
                break
              case 'hole': {
                const nonWild = p.cards.findIndex((c) => !isWildCard(c))
                choice = String(nonWild >= 0 ? nonWild : 0)
                break
              }
              case 'board':
                choice = String(Math.floor(random() * t.board.length))
                break
              case 'hole_board':
                choice = `${Math.floor(random() * p.cards.length)}:${Math.floor(random() * t.board.length)}`
                break
              case 'target':
                choice = String(skill.targets![Math.floor(random() * skill.targets!.length)].seat)
                break
              case 'hole_target':
                choice = `${Math.floor(random() * p.cards.length)}:${skill.targets![Math.floor(random() * skill.targets!.length)].seat}`
                break
              case 'hole_rank_shift': {
                const idx = Math.max(0, p.cards.findIndex((c) => !isWildCard(c)))
                choice = `${idx}:${random() < 0.5 ? '+1' : '-1'}`
                break
              }
              case 'suit': {
                choice = SUITS[Math.floor(random() * SUITS.length)]
                break
              }
            }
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
            const hooked = Boolean(liveView.superState?.hooked)
            if (nextChoices.canRaise && (roll < 0.18 || (mustBet && roll < 0.7) || (noCall && roll < 0.55))) {
              t.move(p.seat, {
                type: 'raise',
                to: Math.min(nextChoices.maxTo, Math.max(nextChoices.minTo, t.bet + Math.round(t.amount / 2))),
              })
            } else if (nextChoices.call) {
              if (hooked) {
                if (noCall && nextChoices.canRaise) {
                  t.move(p.seat, { type: 'raise', to: nextChoices.minTo })
                } else {
                  t.move(p.seat, { type: 'call', ...(liveView.showOnCall ? { show: 0 } : {}) })
                }
              } else {
                t.move(p.seat, {
                  type: noCall || roll > 0.78 ? 'fold' : 'call',
                  ...(!noCall && roll <= 0.78 && liveView.showOnCall ? { show: 0 } : {}),
                })
              }
            } else if (mustBet) t.move(p.seat, { type: 'fold' })
            else t.move(p.seat, { type: 'check' })
          }
        }
      } else {
        playBot(
          t,
          Uint32Array.from([random(), random()], (v) => v * 2 ** 32),
        )
      }

      assert(t.turn > turn)
      if (!before && p.jokerWait) {
        assert(!used.has(p.seat))
        const expectedCd = jokerCooldown(p.joker as SkillJoker)
        assert.equal(p.jokerWait, expectedCd)
        used.add(p.seat)
        uses[p.joker as SkillJoker]++
        if (p.jokerPrivate) {
          for (const other of t.players) {
            if (other !== p) assert.equal(t.view(other.seat).jokerPrivate, other.jokerPrivate)
          }
        }
        // Verify strict privacy of exclusiveCard & stashedCard across seats!
        const mySuper = t.view(p.seat).superState
        if (mySuper?.exclusiveCard) {
          for (const other of t.players) {
            if (other !== p) assert.notEqual(t.view(other.seat).superState?.exclusiveCard, mySuper.exclusiveCard)
          }
        }
        if (mySuper?.stashedCard) {
          for (const other of t.players) {
            if (other !== p) assert.notEqual(t.view(other.seat).superState?.stashedCard, mySuper.stashedCard)
          }
        }
      }

      const kind = p.lastMove?.kind
      if (t.phase === 'preflop' && kind === 'allin') {
        flags.add('preAllIn')
        if (canPush) flags.add('prePush')
      }
      if (street >= 2 && kind === 'allin') flags.add('postAllIn')
      if (street >= 2 && kind === 'fold') {
        postflopFolds.push({ seat: p.seat, cards: p.cards.slice(), board: t.board.slice() })
      }
      if (kind === 'check') checks.add(key)
      if ((kind === 'raise' || (kind === 'allin' && canPush)) && checks.has(key)) flags.add('checkRaise')
    }

    assert.equal(t.phase, 'result')
    // 100% chip conservation invariant across every single hand (including Dual River & Arcade 50% refund)!
    assert.equal(
      t.players.reduce((s, p) => s + p.chips, 0),
      money,
    )
    if (noRebuy) {
      for (const p of t.players) {
        if (aliveBefore.has(p.seat) && p.chips === 0) stats.eliminations++
      }
    }

    const summary = t.history[0]
    for (const sp of summary.players) {
      const pl = t.players.find((q) => q.id === sp.id)
      if (pl && pl.joker !== 'classic') {
        jokerHands[pl.joker]++
        jokerNetBB[pl.joker] += sp.net / t.rules.big
      }
    }

    const endSuper = t.view(t.players[0].seat).superState
    if (endSuper?.lowball) stats.lowballHands++
    if (endSuper?.dualRiver) stats.dualRiverHands++
    if (t.board.length >= 2) {
      const endLeader = leaderSeat(t)
      if (prevLeader !== -1 && endLeader !== -1 && endLeader !== prevLeader) leadChanged = true
      for (const p of t.active) {
        if (p.folded) continue
        const cat = scoreCategory(evaluateChallengeHand(p.cards, t.board, t.superModsForSeat(p.seat)).score)
        if (cat >= 10) stats.superHands++
      }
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
    else if (survivors.length === 1 && postflopFolds.length && t.board.length >= 2) {
      const winner = survivors[0]
      const invert = Boolean(endSuper?.lowball)
      const wScore = evaluateChallengeHand(winner.cards, t.board, t.superModsForSeat(winner.seat)).score
      if (
        postflopFolds.some((f) => {
          const fScore = evaluateChallengeHand(f.cards, f.board, t.superModsForSeat(f.seat)).score
          return invert ? fScore < wScore : fScore > wScore
        })
      ) {
        stats.bluffSteal++
      }
    }
    for (const flag of flags) stats[flag]++
  }
}

const jokerAudit = SKILL_JOKERS.map((id) => ({
  id,
  name: JOKER_SKILLS[id].name,
  tag: JOKER_SKILLS[id].tag,
  cd: JOKER_SKILLS[id].cooldown,
  hands: jokerHands[id],
  uses: uses[id],
  usePct: jokerHands[id] ? Number(((uses[id] / jokerHands[id]) * 100).toFixed(1)) : 0,
  bbPer100: jokerHands[id] ? Number(((jokerNetBB[id] / jokerHands[id]) * 100).toFixed(1)) : 0,
})).sort((a, b) => b.bbPer100 - a.bbPer100)

console.log(JSON.stringify({ stats, eventCounts, jokerAudit }, null, 2))
