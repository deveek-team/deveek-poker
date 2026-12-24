import { DEFAULT_RULES, type Move } from '@deveek/protocol'
import { describe, expect, it, vi } from 'vitest'
import { BOT_PROFILES, styleStrategy } from './bot-styles'
import { execute } from './command'
import { Table } from './index'

function frequencies(passive: 'check' | 'call', probabilities: number[]) {
  const moves: Move[] = [{ type: passive }, { type: 'raise', to: 40 }, { type: 'raise', to: 80 }]
  if (passive === 'call') moves.unshift({ type: 'fold' })
  return moves.map((move, index) => ({ move, probability: probabilities[index] }))
}

describe('bot play styles', () => {
  const [aggressive, conservative, unorthodox] = BOT_PROFILES

  it('draws a random practice opponent on each online addition and skips seated names', () => {
    const table = new Table(DEFAULT_RULES)
    const host = table.add({ name: '房主', joker: 'classic' })
    const add = () => execute(table, host, host.seat, 0, { op: 'addBot' })
    const random = vi.spyOn(Math, 'random')
    try {
      random.mockReturnValue(0)
      add()
      random.mockReturnValue(0.999)
      add()
      add()
    } finally {
      random.mockRestore()
    }
    expect(table.players.filter((p) => p.bot).map((p) => p.name)).toEqual([
      conservative.name,
      aggressive.name,
      unorthodox.name,
    ])
    expect(new Set([aggressive.style, conservative.style, unorthodox.style]).size).toBe(3)
  })

  it('makes the aggressive bot raise more and the conservative bot fold more in the same spot', () => {
    const base = frequencies('call', [0.35, 0.4, 0.15, 0.1])
    const bold = styleStrategy(base, aggressive)
    const cautious = styleStrategy(base, conservative)
    expect(bold[2].probability).toBeGreaterThan(base[2].probability)
    expect(bold[3].probability).toBeGreaterThan(base[3].probability)
    expect(cautious[0].probability).toBeGreaterThan(base[0].probability)
    expect(cautious[3].probability).toBeLessThan(base[3].probability)
  })

  it('makes the unorthodox bot favor small bets and checks over large bets', () => {
    const base = frequencies('check', [0.4, 0.33, 0.27])
    const styled = styleStrategy(base, unorthodox)
    expect(styled[0].probability).toBeGreaterThan(base[0].probability)
    expect(styled[1].probability).toBeGreaterThan(base[1].probability)
    expect(styled[2].probability).toBeLessThan(base[2].probability)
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
    const bigBettor = BOT_PROFILES.find((p) => p.style === 'bigBettor')!
    const base = [
      { move: { type: 'call' } as Move, probability: 0.3 },
      { move: { type: 'raise', to: 60 } as Move, probability: 0.3 },
      { move: { type: 'raise', to: 120 } as Move, probability: 0.3 },
      { move: { type: 'raise', to: 1000 } as Move, probability: 0.1 },
    ]
    const styled = styleStrategy(base, bigBettor, { allInTo: 1000, preflop: true })
    // Normal large raise (120) still gets the bigBettor boost over small raise (60).
    expect(styled[2].probability).toBeGreaterThan(styled[1].probability)
    // Preflop all-in does not absorb the 4.4x largeRaise multiplier.
    expect(styled[3].probability).toBeLessThan(0.11)
  })
})
