import { describe, expect, it } from 'vitest'
import { DEFAULT_RULES, HISTORY_LIMIT, RANKS, SUITS } from '@deveek/protocol'
import { Table } from './index'

const prefix = ['7s', 'Ah', '2h', 'Kd']
const deck = [
  ...prefix,
  ...[...SUITS].flatMap((s) => [...RANKS].map((r) => r + s)).filter((c) => !prefix.includes(c)),
]

function table(mode: 'classic' | 'skills' = 'classic') {
  const t = new Table({ ...DEFAULT_RULES, mode })
  t.add({ name: '甲', joker: 'gold' })
  t.add({ name: '乙', joker: 'honey' })
  return t
}

function reload(t: Table) {
  return Table.fromCheckpoint(JSON.parse(JSON.stringify(t.checkpoint())))
}

describe('between-hand checkpoints', () => {
  it('keeps the board peek setting and defaults old rooms to off', () => {
    const t = table('skills')
    t.rules = { ...t.rules, allowBoardPeek: true }
    expect(reload(t).rules.allowBoardPeek).toBe(true)
    const legacy = JSON.parse(JSON.stringify(t.checkpoint()))
    delete legacy.rules.allowBoardPeek
    expect(Table.fromCheckpoint(legacy).rules.allowBoardPeek).toBe(false)
  })

  it('keeps only settled state, including subsequent bounty, rebuy and gift changes', () => {
    const t = table()
    const [a, b] = t.players
    t.start(deck)
    expect(() => t.checkpoint()).toThrow()
    t.move(t.actor, { type: 'fold' })
    t.sendChat(a, '桌上聊天')
    const first = t.checkpoint()
    expect(JSON.stringify(first)).not.toMatch(/"deck"|"cards"|桌上聊天|Ah|Kd/)
    expect(t.showHand(b)).toBe(true)
    t.rebuy(a)
    t.giftChips(a, b.id, 100)
    expect(first.history[0].bounty).toBeUndefined()
    expect(first.players[0].chips).toBe(990)
    const r = reload(t)
    expect(r.phase).toBe('waiting')
    expect(r.nextHandDelayMs).toBe(0)
    expect(r.history).toEqual(t.history)
    expect(r.players.map((p) => p.chips)).toEqual(t.players.map((p) => p.chips))
    expect(r.players.every((p) => !p.online && !p.cards.length && !p.invested)).toBe(true)
    expect(() => r.start(deck)).toThrow()
    for (const p of r.players) p.online = true
    r.start(deck)
    expect(r.hand).toBe(2)
    expect(r.history).toHaveLength(1)
  })

  it('preserves blind rotation, creditor IDs, bots and gaps left by departing players', () => {
    const t = table()
    const bot = t.add({ name: '黑桃七', joker: 'spade' }, true)
    t.start(deck)
    t.move(t.actor, { type: 'fold' })
    t.move(t.actor, { type: 'fold' })
    const [a, b] = t.players
    expect(t.big).toBe(bot.seat)
    t.leave(a)
    b.squidDebts.set(bot.id, 30)
    b.squidDebts.set(a.id, 10)
    b.online = false
    const r = reload(t)
    const [human, opponent] = r.players
    expect(r.players.map((p) => [p.seat, p.online])).toEqual([
      [1, false],
      [2, true],
    ])
    expect(human.squidDebts).toEqual(new Map([[bot.id, 30]]))
    expect(opponent.squids).toBe(bot.squids)
    const before = opponent.chips
    r.rebuy(human)
    expect(opponent.chips).toBe(before + 30)
    human.online = true
    r.start(deck)
    expect(r.dealer).toBe(bot.seat)
    expect(r.big).toBe(human.seat)
    expect(r.add({ name: '丁', joker: 'lulu' })).toMatchObject({ id: 3, seat: 0 })
  })

  it('retains skill cooldowns and a private stashed card without revealing it to other seats', () => {
    const t = table('skills')
    t.start(deck)
    expect(t.phase).toBe('draft')
    expect(() => t.checkpoint()).toThrow()
    t.expireDraft()
    const [button, big] = t.players
    big.joker = 'honey'
    t.move(button.seat, { type: 'call' })
    t.move(big.seat, { type: 'check' })
    t.activateSkill(big, '0')
    t.move(big.seat, { type: 'fold' })
    const r = reload(t)
    expect(r.view(1).superState?.stashedCard).toBe('7s')
    expect(r.view(0).superState?.stashedCard).toBeUndefined()
    expect(r.players[1]).toMatchObject({ joker: 'honey', jokerWait: 2 })
    for (const p of r.players) p.online = true
    r.start(deck)
    expect(r.phase).toBe('preflop')
    expect(r.players[1].cards).toContain('7s')
    expect(r.players[1].jokerWait).toBe(1)
    expect(r.view(0).players[1].cards).toEqual([])
  })

  it('bounds history and keeps the last super event across restarts', () => {
    let t = table('skills')
    for (const p of t.players) p.joker = 'spade'
    for (let i = 1; i <= HISTORY_LIMIT + 1; i++) {
      t.start(deck)
      t.move(t.actor, { type: 'fold' })
      const saved = t.checkpoint()
      t = Table.fromCheckpoint(saved)
      expect(t.checkpoint().lastSuperEvent).toBe(saved.lastSuperEvent)
      for (const p of t.players) p.online = true
    }
    expect(t.checkpoint().lastSuperEvent).toBeDefined()
    expect(t.history).toHaveLength(HISTORY_LIMIT)
    expect(t.history.at(-1)?.hand).toBe(2)
  })

  it('rejects inconsistent seats, balances, debts, versions and history', () => {
    const t = table()
    const data = t.checkpoint()
    const [a, b] = data.players
    const stale = { ...b, online: true, cards: ['As'], shown: ['As'], invested: 100, jokerPrivate: 'private' }
    const clean = Table.fromCheckpoint({ ...data, players: [a, stale] })
    expect(clean.players[1]).toMatchObject({
      online: false,
      cards: [],
      shown: [],
      invested: 0,
      jokerPrivate: undefined,
    })
    for (const invalid of [
      { version: 2 },
      { hand: 1 },
      { nextPlayerId: b.id },
      { rules: { ...data.rules, limit: 99 } },
      ...[{ name: a.name }, { seat: a.seat }, { id: a.id }, { chips: -5 }, { squidDebts: [[99, 10]] }].map(
        (patch) => ({ players: [a, { ...b, ...patch }] }),
      ),
    ]) {
      expect(() => Table.fromCheckpoint({ ...data, ...invalid })).toThrow()
    }
    for (const p of [...t.players]) t.leave(p)
    expect(reload(t).players).toHaveLength(0)
  })
})
