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
