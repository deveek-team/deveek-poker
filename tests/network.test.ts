import { testToken } from './test-token'
import { afterAll, beforeAll, describe, it, expect } from 'vitest'
import { spawn, type ChildProcess } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { Client, type Room } from '@colyseus/sdk'
import { DEFAULT_JOKER, DEFAULT_RULES, MAX_SEATS, type Snapshot, type Command } from '@deveek/protocol'
import { BOT_PROFILES, botProfileByName } from '@deveek/poker-engine/command'

let proc: ChildProcess
const port = Number(process.env.TEST_PORT || 26579)
const client = () => new Client('http://127.0.0.1:' + port)
let serial = 0
const options = async (name = '客人' + ++serial) => ({
  profile: { name, joker: 'classic' },
  token: await testToken('http://127.0.0.1:' + port, name),
  rules: DEFAULT_RULES,
})
async function until(predicate: () => unknown) {
  for (let i = 0; i < 200; i++) {
    if (predicate()) return
    await delay(15)
  }
  throw new Error('等待房间消息超时')
}
class Guest {
  view!: Snapshot
  notice = ''
  constructor(public room: Room) {
    room.onMessage('snapshot', (s: Snapshot) => (this.view = s))
    room.onMessage('notice', (s: string) => (this.notice = s))
    this.send({ op: 'sync' })
  }
  send(msg: Command) {
    this.room.send('cmd', msg)
  }
}
beforeAll(async () => {
  proc = spawn(process.execPath, ['--import', 'tsx', 'apps/server/src/main.ts'], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), POKER_DB: ':memory:', DATABASE_URL: '' },
    stdio: 'inherit',
  })
  await until(() => proc.pid)
  for (let i = 0; i < 80; i++) {
    if (proc.exitCode !== null) throw new Error('服务端启动失败')
    if (
      await fetch('http://127.0.0.1:' + port + '/health')
        .then((r) => r.ok)
        .catch(() => false)
    )
      return
    await delay(50)
  }
  throw new Error('启动超时')
})
afterAll(() => {
  proc?.kill('SIGTERM')
})
describe('live rooms', () => {
  it('lets only the host fill free seats with distinct practice bots alongside real players', async () => {
    const host = new Guest(await client().create('poker', await options('黑桃七')))
    const code = host.room.roomId
    const guest = new Guest(await client().joinById(code, await options()))
    try {
      guest.send({ op: 'addBot' })
      await until(() => guest.notice)
      expect(guest.notice).toContain('仅房主')
      for (let i = 2; i < MAX_SEATS; i++) host.send({ op: 'addBot' })
      await until(() => guest.view?.players.length === MAX_SEATS)
      const bots = guest.view.players.filter((p) => p.bot)
      const allowedNames = new Set(BOT_PROFILES.map((p) => p.name))
      expect(bots).toHaveLength(MAX_SEATS - 2)
      expect(new Set(bots.map((p) => p.name)).size).toBe(MAX_SEATS - 2)
      expect(new Set(bots.map((p) => p.joker)).size).toBe(MAX_SEATS - 2)
      for (const bot of bots) {
        expect(bot.name).not.toBe('黑桃七')
        expect(allowedNames.has(bot.name)).toBe(true)
        expect(bot.joker).not.toBe(DEFAULT_JOKER)
        expect(botProfileByName(bot.name)?.joker).toBe(bot.joker)
      }
      host.send({ op: 'addBot' })
      await until(() => host.notice)
      expect(host.notice).toContain('房间已满')
      expect(host.view.players).toEqual(guest.view.players)
      await expect(client().joinById(code, await options())).rejects.toThrow(/房间已满/)

      host.send({ op: 'removeBot', seat: bots[0].seat })
      await until(() => guest.view.players.length === MAX_SEATS - 1)
      host.send({ op: 'addBot' })
      await until(() => guest.view.players.length === MAX_SEATS)
      const replacement = guest.view.players[bots[0].seat]
      expect(replacement.bot).toBe(true)
      expect(allowedNames.has(replacement.name)).toBe(true)
      expect(replacement.joker).not.toBe(DEFAULT_JOKER)
      expect(botProfileByName(replacement.name)?.joker).toBe(replacement.joker)
      expect(new Set(guest.view.players.filter((p) => p.bot).map((p) => p.joker)).size).toBe(MAX_SEATS - 2)
      host.send({ op: 'start' })
      await until(() => guest.view.phase === 'preflop')
      expect(guest.view.players.every((p) => p.status === 'playing')).toBe(true)
    } finally {
      await guest.room.leave()
      await host.room.leave()
    }
  })

  it('lets the same identity recover a dropped seat while its ticket is reserved', async () => {
    const user = { ...await options(), rules: { ...DEFAULT_RULES, limit: 2 } }
    let host = new Guest(await client().create('poker', user))
    const code = host.room.roomId
    const other = new Guest(await client().joinById(code, await options()))
    try {
      host.send({ op: 'start' })
      await until(() => host.view?.choices)
      const before = host.view
      host.room.reconnection.enabled = false
      await host.room.leave(false)
      await until(() => !other.view.players[0].online)
      expect(other.view.players[0].left).toBeUndefined()
      expect(other.view.departedPlayers).toBeUndefined()
      host = new Guest(await client().joinById(code, user))
      await until(() => host.view)
      expect(host.view.players).toEqual(before.players)
      expect(host.view.deadline).toBe(before.deadline)
      host.send({ op: 'move', hand: 1, turn: before.turn, move: { type: 'fold' } })
      await until(() => other.view.phase === 'result')
    } finally {
      await host.room.leave()
      await other.room.leave()
    }
  })
  it('reserves normalized usernames across rooms and restores only the same identity', async () => {
    const user = await options('月亮ABC')
    const host = new Guest(await client().create('poker', user))
    const code = host.room.roomId
    await until(() => host.view)
    await expect(client().create('poker', { ...user, token: '0'.repeat(64) })).rejects.toThrow(/重新登录/)
    await expect(client().joinById(code, user)).rejects.toThrow(/已在房间/)
    host.send({ op: 'addBot' })
    await until(() => host.view.players.length === 2)
    await host.room.leave()
    await expect(client().joinById(code, { ...user, token: '0'.repeat(64) })).rejects.toThrow(/重新登录/)
    const back = new Guest(await client().joinById(code, user))
    await until(() => back.view)
    expect(back.view.players).toEqual(host.view.players)
    expect(back.view.me).toBe(back.view.host)
    await back.room.leave()
  })
  it('skips absent players and keeps the original stack on return to a full table', async () => {
    const user = { ...await options(), rules: { ...DEFAULT_RULES, limit: 2 } }
    let host = new Guest(await client().create('poker', user))
    const code = host.room.roomId
    const other = new Guest(await client().joinById(code, await options()))
    try {
      host.send({ op: 'start' })
      await until(() => host.view?.choices)
      host.send({ op: 'sitOut', away: true })
      await until(() => other.view.phase === 'result')
      expect(other.view.players[0]).toMatchObject({ online: true, away: true, chips: 990 })
      expect(other.view.deadline).toBe(0)
      host.send({ op: 'sitOut', away: false })
      await until(() => other.view.deadline > 0)
      await host.room.leave()
      await until(() => other.view.host === other.view.me)
      expect(other.view.players[0]).toMatchObject({ left: true, handsPlayed: 1, sessionNet: -10 })
      expect(other.view.departedPlayers).toBeUndefined()
      host = new Guest(await client().joinById(code, user))
      await until(() => host.view)
      expect(host.view.players[0]).toMatchObject({ id: 0, seat: 0, chips: 990, away: false })
      expect(host.view.host).toBe(1)
      other.send({ op: 'lobby' })
      await until(() => host.view.phase === 'waiting')
      await host.room.leave()
      await until(() => other.view.players.length === 1)
      expect(other.view.departedPlayers).toEqual([{
        id: 0, name: user.profile.name, joker: user.profile.joker, bot: false, chips: 990, handsPlayed: 1, sessionNet: -10,
      }])
      host = new Guest(await client().joinById(code, user))
      await until(() => host.view)
      expect(host.view.players[0]).toMatchObject({ chips: 990, cards: [], handsPlayed: 1, sessionNet: -10 })
      expect(host.view.departedPlayers).toBeUndefined()
    } finally {
      await host.room.leave()
      await other.room.leave()
    }
  })
  it('requires a fresh host approval for every rebuy, including after a host change', async () => {
    const host = new Guest(await client().create('poker', await options()))
    const next = new Guest(await client().joinById(host.room.roomId, await options()))
    const guest = new Guest(await client().joinById(host.room.roomId, await options()))
    try {
      await until(() => guest.view)
      guest.send({ op: 'rebuy' })
      await until(() => host.view.pendingRebuys?.length === 1 && guest.view.rebuy)
      const first = host.view.pendingRebuys![0]
      expect(guest.view.rebuy).toEqual(first)
      expect(guest.view.pendingRebuys).toBeUndefined()
      expect(next.view.rebuy).toBeUndefined()
      guest.send({ op: 'rebuy' })
      await until(() => guest.notice.includes('重复'))
      guest.send({ op: 'reviewRebuy', id: first.id, approve: true })
      await until(() => guest.notice.includes('房主'))
      host.send({ op: 'reviewRebuy', id: first.id, approve: false })
      await until(() => guest.view.rebuy?.status === 'rejected')
      expect(guest.view.players[2].chips).toBe(DEFAULT_RULES.stack)
      guest.send({ op: 'rebuy' })
      next.send({ op: 'rebuy' })
      await until(() => host.view.pendingRebuys?.length === 2)
      await host.room.leave()
      await until(() => next.view.pendingRebuys?.length === 2)
      const id = next.view.pendingRebuys!.find((r) => r.playerId === first.playerId)!.id
      next.send({ op: 'reviewRebuy', id: first.id, approve: true })
      await until(() => next.notice.includes('失效'))
      expect(next.view.pendingRebuys).toHaveLength(2)
      next.send({ op: 'reviewRebuy', id, approve: true })
      await until(() => guest.view.rebuy?.status === 'credited')
      expect(guest.view.players.find((p) => p.seat === guest.view.me)?.chips).toBe(DEFAULT_RULES.stack * 2)
      next.notice = ''
      next.send({ op: 'reviewRebuy', id, approve: true })
      await until(() => next.notice.includes('失效'))
      expect(next.view.players.map((p) => p.chips)).toEqual([DEFAULT_RULES.stack, DEFAULT_RULES.stack * 2])
      await next.room.leave()
      await until(() => guest.view.host === guest.view.me)
      expect(guest.view.pendingRebuys).toEqual([])
    } finally {
      for (const g of [guest, next, host]) if (g.room.connection.isOpen) await g.room.leave()
    }
  })
  it('keeps a pending rebuy across reconnection but clears it when the seat is reused', async () => {
    const host = new Guest(await client().create('poker', await options()))
    let guest = new Guest(await client().joinById(host.room.roomId, await options()))
    try {
      await until(() => guest.view)
      guest.send({ op: 'rebuy' })
      await until(() => host.view.pendingRebuys?.length)
      const request = host.view.pendingRebuys![0]
      const token = guest.room.reconnectionToken
      guest.room.reconnection.enabled = false
      await guest.room.leave(false)
      await until(() => !host.view.players[1].online)
      guest = new Guest(await client().reconnect(token))
      await until(() => guest.view)
      expect(guest.view.rebuy).toEqual(request)
      await guest.room.leave()
      await until(() => host.view.players.length === 1)
      guest = new Guest(await client().joinById(host.room.roomId, await options()))
      await until(() => guest.view)
      expect(guest.view.rebuy).toBeUndefined()
      expect(host.view.pendingRebuys).toEqual([])
      host.send({ op: 'reviewRebuy', id: request.id, approve: true })
      await until(() => host.notice.includes('失效'))
      expect(host.view.players[1].chips).toBe(DEFAULT_RULES.stack)
    } finally {
      await guest.room.leave()
      await host.room.leave()
    }
  })
  it('credits an approved all-in player only after settlement and resumes automatic dealing', async () => {
    const host = new Guest(await client().create('poker', await options()))
    const guest = new Guest(await client().joinById(host.room.roomId, await options()))
    try {
      await until(() => guest.view)
      host.send({ op: 'start' })
      await until(() => host.view.phase === 'preflop')
      host.send({ op: 'move', hand: 1, turn: host.view.turn, move: { type: 'raise', to: DEFAULT_RULES.stack } })
      await until(() => guest.view.choices)
      const { turn, deadline, choices } = guest.view
      host.send({ op: 'rebuy' })
      await until(() => host.view.rebuy)
      host.send({ op: 'reviewRebuy', id: host.view.rebuy!.id, approve: true })
      await until(() => host.view.rebuy?.status === 'approved')
      expect(host.view.players[0]).toMatchObject({ chips: 0, status: 'allin' })
      expect(host.view).toMatchObject({ turn, deadline })
      expect(guest.view.choices).toEqual(choices)
      guest.send({ op: 'move', hand: 1, turn, move: { type: 'call' } })
      await until(() => host.view.phase === 'result')
      expect(host.view.rebuy?.status).toBe('credited')
      expect(host.view.players[0].chips).toBe(host.view.players[0].won + DEFAULT_RULES.stack)
      expect(host.view.amount).toBe(DEFAULT_RULES.stack * 2)
      expect(host.view.history[0].players.reduce((n, p) => n + p.net, 0)).toBe(0)
      if (host.view.players[1].chips === 0) {
        expect(host.view.deadline).toBe(0)
        guest.send({ op: 'rebuy' })
        await until(() => host.view.pendingRebuys?.length)
        host.send({ op: 'reviewRebuy', id: host.view.pendingRebuys![0].id, approve: true })
        await until(() => host.view.players[1].chips === DEFAULT_RULES.stack)
      }
      expect(host.view.deadline).toBeGreaterThan(host.view.now)
    } finally {
      await guest.room.leave()
      await host.room.leave()
    }
  })
  it('shares one next-hand deadline and cancels it when players leave or return to the lobby', async () => {
    const host = new Guest(await client().create('poker', await options()))
    const guest = new Guest(await client().joinById(host.room.roomId, await options()))
    let replacement: Guest | undefined
    try {
      await until(() => guest.view)
      guest.send({ op: 'setNextHandSeconds', seconds: 0 })
      await until(() => guest.notice)
      expect(guest.notice).toMatch('房主')
      host.send({ op: 'start' })
      await until(() => host.view?.phase === 'preflop')
      host.send({ op: 'move', hand: 1, turn: host.view.turn, move: { type: 'fold' } })
      await until(() => host.view.phase === 'result' && guest.view.phase === 'result')
      const deadline = host.view.deadline
      expect(deadline - host.view.now).toBeGreaterThan(3400)
      expect(deadline - host.view.now).toBeLessThanOrEqual(4000)
      expect(guest.view.deadline).toBe(deadline)
      host.send({ op: 'showHand', hand: 1 })
      await until(() => !host.view.canShowHand)
      expect(host.view.deadline).toBe(deadline)
      await guest.room.leave()
      await until(() => host.view.deadline === 0)
      await new Promise((r) => setTimeout(r, 1100))
      replacement = new Guest(await client().joinById(host.room.roomId, await options()))
      await until(() => host.view.deadline > deadline)
      expect(host.view.deadline - host.view.now).toBeGreaterThan(2400)
      expect(host.view.deadline - host.view.now).toBeLessThanOrEqual(3000)
      host.send({ op: 'lobby' })
      await until(() => host.view.phase === 'waiting')
      expect(host.view.deadline).toBe(0)
    } finally {
      await replacement?.room.leave()
      if (guest.room.connection.isOpen) await guest.room.leave()
      await host.room.leave()
    }
  })
  it('rejects room settings above the eight-seat limit', async () => {
    await expect(client().create('poker', {
      ...await options(),
      rules: { ...DEFAULT_RULES, limit: MAX_SEATS + 1 },
    })).rejects.toThrow()
  })
  it('runs a full table through four streets and agrees on every pot', async () => {
    const host = new Guest(await client().create('poker', await options()))
    const guests = [host]
    try {
      await until(() => host.view)
      for (let i = 1; i < MAX_SEATS; i++) guests.push(new Guest(await client().joinById(host.view.code, await options())))
      await until(() => host.view.players.length === MAX_SEATS)
      host.send({ op: 'start' })
      await until(() => guests.every((g) => g.view?.phase === 'preflop'))
      let actions = 0
      while (host.view.phase !== 'result') {
        const { actor, hand, turn } = host.view
        const guest = guests.find((g) => g.view.me === actor)!
        await until(() => guest.view.turn === turn)
        const type = guest.view.choices!.call > 0 ? 'call' : 'check'
        guest.send({ op: 'move', hand, turn, move: { type } })
        await until(() => host.view.turn !== turn)
        if (++actions > MAX_SEATS * 4) throw new Error('extra betting round')
      }
      await until(() => guests.every((g) => g.view.phase === 'result'))
      expect(actions).toBe(MAX_SEATS * 4)
      for (const g of guests) {
        expect(g.view.amount).toBe(MAX_SEATS * DEFAULT_RULES.big)
        expect(g.view.board).toEqual(host.view.board)
        expect(g.view.pots).toEqual(host.view.pots)
        expect(g.view.players).toEqual(host.view.players)
        expect(new Set([...g.view.board, ...g.view.players.flatMap((p) => p.cards)]).size).toBe(MAX_SEATS * 2 + 5)
        expect(g.view.players.reduce((total, p) => total + p.chips, 0)).toBe(MAX_SEATS * DEFAULT_RULES.stack)
      }
    } finally {
      for (const g of guests) await g.room.leave()
    }
  })
  it('automatically restores a connection lost just after joining', async () => {
    const g = new Guest(await client().create('poker', await options()))
    g.room.reconnection.minUptime = 0
    g.room.reconnection.minDelay = 100
    const before = g.room.reconnectionToken
    let restored = false
    g.room.onReconnect(() => {
      restored = true
      g.send({ op: 'sync' })
    })
    try {
      await until(() => g.view)
      const seat = g.view.me
      void g.room.leave(false)
      await until(() => restored && g.view.players[0].online)
      expect(g.view.me).toBe(seat)
      expect(g.room.reconnectionToken).not.toBe(before)
    } finally {
      await g.room.leave()
    }
  })
  it('seats eight, isolates hole cards and transfers host', async () => {
    const first = new Guest(await client().create('poker', await options()))
    const guests = [first]
    try {
      await until(() => first.view)
      expect(first.view.code).toMatch(/^\d{6}$/)
      for (let i = 1; i < MAX_SEATS; i++) guests.push(new Guest(await client().joinById(first.view.code, await options())))
      await until(() => first.view.players.length === MAX_SEATS)
      await expect(client().joinById(first.view.code, await options())).rejects.toThrow()
      guests[1].send({ op: 'start' })
      await until(() => guests[1].notice)
      expect(guests[1].notice).toMatch('房主')
      first.send({ op: 'start' })
      await until(() => guests.every((g) => g.view?.phase === 'preflop'))
      const seen = new Set<string>()
      for (const g of guests) {
        const v = g.view
        const cards = v.players.flatMap((p) => p.cards)
        expect(cards.length).toBe(2)
        expect(v.players.find((p) => p.seat === v.me)?.cards).toEqual(cards)
        for (const c of cards) seen.add(c)
      }
      expect(seen.size).toBe(MAX_SEATS * 2)
      const v = first.view
      const actor = guests[v.actor]
      actor.send({ op: 'move', hand: v.hand, turn: v.turn - 1, move: { type: 'fold' } })
      await until(() => actor.notice)
      expect(actor.view.turn).toBe(v.turn)
      for (let i = 0; i < MAX_SEATS - 1; i++) {
        const v = first.view
        guests[v.actor].send({ op: 'move', hand: v.hand, turn: v.turn, move: { type: 'fold' } })
        await until(() => first.view.turn !== v.turn)
      }
      expect(first.view.phase).toBe('result')
      expect(first.view.history).toHaveLength(1)
      await first.room.leave()
      guests.shift()
      await until(() => guests[0].view.host === guests[0].view.me)
      guests[0].send({ op: 'lobby' })
      await until(() => guests[0].view.players.length === MAX_SEATS - 1)
    } finally {
      for (const g of guests) await g.room.leave()
    }
  })
  it('preserves the seat, deadline and own cards across a disconnect', async () => {
    const g = new Guest(await client().create('poker', await options()))
    let next: Guest | undefined
    try {
      g.send({ op: 'addBot' })
      g.send({ op: 'start' })
      await until(() => g.view?.phase === 'preflop')
      const token = g.room.reconnectionToken
      const view = g.view
      g.room.reconnection.enabled = false
      await g.room.leave(false)
      await delay(80)
      next = new Guest(await client().reconnect(token))
      await until(() => next?.view)
      expect(next.view.me).toBe(view.me)
      expect(next.view.players[0].cards).toEqual(view.players[0].cards)
      expect(next.view.deadline).toBe(view.deadline)
      expect(next.view.players[0].online).toBe(true)
    } finally {
      await (next ?? g).room.leave()
    }
  })
})
