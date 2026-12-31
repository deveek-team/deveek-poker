import { DEFAULT_RULES, RANKS, SUITS, type Choices, type Move } from '@deveek/protocol'
import { describe, expect, it } from 'vitest'
import { solveStrategy } from './bot-strategy'
import { Table } from './index'

function start(size: number, prefix: string[] = []) {
  const table = new Table(DEFAULT_RULES)
  for (let seat = 0; seat < size; seat++) table.add({ name: `玩家${seat}`, joker: 'classic' }, true)
  const deck = [...SUITS].flatMap((suit) => [...RANKS].map((rank) => rank + suit))
  table.start([...prefix, ...deck.filter((card) => !prefix.includes(card))])
  return table
}

function passive(table: Table) {
  table.move(table.actor, { type: table.choices().call ? 'call' : 'check' })
}

function legal(move: Move, choices: Choices) {
  if (move.type === 'raise') return choices.canRaise && move.to >= choices.minTo && move.to <= choices.maxTo
  if (move.type === 'check') return choices.call === 0
  return choices.call > 0
}

describe('bot betting solver', () => {
  it('keeps the required call when a hook prevents folding a weak hand to a shove', () => {
    const table = start(2)
    table.move(table.actor, { type: 'raise', to: table.choices().maxTo })
    const position = { ...table.botPosition(), cards: ['7c', '2h'] }
    expect(solveStrategy({ ...position, hooked: true }, 4302)).toEqual([{ move: { type: 'call' }, probability: 1 }])
  })

  it('opens premium hands with normal sizing instead of deep first-action shoves', () => {
    const table = start(4)
    const position = table.botPosition()
    function pushRate(cards: string[]) {
      const strategy = solveStrategy({ ...position, cards }, 4302)
      return (
        strategy.find(({ move }) => move.type === 'raise' && move.to === table.choices().maxTo)
          ?.probability ?? 0
      )
    }
    const premium = solveStrategy({ ...position, cards: ['As', 'Ad'] }, 4302)
    expect(pushRate(['As', 'Ad'])).toBe(0)
    expect(premium.some(({ move, probability }) => move.type === 'raise' && probability > 0)).toBe(true)
    expect(pushRate(['7s', '2h'])).toBe(0)
  })

  it('defends against repeated deep shoves while still folding weak hands', () => {
    const table = start(2)
    const shover = table.actor
    for (let i = 0; i < 10; i++) {
      if (table.actor !== shover) passive(table)
      table.move(shover, { type: 'raise', to: table.choices().maxTo })
      const position = table.botPosition()
      const calls = (cards: string[]) =>
        solveStrategy({ ...position, cards }, 4302).find(({ move }) => move.type === 'call')?.probability ?? 0
      if (i === 0) {
        expect(calls(['As', 'Ac'])).toBe(1)
        expect(calls(['8c', '8h'])).toBe(0)
      }
      if (i === 9) {
        expect(calls(['8c', '8h'])).toBe(1)
        expect(calls(['7c', '2h'])).toBe(0)
      }
      table.move(table.actor, { type: 'fold' })
      if (i < 9) table.start()
    }
  })

  it('folds a marginal hand to a deep shove but calls when already committed', () => {
    const table = start(4)
    table.move(table.actor, { type: 'raise', to: 900 })
    table.move(table.actor, { type: 'raise', to: 1000 })
    const cards = ['Ac', '8h']
    const strategy = () => solveStrategy({ ...table.botPosition(), cards }, 4302)
    expect(strategy()).toEqual([{ move: { type: 'fold' }, probability: 1 }])
    table.move(table.actor, { type: 'fold' })
    table.move(table.actor, { type: 'fold' })
    expect(strategy()).toContainEqual({ move: { type: 'call' }, probability: 1 })
  })

  it('widens the calling range after observing repeated large opens', () => {
    const table = start(2)
    for (let i = 0; i < 9; i++) {
      table.move(table.actor, { type: 'raise', to: 260 })
      const position = table.botPosition()
      position.cards = ['Kc', 'Qs']
      const lines = solveStrategy(position, 4302).map(({ move }) => move.type)
      if (i === 0) expect(lines).toEqual(['fold'])
      if (i === 8) expect(lines).toEqual(['fold', 'call'])
      table.move(table.actor, { type: 'fold' })
      if (i < 8) table.start()
    }
  })

  it('offers smaller bets on a dry flop and avoids a third raise on the flop', () => {
    const table = start(2, ['Ah', '7s', 'Ac', '2h', '3s', 'Kd', '8c', '4s'])
    passive(table)
    passive(table)
    const position = table.botPosition()
    const sizes = () =>
      solveStrategy(position, 4302).flatMap(({ move }) => (move.type === 'raise' ? [move.to] : []))
    expect(sizes()).toEqual([table.rules.big, 22])
    position.board = ['9d', '8d', '7c']
    expect(sizes()).toEqual([20, 30])
    table.move(table.actor, { type: 'raise', to: 20 })
    table.move(table.actor, { type: 'raise', to: 60 })
    expect(table.choices().canRaise).toBe(true)
    expect(solveStrategy(table.botPosition(), 4302).map(({ move }) => move.type)).toEqual(['fold', 'call'])
  })

  it('can call but avoids a large preflop reraise with suited connectors', () => {
    const table = start(2, ['8s', 'Ac', '7s', 'Kh'])
    table.move(table.actor, { type: 'raise', to: 220 })
    const strategy = solveStrategy(table.botPosition(), 4302)
    expect(strategy.map(({ move }) => move.type)).toEqual(['fold', 'call'])
  })

  it('keeps a premium preflop shove and folds a weak hand facing it', () => {
    const table = start(2, ['As', '8s', 'Ah', '7s'])
    table.move(table.actor, { type: 'raise', to: 220 })
    const shove = { type: 'raise', to: table.choices().maxTo } as const
    const strategy = solveStrategy(table.botPosition(), 4302)
    expect(strategy.map(({ move }) => move)).toContainEqual(shove)
    table.move(table.actor, shove)
    expect(solveStrategy(table.botPosition(), 4302)).toContainEqual({
      move: { type: 'fold' },
      probability: 1,
    })
  })

  it('allows a short stack to push a small pair preflop', () => {
    const table = start(2, ['4h', '6s', '4s', '7s'])
    table.move(table.actor, { type: 'raise', to: 60 })
    table.current!.chips = 150 - table.current!.bet
    const strategy = solveStrategy(table.botPosition(), 4302)
    expect(strategy.map(({ move }) => move)).toContainEqual({ type: 'raise', to: 150 })
  })

  it('remembers public responses across hands without counting a blind call', () => {
    const table = start(2)
    const caller = table.actor
    passive(table)
    passive(table)
    table.move(table.actor, { type: 'raise', to: 20 })
    table.move(table.actor, { type: 'fold' })
    table.start()
    const position = table.botPosition()
    const opponent = position.players.find((p) => p.seat === caller)!
    expect(opponent.responses).toEqual({ fold: 1, call: 0, raise: 0 })
    expect(position.actions).toEqual([])
    expect(table.view(table.actor).players.some((p) => 'responses' in p)).toBe(false)
  })

  it('bluffs a frequent folder more often but value bets quads against a caller', () => {
    const table = start(2, ['Ah', '7s', 'Ac', '2h', '3s', 'Kd', 'Tc', '4c', 'Qd', '9h', 'Kh', '5d'])
    while (table.phase !== 'river') passive(table)
    passive(table)
    const position = table.botPosition()
    function betRate(fold: number, call: number) {
      position.players[0].responses = { fold, call, raise: 0 }
      return solveStrategy(position, 4302)
        .filter(({ move }) => move.type === 'raise')
        .reduce((sum, action) => sum + action.probability, 0)
    }
    expect(betRate(40, 0)).toBeGreaterThan(betRate(0, 40))
    position.cards = ['Kc', 'Ks']
    expect(betRate(0, 40)).toBeGreaterThan(0.9)
  })

  it('builds legal mixed strategies on every street for two through eight players', () => {
    for (const size of [2, 3, 4, 5, 6, 7, 8]) {
      const table = start(size)
      for (const phase of ['preflop', 'flop', 'turn', 'river']) {
        expect(table.phase).toBe(phase)
        const strategy = solveStrategy(table.botPosition(), 4302)
        expect(strategy.reduce((sum, action) => sum + action.probability, 0)).toBeCloseTo(1)
        for (const { move, probability } of strategy) {
          expect(legal(move, table.choices())).toBe(true)
          expect(probability).toBeGreaterThanOrEqual(0)
        }
        while (table.phase === phase) passive(table)
      }
    }
  })

  it('keeps the four-player origin and dead money as a hand folds down to heads-up', () => {
    const table = start(4)
    table.move(table.actor, { type: 'raise', to: 50 })
    table.move(table.actor, { type: 'fold' })
    table.move(table.actor, { type: 'fold' })
    table.move(table.actor, { type: 'call' })
    const position = table.botPosition()
    expect(table.phase).toBe('flop')
    expect(position.players).toHaveLength(4)
    expect(position.players.filter((p) => p.folded)).toHaveLength(2)
    expect(position.actions).toHaveLength(2)
    expect(position.players.filter((p) => p.folded).reduce((sum, p) => sum + p.invested, 0)).toBe(10)

    while (table.current) passive(table)
    table.lobby()
    table.leave(table.players[1])
    table.leave(table.players[1])
    table.start()
    expect(table.botPosition().players).toHaveLength(2)
    expect(table.botPosition().actions).toEqual([])
  })

  it('only exposes visible cards plus the acting seat’s holding', () => {
    const table = start(3)
    const other = table.players.find((p) => p !== table.current)!
    other.shown = [other.cards[0]]
    const position = table.botPosition()
    other.cards[1] = 'Ac'
    expect(table.botPosition()).toEqual(position)
    expect(position.players.find((p) => p.seat === other.seat)?.shown).toEqual([other.cards[0]])
    expect(position.cards).toEqual(table.current?.cards)
  })

  it('learns to call a profitable all-in when the river board guarantees a split', () => {
    const table = start(2, ['2h', '3h', '4d', '5d', '6d', 'Ts', 'Js', 'Qs', '7d', 'Ks', '8d', 'As'])
    while (table.phase !== 'river') passive(table)
    table.move(table.actor, { type: 'raise', to: table.choices().maxTo })
    const strategy = solveStrategy(table.botPosition(), 123)
    expect(strategy).toEqual([
      { move: { type: 'fold' }, probability: 0 },
      { move: { type: 'call' }, probability: 1 },
    ])
  })
})
