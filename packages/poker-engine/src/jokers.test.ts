import { describe, expect, it } from 'vitest'
import { DEFAULT_RULES, SKILL_JOKERS, type SkillJoker } from '@deveek/protocol'
import { Table } from './index'
import { solveStrategy } from './bot-strategy'

const profile = { name: '甲', joker: 'lulu' as const }
// In heads-up the BB is dealt first, followed by the button, in each round.
const deck = ['As', 'Kh', '7h', 'Kd', '9s', 'Qs', '8s', '4d', 'Tc', '2s', '3s', '6h']
function setup() {
  const table = new Table({ ...DEFAULT_RULES, mode: 'skills' })
  const button = table.add({ ...profile, name: '乙' })
  const big = table.add(profile)
  return { table, button, big }
}
function flop(id: SkillJoker, other: SkillJoker = 'mask') {
  const { table, button, big } = setup()
  big.joker = id
  button.joker = other
  table.start(deck)
  table.move(button.seat, { type: 'call' })
  table.move(big.seat, { type: 'check' })
  expect(table.phase).toBe('flop')
  return { table, button, big }
}
function checkRound(table: Table) {
  table.move(table.actor, { type: 'check' })
  table.move(table.actor, { type: 'check' })
}

describe('Joker mode', () => {
  it('offers at least two multiplayer skills at larger tables', () => {
    const { table } = setup()
    table.add({ ...profile, name: '丙' })
    table.start()
    for (const p of table.players) {
      const skills = table.view(p.seat).draft!.options
      expect(
        skills.filter((id) => !['lulu', 'negative', 'duo', 'glacier'].includes(id)).length,
      ).toBeGreaterThanOrEqual(2)
    }
  })

  it('skips folded seats and inspects the bettor even after another player calls', () => {
    const { table, button, big } = setup()
    const third = table.add({ ...profile, name: '丙' })
    const fourth = table.add({ ...profile, name: '丁' })
    button.joker = 'diamond'
    big.joker = 'mask'
    third.joker = 'heart'
    fourth.joker = 'duo'
    table.start(['As', 'Kh', '7d', 'Qh', 'Ac', '4d', '8d', '9s', '5s', '2c', '3h', '6d'])
    table.move(fourth.seat, { type: 'fold' })
    table.move(button.seat, { type: 'call' })
    table.move(big.seat, { type: 'call' })
    table.move(third.seat, { type: 'check' })
    table.move(big.seat, { type: 'raise', to: 40 })
    table.activateSkill(third, 'h')
    expect(table.view(button.seat).jokerNotice).toContain('乙有♥')
    table.move(third.seat, { type: 'call' })
    table.activateSkill(button, 'A')
    expect(table.view(button.seat).jokerNotice).toContain('甲有点数 A')
    expect(
      table
        .botPosition()
        .reads.find((r) => r.target === big.seat)
        ?.matches(['Kh', '4d']),
    ).toBe(false)
  })

  it('keeps a forecast private and clears it on the next deal', () => {
    const { table, big, button } = flop('mint')
    table.activateSkill(big)
    const [hint] = table.botPosition().reads
    expect(hint.matches(['As'])).toBe(true)
    expect(hint.matches(['2h'])).toBe(false)
    table.move(big.seat, { type: 'check' })
    expect(table.botPosition().reads).toEqual([])
    table.move(button.seat, { type: 'fold' })
    table.start(deck)
    expect(table.botPosition().reads).toEqual([])
  })

  it('uses a known river to decide whether to call a turn bet', () => {
    function foldRate(river: string) {
      const { table, big, button } = setup()
      big.joker = 'blaze'
      button.joker = 'mask'
      table.start(['As', 'Kc', 'Js', 'Kd', '3c', 'Qs', 'Ts', '2h', '3d', '7h', '8c', river])
      table.move(button.seat, { type: 'call' })
      table.move(big.seat, { type: 'check' })
      checkRound(table)
      table.move(big.seat, { type: 'check' })
      table.move(button.seat, { type: 'raise', to: 900 })
      table.activateSkill(big)
      const position = table.botPosition()
      position.players[position.actor].shown = ['As']
      position.players.find((p) => p.seat === button.seat)!.shown = ['Kc', 'Kd']
      return solveStrategy(position, 42).find((a) => a.move.type === 'fold')!.probability
    }
    expect(foldRate('Ks')).toBeLessThan(0.1)
    expect(foldRate('4d')).toBeGreaterThan(0.9)
  })

  it('keeps personal portraits without granting skills in a classic room', () => {
    const table = new Table(DEFAULT_RULES)
    table.add(profile)
    table.add({ name: '乙', joker: 'mask' })
    table.start(deck)
    expect(table.phase).toBe('preflop')
    table.move(0, { type: 'call' })
    table.move(1, { type: 'check' })
    for (const seat of [0, 1]) {
      const view = table.view(seat)
      expect(view.players.map((p) => p.joker)).toEqual(['lulu', 'mask'])
      expect(view.players.every((p) => p.jokerWait === undefined)).toBe(true)
      expect(view.skill).toBeUndefined()
    }
    table.move(1, { type: 'check' })
    expect(table.view(0).skill).toBeUndefined()
    expect(() => table.move(0, { type: 'raise', to: 40, show: 0 })).toThrow()
  })

  it('offers three private choices, locks the first-deal seats, and carries picks into later hands', () => {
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
    expect(table.view(big.seat).players.map((p) => p.joker)).toEqual(['classic', 'classic'])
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

  it('resolves Lulu as one legal bet and gives the caller a choice of what to reveal', () => {
    const { table, button, big } = flop('lulu')
    expect(() => table.move(big.seat, { type: 'raise', to: big.chips, show: 0 })).toThrow()
    expect(table.view(button.seat).players[1].cards).toEqual([])
    expect(big.jokerWait).toBe(0)
    table.move(big.seat, { type: 'raise', to: 40, show: 0 })
    expect(table.view(button.seat).players[1].cards).toEqual(['As'])
    expect(table.view(button.seat).players[1].rank).toBeUndefined()
    expect(table.view(button.seat).showOnCall).toBe(true)
    expect(() => table.move(button.seat, { type: 'call' })).toThrow()
    table.move(button.seat, { type: 'call', show: 1 })
    expect(table.phase).toBe('turn')
    expect(table.view(big.seat).players[0].cards).toEqual(['Kd'])
    expect(table.amount).toBe(120)
    expect(big.jokerWait).toBe(4)
  })

  it('lets a raise cancel Lulu’s reveal requirement', () => {
    const { table, button, big } = flop('lulu')
    table.move(big.seat, { type: 'raise', to: 40, show: 0 })
    table.move(button.seat, { type: 'raise', to: 80 })
    expect(table.view(big.seat).showOnCall).toBe(false)
    expect(table.view(big.seat).players[0].cards).toEqual([])
  })

  it('recharges on the fourth subsequent dealt hand', () => {
    const { table, big } = flop('mask')
    table.activateSkill(big, '0')
    table.move(table.actor, { type: 'fold' })
    for (const wait of [3, 2, 1, 0]) {
      table.start(deck)
      expect(table.view(big.seat).players[1].jokerWait).toBe(wait)
      table.move(table.actor, { type: 'fold' })
    }
  })

  it('passes flop initiative once and leaves each player a normal action', () => {
    const { table, button, big } = flop('negative', 'negative')
    const turn = table.turn
    table.activateSkill(big)
    expect(table.turn).toBe(turn + 1)
    expect(table.actor).toBe(button.seat)
    expect(table.view(button.seat).skill).toBeUndefined()
    table.move(button.seat, { type: 'check' })
    expect(table.actor).toBe(big.seat)
    table.move(big.seat, { type: 'check' })
    expect(table.phase).toBe('turn')
    expect(table.actor).toBe(big.seat)
  })

  it('reveals one card each only if the opponent also checks', () => {
    const { table, button, big } = flop('duo')
    table.move(big.seat, { type: 'check', joker: true })
    expect(table.view(button.seat).players[1].cards).toEqual([])
    table.move(button.seat, { type: 'check' })
    expect(big.shown).toHaveLength(1)
    expect(button.shown).toHaveLength(1)
    const second = flop('duo')
    second.table.move(second.big.seat, { type: 'check', joker: true })
    second.table.move(second.button.seat, { type: 'raise', to: 40 })
    expect(second.big.shown).toEqual([])
    expect(second.button.shown).toEqual([])
  })

  it.each([
    ['scarlet', undefined, '同色'],
    ['heart', 'd', '有♦底牌'],
    ['gold', undefined, '转牌点数是 2'],
    ['mask', '0', '底牌的点数 A'],
    ['prism', undefined, '发动者的最高底牌更大'],
    ['spade', undefined, '底牌是一对'],
    ['diamond', 'K', '有点数 K 的底牌'],
    ['lion', undefined, '1 人持有 A'],
    ['pond', '0', '有与 Q 相邻的底牌'],
    ['sundae', undefined, '乙的最小底牌更大'],
    ['mime', undefined, '没有底牌与公共牌同点'],
  ] as const)('publishes only the specified clue for %s', (id, choice, answer) => {
    const { table, button, big } = flop(id)
    if (id === 'prism' || id === 'sundae') checkRound(table)
    if (id === 'spade' || id === 'diamond' || id === 'mime') {
      checkRound(table)
      checkRound(table)
      table.move(big.seat, { type: 'check' })
      table.move(button.seat, { type: 'raise', to: 40 })
    }
    const turn = table.turn
    table.activateSkill(big, choice)
    expect(table.turn).toBe(turn)
    expect(table.view(button.seat).jokerNotice).toContain(answer)
    expect(table.view(big.seat).players[0].cards).toEqual([])
    expect(() => table.activateSkill(big, choice)).toThrow()
  })

  it.each([
    ['mint', '下一张公共牌花色是 ♠', undefined],
    ['moon', '红色', undefined],
    ['clock', '比转牌高', undefined],
    ['orbit', '一红一黑', undefined],
    ['arcade', '猜中！小牌 ♠', 'l'],
    ['arcade', '猜错了，是小牌', 'h'],
    ['honey', '共有 1 张♦底牌', 'd'],
    ['sakura', '不会与公共牌同点', undefined],
  ] as const)('keeps %s private without advancing the deck', (id, clue, choice) => {
    const { table, button, big } = flop(id)
    const turn = id === 'moon' || id === 'clock'
    if (turn) checkRound(table)
    table.activateSkill(big, choice)
    expect(table.view(big.seat).jokerPrivate).toContain(clue)
    expect(table.view(button.seat).jokerPrivate).toBeUndefined()
    expect(table.view(button.seat).log.join(' ')).not.toContain(clue)
    expect(table.view(button.seat).jokerNotice).not.toContain(clue)
    expect(big.jokerWait).toBe(4)
    if (!turn) checkRound(table)
    checkRound(table)
    expect(table.board).toEqual(['Qs', '8s', '4d', '2s', '6h'])
  })

  it('counts only live hands for the lion and only live opponents for honey', () => {
    const { table, button, big } = setup()
    const third = table.add({ ...profile, name: '丙' })
    const fourth = table.add({ ...profile, name: '丁' })
    button.joker = 'mask'
    big.joker = 'lion'
    third.joker = 'honey'
    fourth.joker = 'pond'
    table.start(['As', 'Kh', 'Ah', 'Ad', 'Ac', 'Qh', '7d', 'Jh', ...deck.slice(4)])
    table.move(fourth.seat, { type: 'fold' })
    table.move(button.seat, { type: 'call' })
    table.move(big.seat, { type: 'call' })
    table.move(third.seat, { type: 'check' })
    table.activateSkill(big)
    expect(table.view(button.seat).jokerNotice).toContain('2 人持有 A')
    table.move(big.seat, { type: 'check' })
    table.activateSkill(third, 'h')
    expect(table.view(third.seat).jokerPrivate).toContain('1 张♥底牌')
    expect(table.view(fourth.seat).jokerPrivate).toBeUndefined()
  })

  it('exchanges one chosen card for one random card without allowing a second exchange', () => {
    const { table, button, big } = flop('captain', 'captain')
    expect(() => table.activateSkill(big, '2')).toThrow()
    expect(big.shown).toEqual([])
    table.activateSkill(big, '1')
    expect(table.view(button.seat).players[1].cards).toEqual(['7h'])
    expect(button.shown).toHaveLength(1)
    expect(button.cards).toContain(button.shown[0])
    expect(table.view(big.seat).players[0].cards).toEqual(button.shown)
    table.move(big.seat, { type: 'check' })
    expect(table.view(button.seat).skill).toBeUndefined()
  })

  it('resolves ice only on a bet and leaves the original call available', () => {
    const { table, button, big } = flop('glacier')
    expect(() => table.activateSkill(big)).toThrow()
    table.move(big.seat, { type: 'check', joker: true })
    table.move(button.seat, { type: 'raise', to: 40 })
    expect(table.view(button.seat).jokerNotice).toContain('乙的底牌花色不同')
    expect(table.choices().call).toBe(40)
    expect(big.jokerWait).toBe(4)
    const second = flop('glacier')
    second.table.move(second.big.seat, { type: 'check', joker: true })
    second.table.move(second.button.seat, { type: 'check' })
    expect(second.table.phase).toBe('turn')
    expect(second.table.log.join(' ')).not.toContain('乙的底牌')
    expect(second.button.shown).toEqual([])
  })

  it('charges a public reveal for a private river hint only facing a turn bet', () => {
    const { table, button, big } = flop('blaze')
    expect(table.view(big.seat).skill).toBeUndefined()
    checkRound(table)
    expect(table.view(big.seat).skill).toBeUndefined()
    table.move(big.seat, { type: 'check' })
    table.move(button.seat, { type: 'raise', to: 40 })
    table.activateSkill(big)
    expect(table.view(big.seat).jokerPrivate).toContain('河牌是 6♥')
    expect(table.view(button.seat).players[1].cards).toHaveLength(1)
    expect(JSON.stringify(table.view(button.seat))).not.toContain('6♥')
    expect(table.choices().call).toBe(40)
    table.move(big.seat, { type: 'call' })
    expect(table.board.at(-1)).toBe('6h')
  })
})
