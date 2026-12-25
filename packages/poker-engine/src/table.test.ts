import { describe, expect, it, vi } from 'vitest'
import {
  CHAT_COOLDOWN_MS,
  CHAT_HISTORY_LIMIT,
  CHAT_MS,
  DEFAULT_RULES,
  EMOTE_COOLDOWN_MS,
  EMOTE_MS,
  MAX_SEATS,
  THROW_MS,
  type Move,
} from '@deveek/protocol'
import { botRebuyFloor, Table } from './index'
import { distribute, shuffled, label, solve } from './cards'
import { execute } from './command'

function table(...chips: number[]) {
  const t = new Table(DEFAULT_RULES)
  chips.forEach((n, i) => (t.add({ name: '玩家' + i, joker: 'classic' }).chips = n))
  t.start()
  return t
}
function play(t: Table, ...moves: (Move['type'] | number)[]) {
  for (const move of moves)
    t.move(t.actor, typeof move === 'number' ? { type: 'raise', to: move } : ({ type: move } as Move))
}
describe('rules', () => {
  it.each([[0, 9000, 12000], [3, 6500, 9500], [4, 4000, 7000], [5, 1000, 4000]])(
    'waits for remaining board runout plus the configured interval after %i board cards', (count, settleMs, ms) => {
      const t = table(2000, 2000)
      if (count) play(t, 'call', 'check')
      if (count >= 4) play(t, 'check', 'check')
      if (count === 5) play(t, 'check', 'check')
      expect(t.revealDelayMs).toBe(count === 0 ? 0 : count === 5 ? 3000 : 2500)
      play(t, t.choices().maxTo)
      expect(t.revealDelayMs).toBe(0)
      play(t, 'call')
      // Both seats must be funded for an automatic deal.
      for (const p of t.players) if (!p.chips) t.rebuy(p)
      expect(t.settleDelayMs).toBe(settleMs)
      expect(t.nextHandDelayMs).toBe(ms)
      expect(t.nextHandDelay(settleMs / 2)).toBe(settleMs / 2 + 3000)
      expect(t.nextHandDelay(settleMs)).toBe(3000)
      expect(t.nextHandDelay(settleMs + 5000)).toBe(3000)
      t.rules = { ...t.rules, nextHandSeconds: 10 }
      expect(t.nextHandDelayMs).toBe(settleMs + 10000)
      expect(t.nextHandDelay(settleMs)).toBe(10000)
    },
  )
  it('locks throws across players and turns without changing the hand', () => {
    const t = table(2000, 2000, 2000)
    const [a, b, other] = t.players
    const bomb = { op: 'throwItem', item: 'bomb', to: b.id } as const
    const chip = { op: 'throwItem', item: 'chip', to: a.id } as const
    expect(() => execute(t, b, 0, 0, bomb)).toThrow('其他在线玩家')
    expect(() => execute(t, a, 0, 0, { ...bomb, to: 99 })).toThrow('其他在线玩家')
    const before = t.view(a.seat)
    vi.useFakeTimers()
    try {
      execute(t, a, 0, 0, bomb)
      const event = { item: 'bomb', from: a.id, to: b.id, startedAt: Date.now() }
      expect(t.view(a.seat)).toEqual({ ...before, itemThrow: event })
      play(t, 'call')
      vi.advanceTimersByTime(THROW_MS.bomb - 1)
      expect(t.view(b.seat).itemThrow).toEqual(event)
      expect(() => execute(t, other, 0, 0, chip)).toThrow('请等道具动画结束')
      vi.advanceTimersByTime(1)
      expect(t.view(a.seat).itemThrow).toBeUndefined()
      const after = t.view(b.seat)
      execute(t, other, 0, 0, chip)
      expect(t.view(b.seat)).toEqual({ ...after, itemThrow: { item: 'chip', from: other.id, to: a.id, startedAt: Date.now() } })
    } finally {
      vi.useRealTimers()
    }
  })
  it('shows per-player emotes concurrently, enforces cooldown, and expires without changing the hand', () => {
    const t = table(2000, 2000, 2000)
    const [a, b] = t.players
    const before = t.view(a.seat)
    vi.useFakeTimers()
    try {
      execute(t, a, 0, 0, { op: 'emote', emote: 'bluff' })
      const firstAt = Date.now()
      expect(t.view(a.seat).players.find((p) => p.id === a.id)?.emote).toEqual({ emote: 'bluff', startedAt: firstAt })
      expect(t.view(b.seat).turn).toBe(before.turn)
      // Another player can respond immediately while the first emote is active.
      vi.advanceTimersByTime(300)
      execute(t, b, 0, 0, { op: 'emote', emote: 'catch' })
      const secondAt = Date.now()
      expect(t.view(a.seat).players.find((p) => p.id === a.id)?.emote).toEqual({ emote: 'bluff', startedAt: firstAt })
      expect(t.view(a.seat).players.find((p) => p.id === b.id)?.emote).toEqual({ emote: 'catch', startedAt: secondAt })
      // The same player must wait for the cooldown before sending again.
      expect(() => execute(t, a, 0, 0, { op: 'emote', emote: 'catch' })).toThrow('发送太快了')
      vi.advanceTimersByTime(EMOTE_COOLDOWN_MS - 300)
      execute(t, a, 0, 0, { op: 'emote', emote: 'catch' })
      const replacedAt = Date.now()
      expect(t.view(b.seat).players.find((p) => p.id === a.id)?.emote).toEqual({ emote: 'catch', startedAt: replacedAt })
      // B's emote expires independently of A's replaced emote.
      vi.advanceTimersByTime(secondAt + EMOTE_MS - Date.now())
      expect(t.view(a.seat).players.find((p) => p.id === b.id)?.emote).toBeUndefined()
      expect(t.view(a.seat).players.find((p) => p.id === a.id)?.emote).toEqual({ emote: 'catch', startedAt: replacedAt })
      vi.advanceTimersByTime(replacedAt + EMOTE_MS - Date.now())
      expect(t.view(a.seat).players.find((p) => p.id === a.id)?.emote).toBeUndefined()
      // Leaving clears any active emote.
      execute(t, b, 0, 0, { op: 'emote', emote: 'bluff' })
      expect(t.view(a.seat).players.find((p) => p.id === b.id)?.emote?.emote).toBe('bluff')
      t.leave(b)
      expect(t.view(a.seat).players.find((p) => p.id === b.id)?.emote).toBeUndefined()
    } finally {
      vi.useRealTimers()
    }
  })
  it('supports table chat bubbles, replaces active emotes, records history, and respects cooldown and expiry', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-04-12T12:00:00Z'))
      const t = table(2000, 2000)
      const [a, b] = t.players
      const turnBefore = t.turn
      execute(t, a, 0, 0, { op: 'emote', emote: 'allin' })
      expect(t.view(b.seat).players.find((p) => p.id === a.id)?.emote?.emote).toBe('allin')
      // Sending text chat replaces the active emote bubble on that seat and does not advance the hand turn.
      execute(t, a, 0, 0, { op: 'chat', text: '  这把  必胜！\n ' })
      expect(t.turn).toBe(turnBefore)
      const viewA = t.view(b.seat)
      const seatA = viewA.players.find((p) => p.id === a.id)
      expect(seatA?.emote).toBeUndefined()
      expect(seatA?.chat?.text).toBe('这把 必胜！')
      // Chat history captures both emotes and text messages in chronological order.
      expect(viewA.chat.map((m) => [m.playerId, m.kind, m.emote ?? m.text])).toEqual([
        [a.id, 'emote', 'allin'],
        [a.id, 'text', '这把 必胜！'],
      ])
      // Cooldown blocks rapid text spam from the same player but allows other players concurrently.
      expect(() => execute(t, a, 0, 0, { op: 'chat', text: '连发' })).toThrow('发言太快了，请稍候')
      execute(t, b, 0, 0, { op: 'chat', text: '我跟了' })
      expect(t.view(a.seat).players.find((p) => p.id === b.id)?.chat?.text).toBe('我跟了')
      // Text bubble expires after CHAT_MS while table chat history remains preserved.
      vi.advanceTimersByTime(CHAT_MS)
      expect(t.view(b.seat).players.find((p) => p.id === a.id)?.chat).toBeUndefined()
      expect(t.view(b.seat).chat).toHaveLength(3)
      // History caps cleanly at CHAT_HISTORY_LIMIT.
      for (let i = 0; i < CHAT_HISTORY_LIMIT + 5; i++) {
        vi.advanceTimersByTime(CHAT_COOLDOWN_MS)
        execute(t, a, 0, 0, { op: 'chat', text: 'msg-' + i })
      }
      const capped = t.view(a.seat).chat
      expect(capped).toHaveLength(CHAT_HISTORY_LIMIT)
      expect(capped.at(-1)?.text).toBe('msg-' + (CHAT_HISTORY_LIMIT + 4))
    } finally {
      vi.useRealTimers()
    }
  })
  it('settles an all-in normally while the player is sitting out', () => {
    const t = table(2000, 2000)
    const p = t.current!
    play(t, 2000)
    t.sitOut(p, true)
    play(t, 'call')
    expect(p.folded).toBe(false)
    expect(t.phase).toBe('result')
    expect(t.board).toHaveLength(5)
    expect(t.amount).toBe(4000)
    expect(p.chips).toBe(p.won)
  })
  it('skips a saved seat until the player returns for a later hand', () => {
    const t = table(2000, 2000, 2000)
    const p = t.players[1]
    t.sitOut(p, true)
    play(t, 'call')
    expect(p.folded).toBe(true)
    play(t, 'fold')
    const saved = p.chips
    t.start()
    expect(p.cards).toEqual([])
    expect(p.chips).toBe(saved)
    t.sitOut(p, false)
    expect(p.cards).toEqual([])
    play(t, 'fold')
    t.start()
    expect(p.cards).toHaveLength(2)
  })
  it('checks on timeout or sitOut when free, and folds when facing a bet', () => {
    const t = table(2000, 2000)
    // Heads-up preflop: seat 0 (SB/BTN) faces 10 to call -> timeout folds.
    t.timeout()
    expect(t.players[0].folded).toBe(true)
    expect(t.phase).toBe('result')

    // Next hand: seat 1 (SB/BTN) limps; seat 0 (BB) has free check -> timeout checks to flop!
    t.start()
    play(t, 'call')
    expect(t.actor).toBe(0)
    expect(t.choices().call).toBe(0)
    t.timeout()
    expect(t.players[0].folded).toBe(false)
    expect(t.phase).toBe('flop')

    // On flop, actor (seat 0) sits out when free -> checks instead of folding!
    const awayPlayer = t.current!
    t.sitOut(awayPlayer, true)
    expect(awayPlayer.folded).toBe(false)
    expect(awayPlayer.last).toBe('过牌')
    // Opponent bets -> awayPlayer faces a bet -> automatically folds.
    play(t, 40)
    expect(awayPlayer.folded).toBe(true)
    expect(t.phase).toBe('result')
  })
  it('exposes preflop pocket pairs only to the owner and keeps non-pairs unranked', () => {
    const t = new Table(DEFAULT_RULES)
    t.add({ name: '甲', joker: 'classic' })
    t.add({ name: '乙', joker: 'classic' })
    // Seat 1 (BB) gets Ah Ad (pocket pair), Seat 0 (BTN) gets Ks Qd (non-pair).
    t.start(['Ah', 'Ks', 'Ad', 'Qd', '2d', '7c', '9s', 'Jc', '3d', '4s', '5d', '6c'])
    expect(t.phase).toBe('preflop')
    expect(t.view(1).ownBestCards).toEqual(['Ah', 'Ad'])
    expect(t.view(1).players[1].rank).toBe('一对')
    expect(t.view(1).players[0].rank).toBeUndefined()
    expect(t.view(0).ownBestCards).toBeUndefined()
    expect(t.view(0).players[0].rank).toBeUndefined()
    expect(t.view(0).players[1].rank).toBeUndefined()
  })
  it('waits for an eligible human even with two funded bots at the table', () => {
    const t = new Table(DEFAULT_RULES)
    const host = t.add({ name: '甲', joker: 'classic' })
    t.add({ name: '乙', joker: 'classic' }, true)
    t.add({ name: '丙', joker: 'classic' }, true)
    t.start()
    play(t, 'fold', 'fold')
    expect(t.nextHandDelayMs).toBe(4000)
    host.online = false
    expect(t.nextHandDelayMs).toBe(0)
    host.online = true
    host.chips = 0
    expect(t.nextHandDelayMs).toBe(0)
    t.rebuy(host)
    expect(t.nextHandDelayMs).toBe(4000)
    t.lobby()
    expect(t.nextHandDelayMs).toBe(0)
  })

  it('tops up short-stacked bots to the starting stack on the next hand while keeping healthy stacks', () => {
    const t = new Table({ ...DEFAULT_RULES, stack: 1000, big: 20 })
    const host = t.add({ name: '甲', joker: 'classic' })
    const lowBot = t.add({ name: '乙', joker: 'classic' }, true)
    const midBot = t.add({ name: '丙', joker: 'classic' }, true)
    const floor = botRebuyFloor(t.rules)
    expect(floor).toBe(300)
    lowBot.chips = floor - 20
    midBot.chips = floor
    t.start()
    expect(host.chips + host.invested).toBe(1000)
    expect(lowBot.chips + lowBot.invested).toBe(1000)
    expect(midBot.chips + midBot.invested).toBe(floor)
  })

  it('shows only the sender’s cards once and rejects requests from a previous hand', () => {
    const t = table(2000, 2000, 2000)
    const sender = t.current!
    const cmd = { op: 'showHand', hand: t.hand } as const
    const show = () => execute(t, sender, 0, 0, cmd)
    play(t, 'fold')
    const { turn, actor, amount, choices } = t.view(t.actor)
    sender.shown = [sender.cards[1]]
    show()
    const log = t.log.slice()
    show()
    expect(t.view(actor)).toMatchObject({ turn, actor, amount, choices, log })
    expect(t.view(sender.seat).canShowHand).toBe(false)
    for (const p of t.players) {
      for (const q of t.view(p.seat).players) {
        if (q.seat !== p.seat) expect(q.cards).toEqual(q.id === sender.id ? sender.cards : [])
      }
    }
    play(t, 'fold')
    t.start()
    expect(show).toThrow('牌局已更新')
    expect(sender.shown).toEqual([])
    expect(t.view(sender.seat).canShowHand).toBe(true)
    const waiting = t.add({ name: '新玩家', joker: 'classic' })
    expect(t.view(waiting.seat).canShowHand).toBeUndefined()
    expect(() => t.showHand(waiting)).toThrow()
  })

  it('keeps hand heat across streets and refunds, and resets it for the next deal', () => {
    const stack = DEFAULT_RULES.stack
    const t = table(stack, stack)
    const heat = () => t.view(0).players.map((p) => p.heat)
    play(t, stack / 4, 'call')
    expect(t.phase).toBe('flop')
    expect(heat()).toEqual([undefined, undefined])
    play(t, 20, 'call')
    expect(t.phase).toBe('turn')
    expect(heat()).toEqual(['burning', 'burning'])
    const invested = stack / 4 + 20
    play(t, stack - invested, 'fold')
    expect(t.phase).toBe('result')
    expect(t.view(0).players[1]).toMatchObject({ heat: 'allin', invested, status: 'playing' })
    t.start()
    expect(heat()).toEqual([undefined, undefined])
  })

  it('exposes only the viewer’s best five and replaces them when a straight improves to a royal flush', () => {
    const t = new Table(DEFAULT_RULES)
    t.add({ name: '甲', joker: 'classic' })
    t.add({ name: '乙', joker: 'classic' })
    // The big blind is dealt first. The host has Q♠ J♠.
    t.start(['Qh', 'Qs', 'Jh', 'Js', '2d', 'Tc', '9s', 'Ks', '3d', 'Ts', '4d', 'As'])
    play(t, 'call', 'check')
    const best = (viewer: number) => t.view(viewer).ownBestCards
    expect(best(0)).toEqual(['Ks', 'Qs', 'Js', 'Tc', '9s'])
    expect(best(1)).toEqual(['Ks', 'Qh', 'Jh', 'Tc', '9s'])
    play(t, 'check', 'check')
    expect(best(0)).toEqual(['Ks', 'Qs', 'Js', 'Ts', '9s'])
    expect(t.view(0).players[0].rank).toBe('同花顺')
    play(t, 'check', 'check')
    expect(best(0)).toEqual(['As', 'Ks', 'Qs', 'Js', 'Ts'])
    expect(t.view(0).players[0].rank).toBe('皇家同花顺')
    play(t, 'fold')
    expect(best(1)).toBeUndefined()
  })

  it('transfers stacks between hands with no change to the settled hand', () => {
    const t = new Table({ ...DEFAULT_RULES, stack: 2000 })
    const host = t.add({ name: '甲', joker: 'classic' })
    const guest = t.add({ name: '乙', joker: 'classic' })
    const gift = { op: 'giftChips', to: host.id, amount: 300, turn: t.turn } as const
    execute(t, guest, host.seat, 0, gift)
    expect([host.chips, guest.chips]).toEqual([2300, 1700])

    t.start()
    play(t, 'fold')
    const { history, amount, pots } = t.view(guest.seat)
    expect(() => execute(t, guest, host.seat, 0, gift)).toThrow('牌局已更新')
    execute(t, guest, host.seat, 0, { ...gift, turn: t.turn })
    expect([host.chips, guest.chips]).toEqual([2590, 1410])
    expect(t.view(guest.seat)).toMatchObject({ history, amount, pots })
    t.start()
    expect(t.players.map((p) => p.chips + p.invested)).toEqual([2590, 1410])
  })
  it('gifts live stacks without changing bets, action order, or an all-in commitment', () => {
    const t = table(100, 500, 500)
    play(t, 100)
    const [allIn, sender] = t.players
    const { actor, turn, amount, bet, choices } = t.view(sender.seat)
    execute(t, sender, allIn.seat, 0, { op: 'giftChips', to: allIn.id, amount: 50, turn })

    expect(t.view(sender.seat)).toMatchObject({
      actor, turn, amount, bet,
      choices: { call: choices!.call, maxTo: 450 },
      players: [
        { chips: 50, status: 'allin', invested: 100 },
        { chips: 440, invested: 10 },
        { chips: 480, invested: 20 },
      ],
    })
    expect(() => execute(t, sender, allIn.seat, Date.now() + 1000, {
      op: 'move', hand: t.hand, turn, maxTo: choices!.maxTo, move: { type: 'call' },
    })).toThrow('筹码已变动，请重新确认')
    play(t, 'call', 'call')
    expect(t.phase).toBe('flop')
    play(t, 'check', 'check', 'check', 'check', 'check', 'check')
    expect(t.phase).toBe('result')
    expect(allIn.chips).toBe(allIn.won + 50)
    expect(t.players.reduce((sum, p) => sum + p.chips, 0)).toBe(1100)
  })
  it('rejects invalid gifts and does not redirect a gift to a reused seat', () => {
    const t = new Table({ ...DEFAULT_RULES, stack: 2000 })
    const host = t.add({ name: '甲', joker: 'classic' })
    const guest = t.add({ name: '乙', joker: 'classic' })
    const bot = t.add({ name: '陪练', joker: 'classic' }, true)
    guest.online = false
    const before = t.view(host.seat)
    for (const recipient of [host, guest, bot]) expect(() => t.giftChips(host, recipient.id, 1)).toThrow()
    expect(t.view(host.seat)).toEqual(before)

    t.leave(guest)
    const replacement = t.add({ name: '乙', joker: 'classic' })
    expect(replacement.seat).toBe(guest.seat)
    expect(() => t.giftChips(host, guest.id, 1)).toThrow()
    replacement.chips = 0
    for (const n of [0, -1, 0.5, host.chips, host.chips + 1]) {
      expect(() => t.giftChips(host, replacement.id, n)).toThrow()
    }
    expect([host.chips, replacement.chips]).toEqual([2000, 0])
    t.giftChips(host, replacement.id, 1999)
    expect([host.chips, replacement.chips]).toEqual([1, 1999])
  })
  it('heads up button pays small and is first before flop', () => {
    const t = table(2000, 2000)
    expect([t.dealer, t.actor, t.small, t.big]).toEqual([0, 0, 0, 1])
    play(t, 'call', 'check')
    expect(t.phase).toBe('flop')
    expect(t.actor).toBe(1)
    play(t, 'check', 'check', 'check', 'check', 'check', 'check')
    expect(t.phase).toBe('result')
    expect(t.amount).toBe(40)
    t.start()
    expect([t.dealer, t.actor, t.small, t.big]).toEqual([1, 1, 1, 0])
  })
  it('returns excess and mucks when all fold', () => {
    const t = table(500, 500, 500)
    play(t, 320, 'fold', 'fold')
    expect(t.players[0].chips).toBe(530)
    expect(t.amount).toBe(50)
    expect(t.view(1).players[0].cards).toEqual([])
    expect(t.view(1).players[1].cards).toHaveLength(2)
    expect(t.view(1).players[2].cards).toEqual([])
    expect(t.view(1).history[0].players[0].net).toBe(30)
  })
  it('rejects premature or oversized actions atomically', () => {
    const t = table(200, 200, 200)
    const view = t.view(0)
    for (const move of ['check', 39, 201, NaN, 41.2] as const) expect(() => play(t, move)).toThrow()
    expect(() => t.move(1, { type: 'fold' })).toThrow()
    expect(t.view(0)).toEqual(view)
  })
  it('short all in cannot reopen; two short raises together can', () => {
    let t = table(500, 70, 500)
    play(t, 50, 70, 'call')
    expect(t.choices()).toMatchObject({ call: 20, canRaise: false })
    t = table(500, 70, 80)
    play(t, 50, 70, 80)
    expect(t.choices().canRaise).toBe(false) // no opponent can respond
    t = table(500, 70, 80, 500)
    play(t, 'call', 50, 70, 80, 'call')
    expect(t.choices()).toMatchObject({ call: 30, canRaise: true, minTo: 110 })
  })
  it('short big blind is automatically matched and refunded heads up', () => {
    const t = table(1000, 7)
    expect(t.phase).toBe('result')
    expect(t.board).toHaveLength(5)
    expect(t.amount).toBe(14)
  })
  it('splits odd chips clockwise and divides pots on eligibility', () => {
    const board = ['As', 'Ks', 'Qs', 'Js', 'Ts']
    const c = (seat: number, invested: number, cards: string[], folded = false) => ({
      seat,
      invested,
      cards,
      folded,
    })
    const ps = [
      c(1, 50, ['4s', '4d']),
      c(2, 70, ['2s', '2h']),
      c(3, 70, ['3s', '3d']),
      c(0, 31, ['5d', '6h'], true),
    ]
    expect(distribute(ps, board)).toEqual([
      { winners: [1, 2, 3], amount: 181, rank: '皇家同花顺' },
      { winners: [2, 3], amount: 40, rank: '皇家同花顺' },
    ])
    expect(distribute(ps, ['4h', '4c', '2c', '3c', 'Kd'])).toEqual([
      { winners: [1], amount: 181, rank: '四条' },
      { winners: [3], amount: 40, rank: '葫芦' },
    ])
  })
  it('handles wheel straights', () =>
    expect(label(solve(['As', '2c', '3s', '4h', '5h', 'Kd', 'Qh']))).toBe('顺子'))
  it('reports the five winning cards with the original ace and suit', () => {
    const t = new Table(DEFAULT_RULES)
    t.add({ name: '甲', joker: 'classic' })
    t.add({ name: '乙', joker: 'classic' })
    t.start('Qh As Jh 2c 9d 3s 4h 5h 8c Kd 9h 7s'.split(' '))
    expect(t.view(1).players[0].bestCards).toBeUndefined()
    play(t, DEFAULT_RULES.stack, 'call')
    expect(t.view(1).players.map((p) => p.bestCards)).toEqual([
      ['5h', '4h', '3s', '2c', 'As'],
      undefined,
    ])
  })
  it('midhand joins wait and players leaving all-in keep their stake', () => {
    const t = table(120, 100, 70)
    play(t, 120)
    t.leave(t.players[0])
    const late = t.add({ name: 'late', joker: 'mint' })
    expect(t.view(late.seat).players.every((p) => !p.cards.length)).toBe(true)
    play(t, 'call', 'call')
    expect(t.amount).toBe(270)
    expect(t.phase).toBe('result')
    expect(t.pots.map((p) => p.amount)).toEqual([210, 60])
    const showdown = t.view(3).players
    expect(showdown[0].cards).toHaveLength(2)
    expect(showdown.slice(0, 3).map((p) => p.lastMove?.kind)).toEqual(['allin', 'allin', 'allin'])
    if (!t.players[1].chips) t.rebuy(t.players[1])
    t.start()
    expect(t.players[0].seat).toBe(1)
    expect(late.cards.length).toBe(2)
  })
  it('distributes a known odd chip after the button', () => {
    const t = new Table(DEFAULT_RULES)
    for (const name of ['甲', '乙', '丙']) t.add({ name, joker: 'classic' }).chips = 50
    t.start('2d 3s 4c 5s 6h 7h 8c As Ks Qs 9h Js 7s Ts'.split(' '))
    play(t, 41, 'call', 'call', 'fold', 'check', 'check', 'check', 'check', 'check', 'check')
    expect(t.amount).toBe(123)
    expect(t.players.map((p) => p.won)).toEqual([61, 0, 62])
    expect(t.players.reduce((n, p) => p.chips + n, 0)).toBe(150)
  })
  it('conserves every chip for randomized 2 to 8 seat tables', () => {
    let state = 685
    const rand = (max = 100) => {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0
      return state % max
    }
    expect(new Set(shuffled()).size).toBe(52)
    for (let i = 0; i < 450; i++) {
      const stacks = Array.from({ length: (i % (MAX_SEATS - 1)) + 2 }, () => rand(300) + 1)
      const total = stacks.reduce((a, b) => a + b)
      const t = table(...stacks)
      while (!t.idle) {
        const { canRaise, minTo, maxTo, call } = t.choices()
        const dice = rand()
        if (dice < 20) play(t, 'fold')
        else if (dice < 52 && canRaise) play(t, dice < 35 ? maxTo : minTo + rand(maxTo - minTo + 1))
        else play(t, call ? 'call' : 'check')
        if (t.turn > 500) throw new Error('loop')
      }
      expect(t.players.reduce((n, p) => n + p.chips, 0)).toBe(total)
      expect(t.players.every((p) => p.chips >= 0 && p.invested >= 0)).toBe(true)
      expect(t.history[0].players.reduce((n, p) => n + p.net, 0)).toBe(0)
      expect(t.players.filter((p) => p.folded && p.won)).toHaveLength(0)
    }
  })
})
