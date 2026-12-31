import { describe, expect, it } from 'vitest'
import {
  DEFAULT_JOKER,
  DEFAULT_RULES,
  SKILL_JOKERS,
  SUPER_TABLE_EVENTS,
  WILD_CARD,
  jokerCooldown,
  type SkillJoker,
} from '@deveek/protocol'
import { execute } from './command'
import { Table } from './index'

const profile = { name: '甲', joker: 'lulu' as const }
// In heads-up the BB is dealt first, followed by the button, in each round.
const deck = [
  'As', 'Kh', '7h', 'Kd', '9s', 'Qs', '8s', '4d', 'Tc', '2s', '3s', '6h',
  'Jc', '5d', '4c', '3d', '2h', 'Ah', 'Ac', 'Ad', 'Kc', 'Ks', 'Qh', 'Qd',
]

function setup(wildEvents = false) {
  const table = new Table({ ...DEFAULT_RULES, mode: 'skills', wildEvents })
  const button = table.add({ ...profile, name: '乙' })
  const big = table.add(profile)
  return { table, button, big }
}

function flop(id: SkillJoker, other: SkillJoker = 'gold', customDeck = deck) {
  const { table, button, big } = setup(false)
  big.joker = id
  button.joker = other
  table.start(customDeck)
  table.move(button.seat, { type: 'call' })
  table.move(big.seat, { type: 'check' })
  expect(table.phase).toBe('flop')
  return { table, button, big }
}

function checkRound(table: Table) {
  table.move(table.actor, { type: 'check' })
  table.move(table.actor, { type: 'check' })
}

describe('Joker mode (Super Mode v2)', () => {
  it('offers three distinct skills and keeps personal portraits in classic mode', () => {
    const classic = new Table(DEFAULT_RULES)
    classic.add(profile)
    classic.add({ name: '乙', joker: 'mask' })
    classic.start(deck)
    expect(classic.phase).toBe('preflop')
    classic.move(0, { type: 'call' })
    classic.move(1, { type: 'check' })
    for (const seat of [0, 1]) {
      const view = classic.view(seat)
      expect(view.players.map((p) => p.joker)).toEqual(['lulu', 'mask'])
      expect(view.players.every((p) => p.jokerWait === undefined)).toBe(true)
      expect(view.skill).toBeUndefined()
      expect(view.superState).toBeUndefined()
    }
    expect(() => classic.move(1, { type: 'raise', to: 40, show: 0 })).toThrow()
  })

  it('keeps random non-classic Joker bots in both classic (no skills) and skills modes while humans still draft', () => {
    const classic = new Table(DEFAULT_RULES)
    const classicHost = classic.add(profile)
    execute(classic, classicHost, classicHost.seat, 0, { op: 'addBot' })
    const classicBot = classic.players.find((p) => p.bot)!
    expect(classicBot.joker).not.toBe(DEFAULT_JOKER)
    classic.start(deck)
    expect(classic.phase).toBe('preflop')
    expect(classic.view(classicBot.seat).players.find((p) => p.bot)?.jokerWait).toBeUndefined()
    expect(classic.view(classicBot.seat).skill).toBeUndefined()

    const skills = new Table({ ...DEFAULT_RULES, mode: 'skills' })
    const skillsHost = skills.add(profile)
    execute(skills, skillsHost, skillsHost.seat, 0, { op: 'addBot' })
    const skillsBot = skills.players.find((p) => p.bot)!
    const assigned = skillsBot.joker
    expect(skillsHost.joker).toBe(DEFAULT_JOKER)
    expect(assigned).not.toBe(DEFAULT_JOKER)
    skills.start(deck)
    expect(skills.phase).toBe('draft')
    expect(skills.view(skillsHost.seat).draft?.options).toHaveLength(3)
    expect(skills.view(skillsHost.seat).draft?.remaining).toBe(1)
    skills.selectJoker(skillsHost, skills.view(skillsHost.seat).draft!.options[0])
    expect(skills.phase).toBe('preflop')
    expect(skillsBot.joker).toBe(assigned)
    expect(skills.view(skillsBot.seat).players.find((p) => p.bot)?.jokerWait).toBe(0)
  })

  it('offers three private choices, locks first-deal seats, and carries picks into later hands', () => {
    const { table, button, big } = setup()
    table.start(deck)
    const draft = table.view(button.seat).draft!
    expect(new Set(draft.options).size).toBe(3)
    expect(draft.options.every((id) => SKILL_JOKERS.includes(id))).toBe(true)
    const invalid = SKILL_JOKERS.find((id) => !draft.options.includes(id))!
    expect(() => table.selectJoker(button, invalid)).toThrow()
    expect(table.view(button.seat).players.every((p) => p.cards.length === 0)).toBe(true)
    table.selectJoker(button, draft.options[1])
    expect(table.view(button.seat).draft).toEqual({ options: [], remaining: 1 })
    const late = table.add({ ...profile, name: '丙' })
    expect(table.view(late.seat).draft?.options).toEqual([])
    const auto = table.view(big.seat).draft!.options[0]
    table.expireDraft()
    expect(table.phase).toBe('preflop')
    expect([button.joker, big.joker, late.joker]).toEqual([draft.options[1], auto, 'classic'])
    expect(late.cards).toEqual([])
    table.move(table.actor, { type: 'fold' })
    table.start(deck)
    expect(table.view(late.seat).draft!.options).toHaveLength(3)
    expect(table.view(button.seat).draft!.options).toEqual([])
  })

  it('returns to the lobby if a departure leaves too few seats to deal', () => {
    const { table, button, big } = setup()
    table.start(deck)
    table.selectJoker(button, table.view(button.seat).draft!.options[0])
    table.leave(big)
    expect(table.phase).toBe('waiting')
    expect(button.joker).toBe('classic')
    expect(table.players).toEqual([button])
  })

  it('recharges according to each joker cooldown tier (2-hand agile vs 3-hand ultimate)', () => {
    for (const id of ['sakura', 'orbit'] as const) {
      const { table, big } = flop(id)
      const cd = jokerCooldown(id)
      table.activateSkill(big)
      expect(big.jokerWait).toBe(cd)
      table.move(table.actor, { type: 'fold' })
      for (let wait = cd - 1; wait >= 0; wait--) {
        table.start(deck)
        expect(table.view(big.seat).players[1].jokerWait).toBe(wait)
        table.move(table.actor, { type: 'fold' })
      }
    }
  })

  it('supports Heart 3rd hole card, Orbit private exclusive board card, and Spade 4-card flush/straight', () => {
    // Heart: 3rd hole card kept to showdown
    const gHeart = setup()
    gHeart.button.joker = 'heart'
    gHeart.big.joker = 'sakura'
    gHeart.table.start(deck)
    expect(gHeart.table.view(gHeart.button.seat).skill?.kind).toBe('instant')
    gHeart.table.activateSkill(gHeart.button)
    expect(gHeart.button.cards).toHaveLength(3)
    expect(gHeart.table.view(gHeart.big.seat).jokerPrivate).toBeUndefined()

    // Orbit: private exclusive 6th board card visible & active ONLY for caster
    const gOrbit = flop('orbit')
    gOrbit.table.activateSkill(gOrbit.big)
    const bigSuper = gOrbit.table.view(gOrbit.big.seat).superState
    const btnSuper = gOrbit.table.view(gOrbit.button.seat).superState
    expect(bigSuper?.exclusiveCard).toBeTruthy()
    expect(btnSuper?.exclusiveCard).toBeUndefined()
    expect(btnSuper?.exclusiveSeats).toContain(gOrbit.big.seat)

    // Spade: 4-card flush & straight active ONLY for caster
    const gSpade = flop('spade')
    gSpade.table.activateSkill(gSpade.big)
    expect(gSpade.table.view(gSpade.big.seat).superState?.shortMade).toBe(true)
    expect(gSpade.table.view(gSpade.button.seat).superState?.shortMade).toBeUndefined()
  })

  it('supports Prism shared Wild Card enabling Five of a Kind, Blaze burning board cards, Sakura 6th board card, and Clock early showdown', () => {
    // Prism turns a board card into W* (enabling Five of a Kind when holding 4-of-a-kind + W*)
    const fiveKindDeck = [
      'As', 'Kc', 'Ah', 'Kd', '9s', 'Ad', 'Ac', '2h', '7c', '3d', '8c', '4s',
      'Jd', '5h', '6s', 'Tc', 'Qs', 'Qh', 'Qd', 'Qc', 'Jh', 'Js', 'Jc', 'Td',
    ]
    const gPrism = flop('prism', 'sakura', fiveKindDeck)
    expect(gPrism.table.view(gPrism.big.seat).skill?.kind).toBe('board')
    gPrism.table.activateSkill(gPrism.big, '2') // turn 2h into W* -> big has As,Ah + Ad,Ac,W* = Five of a Kind!
    expect(gPrism.table.board[2]).toBe(WILD_CARD)
    expect(gPrism.table.view(gPrism.big.seat).players[1].rank).toBe('五条')

    // Blaze burns board cards completely for the hand (no 2-card floor, clean wording without '不补牌')
    const gBlaze = flop('blaze')
    const burned = gBlaze.table.board[1]
    gBlaze.table.activateSkill(gBlaze.big, '1')
    expect(gBlaze.table.board).toHaveLength(2)
    expect(gBlaze.table.board).not.toContain(burned)
    const blazeLog = (gBlaze.table.view(gBlaze.big.seat).effectLog ?? []).find((e) => e.title === '焚桌烧牌')
    expect(blazeLog?.detail).toContain('彻底烧毁公牌')
    expect(blazeLog?.cue).toEqual({ kind: 'burn', board: 1 })
    expect(blazeLog?.detail).not.toContain('不补牌')
    // Even if Blaze is reset (e.g. multi-burn), burning down to 1 and 0 board cards works cleanly and settles showdown!
    gBlaze.big.jokerWait = 0
    gBlaze.table.activateSkill(gBlaze.big, '0')
    expect(gBlaze.table.board).toHaveLength(1)
    gBlaze.big.jokerWait = 0
    gBlaze.table.activateSkill(gBlaze.big, '0')
    expect(gBlaze.table.board).toHaveLength(0)
    expect(gBlaze.table.view(gBlaze.big.seat).skill).toBeUndefined()
    // Clock early showdown on a 0-card burned flop settles cleanly with valid rank and exact chip conservation
    const startBlazeChips = gBlaze.table.players.reduce((s, p) => s + p.chips + p.invested, 0)
    gBlaze.button.joker = 'clock'
    gBlaze.table.move(gBlaze.big.seat, { type: 'check' })
    gBlaze.table.activateSkill(gBlaze.button)
    expect(gBlaze.table.phase).toBe('result')
    expect(gBlaze.table.board).toHaveLength(0)
    expect(gBlaze.table.pots).toHaveLength(1)
    expect(gBlaze.table.players.reduce((s, p) => s + p.chips, 0)).toBe(startBlazeChips)

    // Sakura deals an extra community card immediately
    const gSakura = flop('sakura')
    gSakura.table.activateSkill(gSakura.big)
    expect(gSakura.table.board).toHaveLength(4)

    // Clock skips remaining streets and jumps straight to showdown
    const gClock = flop('clock')
    gClock.table.activateSkill(gClock.big)
    expect(gClock.table.phase).toBe('result')
    expect(gClock.table.board).toHaveLength(3)
    expect(gClock.table.current).toBeUndefined()
  })

  it('runs Pond Dual River 50/50 split with exact chip conservation and separate source log title', () => {
    const { table, big } = flop('pond')
    const startTotal = table.players.reduce((s, p) => s + p.chips + p.invested, 0)
    table.activateSkill(big)
    expect(table.view(big.seat).superState?.dualRiver).toBe(true)
    checkRound(table)
    checkRound(table)
    checkRound(table)
    expect(table.phase).toBe('result')
    expect(table.pots).toHaveLength(2)
    expect(table.pots[0].rank).toContain('河1·')
    expect(table.pots[1].rank).toContain('河2(')
    expect(table.players.reduce((s, p) => s + p.chips, 0)).toBe(startTotal)
    expect(table.view(big.seat).effectLog?.some((e) => e.title === '双河戏法 · 摊牌')).toBe(true)
  })

  it('supports Scarlet hole-board swap, Sundae targeted swap, Mime 3rd-card borrow, Honey cross-hand stash, Diamond +/-1 dial, and Gold suit paint', () => {
    // Scarlet: swap hole[0] <-> board[1]
    const gScarlet = flop('scarlet')
    const oldHole = gScarlet.big.cards[0]
    const oldBoard = gScarlet.table.board[1]
    gScarlet.table.activateSkill(gScarlet.big, '0:1')
    expect(gScarlet.big.cards[0]).toBe(oldBoard)
    expect(gScarlet.table.board[1]).toBe(oldHole)
    expect(gScarlet.big.shown).toContain(oldBoard)

    // Sundae: choose hole card to swap with targeted opponent + clear victim log wording
    const gSun = flop('sundae')
    const give = gSun.big.cards[1]
    gSun.table.activateSkill(gSun.big, `1:${gSun.button.seat}`)
    expect(gSun.button.cards).toContain(give)
    const victimLog = (gSun.table.view(gSun.button.seat).effectLog ?? []).at(-1)!
    expect(victimLog.private).toBe(true)
    const publicCue = { kind: 'swap', target: gSun.button.seat }
    expect(gSun.table.effectLogForSeat(-1).at(-1)?.cue).toEqual(publicCue)
    expect(gSun.table.view(gSun.big.seat).effectLog?.at(-1)?.cue).toEqual({ ...publicCue, hole: 1 })
    expect(victimLog.cue).toEqual({ ...publicCue, hole: gSun.button.cards.indexOf(give) })
    expect(victimLog.detail).toContain('被 甲 换成了')

    // Mime: copy opponent's random hole card into caster's 3rd card
    const gMime = flop('mime')
    gMime.table.activateSkill(gMime.big, String(gMime.button.seat))
    expect(gMime.big.cards).toHaveLength(3)
    expect(gMime.button.cards).toContain(gMime.big.cards[2])

    // Honey: stash 1 hole card now (replaced immediately) and bring it into next hand!
    const gHoney = flop('honey')
    const stashed = gHoney.big.cards[0]
    gHoney.table.activateSkill(gHoney.big, '0')
    expect(gHoney.big.cards[0]).not.toBe(stashed)
    expect(gHoney.table.view(gHoney.big.seat).superState?.stashedCard).toBe(stashed)
    expect(gHoney.table.view(gHoney.button.seat).superState?.stashedCard).toBeUndefined()
    gHoney.table.move(gHoney.big.seat, { type: 'fold' })
    gHoney.table.start(deck)
    expect(gHoney.big.cards).toHaveLength(2)
    expect(gHoney.big.cards).toContain(stashed)

    // Diamond: shift rank +1 / -1 with 2<->A wrap
    const gDia = flop('diamond')
    const oldCard = gDia.big.cards[0] // As -> +1 wraps to 2s!
    gDia.table.activateSkill(gDia.big, '0:+1')
    expect(oldCard).toBe('As')
    expect(gDia.big.cards[0]).toBe('2s')

    // Gold: paint all hole cards to chosen suit
    const gGold = flop('gold')
    gGold.table.activateSkill(gGold.big, 's')
    expect(gGold.big.cards.every((c) => c[1] === 's')).toBe(true)
  })

  it('supports Negative Lowball inversion (including Lowball-optimal Wild), Captain Hook + 3rd-party re-raise unlock, Arcade 50% fold refund with exact uncalled pot math, Mask public discard, Moon 3-card scry, and Mint peek+compare', () => {
    // Negative Lowball
    const gNeg = flop('negative')
    gNeg.table.activateSkill(gNeg.big)
    expect(gNeg.table.view(gNeg.big.seat).superState?.lowball).toBe(true)
    checkRound(gNeg.table)
    checkRound(gNeg.table)
    checkRound(gNeg.table)
    expect(gNeg.table.pots[0].rank).toContain('倒置·')

    // Captain Hook: locks target against folding (<= 1x pot), requires joker: true, and unlocks on 3rd-party reraise!
    const gCap = setup()
    const third = gCap.table.add({ ...profile, name: '丙' })
    gCap.button.joker = 'gold'
    gCap.big.joker = 'captain'
    third.joker = 'orbit'
    gCap.table.start(deck)
    gCap.table.move(gCap.table.actor, { type: 'call' })
    gCap.table.move(gCap.table.actor, { type: 'call' })
    gCap.table.move(gCap.table.actor, { type: 'check' })
    const capActor = gCap.table.current!
    capActor.joker = 'captain'
    const targets = gCap.table.view(capActor.seat).skill!.targets!
    const victimSeat = targets[1].seat
    // Must reject hookSeat without joker: true
    expect(() => gCap.table.move(capActor.seat, { type: 'raise', to: 40, hookSeat: victimSeat })).toThrow()
    gCap.table.move(capActor.seat, { type: 'raise', to: 40, joker: true, hookSeat: victimSeat })
    // First responder raises above Captain's 40 -> breaks hook on victim!
    const responder1 = gCap.table.current!
    gCap.table.move(responder1.seat, { type: 'raise', to: 100 })
    expect(gCap.table.actor).toBe(victimSeat)
    expect(gCap.table.view(victimSeat).superState?.hooked).toBeUndefined()
    gCap.table.move(victimSeat, { type: 'fold' }) // legal because 3rd party raised above cap!

    // Arcade: 50% fold refund keeps total chips conserved AND never slashes opponent's already-matched pot!
    const gArc = flop('arcade')
    const startChips = gArc.table.players.reduce((s, p) => s + p.chips + p.invested, 0)
    gArc.table.move(gArc.big.seat, { type: 'raise', to: 100 })
    gArc.table.move(gArc.button.seat, { type: 'call' }) // both invested 120, pot 240
    gArc.table.activateSkill(gArc.big)
    gArc.table.move(gArc.big.seat, { type: 'check' })
    gArc.table.move(gArc.button.seat, { type: 'raise', to: 200 }) // button invested 320
    gArc.table.move(gArc.big.seat, { type: 'fold' }) // big refunds 60 (half of 120), button gets uncalled 200 back, pot = 120 + 60 = 180!
    expect(gArc.table.phase).toBe('result')
    expect(gArc.table.pots[0].amount).toBe(180)
    expect(gArc.table.players.reduce((s, p) => s + p.chips, 0)).toBe(startChips)
    expect(gArc.big.chips).toBe(1000 - 60)

    // Mask: publicly exposes discarded card + privately tells target new card
    const gMask = flop('mask')
    const btnCardsBefore = gMask.button.cards.slice()
    gMask.table.activateSkill(gMask.big, String(gMask.button.seat))
    expect(gMask.button.cards.filter((c) => !btnCardsBefore.includes(c))).toHaveLength(1)
    expect(gMask.table.view(gMask.big.seat).effectLog?.at(-1)?.detail).toContain('公开弃掉')

    // Moon: 3-card scry picks exact next community card without leaking to opponent
    const gMoon = flop('moon')
    gMoon.table.activateSkill(gMoon.big)
    const pending = gMoon.table.view(gMoon.big.seat).skillPending!
    expect(pending.cards).toHaveLength(3)
    expect(gMoon.table.view(gMoon.button.seat).skillPending).toBeUndefined()
    const chosenTurn = pending.cards![2]
    gMoon.table.activateSkill(gMoon.big, '2')
    checkRound(gMoon.table)
    expect(gMoon.table.board[3]).toBe(chosenTurn)

    // Mint: private peek + compare strictly isolated
    const gMint = flop('mint')
    gMint.table.activateSkill(gMint.big, String(gMint.button.seat))
    const casterLog = gMint.table.view(gMint.big.seat).effectLog!.at(-1)!
    const otherLog = gMint.table.view(gMint.button.seat).effectLog!.at(-1)!
    expect(casterLog.private).toBe(true)
    expect(casterLog.detail).toMatch(/乙 持有 K[♥♦]/)
    expect(otherLog.private).toBeUndefined()
    expect(otherLog.detail).not.toMatch(/K[♥♦]/)
  })

  it('triggers Super Table Events every 3rd hand without back-to-back repeats and supports all 8 events cleanly', () => {
    const { table, button, big } = setup(true)
    big.joker = 'sakura'
    button.joker = 'orbit'
    const seenEvents: string[] = []
    for (const ev of SUPER_TABLE_EVENTS) {
      table.setForcedSuperEvent(ev.id)
      table.start(deck)
      expect(table.activeSuperEvent).toBe(ev.id)
      seenEvents.push(ev.id)
      if (ev.id === 'all_three') expect(big.cards).toHaveLength(3)
      if (ev.id === 'lowball_night') expect(table.view(big.seat).superState?.lowball).toBe(true)
      if (ev.id === 'dual_river_night') expect(table.view(big.seat).superState?.dualRiver).toBe(true)
      if (ev.id === 'short_made_party') expect(table.view(big.seat).superState?.shortMade).toBe(true)
      if (ev.id === 'open_party') expect(big.shown).toHaveLength(1)
      table.move(table.actor, { type: 'fold' })
    }
    expect(seenEvents).toHaveLength(8)

    // Natural trigger every 3rd hand never repeats back-to-back
    const gNat = setup(true)
    gNat.big.joker = 'sakura'
    gNat.button.joker = 'orbit'
    let prevEv: string | undefined
    for (let h = 1; h <= 12; h++) {
      gNat.table.start(deck)
      if (h % 3 === 0) {
        expect(gNat.table.activeSuperEvent).toBeTruthy()
        if (prevEv) expect(gNat.table.activeSuperEvent).not.toBe(prevEv)
        prevEv = gNat.table.activeSuperEvent
      } else {
        expect(gNat.table.activeSuperEvent).toBeUndefined()
      }
      gNat.table.move(gNat.table.actor, { type: 'fold' })
    }
  })

  it('keeps Lulu, Glacier, Duo, and Lion control skills crisp and enforces noCall error copy', () => {
    const gLulu = flop('lulu')
    gLulu.table.move(gLulu.big.seat, { type: 'raise', to: 40, show: 0 })
    expect(gLulu.table.view(gLulu.button.seat).showOnCall).toBe(true)
    expect(gLulu.table.view(gLulu.button.seat).players.find((p) => p.seat === gLulu.big.seat)?.handRevealed).toBeUndefined()
    gLulu.table.move(gLulu.button.seat, { type: 'call', show: 1 })

    const gGlacier = flop('glacier')
    gGlacier.table.move(gGlacier.big.seat, { type: 'raise', to: 60, joker: true })
    expect(gGlacier.table.view(gGlacier.button.seat).streetFrozen).toBe(true)
    expect(() => gGlacier.table.move(gGlacier.button.seat, { type: 'raise', to: 120 })).toThrow()

    const gDuo = flop('duo')
    gDuo.table.move(gDuo.big.seat, { type: 'raise', to: 40, joker: true })
    expect(gDuo.table.view(gDuo.button.seat).noCall).toBe(true)
    expect(() => gDuo.table.move(gDuo.button.seat, { type: 'check' })).toThrow('不可平跟')
    expect(() => gDuo.table.move(gDuo.button.seat, { type: 'call' })).toThrow()

    const gLion = flop('lion')
    gLion.table.move(gLion.big.seat, { type: 'check', joker: true })
    expect(gLion.table.view(gLion.button.seat).mustBet).toBe(true)
    expect(() => gLion.table.move(gLion.button.seat, { type: 'check' })).toThrow()
  })

  it('supports single-player no-rebuy Super Mode draft, timeout auto-pick, elimination, and wildEvents toggle', () => {
    const t = new Table(
      {
        ...DEFAULT_RULES,
        limit: 3,
        stack: 2000,
        big: 20,
        mode: 'skills',
        wildEvents: false,
        sevenTwoBounty: 0,
        squidGame: false,
      },
      { noRebuy: true },
    )
    const hero = t.add({ name: '玩家', joker: 'lulu' })
    const bot1 = t.add({ name: '大橘', joker: 'honey' }, true)
    const bot2 = t.add({ name: '黑桃七', joker: 'spade' }, true)

    // In Super Mode, the human starts unassigned for draft while bots retain their SkillJokers.
    expect(hero.joker).toBe(DEFAULT_JOKER)
    expect(bot1.joker).toBe('honey')
    expect(bot2.joker).toBe('spade')

    t.start(deck)
    expect(t.phase).toBe('draft')
    const draftView = t.view(hero.seat).draft!
    expect(draftView.options).toHaveLength(3)
    expect(new Set(draftView.options).size).toBe(3)
    expect(draftView.remaining).toBe(1)

    // Expiring draft auto-selects option 0 and immediately deals hand 1.
    const expectedPick = draftView.options[0]
    t.expireDraft()
    expect(t.phase).toBe('preflop')
    expect(t.hand).toBe(1)
    expect(hero.joker).toBe(expectedPick)

    // Verify wildEvents: false suppresses hand 3 automatic table events.
    t.move(t.actor, { type: 'fold' })
    t.move(t.actor, { type: 'fold' })
    expect(t.phase).toBe('result')

    // Bot1 uses Honey stash, then gets busted -> eliminated bot is removed from the table on Hand 2 and clears stashedCard.
    bot1.stashedCard = 'Ah'
    bot1.chips = 0
    t.start(deck)
    expect(t.hand).toBe(2)
    expect(bot1.chips).toBe(0)
    expect(bot1.cards).toEqual([])
    expect(bot1.stashedCard).toBeUndefined()
    const hand2View = t.view(hero.seat)
    expect(hand2View.players.some((p) => p.id === bot1.id)).toBe(false)
    expect(hand2View.players).toHaveLength(2)
    expect(hand2View.eliminatedPlayers?.some((p) => p.id === bot1.id)).toBe(true)

    // Finish hand 2, deal hand 3 -> wildEvents is false so no automatic Super Table Event fires.
    t.move(t.actor, { type: 'fold' })
    t.start(deck)
    expect(t.hand).toBe(3)
    expect(t.activeSuperEvent).toBeUndefined()

    // Busting all bots stops next-hand scheduling cleanly.
    t.move(t.actor, { type: 'fold' })
    bot2.chips = 0
    expect(t.nextHandDelay()).toBe(0)
    expect(() => t.rebuy(hero)).toThrow('不可补充筹码')
  })
})
