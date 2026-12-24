import { DEFAULT_RULES, RANKS, SUITS, type Choices, type Move } from '@deveek/protocol'
import { describe, expect, it } from 'vitest'
import { analyzeGto } from './gto'
import { canonicalHandCode, seatPositionName } from './gto-preflop'
import { Table } from './index'

function makeTable(size: number, prefix: string[] = [], stack: 1000 | 2000 = 2000) {
  const table = new Table({ ...DEFAULT_RULES, limit: size, stack })
  for (let seat = 0; seat < size; seat++) table.add({ name: `玩家${seat}`, joker: 'classic' }, seat > 0)
  const deck = [...SUITS].flatMap((suit) => [...RANKS].map((rank) => rank + suit))
  table.start([...prefix, ...deck.filter((card) => !prefix.includes(card))])
  return table
}

function passive(table: Table) {
  table.move(table.actor, { type: table.choices().call ? 'call' : 'check' })
}

function isLegal(move: Move, choices: Choices) {
  if (move.type === 'raise') return choices.canRaise && move.to >= choices.minTo && move.to <= choices.maxTo
  if (move.type === 'check') return choices.call === 0
  return choices.call > 0
}

describe('GTO advisor engine', () => {
  it('maps canonical hand codes and table positions accurately for 2 to 8 seats', () => {
    expect(canonicalHandCode(['As', 'Ks'])).toBe('AKs')
    expect(canonicalHandCode(['Kh', 'Ad'])).toBe('AKo')
    expect(canonicalHandCode(['Qc', 'Qd'])).toBe('QQ')
    expect(canonicalHandCode(['2h', '7d'])).toBe('72o')

    expect(seatPositionName(2, 0)).toBe('BB')
    expect(seatPositionName(2, 1)).toBe('BTN/SB')
    expect(seatPositionName(4, 2)).toBe('CO')
    expect(seatPositionName(4, 3)).toBe('BTN')
    expect(seatPositionName(6, 2)).toBe('UTG')
    expect(seatPositionName(8, 2)).toBe('UTG')
    expect(seatPositionName(8, 3)).toBe('UTG+1')
    expect(seatPositionName(8, 7)).toBe('BTN')
  })

  it('gives standard 100 BB preflop GTO opens instead of deep value shoves', () => {
    const table = makeTable(6)
    const pos = table.gtoPosition()
    expect(seatPositionName(pos.players.length, pos.actor)).toBe('UTG')

    const aa = analyzeGto({ ...pos, cards: ['As', 'Ad'] })
    expect(aa.mode).toBe('preflop-gto')
    expect(aa.best.move).toEqual({ type: 'raise', to: 50 }) // 2.5 BB at 10/20
    expect(aa.best.frequency).toBe(1)

    const trash = analyzeGto({ ...pos, cards: ['7s', '2h'] })
    expect(trash.best.move).toEqual({ type: 'fold' })
    expect(trash.best.frequency).toBe(1)

    // K9o is too loose for UTG open, yet standard open from BTN.
    const k9oUtg = analyzeGto({ ...pos, cards: ['Kh', '9c'] })
    expect(k9oUtg.best.move).toEqual({ type: 'fold' })

    // Fold to BTN in 6-max (UTG, HJ, CO fold).
    table.move(table.actor, { type: 'fold' })
    table.move(table.actor, { type: 'fold' })
    table.move(table.actor, { type: 'fold' })
    const btnPos = table.gtoPosition()
    expect(seatPositionName(btnPos.players.length, btnPos.actor)).toBe('BTN')
    const k9oBtn = analyzeGto({ ...btnPos, cards: ['Kh', '9c'] })
    expect(k9oBtn.best.move).toEqual({ type: 'raise', to: 50 })
    expect(k9oBtn.best.frequency).toBe(1)
  })

  it('defends BB appropriately vs BTN 2.5 BB open and 4-bets premiums vs 3-bet', () => {
    const table = makeTable(4)
    // CO folds, BTN opens 2.5 BB (50), SB folds -> BB to act.
    table.move(table.actor, { type: 'fold' })
    table.move(table.actor, { type: 'raise', to: 50 })
    table.move(table.actor, { type: 'fold' })
    const bbPos = table.gtoPosition()
    expect(seatPositionName(bbPos.players.length, bbPos.actor)).toBe('BB')

    // Suited connector 76s defends in BB vs BTN open (call or mixed 3-bet), never pure fold.
    const suitedConn = analyzeGto({ ...bbPos, cards: ['7s', '6s'] })
    const foldFreq = suitedConn.actions.find((a) => a.move.type === 'fold')?.frequency ?? 0
    expect(foldFreq).toBeLessThan(0.1)

    // BB 3-bets to 200 -> back to BTN facing 3-bet.
    table.move(table.actor, { type: 'raise', to: 200 })
    const facing3b = table.gtoPosition()
    const kk = analyzeGto({ ...facing3b, cards: ['Ks', 'Kd'] })
    expect(kk.best.move.type).toBe('raise')
    expect(kk.best.frequency).toBe(1)

    const weak = analyzeGto({ ...facing3b, cards: ['9c', '4d'] })
    expect(weak.best.move).toEqual({ type: 'fold' })
    expect(weak.best.frequency).toBe(1)
  })

  it('never recommends folding when checking is free in BB', () => {
    const table = makeTable(2)
    // HU BTN/SB limps -> BB has free check.
    table.move(table.actor, { type: 'call' })
    const bbPos = table.gtoPosition()
    const trash = analyzeGto({ ...bbPos, cards: ['7c', '2d'] })
    expect(trash.actions.some((a) => a.move.type === 'fold')).toBe(false)
    expect(trash.best.move).toEqual({ type: 'check' })

    const aces = analyzeGto({ ...bbPos, cards: ['As', 'Ah'] })
    expect(aces.best.move.type).toBe('raise')
  })

  it('switches to Nash push/fold when short-stacked (<= 15 BB)', () => {
    const table = makeTable(4)
    for (const p of table.players) p.chips = 180 - p.bet // 9 BB effective stacks
    // Fold CO to BTN
    table.move(table.actor, { type: 'fold' })
    const pos = table.gtoPosition()
    const push = analyzeGto({ ...pos, cards: ['As', '7d'] })
    expect(push.best.move).toEqual({ type: 'raise', to: 180 })
    expect(push.best.sizeTag).toBe('全下')

    const fold = analyzeGto({ ...pos, cards: ['7c', '2d'] })
    expect(fold.best.move).toEqual({ type: 'fold' })
  })

  it('produces deterministic, legal advice and never leaks hidden opponent cards', () => {
    const table = makeTable(4)
    const other = table.players.find((p) => p !== table.current)!
    const first = analyzeGto(table.gtoPosition())
    const second = analyzeGto(table.gtoPosition())
    expect(first).toEqual(second)

    // Mutate opponent hidden cards; gtoPosition and advice must stay identical.
    other.cards = ['As', 'Ah']
    const afterMutation = analyzeGto(table.gtoPosition())
    expect(afterMutation).toEqual(first)
  })

  it('solves postflop spots cleanly with value bets, folds, split calls and multiway tags', () => {
    // 1. Heads-up river guaranteed split facing all-in -> call 100%.
    const splitTable = makeTable(2, ['2h', '3h', '4d', '5d', '6d', 'Ts', 'Js', 'Qs', '7d', 'Ks', '8d', 'As'])
    while (splitTable.phase !== 'river') passive(splitTable)
    splitTable.move(splitTable.actor, { type: 'raise', to: splitTable.choices().maxTo })
    const splitAdvice = analyzeGto(splitTable.gtoPosition())
    expect(splitAdvice.mode).toBe('postflop-approx')
    expect(splitAdvice.best.move).toEqual({ type: 'call' })
    expect(splitAdvice.best.frequency).toBe(1)

    // 2. Heads-up river quads when checked to -> high-frequency bet & positive EV.
    const nutsTable = makeTable(2, ['Ah', '7s', 'Ac', '2h', '3s', 'Kd', 'Tc', '4c', 'Qd', '9h', 'Kh', '5d'])
    while (nutsTable.phase !== 'river') passive(nutsTable)
    passive(nutsTable)
    const nutsPos = nutsTable.gtoPosition()
    const quads = analyzeGto({ ...nutsPos, cards: ['Kc', 'Ks'] })
    const betFreq = quads.actions
      .filter((a) => a.move.type === 'raise')
      .reduce((s, a) => s + a.frequency, 0)
    expect(betFreq).toBeGreaterThan(0.7)
    expect(quads.equity).toBeGreaterThan(0.95)
    expect(quads.best.evBB).toBeGreaterThan(0)

    // 3. Heads-up river total air facing large all-in -> fold with negative call EV.
    const airTable = makeTable(2, ['Ah', '3h', 'Ac', '2s', '3s', 'Kd', 'Tc', '4c', 'Qd', '9h', 'Kh', '5d'])
    while (airTable.phase !== 'river') passive(airTable)
    airTable.move(airTable.actor, { type: 'raise', to: airTable.choices().maxTo })
    const airAdvice = analyzeGto({ ...airTable.gtoPosition(), cards: ['7c', '2d'] })
    expect(airAdvice.best.move).toEqual({ type: 'fold' })
    expect(airAdvice.best.frequency).toBe(1)
    expect(airAdvice.actions.find((a) => a.move.type === 'call')?.evBB).toBeLessThan(0)

    // 4. Multiway flop (4 players see flop) -> tagged multiway-approx, all moves legal.
    const multiTable = makeTable(4)
    while (multiTable.phase === 'preflop') passive(multiTable)
    const multiAdvice = analyzeGto(multiTable.gtoPosition())
    expect(multiAdvice.mode).toBe('multiway-approx')
    expect(multiAdvice.modeLabel).toBe('多人近似 GTO')
    const sum = multiAdvice.actions.reduce((s, a) => s + a.frequency, 0)
    expect(sum).toBeCloseTo(1, 5)
    for (const a of multiAdvice.actions) expect(isLegal(a.move, multiTable.choices())).toBe(true)
  })

  it('produces valid legal strategies across all streets for 2 to 8 players within fast latency', () => {
    const started = performance.now()
    for (const size of [2, 4, 6, 8]) {
      const table = makeTable(size)
      for (const phase of ['preflop', 'flop', 'turn', 'river'] as const) {
        expect(table.phase).toBe(phase)
        const advice = analyzeGto(table.gtoPosition())
        expect(advice.actions.length).toBeGreaterThan(0)
        expect(advice.actions.reduce((s, a) => s + a.frequency, 0)).toBeCloseTo(1, 5)
        for (const action of advice.actions) {
          expect(isLegal(action.move, table.choices())).toBe(true)
        }
        while (table.phase === phase) passive(table)
      }
    }
    const elapsed = performance.now() - started
    // 16 full spots across 2..8 players should complete well under 4 seconds total.
    expect(elapsed).toBeLessThan(4000)
  })
})
