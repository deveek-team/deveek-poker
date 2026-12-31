import { describe, expect, it, vi } from 'vitest'
import {
  CHAT_COOLDOWN_MS,
  CHAT_HISTORY_LIMIT,
  CHAT_MS,
  DEFAULT_RULES,
  EMOTE_COOLDOWN_MS,
  EMOTE_MS,
  MAX_SEATS,
  THROW_COOLDOWN_MS,
  THROW_MS,
  type Move,
} from '@deveek/protocol'
import { botRebuyFloor, Table } from './index'
import { distribute, shuffled, label, solve } from './cards'
import { execute } from './command'
import {
  applyBotSocialAction,
  planBotSideBets,
  planPeekResponse,
  planResultReactions,
  planThrowReaction,
} from './bot-social'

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
describe('room settlement after the current hand', () => {
  const deck = 'Qh As Jh 2c 9d 3s 4h 5h 8c Kd 9h 7s'.split(' ')
  it('lets only the host toggle this hand without changing the turn, private view or all-in reveal', () => {
    const t = new Table({ ...DEFAULT_RULES, nextHandSeconds: 3 })
    const a = t.add({ name: '甲', joker: 'classic' })
    const b = t.add({ name: '乙', joker: 'classic' })
    const toggle = (enabled: boolean, actor = a, hand = t.hand) =>
      execute(t, actor, a.seat, 0, { op: 'settleAfterHand', hand, enabled })
    expect(() => toggle(true)).toThrow('牌局已更新')
    t.start(deck)
    expect(() => toggle(true, b)).toThrow('仅房主')
    const before = t.view(b.seat)
    toggle(true)
    expect(t.view(b.seat)).toEqual({ ...before, settleAfterHand: true })
    toggle(false)
    expect(t.view(b.seat)).toEqual(before)
    play(t, t.choices().maxTo)
    toggle(true)
    play(t, 'call')
    expect(t.phase).toBe('result')
    expect(t.settleDelayMs).toBe(9000)
    expect(t.history[0].hand).toBe(1)
    t.rebuy(b)
    expect(t.nextHandDelayMs).toBe(0)
    expect(() => t.start(deck)).toThrow('结算')
    expect(Table.fromCheckpoint(t.checkpoint()).view(a.seat).settleAfterHand).toBeUndefined()
    toggle(false)
    expect(t.nextHandDelay(2000)).toBe(10000)
    expect(t.nextHandDelay(10000)).toBe(3000)
    toggle(true)
    expect(t.nextHandDelayMs).toBe(0)
    execute(t, a, a.seat, 0, { op: 'lobby' })
    expect(t.view(a.seat).settleAfterHand).toBeUndefined()
    t.start(deck)
    expect(() => toggle(true, a, 1)).toThrow('牌局已更新')
    expect(t.settleAfterHand).toBe(false)
  })

  it('also stops manual practice deals until the host resumes', () => {
    const t = new Table({ ...DEFAULT_RULES, nextHandSeconds: 0 }, { noRebuy: true })
    const host = t.add({ name: '甲', joker: 'classic' })
    t.add({ name: '乙', joker: 'gold' }, true)
    t.start(deck)
    play(t, 'fold')
    execute(t, host, host.seat, 0, { op: 'settleAfterHand', hand: 1, enabled: true })
    expect(() => execute(t, host, host.seat, 0, { op: 'start' })).toThrow('结算')
    execute(t, host, host.seat, 0, { op: 'settleAfterHand', hand: 1, enabled: false })
    expect(t.nextHandDelayMs).toBe(0)
    execute(t, host, host.seat, 0, { op: 'start' })
    expect(t.hand).toBe(2)
  })
})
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
  it('allows concurrent throws across players with per-sender cooldown and independent expiry', () => {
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
      const firstAt = Date.now()
      const first = { id: 1, item: 'bomb', from: a.id, to: b.id, startedAt: firstAt }
      expect(t.view(a.seat)).toEqual({ ...before, itemThrows: [first] })
      // Same sender cannot double-spam before cooldown.
      expect(() => execute(t, a, 0, 0, bomb)).toThrow('丢太快了')
      // Another player can throw immediately without waiting for the first animation to finish!
      vi.advanceTimersByTime(100)
      execute(t, other, 0, 0, chip)
      const secondAt = Date.now()
      const second = { id: 2, item: 'chip', from: other.id, to: a.id, startedAt: secondAt }
      expect(t.view(b.seat).itemThrows).toEqual([first, second])
      // Same sender can throw again right after per-sender cooldown even while bomb is still active.
      vi.advanceTimersByTime(THROW_COOLDOWN_MS - 100)
      execute(t, a, 0, 0, { op: 'throwItem', item: 'snow', to: other.id })
      expect(t.view(b.seat).itemThrows).toHaveLength(3)
      // Chip expires first, while bomb and snow remain active.
      vi.advanceTimersByTime(secondAt + THROW_MS.chip - Date.now())
      expect(t.view(a.seat).itemThrows?.map((e) => e.item)).toEqual(['bomb', 'snow'])
      // All expire cleanly after snow finishes.
      vi.advanceTimersByTime(THROW_MS.snow)
      expect(t.view(a.seat).itemThrows).toBeUndefined()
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

  it('only sets hand heat on all-in, keeps it across refunds, and resets it for the next deal', () => {
    const stack = DEFAULT_RULES.stack
    const t = table(stack, stack)
    const heat = () => t.view(0).players.map((p) => p.heat)
    play(t, stack / 4, 'call')
    expect(t.phase).toBe('flop')
    expect(heat()).toEqual([undefined, undefined])
    play(t, 20, 'call')
    expect(t.phase).toBe('turn')
    expect(heat()).toEqual([undefined, undefined])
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
    const first = t.players[0]
    t.leave(first)
    const late = t.add({ name: 'late', joker: 'mint' })
    expect(t.view(late.seat).players.every((p) => !p.cards.length)).toBe(true)
    expect(t.view(late.seat).players[0].left).toBe(true)
    expect(t.view(late.seat).departedPlayers).toBeUndefined()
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
    expect(t.view(late.seat).departedPlayers).toEqual([{
      id: first.id, name: first.name, joker: first.joker, bot: false,
      chips: first.chips, handsPlayed: 1, sessionNet: first.sessionNet,
    }])
  })
  it('keeps room results beyond the history limit and merges a returning player by ID', () => {
    const t = new Table({ ...DEFAULT_RULES, sevenTwoBounty: 0, squidGame: false })
    const a = t.add({ name: '甲', joker: 'classic' })
    const b = t.add({ name: '乙', joker: 'classic' })
    const deck = 'Qh As Jh 2c 9d 3s 4h 5h 8c Kd 9h 7s'.split(' ')
    t.start(deck)
    play(t, 'fold')
    t.rebuy(b)
    t.giftChips(b, a.id, 50)
    t.leave(b)
    t.lobby()
    const replacement = t.add({ name: '丙', joker: 'mint' })
    expect(replacement.seat).toBe(b.seat)
    for (let i = 0; i < 21; i++) {
      t.start(deck)
      play(t, 'fold')
    }
    expect(t.history.some((hand) => hand.hand === 1)).toBe(false)
    expect(t.view(a.seat).departedPlayers).toEqual([{
      id: b.id, name: b.name, joker: b.joker, bot: false,
      chips: 1960, handsPlayed: 1, sessionNet: 10,
    }])
    t.restore(b)
    expect(t.view(a.seat).departedPlayers).toBeUndefined()
    expect(t.view(a.seat).players[2]).toMatchObject({ id: b.id, seat: 2, handsPlayed: 1, sessionNet: 10 })
  })
  it.each([false, true])('settles a departed spectator’s side bet with opposition = %s', (opposed) => {
    const t = table(1000, 1000)
    const [small, big] = t.players
    const spectator = t.add({ name: '甲', joker: 'gold' })
    t.placeSideBet(spectator, big.id, 60)
    t.leave(spectator)
    const replacement = t.add({ name: '乙', joker: 'mint' })
    expect(replacement.seat).toBe(spectator.seat)
    if (opposed) t.placeSideBet(replacement, small.id, 40)
    play(t, 'fold')
    const net = opposed ? 40 : 0
    expect(t.view(big.seat).departedPlayers?.[0]).toMatchObject({
      id: spectator.id, chips: 1000 + net, handsPlayed: 0, sessionNet: net,
    })
    expect(replacement.chips).toBe(1000 - net)
    t.restore(spectator)
    expect(t.players.reduce((n, p) => n + p.chips, 0)).toBe(4000)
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

  it('defaults 7-2 bounty to 3 BB, supports host configuration, and pays on fold-reveal or showdown', () => {
    expect(DEFAULT_RULES.sevenTwoBounty).toBe(3)
    const t = new Table(DEFAULT_RULES)
    const host = t.add({ name: '甲', joker: 'classic' })
    const b = t.add({ name: '乙', joker: 'classic' })
    const c = t.add({ name: '丙', joker: 'classic' })
    // Non-host cannot change bounty; host can set in lobby.
    expect(() => execute(t, b, host.seat, 0, { op: 'setSevenTwoBounty', bounty: 5 })).toThrow('仅房主')
    execute(t, host, host.seat, 0, { op: 'setSevenTwoBounty', bounty: 3 })
    expect(t.rules.sevenTwoBounty).toBe(3)

    // Hand 1 (3 players, dealer=0, order from dealer left: 1(SB), 2(BB), 0(BTN)).
    // Deal order: seat 1, seat 2, seat 0, seat 1, seat 2, seat 0...
    // Give seat 0 (BTN) 7s 2d and win by folds -> canClaimSevenTwo is true, awards only after showHand!
    t.start(['Ks', 'Qc', '7s', 'Jh', 'Td', '2d', '3c', '4h', '5s', '6c', '8d', '9h', 'Ad', 'Ac'])
    play(t, 60, 'fold', 'fold')
    expect(t.phase).toBe('result')
    expect(t.bounty).toBeUndefined()
    expect(t.view(host.seat).canClaimSevenTwo).toBe(true)
    expect(t.view(b.seat).canClaimSevenTwo).toBeUndefined()
    const totalBefore = t.players.reduce((s, p) => s + p.chips, 0)
    execute(t, host, host.seat, 0, { op: 'showHand', hand: t.hand })
    expect(t.bounty).toBeDefined()
    expect(t.bounty!.perPlayer).toBe(60)
    expect(t.bounty!.total).toBe(120)
    expect(t.bounty!.payers).toHaveLength(2)
    expect(t.players.reduce((s, p) => s + p.chips, 0)).toBe(totalBefore)
    expect(t.history[0].bounty?.total).toBe(120)
    expect(t.history[0].players.reduce((s, p) => s + p.net, 0)).toBe(0)
    expect(t.view(host.seat).canClaimSevenTwo).toBeUndefined()

    // Hand 2: 7-2 wins at showdown -> auto-awards bounty immediately!
    // Dealer rotates to 1, deal order: seat 2, seat 0, seat 1...
    // Give seat 2 (SB) 7h 2c and board 7d 7c 2s 9c Kd (Full House).
    t.start(['7h', 'As', 'Kh', '2c', 'Qs', 'Jd', '3d', '7d', '7c', '2s', '4s', '9c', '5d', 'Kd'])
    play(t, 'call', 'call', 'check', 'check', 'check', 'check', 'check', 'check', 'check', 'check', 'check', 'check')
    expect(t.phase).toBe('result')
    expect(t.bounty?.winnerSeat).toBe(c.seat)
    expect(t.bounty?.total).toBe(120)
    expect(t.players.reduce((s, p) => s + p.chips, 0)).toBe(totalBefore)

    // Disabling bounty prevents payouts.
    t.lobby()
    execute(t, host, host.seat, 0, { op: 'setSevenTwoBounty', bounty: 0 })
    // Dealer was 1 -> next is 2 -> order: 0, 1, 2
    t.start(['7s', 'As', 'Kh', '2d', 'Qs', 'Jd', '3d', '7d', '7c', '2s', '4s', '9c', '5d', 'Kd'])
    play(t, 60, 'fold', 'fold')
    expect(t.view(host.seat).canClaimSevenTwo).toBeUndefined()
    execute(t, host, host.seat, 0, { op: 'showHand', hand: t.hand })
    expect(t.bounty).toBeUndefined()
  })

  it('disables board peeking by default for spectators and after a fold win', () => {
    const t = new Table(DEFAULT_RULES)
    const a = t.add({ name: '甲', joker: 'classic' })
    const b = t.add({ name: '乙', joker: 'classic' })
    const c = t.add({ name: '丙', joker: 'classic' })
    t.start(['As', 'Kd', 'Qd', 'Ac', 'Kc', 'Qc', '3c', 'Ah', 'Kh', 'Qh', '4d', 'Jh', '5s', 'Th'])
    const checkBlocked = (player: typeof a) => {
      expect(t.view(player.seat).canPeekBoard).toBeUndefined()
      expect(() => execute(t, player, 0, 0, { op: 'peekBoard', hand: t.hand, slot: 0 })).toThrow('未开启偷看公共牌')
      expect(t.view(player.seat).boardPeeks).toBeUndefined()
      expect(t.effectLogForSeat(player.seat).some((e) => e.title === '偷看公共牌')).toBe(false)
    }
    play(t, 'fold')
    checkBlocked(a)
    expect(t.view(a.seat).canSideBet).toBe(true)
    expect(t.view(a.seat).players.find((p) => p.id === b.id)?.peekState).toBe('canRequest')
    play(t, 'fold')
    expect(t.phase).toBe('result')
    checkBlocked(a)
    checkBlocked(c)
  })

  it('supports private direct board-card peeking after fold and during spectator play with side-bet lockout', () => {
    const t = new Table({ ...DEFAULT_RULES, sevenTwoBounty: 0, allowBoardPeek: true })
    const a = t.add({ name: '甲', joker: 'classic' })
    const b = t.add({ name: '乙', joker: 'classic' })
    const c = t.add({ name: '丙', joker: 'classic' })
    // 3-player deal order (dealer=0 -> SB=1, BB=2, BTN=0): 1,2,0, 1,2,0, burn(3c), flop(Ah Kh Qh), burn(4d), turn(Jh), burn(5s), river(Th)
    t.start(['As', 'Kd', 'Qd', 'Ac', 'Kc', 'Qc', '3c', 'Ah', 'Kh', 'Qh', '4d', 'Jh', '5s', 'Th'])
    expect(t.view(a.seat).revealStyle).toBeDefined()
    // Live player in active street cannot peek unrevealed board cards.
    expect(t.view(a.seat).canPeekBoard).toBeUndefined()
    expect(() => execute(t, a, 0, 0, { op: 'peekBoard', hand: t.hand, slot: 0 })).toThrow('仍在局中')

    // Seat 0 (甲) acts first preflop and folds -> now spectator! Can peek unrevealed board cards privately.
    play(t, 'fold')
    expect(t.view(a.seat).canPeekBoard).toBe(true)
    expect(t.view(a.seat).canSideBet).toBe(true)
    execute(t, a, 0, 0, { op: 'peekBoard', hand: t.hand, slot: 3 })
    // Only 甲 sees the peeked turn card (Jh); 乙 and 丙 never see it!
    expect(t.view(a.seat).boardPeeks).toMatchObject([{ slot: 3, card: 'Jh' }])
    expect(t.view(a.seat).effectLog?.at(-1)).toMatchObject({ title: '偷看公共牌', private: true, detail: '查看了第 4 张公共牌' })
    expect(t.view(b.seat).effectLog?.some((e) => e.title === '偷看公共牌')).toBeFalsy()
    expect(t.view(b.seat).boardPeeks).toBeUndefined()
    expect(t.view(c.seat).boardPeeks).toBeUndefined()
    // Having peeked an unrevealed board card locks 甲 out of side bets for this hand!
    expect(t.view(a.seat).canSideBet).toBeUndefined()
    expect(t.view(a.seat).sideBetBlockedReason).toBe('peeked')
    expect(() => execute(t, a, 0, 0, { op: 'sideBet', hand: t.hand, target: b.id, amount: 20 })).toThrow('看过')

    // Fold to end hand early -> all players can peek remaining unrevealed board cards privately.
    play(t, 'fold')
    expect(t.phase).toBe('result')
    expect(t.board).toEqual([])
    expect(t.view(b.seat).canPeekBoard).toBe(true)
    expect(t.view(c.seat).canPeekBoard).toBe(true)
    execute(t, b, 0, 0, { op: 'peekBoard', hand: t.hand, slot: 0 })
    execute(t, b, 0, 0, { op: 'peekBoard', hand: t.hand, slot: 4 })
    expect(t.view(b.seat).boardPeeks).toMatchObject([
      { slot: 0, card: 'Ah' },
      { slot: 4, card: 'Th' },
    ])
    // Still private to 乙!
    expect(t.view(c.seat).boardPeeks).toBeUndefined()
    // Board peek expires cleanly after 1000ms (BOARD_PEEK_MS).
    const startMs = Date.now()
    t.peekBoard(b, 1, startMs - 1001)
    expect(t.view(b.seat).boardPeeks?.some((pk) => pk.slot === 1)).toBeFalsy()
  })

  it('blocks board peeking after placing a side bet and prunes peeks once auto-dealt', () => {
    const t = new Table({ ...DEFAULT_RULES, sevenTwoBounty: 0, allowBoardPeek: true })
    const a = t.add({ name: '甲', joker: 'classic' })
    const b = t.add({ name: '乙', joker: 'classic' })
    t.add({ name: '丙', joker: 'classic' })
    t.start(['As', 'Kd', 'Qd', 'Ac', 'Kc', 'Qc', '3c', 'Ah', 'Kh', 'Qh', '4d', 'Jh', '5s', 'Th'])
    play(t, 'fold') // 甲 folds
    execute(t, a, 0, 0, { op: 'sideBet', hand: t.hand, target: b.id, amount: 20 })
    expect(t.view(a.seat).canPeekBoard).toBeUndefined()
    expect(() => execute(t, a, 0, 0, { op: 'peekBoard', hand: t.hand, slot: 0 })).toThrow('外围对赌')

    // Next hand: spectator peeks flop slot 0, then street advances -> peek is pruned because slot 0 is now on board.
    play(t, 'fold')
    t.start(['As', 'Kd', 'Qd', 'Ac', 'Kc', 'Qc', '3c', 'Ah', 'Kh', 'Qh', '4d', 'Jh', '5s', 'Th'])
    const first = t.current!
    play(t, 'fold')
    execute(t, first, 0, 0, { op: 'peekBoard', hand: t.hand, slot: 0 })
    expect(t.view(first.seat).boardPeeks).toMatchObject([{ slot: 0, card: 'Ah' }])
    play(t, 'call', 'check')
    expect(t.board).toEqual(['Ah', 'Kh', 'Qh'])
    expect(t.view(first.seat).boardPeeks).toBeUndefined()
    expect(() => execute(t, first, 0, 0, { op: 'peekBoard', hand: t.hand, slot: 0 })).toThrow('已翻开')
  })

  it('computes all-in live runout equities across streets and detects river-kill highlights', () => {
    const t = new Table({ ...DEFAULT_RULES, sevenTwoBounty: 0, stack: 1000 })
    t.add({ name: '甲', joker: 'classic' })
    t.add({ name: '乙', joker: 'classic' })
    // Seat 1 gets As Ad, Seat 0 gets Ks Kd.
    // Board: 2c 5h 9d | turn: 3s (KK has 2 outs: Kc, Kh -> ~5% equity!) | river: Kh (river kill!).
    t.start(['As', 'Ks', 'Ad', 'Kd', '4c', '2c', '5h', '9d', '6c', '3s', '7c', 'Kh'])
    play(t, 1000, 'call')
    expect(t.phase).toBe('result')
    const view = t.view(0)
    expect(view.runoutEquity?.fromBoard).toBe(0)
    expect(view.runoutEquity?.stages.map((s) => s.boardCount)).toEqual([0, 3, 4, 5])
    const turnStage = view.runoutEquity!.stages.find((s) => s.boardCount === 4)!
    expect(turnStage.outs?.[0]).toBe(2)
    expect(turnStage.equities[0]).toBeLessThanOrEqual(6)
    expect(turnStage.equities[1]).toBeGreaterThanOrEqual(94)
    expect(view.runoutEquity!.stages.at(-1)!.equities).toEqual({ 0: 100, 1: 0 })
    expect(view.highlight).toMatchObject({
      kind: 'riverKill',
      label: '绝境河杀',
      winnerSeat: 0,
      loserSeat: 1,
      outs: 2,
      riverCard: 'Kh',
    })
    // Loser of river kill gets tilt aura; winner gets chip leader crown.
    expect(view.players[0].leader).toBe(true)
    expect(view.players[1].aura).toBe('tilt')
  })

  it('tracks cross-hand chip leader, hot/blazing win streaks, and decaying tilt aura', () => {
    const t = new Table({ ...DEFAULT_RULES, sevenTwoBounty: 0, stack: 1000 })
    const a = t.add({ name: '甲', joker: 'classic' })
    const b = t.add({ name: '乙', joker: 'classic' })
    // Win 3 hands in a row for seat 0 (甲).
    for (let h = 1; h <= 3; h++) {
      t.start()
      if (t.actor === b.seat) play(t, 'fold')
      else play(t, 60, 'fold')
      const view = t.view(a.seat)
      expect(view.players[0].leader).toBe(true)
      if (h === 1) expect(view.players[0].aura).toBeUndefined()
      if (h === 2) expect(view.players[0]).toMatchObject({ aura: 'hot', winStreak: 2 })
      if (h === 3) expect(view.players[0]).toMatchObject({ aura: 'blazing', winStreak: 3 })
    }
    // Losing resets winStreak.
    t.start()
    if (t.actor === a.seat) play(t, 'fold')
    else play(t, 60, 'fold')
    expect(t.view(a.seat).players[0].winStreak).toBeUndefined()
  })

  it('enforces peek request permissions (reject, allow once, always auto-reveal, revoke) with strict privacy', () => {
    const t = new Table({ ...DEFAULT_RULES, sevenTwoBounty: 0 })
    const a = t.add({ name: '甲', joker: 'classic' })
    const b = t.add({ name: '乙', joker: 'classic' })
    const c = t.add({ name: '丙', joker: 'classic' })
    t.start(['As', 'Ks', 'Qs', 'Ad', 'Kd', 'Qd', '2c', '3h', '4d', '5s', '6c', '7h', '8d', '9s'])
    // Seat 0 (甲) is still live -> cannot request peek.
    expect(() => execute(t, a, 0, 0, { op: 'requestPeek', hand: t.hand, to: b.id })).toThrow('仍在局中')
    // Seat 0 folds -> now eliminated for this hand and can request peeks at B and C.
    play(t, 'fold')
    expect(t.view(a.seat).players[1].peekState).toBe('canRequest')
    expect(t.view(a.seat).players[2].peekState).toBe('canRequest')

    // Request peek at B and C.
    execute(t, a, 0, 0, { op: 'requestPeek', hand: t.hand, to: b.id })
    execute(t, a, 0, 0, { op: 'requestPeek', hand: t.hand, to: c.id })
    expect(t.view(a.seat).players[1].peekState).toBe('pending')
    const reqB = t.view(b.seat).peekRequests![0]
    const reqC = t.view(c.seat).peekRequests![0]
    expect(reqB.fromId).toBe(a.id)
    expect(t.view(b.seat).peekRequests).toHaveLength(1)
    expect(t.view(a.seat).peekRequests).toBeUndefined()

    // B rejects -> A sees rejected, cannot spam, still sees 0 cards of B.
    execute(t, b, 0, 0, { op: 'respondPeek', id: reqB.id, decision: 'reject' })
    expect(t.view(a.seat).players[1].peekState).toBe('rejected')
    expect(t.view(a.seat).players[1].cards).toEqual([])
    expect(() => execute(t, a, 0, 0, { op: 'requestPeek', hand: t.hand, to: b.id })).toThrow('已拒绝')

    // C chooses 'always' -> A immediately sees C's cards privately, B STILL sees 0 cards of C!
    execute(t, c, 0, 0, { op: 'respondPeek', id: reqC.id, decision: 'always' })
    expect(t.view(a.seat).players[2]).toMatchObject({ peekState: 'always', peeked: true, cards: c.cards })
    expect(t.view(b.seat).players[2].cards).toEqual([])
    expect(t.view(c.seat).players[0].peekAlwaysGranted).toBe(true)

    // Finish hand 1, start hand 2 -> while A is still live, C's cards remain hidden!
    play(t, 'fold')
    t.start()
    expect(t.view(a.seat).players[2].cards).toEqual([])
    // Once A folds in hand 2, A can either side-bet OR click instant peek (no popup needed on C!).
    while (t.actor !== a.seat) play(t, 'call')
    play(t, 'fold')
    expect(t.view(a.seat).players[2].peekState).toBe('canInstant')
    expect(t.view(a.seat).players[2].cards).toEqual([])
    execute(t, a, 0, 0, { op: 'requestPeek', hand: t.hand, to: c.id })
    expect(t.view(c.seat).peekRequests).toBeUndefined()
    expect(t.view(a.seat).players[2]).toMatchObject({ peekState: 'always', peeked: true, cards: c.cards })
    // C revokes 'always' -> next hand requires asking again.
    execute(t, c, 0, 0, { op: 'revokePeekAlways', viewerId: a.id })
    expect(t.view(c.seat).players[0].peekAlwaysGranted).toBeUndefined()
  })

  it('plans safe bot social reactions for throws, 7-2 auto-claim, and peek responses without bot loops', () => {
    const t = new Table(DEFAULT_RULES)
    const human = t.add({ name: '玩家', joker: 'classic' })
    const botA = t.add({ name: '黑桃七', joker: 'spade' }, true)
    const botB = t.add({ name: '月光', joker: 'moon' }, true)
    // Human throws bomb at botA -> botA reacts cleanly.
    const ev = t.throwItem(human, botA.id, 'bomb')
    const reactions = planThrowReaction(t, ev, () => 0.2)
    expect(reactions.length).toBeGreaterThan(0)
    expect(applyBotSocialAction(t, reactions[0])).toBe(true)
    // Bot throwing at another bot must NEVER trigger a chain reaction.
    const botEv = t.throwItem(botB, botA.id, 'snow')
    expect(planThrowReaction(t, botEv, () => 0.1)).toEqual([])

    // Bot fold-win with 7-2 schedules auto showHand to claim 7-2 bounty.
    // Dealer=0 -> deal order: seat 1 (botA), seat 2 (botB), seat 0 (human)...
    t.start(['7s', 'Ks', 'Qc', '2d', 'Kh', 'Qd', '3c', '4h', '5s', '6c', '8d', '9h', 'Ad', 'Ac'])
    play(t, 'fold', 60, 'fold') // human folds, botA raises with 7-2, botB folds -> botA wins!
    const resActions = planResultReactions(t, 1000, () => 0.3)
    expect(resActions[0]).toMatchObject({ kind: 'showHand', botId: botA.id, hand: t.hand })
    expect(applyBotSocialAction(t, resActions[0])).toBe(true)
    expect(t.bounty?.winnerId).toBe(botA.id)

    // Bot responds to peek request from folded human.
    t.start()
    while (t.actor !== human.seat) play(t, 'call')
    play(t, 'fold')
    const res = t.requestPeek(human, botA.id)!
    const peekActions = planPeekResponse(t, res.request!, () => 0.5)
    expect(peekActions[0]).toMatchObject({ kind: 'respondPeek', botId: botA.id, decision: 'allow' })
    expect(applyBotSocialAction(t, peekActions[0])).toBe(true)
    expect(t.view(human.seat).players[1].peeked).toBe(true)
  })

  it('runs Squid Game with stackable squids, last-zero settlement, and priority debt repayment on rebuy', () => {
    expect(DEFAULT_RULES.squidGame).toBe(true)
    const t = new Table({ ...DEFAULT_RULES, sevenTwoBounty: 0, stack: 1000, big: 20 })
    const a = t.add({ name: '甲', joker: 'classic' })
    const b = t.add({ name: '乙', joker: 'classic' })
    const c = t.add({ name: '丙', joker: 'classic' })
    expect(() => execute(t, b, a.seat, 0, { op: 'setSquidGame', enabled: false })).toThrow('仅房主')
    const totalStart = () => t.players.reduce((s, p) => s + p.chips, 0)
    const initialMoney = totalStart()

    // Helper: make target seat win the current hand by forcing the other two to fold.
    const winHand = (target: typeof a) => {
      t.start()
      while (!t.idle) {
        if (t.actor === target.seat) {
          const ch = t.choices()
          if (ch.canRaise) play(t, Math.min(ch.maxTo, Math.max(ch.minTo, 60)))
          else play(t, ch.call ? 'call' : 'check')
        } else {
          play(t, 'fold')
        }
      }
    }

    // Hand 1: A wins -> A:1, B:0, C:0 (2 zeros remain -> no settlement yet!)
    winHand(a)
    expect(t.view(a.seat).players.map((p) => p.squids ?? 0)).toEqual([1, 0, 0])
    expect(t.squidSettlement).toBeUndefined()
    expect(t.view(a.seat).squidDangerSeats).toEqual([1, 2])

    // Hand 2: A wins again -> A stacks 2 squids (still 2 zeros -> no settlement!)
    winHand(a)
    expect(t.view(a.seat).players.map((p) => p.squids ?? 0)).toEqual([2, 0, 0])
    expect(t.squidSettlement).toBeUndefined()

    // Hand 3: Set C short-stacked so C owes unpaid squid debt when B wins 1 squid (leaving only C at 0)!
    c.chips = 20
    const beforeSettleMoney = totalStart()
    winHand(b)
    // A had 2 squids (40), B had 1 squid (20) -> totalOwed = 60. C folded SB/BB leaving <= 20 chips -> owes debt!
    expect(t.squidSettlement).toBeDefined()
    expect(t.squidSettlement!.loserId).toBe(c.id)
    expect(t.squidSettlement!.totalOwed).toBe(60)
    expect(t.squidSettlement!.unpaid).toBeGreaterThan(0)
    expect(t.players.every((p) => p.squids === 0)).toBe(true)
    expect(totalStart()).toBe(beforeSettleMoney)

    const owedDebt = t.view(c.seat).players[2].squidDebt!
    expect(owedDebt).toBe(t.squidSettlement!.unpaid)
    const cChipsBeforeRebuy = c.chips
    const creditorsBefore = a.chips + b.chips

    // Rebuy for C (+1,000) MUST repay squid debt FIRST before crediting remaining chips to C!
    t.rebuy(c)
    expect(t.view(c.seat).players[2].squidDebt).toBeUndefined()
    expect(t.squidRepayment?.total).toBe(owedDebt)
    expect(c.chips).toBe(cChipsBeforeRebuy + t.rules.stack - owedDebt)
    expect(a.chips + b.chips).toBe(creditorsBefore + owedDebt)
    expect(totalStart()).toBe(beforeSettleMoney + t.rules.stack)
    expect(initialMoney).toBe(3000)
  })

  it('supports eliminated side-betting with 1 BB min, proportional payouts, refund on single-side, and strict peek exclusion', () => {
    const t = new Table({ ...DEFAULT_RULES, sevenTwoBounty: 0, squidGame: false, stack: 1000, big: 20 })
    const a = t.add({ name: '甲', joker: 'classic' })
    const b = t.add({ name: '乙', joker: 'classic' })
    const c = t.add({ name: '丙', joker: 'classic' })
    const d = t.add({ name: '丁', joker: 'classic' })
    const totalMoney = 4000

    // Hand 1: Dealer=0 -> UTG is seat 3 (丁)? Order after dealer 0: 1(SB), 2(BB), 3(UTG), 0(BTN).
    t.start()
    // Live player cannot side-bet.
    expect(() => execute(t, d, 0, 0, { op: 'sideBet', hand: t.hand, target: c.id, amount: 20 })).toThrow('仍在局中')
    // Seat 3 (丁) and Seat 0 (甲) fold -> 乙(1) & 丙(2) remain live!
    play(t, 'fold', 'fold')
    expect(t.view(d.seat).canSideBet).toBe(true)
    expect(t.view(a.seat).canSideBet).toBe(true)
    // Below 1 BB rejected.
    expect(() => execute(t, d, 0, 0, { op: 'sideBet', hand: t.hand, target: b.id, amount: 10 })).toThrow('最少')
    // D bets 60 on B, A bets 40 on C (total pool 100).
    execute(t, d, 0, 0, { op: 'sideBet', hand: t.hand, target: b.id, amount: 60 })
    execute(t, a, 0, 0, { op: 'sideBet', hand: t.hand, target: c.id, amount: 40 })
    // Side-bettor is locked out from peeking!
    expect(t.view(d.seat).players[1].peekState).toBe('lockedByBet')
    expect(() => execute(t, d, 0, 0, { op: 'requestPeek', hand: t.hand, to: b.id })).toThrow('外围对赌')

    // C folds -> B wins the hand -> D wins full 100 side-bet pool (+40 net), A loses 40 (-40 net)!
    play(t, 'call', 'fold')
    expect(t.phase).toBe('result')
    expect(t.sideBetResult?.status).toBe('settled')
    expect(t.sideBetResult?.totalPool).toBe(100)
    expect(d.sideBetNet).toBe(40)
    expect(a.sideBetNet).toBe(-40)
    expect(t.players.reduce((s, p) => s + p.chips, 0)).toBe(totalMoney)
    expect(t.history[0].players.reduce((s, p) => s + p.net, 0)).toBe(0)

    // Hand 2: Single-sided bet refunds, and peeking blocks side-betting!
    t.start()
    // First two actors fold.
    const first = t.current!
    play(t, 'fold')
    const second = t.current!
    play(t, 'fold')
    const liveOnes = t.players.filter((p) => !p.folded)
    // First requests & receives peek -> immediately blocked from side-betting!
    const req = t.requestPeek(first, liveOnes[0].id)!
    t.respondPeek(liveOnes[0], req.request!.id, 'allow')
    expect(t.view(first.seat).sideBetBlockedReason).toBe('peeked')
    expect(() => execute(t, first, 0, 0, { op: 'sideBet', hand: t.hand, target: liveOnes[0].id, amount: 20 })).toThrow('看过')
    // Second places a lone bet -> refunded cleanly when hand ends!
    const secondChipsBefore = second.chips
    execute(t, second, 0, 0, { op: 'sideBet', hand: t.hand, target: liveOnes[0].id, amount: 40 })
    play(t, 'fold')
    expect(t.sideBetResult?.status).toBe('refunded')
    expect(second.chips).toBe(secondChipsBefore)
    expect(t.players.reduce((s, p) => s + p.chips, 0)).toBe(totalMoney)
  })

  it('plans eliminated bot side bets opposing a human bet using public info only', () => {
    const t = new Table({ ...DEFAULT_RULES, sevenTwoBounty: 0, squidGame: false, stack: 1000, big: 20 })
    const h = t.add({ name: '玩家', joker: 'classic' })
    const b1 = t.add({ name: '黑桃七', joker: 'spade' }, true)
    t.add({ name: '月光', joker: 'moon' }, true)
    t.add({ name: '大橘', joker: 'honey' }, true)
    t.start()
    while (t.players.filter((p) => !p.folded).length > 2) {
      if (t.actor === h.seat || t.actor === b1.seat) play(t, 'fold')
      else play(t, 'call')
    }
    if (!h.folded) play(t, 'fold')
    const liveTargets = t.players.filter((p) => !p.folded)
    t.placeSideBet(h, liveTargets[0].id, 20)
    const actions = planBotSideBets(t, 'humanBet', () => 0.1)
    expect(actions[0]).toMatchObject({ kind: 'sideBet', targetId: liveTargets[1].id })
    expect(applyBotSocialAction(t, actions[0])).toBe(true)
    expect(t.sideBets).toHaveLength(2)
  })

  it('enforces no-rebuy elimination rules and removes busted bots from seats on the next hand', () => {
    const t = new Table({ ...DEFAULT_RULES, limit: 3, stack: 1000, big: 20, sevenTwoBounty: 0, squidGame: true }, { noRebuy: true })
    const hero = t.add({ name: '玩家', joker: 'classic' })
    const bot1 = t.add({ name: '黑桃七', joker: 'spade' }, true)
    const bot2 = t.add({ name: '月光', joker: 'moon' }, true)

    // Rebuy is strictly disallowed in no-rebuy practice mode.
    expect(() => t.rebuy(hero)).toThrow('不可补充筹码')

    const deck = (prefix: string[]) => [...prefix, ...shuffled().filter((c) => !prefix.includes(c))]
    // Hand 1: Hero (seat 0, As Ah) busts Bot1 (seat 1, Ks Kd) while Bot2 (seat 2, 7c 2d) folds.
    // Order from dealer (seat 0): bot1, bot2, hero.
    const deck1 = deck(['Ks', '7c', 'As', 'Kd', '2d', 'Ah', '5c', '3d', '8h', '9s', '6c', '4d', 'Tc', 'Jd'])
    t.start(deck1)
    // Preflop first actor is seat 0 (hero) -> all-in 1000
    t.move(hero.seat, { type: 'raise', to: 1000 })
    // Bot1 calls all-in, Bot2 folds
    t.move(bot1.seat, { type: 'call' })
    t.move(bot2.seat, { type: 'fold' })

    expect(t.phase).toBe('result')
    expect(bot1.chips).toBe(0)
    expect(hero.chips).toBe(2020)
    expect(bot2.chips).toBe(980)
    // End of Hand 1: Bot1 stays visible on the result screen with eliminated=true and logs elimination; fewer than 3 alive players clears squids.
    const hand1View = t.view(hero.seat)
    expect(hand1View.players.find((p) => p.id === bot1.id)?.eliminated).toBe(true)
    expect(hand1View.eliminatedPlayers).toBeUndefined()
    expect(hand1View.effectLog?.some((e) => e.title === '淘汰出局' && e.actor === bot1.name)).toBe(true)
    expect(hero.squids).toBe(0)
    expect(t.squidActive).toBe(false)
    // Next hand still schedules automatically since Hero + Bot2 remain alive.
    expect(t.nextHandDelay()).toBeGreaterThan(0)

    // Hand 2: Bot1 is removed from the table seats and archived in eliminatedPlayers (3 -> 2 players).
    // Even if Bot2 is below the normal botRebuyFloor, no auto-rebuy occurs.
    bot2.chips = 100
    hero.chips = 2900
    const deck2 = deck(['As', 'Ks', 'Ah', 'Kd', '5c', '3d', '8h', '9s', '6c', '4d', 'Tc', 'Jd'])
    t.start(deck2)
    expect(t.players.map((p) => p.id)).toEqual([hero.id, bot2.id])
    const hand2View = t.view(hero.seat)
    expect(hand2View.players).toHaveLength(2)
    expect(hand2View.players.some((p) => p.id === bot1.id)).toBe(false)
    expect(hand2View.eliminatedPlayers).toEqual([
      {
        id: bot1.id,
        name: bot1.name,
        joker: bot1.joker,
        seat: bot1.seat,
        hand: 1,
        handsPlayed: 1,
        sessionNet: -1000,
      },
    ])
    expect(bot2.chips + bot2.invested).toBe(100) // no auto-rebuy back to 1000!
    // Play out Hand 2: Bot2 goes all-in, Hero calls and wins all remaining chips!
    if (t.actor === bot2.seat) {
      t.move(bot2.seat, { type: 'raise', to: 100 })
      t.move(hero.seat, { type: 'call' })
    } else {
      t.move(hero.seat, { type: 'raise', to: 100 })
      t.move(bot2.seat, { type: 'call' })
    }

    expect(t.phase).toBe('result')
    expect(hero.chips).toBe(3000)
    expect(bot2.chips).toBe(0)
    expect(t.view(hero.seat).players.find((p) => p.id === bot2.id)?.eliminated).toBe(true)
    expect(t.eliminatedPlayers).toHaveLength(1)
    // Match is over: no next hand scheduled, start() rejected.
    expect(t.nextHandDelay()).toBe(0)
    expect(() => t.start()).toThrow('需要至少两位有筹码的玩家')
  })

  it('shrinks an 8-player practice table step by step as bots bust until heads-up victory', () => {
    const t = new Table({ ...DEFAULT_RULES, limit: 8, stack: 2000, big: 20, sevenTwoBounty: 0, squidGame: false }, { noRebuy: true })
    const hero = t.add({ name: '玩家', joker: 'classic' })
    const bots = Array.from({ length: 7 }, (_, i) =>
      t.add({ name: `陪练${i + 1}`, joker: 'spade' }, true),
    )
    const totalChips = 8 * 2000
    const finishByFolds = () => {
      while (!t.idle && t.current) {
        const cur = t.current
        if (cur === hero) {
          const ch = t.choices()
          t.move(cur.seat, ch.call ? { type: 'call' } : { type: 'check' })
        } else {
          t.move(cur.seat, { type: 'fold' })
        }
      }
    }

    // Hand 1: 8 players seated; eliminate bot 0 at hand end.
    t.start()
    expect(t.players).toHaveLength(8)
    finishByFolds()
    hero.chips += bots[0].chips
    bots[0].chips = 0

    // Hand 2: 7 players seated (1 eliminated); eliminate bots 1 & 2 simultaneously.
    t.start()
    expect(t.players).toHaveLength(7)
    expect(t.eliminatedPlayers.map((p) => p.id)).toEqual([bots[0].id])
    expect(t.players.reduce((s, p) => s + p.chips + p.invested, 0)).toBe(totalChips)
    finishByFolds()
    for (const b of [bots[1], bots[2]]) {
      hero.chips += b.chips
      b.chips = 0
    }

    // Hand 3: 5 players seated (3 eliminated); eliminate bots 3, 4, 5 to reach heads-up.
    t.start()
    expect(t.players).toHaveLength(5)
    expect(t.eliminatedPlayers.map((p) => p.id)).toEqual([bots[0].id, bots[1].id, bots[2].id])
    finishByFolds()
    for (const b of [bots[3], bots[4], bots[5]]) {
      hero.chips += b.chips
      b.chips = 0
    }

    // Hand 4: Heads-up (2 players seated: hero + bot 6); bust final bot for full sweep!
    t.start()
    expect(t.players.map((p) => p.id)).toEqual([hero.id, bots[6].id])
    expect(t.eliminatedPlayers).toHaveLength(6)
    finishByFolds()
    hero.chips += bots[6].chips
    bots[6].chips = 0
    expect(hero.chips).toBe(totalChips)
    expect(t.nextHandDelay()).toBe(0)
    expect(t.view(hero.seat).players.find((p) => p.id === bots[6].id)?.eliminated).toBe(true)
    expect(t.view(hero.seat).eliminatedPlayers).toHaveLength(6)
  })

  it('stops scheduling next hands when the human player busts in no-rebuy mode even if multiple bots remain', () => {
    const t = new Table({ ...DEFAULT_RULES, limit: 3, stack: 1000, big: 20, sevenTwoBounty: 0, squidGame: false }, { noRebuy: true })
    const hero = t.add({ name: '玩家', joker: 'classic' })
    const bot1 = t.add({ name: '黑桃七', joker: 'spade' }, true)
    const bot2 = t.add({ name: '月光', joker: 'moon' }, true)

    // Hero (7c 2d) loses all-in to Bot1 (As Ah), while Bot2 folds and keeps 980.
    const prefix = ['As', 'Ks', '7c', 'Ah', 'Qd', '2d', '5c', '3d', '8h', '9s', '6c', '4d', 'Tc', 'Jd']
    const deck = [...prefix, ...shuffled().filter((c) => !prefix.includes(c))]
    t.start(deck)
    t.move(hero.seat, { type: 'raise', to: 1000 })
    t.move(bot1.seat, { type: 'call' })
    t.move(bot2.seat, { type: 'fold' })

    expect(t.phase).toBe('result')
    expect(hero.chips).toBe(0)
    expect(bot1.chips).toBeGreaterThan(0)
    expect(bot2.chips).toBeGreaterThan(0)
    expect(t.view(hero.seat).players.find((p) => p.id === hero.id)?.eliminated).toBe(true)
    // Bots must NOT continue dealing hands once the human player has busted.
    expect(t.nextHandDelay()).toBe(0)
  })
})
