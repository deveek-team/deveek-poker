import { DEFAULT_JOKER, DEFAULT_RULES, ProfileSchema, SKILL_JOKERS, type Move } from '@deveek/protocol'
import { describe, expect, it, vi } from 'vitest'
import {
  BOT_PROFILES,
  BOT_STYLES,
  botProfileByJoker,
  botProfileByName,
  styleStrategy,
  type BotStyle,
} from './bot-styles'
import { execute } from './command'
import { solveBotPreflopGto } from './gto-preflop'
import { Table } from './index'

function frequencies(passive: 'check' | 'call', probabilities: number[]) {
  const moves: Move[] = [{ type: passive }, { type: 'raise', to: 40 }, { type: 'raise', to: 80 }]
  if (passive === 'call') moves.unshift({ type: 'fold' })
  return moves.map((move, index) => ({ move, probability: probabilities[index] }))
}

const profileOf = (style: BotStyle) => BOT_PROFILES.find((p) => p.style === style)!

describe('bot play styles and unified Joker profiles', () => {
  const lag = profileOf('lag')
  const nit = profileOf('nit')
  const creative = profileOf('creative')
  const trapper = profileOf('trapper')
  const overbettor = profileOf('overbettor')
  const callingStation = profileOf('callingStation')
  const smallBall = profileOf('smallBall')
  const threeBetManiac = profileOf('threeBetManiac')
  const checkRaiser = profileOf('checkRaiser')
  const gtoBalanced = profileOf('gtoBalanced')

  it('binds every non-classic Joker 1-to-1 to a unique valid name and GTO personality', () => {
    expect(BOT_PROFILES).toHaveLength(SKILL_JOKERS.length)
    expect(new Set(BOT_PROFILES.map((p) => p.joker))).toEqual(new Set(SKILL_JOKERS))
    expect(new Set(BOT_PROFILES.map((p) => p.name)).size).toBe(SKILL_JOKERS.length)
    expect(new Set(BOT_PROFILES.map((p) => p.style))).toEqual(new Set(Object.keys(BOT_STYLES)))

    for (const profile of BOT_PROFILES) {
      expect(profile.joker).not.toBe(DEFAULT_JOKER)
      expect(ProfileSchema.safeParse({ name: profile.name, joker: profile.joker }).success).toBe(true)
      expect(botProfileByName(profile.name)).toEqual(profile)
      expect(botProfileByJoker(profile.joker)).toEqual(profile)
    }
  })

  it('draws a random non-classic Joker bot on each addition and skips seated names and Jokers', () => {
    const table = new Table(DEFAULT_RULES)
    const host = table.add({ name: BOT_PROFILES[0].name, joker: BOT_PROFILES[1].joker })
    const add = () => execute(table, host, host.seat, 0, { op: 'addBot' })
    const random = vi.spyOn(Math, 'random')
    try {
      random.mockReturnValue(0.999)
      add()
      add()
      add()
    } finally {
      random.mockRestore()
    }
    const bots = table.players.filter((p) => p.bot)
    expect(bots).toHaveLength(3)
    expect(new Set(bots.map((p) => p.name)).size).toBe(3)
    expect(new Set(bots.map((p) => p.joker)).size).toBe(3)
    for (const bot of bots) {
      expect(bot.joker).not.toBe(DEFAULT_JOKER)
      expect(bot.name).not.toBe(host.name)
      expect(bot.joker).not.toBe(host.joker)
      expect(botProfileByName(bot.name)?.joker).toBe(bot.joker)
    }
  })

  it('makes lag raise more, nit fold more, creative favor checks/small bets, and checkRaiser attack bets', () => {
    const base = frequencies('call', [0.35, 0.4, 0.15, 0.1])
    const bold = styleStrategy(base, lag)
    const cautious = styleStrategy(base, nit)
    expect(bold[2].probability).toBeGreaterThan(base[2].probability)
    expect(bold[3].probability).toBeGreaterThan(base[3].probability)
    expect(cautious[0].probability).toBeGreaterThan(base[0].probability)
    expect(cautious[3].probability).toBeLessThan(base[3].probability)

    const checked = frequencies('check', [0.4, 0.33, 0.27])
    const quirky = styleStrategy(checked, creative)
    expect(quirky[0].probability).toBeGreaterThan(checked[0].probability)
    expect(quirky[1].probability).toBeGreaterThan(checked[1].probability)
    expect(quirky[2].probability).toBeLessThan(checked[2].probability)

    const facing = styleStrategy(base, checkRaiser, { facingBet: true })
    const unboosted = styleStrategy(base, checkRaiser, { facingBet: false })
    expect(facing[2].probability + facing[3].probability).toBeGreaterThan(
      unboosted[2].probability + unboosted[3].probability,
    )
  })

  it('expresses distinct preflop GTO personalities for opening width, sizing, 3-betting, and flatting', () => {
    // 6-max CO facing unopened pot with marginal hand (K6s) -> lag opens wider than nit.
    const basePlayers = Array.from({ length: 6 }, (_, i) => ({
      seat: i,
      chips: i === 0 ? 1990 : i === 1 ? 1980 : 2000,
      bet: i === 0 ? 10 : i === 1 ? 20 : 0,
      invested: i === 0 ? 10 : i === 1 ? 20 : 0,
      folded: i === 2 || i === 3,
      actedAt: -1,
      shown: [],
      left: false,
    }))
    const openInput = {
      players: basePlayers,
      actor: 4, // CO
      cards: ['Ks', '6s'],
      big: 20,
      bet: 20,
      lastRaise: 20,
      actions: [],
    }
    const probOf = (list: readonly { move: Move; probability: number }[], type: Move['type']) =>
      list.filter((a) => a.move.type === type).reduce((sum, a) => sum + a.probability, 0)
    const raiseSizeOf = (list: readonly { move: Move; probability: number }[]) =>
      list.find((a) => a.move.type === 'raise')?.move

    const lagOpen = solveBotPreflopGto(openInput, lag)!
    const nitOpen = solveBotPreflopGto(openInput, nit)!
    expect(probOf(lagOpen, 'raise')).toBeGreaterThan(probOf(nitOpen, 'raise'))

    // Premium open sizing: overbettor opens bigger than gtoBalanced, smallBall opens smaller.
    const premiumOpen = { ...openInput, cards: ['As', 'Ks'] }
    const bigOpen = raiseSizeOf(solveBotPreflopGto(premiumOpen, overbettor)!)
    const stdOpen = raiseSizeOf(solveBotPreflopGto(premiumOpen, gtoBalanced)!)
    const smlOpen = raiseSizeOf(solveBotPreflopGto(premiumOpen, smallBall)!)
    expect(bigOpen?.type === 'raise' && stdOpen?.type === 'raise' && smlOpen?.type === 'raise').toBe(true)
    if (bigOpen?.type === 'raise' && stdOpen?.type === 'raise' && smlOpen?.type === 'raise') {
      expect(bigOpen.to).toBeGreaterThan(stdOpen.to)
      expect(smlOpen.to).toBeLessThan(stdOpen.to)
    }

    // BTN facing CO 2.5 BB open with AJo: threeBetManiac 3-bets more than trapper; callingStation calls more than nit.
    const facingOpenPlayers = basePlayers.map((p, i) =>
      i === 4 ? { ...p, chips: 1950, bet: 50, invested: 50, actedAt: 50 } : p,
    )
    const facingInput = {
      players: facingOpenPlayers,
      actor: 5, // BTN
      cards: ['As', 'Jd'],
      big: 20,
      bet: 50,
      lastRaise: 30,
      actions: [{ seat: 4, street: 0, weight: 0.7, raise: true }],
    }
    const maniacResp = solveBotPreflopGto(facingInput, threeBetManiac)!
    const trapperResp = solveBotPreflopGto(facingInput, trapper)!
    const stationResp = solveBotPreflopGto(facingInput, callingStation)!
    const nitResp = solveBotPreflopGto(facingInput, nit)!
    expect(probOf(maniacResp, 'raise')).toBeGreaterThan(probOf(trapperResp, 'raise'))
    expect(probOf(stationResp, 'call')).toBeGreaterThan(probOf(nitResp, 'call'))
  })

  it('preserves decisive strategies and keeps the same legal support in mixed spots', () => {
    const decisive = frequencies('check', [0.92, 0.08, 0])
    const mixed = frequencies('call', [0.4, 0.35, 0.25, 0])
    for (const profile of BOT_PROFILES) {
      expect(styleStrategy(decisive, profile)).toEqual(decisive)
      const styled = styleStrategy(mixed, profile)
      expect(styled.map((action) => action.move)).toEqual(mixed.map((action) => action.move))
      expect(styled.reduce((sum, action) => sum + action.probability, 0)).toBeCloseTo(1)
      expect(styled[3].probability).toBe(0)
      styled.forEach((action, i) => {
        expect(action.probability).toBeGreaterThanOrEqual(mixed[i].probability * 0.55)
      })
    }
  })

  it('caps preflop all-in amplification without squashing normal raise sizing', () => {
    const base = [
      { move: { type: 'call' } as Move, probability: 0.3 },
      { move: { type: 'raise', to: 60 } as Move, probability: 0.3 },
      { move: { type: 'raise', to: 120 } as Move, probability: 0.3 },
      { move: { type: 'raise', to: 1000 } as Move, probability: 0.1 },
    ]
    const styled = styleStrategy(base, overbettor, { allInTo: 1000, preflop: true })
    // Normal large raise (120) still gets the overbettor boost over small raise (60).
    expect(styled[2].probability).toBeGreaterThan(styled[1].probability)
    // Preflop all-in does not absorb the 4.4x largeRaise multiplier.
    expect(styled[3].probability).toBeLessThan(0.11)
  })
})
