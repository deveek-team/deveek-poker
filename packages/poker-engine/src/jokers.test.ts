import { describe, expect, it } from 'vitest'
import { DEFAULT_JOKER, DEFAULT_RULES, JOKER_RECOVERY, SKILL_JOKERS, type SkillJoker } from '@deveek/protocol'
import { execute } from './command'
import { Table } from './index'
import { solveStrategy } from './bot-strategy'

const profile = { name: '甲', joker: 'lulu' as const }
// In heads-up the BB is dealt first, followed by the button, in each round.
const deck = [
  'As', 'Kh', '7h', 'Kd', '9s', 'Qs', '8s', '4d', 'Tc', '2s', '3s', '6h',
  'Jc', '5d', '4c', '3d', '2h', 'Ah', 'Ac', 'Ad', 'Kc', 'Ks', 'Qh', 'Qd',
]
function setup() {
  const table = new Table({ ...DEFAULT_RULES, mode: 'skills' })
  const button = table.add({ ...profile, name: '乙' })
  const big = table.add(profile)
  return { table, button, big }
}
function flop(id: SkillJoker, other: SkillJoker = 'gold') {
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

  it('recharges after JOKER_RECOVERY subsequent dealt hands', () => {
    const { table, big } = flop('gold')
    table.activateSkill(big)
    expect(big.jokerWait).toBe(JOKER_RECOVERY)
    table.move(table.actor, { type: 'fold' })
    for (let wait = JOKER_RECOVERY - 1; wait >= 0; wait--) {
      table.start(deck)
      expect(table.view(big.seat).players[1].jokerWait).toBe(wait)
      table.move(table.actor, { type: 'fold' })
    }
  })

  it('resolves Lulu multiway and lets any raise cancel the reveal requirement', () => {
    const { table, button, big } = setup()
    const third = table.add({ ...profile, name: '丙' })
    big.joker = 'lulu'
    button.joker = 'gold'
    third.joker = 'orbit'
    table.start(deck)
    table.move(table.actor, { type: 'call' })
    table.move(table.actor, { type: 'call' })
    table.move(table.actor, { type: 'check' })
    expect(table.phase).toBe('flop')
    const luluSeat = table.current!
    luluSeat.joker = 'lulu'
    table.move(luluSeat.seat, { type: 'raise', to: 40, show: 0 })
    expect(luluSeat.shown).toHaveLength(1)
    const firstCaller = table.current!
    expect(table.view(firstCaller.seat).showOnCall).toBe(true)
    expect(() => table.move(firstCaller.seat, { type: 'call' })).toThrow()
    table.move(firstCaller.seat, { type: 'call', show: 1 })
    expect(firstCaller.shown).toHaveLength(1)
    const secondCaller = table.current!
    expect(table.view(secondCaller.seat).showOnCall).toBe(true)
    table.move(secondCaller.seat, { type: 'raise', to: 80 })
    expect(secondCaller.shown).toEqual([])
    expect(table.view(luluSeat.seat).showOnCall).toBe(false)
  })

  it('freezes raises for the rest of the street when Glacier bets', () => {
    const { table, button, big } = flop('glacier')
    expect(table.view(big.seat).skill?.freezeBet).toBe(true)
    table.move(big.seat, { type: 'raise', to: 60, joker: true })
    expect(table.view(button.seat).streetFrozen).toBe(true)
    expect(table.choices().canRaise).toBe(false)
    expect(() => table.move(button.seat, { type: 'raise', to: 120 })).toThrow()
    table.move(button.seat, { type: 'call' })
    expect(table.phase).toBe('turn')
    expect(table.view(big.seat).streetFrozen).toBeUndefined()
    expect(table.choices().canRaise).toBe(true)
  })

  it('forces the next player to bet or fold on Lion roar', () => {
    const { table, button, big } = flop('lion')
    expect(table.view(big.seat).skill?.check).toBe(true)
    table.move(big.seat, { type: 'check', joker: true })
    expect(table.view(button.seat).mustBet).toBe(true)
    expect(() => table.move(button.seat, { type: 'check' })).toThrow()
    table.move(button.seat, { type: 'raise', to: 40 })
    expect(table.view(big.seat).mustBet).toBe(false)
    expect(table.choices().call).toBe(40)
  })

  it('forbids flat-calling on Duo dare bet until someone raises', () => {
    const { table, button, big } = setup()
    const third = table.add({ ...profile, name: '丙' })
    button.joker = 'gold'
    big.joker = 'duo'
    third.joker = 'orbit'
    table.start(deck)
    table.move(table.actor, { type: 'call' })
    table.move(table.actor, { type: 'call' })
    table.move(table.actor, { type: 'check' })
    const duoSeat = table.current!
    duoSeat.joker = 'duo'
    expect(table.view(duoSeat.seat).skill?.dareBetMax).toBeGreaterThan(20)
    table.move(duoSeat.seat, { type: 'raise', to: 40, joker: true })
    const next = table.current!
    expect(table.view(next.seat).noCall).toBe(true)
    expect(() => table.move(next.seat, { type: 'call' })).toThrow()
    table.move(next.seat, { type: 'raise', to: 80 })
    const afterRaise = table.current!
    expect(table.view(afterRaise.seat).noCall).toBe(false)
    table.move(afterRaise.seat, { type: 'call' })
  })

  it('defers turn to act last in multiway pots with Negative', () => {
    const { table, button, big } = setup()
    const third = table.add({ ...profile, name: '丙' })
    button.joker = 'gold'
    big.joker = 'negative'
    third.joker = 'orbit'
    table.start(deck)
    table.move(table.actor, { type: 'call' })
    table.move(table.actor, { type: 'call' })
    table.move(table.actor, { type: 'check' })
    const first = table.current!
    first.joker = 'negative'
    table.activateSkill(first)
    expect(table.actor).not.toBe(first.seat)
    table.move(table.actor, { type: 'check' })
    table.move(table.actor, { type: 'check' })
    expect(table.actor).toBe(first.seat)
    table.move(first.seat, { type: 'check' })
    expect(table.phase).toBe('turn')
  })

  it('adds 4 BB ante per live player cleanly with Honey', () => {
    const { table, big } = flop('honey')
    const potBefore = table.amount
    const chipsBefore = table.players.map((p) => p.chips)
    table.activateSkill(big)
    expect(table.bet).toBe(0)
    expect(table.amount).toBe(potBefore + 160)
    expect(table.players.map((p) => p.chips)).toEqual(chipsBefore.map((c) => c - 80))
  })

  it('draws a third hole card preflop for Heart 3-choose-2 without leaking it', () => {
    const { table, button, big } = setup()
    button.joker = 'heart'
    big.joker = 'gold'
    table.start(deck)
    const oldCards = button.cards.slice()
    table.activateSkill(button)
    expect(table.view(button.seat).skillPending?.id).toBe('heart')
    expect(table.view(big.seat).skillPending).toBeUndefined()
    const drawn = table.view(button.seat).skillPending!.card
    table.activateSkill(button, '1')
    expect(button.cards).toEqual([oldCards[0], drawn])
    expect(button.shown).toEqual([])
    const all = [...button.cards, ...big.cards]
    expect(new Set(all).size).toBe(4)
  })

  it('secretly replaces one hole card with Scarlet and keeps a revealed card with Arcade', () => {
    const { table, big } = flop('scarlet')
    const old = big.cards.slice()
    table.activateSkill(big, '1')
    expect(big.cards[0]).toBe(old[0])
    expect(big.cards[1]).not.toBe(old[1])
    expect(big.shown).toEqual([])

    const g2 = flop('arcade')
    checkRound(g2.table)
    g2.table.move(g2.big.seat, { type: 'check' })
    g2.table.move(g2.button.seat, { type: 'raise', to: 60 })
    const before = g2.big.cards.slice()
    g2.table.activateSkill(g2.big, '0')
    expect(g2.big.cards[0]).toBe(before[0])
    expect(g2.big.cards[1]).not.toBe(before[1])
    expect(g2.big.shown).toEqual([before[0]])
  })

  it('resolves Moon scry keep and burn without leaking the peeked card', () => {
    const { table, button, big } = flop('moon')
    table.activateSkill(big)
    expect(table.view(big.seat).skillPending?.id).toBe('moon')
    expect(table.view(button.seat).skillPending).toBeUndefined()
    const peeked = table.view(big.seat).skillPending!.card
    expect(() => table.move(big.seat, { type: 'check' })).toThrow()
    table.activateSkill(big, 'burn')
    expect(table.view(big.seat).skillPending).toBeUndefined()
    expect(table.view(button.seat).jokerNotice).toContain('公开烧掉')
    checkRound(table)
    expect(table.board[3]).not.toBe(peeked)

    const g2 = flop('moon')
    g2.table.activateSkill(g2.big)
    const kept = g2.table.view(g2.big.seat).skillPending!.card
    g2.table.activateSkill(g2.big, 'keep')
    checkRound(g2.table)
    expect(g2.table.board[3]).toBe(kept)
  })

  it('flips a public card for Sakura and exposes it if taken', () => {
    const { table, button, big } = flop('sakura')
    table.activateSkill(big)
    const offered = table.view(big.seat).skillPending!.card
    expect(table.view(button.seat).jokerNotice).toContain('拾樱 · 翻出')
    table.activateSkill(big, '1')
    expect(big.cards[1]).toBe(offered)
    expect(big.shown).toContain(offered)
    expect(table.view(button.seat).players[1].cards).toEqual([offered])
  })

  it('rewinds turn/river with Clock and rerolls the full flop with Pond', () => {
    const g1 = flop('clock')
    checkRound(g1.table)
    const oldTurn = g1.table.board[3]
    g1.table.activateSkill(g1.big)
    expect(g1.table.board[3]).not.toBe(oldTurn)

    const g2 = flop('pond')
    const oldFlop = g2.table.board.slice()
    g2.table.activateSkill(g2.big)
    expect(g2.table.board).toHaveLength(3)
    expect(g2.table.board.every((c) => !oldFlop.includes(c))).toBe(true)
  })

  it('swaps one card mutually with Sundae and disrupts target with Mask', () => {
    const g1 = flop('sundae')
    const bigBefore = g1.big.cards.slice()
    const btnBefore = g1.button.cards.slice()
    g1.table.activateSkill(g1.big)
    expect(g1.big.cards.filter((c) => btnBefore.includes(c))).toHaveLength(1)
    expect(g1.button.cards.filter((c) => bigBefore.includes(c))).toHaveLength(1)
    expect(g1.table.view(g1.big.seat).jokerPrivate).toContain('换球')
    expect(g1.table.view(g1.button.seat).jokerPrivate).toContain('被换球')

    const g2 = flop('mask')
    const targetBefore = g2.button.cards.slice()
    g2.table.activateSkill(g2.big)
    expect(g2.button.cards.filter((c) => !targetBefore.includes(c))).toHaveLength(1)
    expect(g2.table.view(g2.button.seat).jokerPrivate).toContain('变脸')
  })

  it('reveals public turn rank and private suit for Gold, private river for Orbit, and uses Blaze river sight in solver', () => {
    const g1 = flop('gold')
    g1.table.activateSkill(g1.big)
    expect(g1.table.view(g1.button.seat).jokerNotice).toContain('转牌点数是 2')
    expect(g1.table.view(g1.big.seat).jokerPrivate).toContain('转牌是 2♠')
    expect(g1.table.view(g1.button.seat).jokerPrivate).toBeUndefined()
    checkRound(g1.table)
    expect(g1.table.board[3]).toBe('2s')

    const g2 = flop('orbit')
    g2.table.activateSkill(g2.big)
    expect(g2.table.view(g2.big.seat).jokerPrivate).toContain('河牌将是 6♥')
    expect(g2.table.view(g2.button.seat).jokerPrivate).toBeUndefined()
    checkRound(g2.table)
    checkRound(g2.table)
    expect(g2.table.board[4]).toBe('6h')

    function foldRate(river: string) {
      const { table, big, button } = setup()
      big.joker = 'blaze'
      button.joker = 'gold'
      table.start(['As', 'Kc', 'Js', 'Kd', '3c', 'Qs', 'Ts', '2h', '3d', '7h', '8c', river, '4c', '5c', '6c', '9c'])
      table.move(button.seat, { type: 'call' })
      table.move(big.seat, { type: 'check' })
      checkRound(table)
      table.move(big.seat, { type: 'check' })
      table.move(button.seat, { type: 'raise', to: 900 })
      table.activateSkill(big, '0')
      const position = table.botPosition()
      position.players[position.actor].shown = ['As']
      position.players.find((p) => p.seat === button.seat)!.shown = ['Kc', 'Kd']
      return solveStrategy(position, 42).find((a) => a.move.type === 'fold')!.probability
    }
    expect(foldRate('Ks')).toBeLessThan(0.1)
    expect(foldRate('4d')).toBeGreaterThan(0.9)
  })

  it('exposes accurate reads for Captain, Prism, Spade, Diamond, Mime, and Mint', () => {
    const gCap = flop('captain')
    gCap.table.activateSkill(gCap.big, '1')
    expect(gCap.big.shown).toEqual(['7h'])
    expect(gCap.button.shown).toHaveLength(1)

    const gPrism = flop('prism')
    gPrism.table.activateSkill(gPrism.big)
    expect(gPrism.table.view(gPrism.big.seat).jokerPrivate).toContain('小于 乙')
    expect(gPrism.table.view(gPrism.button.seat).jokerPrivate).toBeUndefined()

    const gSpade = flop('spade')
    gSpade.table.move(gSpade.big.seat, { type: 'check' })
    gSpade.table.move(gSpade.button.seat, { type: 'raise', to: 40 })
    gSpade.table.activateSkill(gSpade.big)
    expect(gSpade.table.view(gSpade.button.seat).jokerNotice).toContain('乙 当前是 一对')

    const gDia = flop('diamond')
    gDia.table.activateSkill(gDia.big, 'K')
    expect(gDia.table.view(gDia.button.seat).jokerNotice).toContain('乙有点数 K 的底牌')

    const gMime = flop('mime')
    gMime.table.activateSkill(gMime.big)
    expect(gMime.table.view(gMime.big.seat).jokerPrivate).toContain('较大底牌是 K')
    expect(gMime.table.view(gMime.button.seat).jokerPrivate).toBeUndefined()

    const gMint = flop('mint')
    gMint.table.move(gMint.big.seat, { type: 'check' })
    gMint.table.move(gMint.button.seat, { type: 'raise', to: 40 })
    gMint.table.activateSkill(gMint.big)
    expect(gMint.table.view(gMint.big.seat).jokerPrivate).toMatch(/冷读 · 乙 持有 K[♥♦]/)
    expect(gMint.table.view(gMint.button.seat).jokerPrivate).toBeUndefined()
  })

  it('logs special effects per seat in effectLog with strict privacy isolation and never logs mundane actions', () => {
    // Classic mode: mundane check/call/fold must NOT enter effectLog
    const classic = new Table({ ...DEFAULT_RULES, squidGame: false, sevenTwoBounty: 0 })
    const p1 = classic.add(profile)
    const p2 = classic.add({ name: '乙', joker: 'gold' })
    classic.start(deck)
    classic.move(p1.seat, { type: 'call' })
    classic.move(p2.seat, { type: 'check' })
    classic.move(p2.seat, { type: 'fold' })
    expect(classic.view(p1.seat).effectLog).toEqual([])
    expect(classic.view(p2.seat).effectLog).toEqual([])

    // Super mode: private skill details (Mint, Sundae, Moon keep) are strictly isolated per seat
    const gMint = flop('mint')
    gMint.table.move(gMint.big.seat, { type: 'check' })
    gMint.table.move(gMint.button.seat, { type: 'raise', to: 40 })
    gMint.table.activateSkill(gMint.big)
    const casterLog = gMint.table.view(gMint.big.seat).effectLog ?? []
    const otherLog = gMint.table.view(gMint.button.seat).effectLog ?? []
    expect(casterLog).toHaveLength(1)
    expect(otherLog).toHaveLength(1)
    expect(casterLog[0].private).toBe(true)
    expect(casterLog[0].detail).toMatch(/偷看 乙 持有 K[♥♦]/)
    expect(otherLog[0].private).toBeUndefined()
    expect(otherLog[0].detail).not.toMatch(/K[♥♦]/)
    expect(otherLog[0].detail).toContain('偷看了 乙 的一张暗牌')

    // Sundae swap: each player sees ONLY their own swap; bystanders would see redacted public notice
    const gSun = flop('sundae')
    gSun.table.activateSkill(gSun.big)
    const bigEntry = (gSun.table.view(gSun.big.seat).effectLog ?? [])[0]
    const btnEntry = (gSun.table.view(gSun.button.seat).effectLog ?? [])[0]
    expect(bigEntry.private).toBe(true)
    expect(btnEntry.private).toBe(true)
    expect(bigEntry.detail).toContain('送出')
    expect(btnEntry.detail).toContain('送出')

    // Lulu single-card reveal: logs publicly in effectLog, but does NOT flip table card (`handRevealed` stays undefined)
    const gLulu = flop('lulu')
    gLulu.table.move(gLulu.big.seat, { type: 'raise', to: 40, show: 0 })
    const btnView = gLulu.table.view(gLulu.button.seat)
    expect(btnView.players.find((p) => p.seat === gLulu.big.seat)?.handRevealed).toBeUndefined()
    expect(btnView.effectLog?.some((e) => e.title === '摇尾巴' && e.source === 'skill')).toBe(true)
  })
})
