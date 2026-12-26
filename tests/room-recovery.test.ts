import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Client, type Room } from '@colyseus/sdk'
import { DEFAULT_RULES, type Command, type Snapshot } from '@deveek/protocol'
import { expect, it, vi } from 'vitest'
import { testToken } from './test-token'

class Guest {
  view!: Snapshot
  constructor(private room: Room) {
    room.reconnection.enabled = false
    room.onMessage('snapshot', (view: Snapshot) => (this.view = view))
    this.send({ op: 'sync' })
  }
  send(command: Command) {
    this.room.send('cmd', command)
  }
  fold() {
    const { hand, turn, me, actor } = this.view
    expect(actor).toBe(me)
    this.send({ op: 'move', hand, turn, move: { type: 'fold' } })
  }
}

const until = (condition: () => unknown) =>
  vi.waitFor(() => expect(condition()).toBeTruthy(), { timeout: 6000, interval: 15 })

async function stop(child: ChildProcess, signal: 'SIGKILL' | 'SIGTERM') {
  expect(child.exitCode).toBeNull()
  expect(child.signalCode).toBeNull()
  const exited = once(child, 'exit')
  child.kill(signal)
  const timeout = setTimeout(() => child.kill('SIGKILL'), 5000)
  const [code, reason] = await exited
  clearTimeout(timeout)
  if (signal === 'SIGTERM') expect(code).toBe(0)
  else expect(reason).toBe(signal)
}

it.each([
  { mode: 'classic', signal: 'SIGKILL' },
  { mode: 'skills', signal: 'SIGTERM' },
] as const)(
  'recovers the settled $mode table by code after $signal during the next hand',
  async ({ mode, signal }) => {
    const probe = createServer().listen(0, '127.0.0.1')
    await once(probe, 'listening')
    const { port } = probe.address() as AddressInfo
    await new Promise<void>((resolve) => probe.close(() => resolve()))
    const url = 'http://127.0.0.1:' + port
    const client = () => new Client(url)
    const directory = mkdtempSync(join(tmpdir(), 'poker-recovery-'))
    const db = join(directory, 'poker.sqlite')
    let child: ChildProcess | undefined
    async function startServer() {
      const server = spawn(process.execPath, ['--import', 'tsx', 'apps/server/src/main.ts'], {
        env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), POKER_DB: db, DATABASE_URL: '' },
        stdio: ['ignore', 'pipe', 'inherit'],
      })
      child = server
      let started = false
      server.stdout.on('data', (chunk) => {
        if (String(chunk).includes(url)) started = true
      })
      await until(() => started)
      return server
    }
    try {
      const first = await startServer()
      const auth = async (name: string) => ({
        profile: { name, joker: 'classic' },
        token: await testToken(url, name),
      })
      const [a, b] = await Promise.all([auth('test_9401'), auth('test_9402')])
      const rules = {
        ...DEFAULT_RULES,
        mode,
        limit: 3,
        nextHandSeconds: 0,
        sevenTwoBounty: 0,
        squidGame: false,
      }
      const original = await client().create('poker', { ...a, rules })
      const code = original.roomId
      expect(code).toMatch(/^\d{6}$/)
      let host = new Guest(original)
      let guest = new Guest(await client().joinById(code, b))
      const both = (check: (v: Snapshot) => boolean) =>
        until(() => [host, guest].every((g) => g.view && check(g.view)))
      await both((v) => v.players.length === 2)
      host.send({ op: 'start' })
      if (mode === 'skills') {
        await both((v) => !!v.draft?.options.length)
        for (const g of [host, guest])
          g.send({ op: 'selectJoker', turn: g.view.turn, joker: g.view.draft!.options[0] })
      }
      await both((v) => v.phase === 'preflop')
      host.fold()
      await both((v) => v.phase === 'result')
      guest.send({ op: 'rebuy' })
      await until(() => host.view.pendingRebuys?.length)
      host.send({ op: 'reviewRebuy', id: host.view.pendingRebuys![0].id, approve: true })
      await both((v) => v.players[1].chips === 2010)
      guest.send({ op: 'giftChips', turn: guest.view.turn, to: host.view.players[0].id, amount: 17 })
      await both((v) => v.players[0].chips === 1007)
      const { history, players } = host.view
      const seats = players.map(({ id, name, seat, chips, joker }) => ({ id, name, seat, chips, joker }))
      expect(history).toHaveLength(1)
      host.send({ op: 'start' })
      await both((v) => v.hand === 2 && v.phase === 'preflop')
      const afterBlind = host.view.players[0].chips
      host.send({ op: 'giftChips', turn: host.view.turn, to: seats[1].id, amount: 9 })
      await both((v) => v.players[0].chips === afterBlind - 9)
      seats[0].chips -= 9
      seats[1].chips += 9

      // Keep both sockets live. The gift survives but hand two's blinds must roll back.
      await stop(first, signal)
      await startServer()
      const newcomer = await auth('test_9403')
      await expect(client().joinById(code, newcomer)).rejects.toThrow(/原玩家/)
      host = new Guest(await client().joinById(code, a))
      await until(() => host.view)
      expect(host.view).toMatchObject({ code, me: 0, host: 0, hand: 1, phase: 'waiting', deadline: 0 })
      expect(host.view.players[1].online).toBe(false)
      await expect(client().joinById(code, { ...b, token: a.token })).rejects.toThrow(/重新登录/)
      const extraRoom = await client().joinById(code, newcomer)
      const extra = new Guest(extraRoom)
      await until(() => extra.view)
      expect(extra.view).toMatchObject({ me: 2, host: 0 })
      expect(extra.view.players[1]).toMatchObject({ ...seats[1], online: false })
      await extraRoom.leave()
      await until(() => host.view.players.length === 2)
      guest = new Guest(await client().joinById(code, b))
      await both((v) => v.players.length === 2 && v.players.every((p) => p.online))
      expect(guest.view.me).toBe(1)
      for (const { view } of [host, guest]) {
        expect(view).toMatchObject({ code, rules, players: seats, history, board: [], phase: 'waiting' })
        expect(view.players.flatMap((p) => p.cards)).toEqual([])
      }
      host.send({ op: 'start' })
      await both((v) => v.hand === 2 && v.phase === 'preflop')
      for (const { view } of [host, guest]) {
        expect(view.players[view.me].cards).toHaveLength(2)
        expect(view.players[1 - view.me].cards).toEqual([])
      }
      guest.fold()
      await both((v) => v.phase === 'result' && v.history.length === 2)
      const archive = new DatabaseSync(db, { readOnly: true })
      try {
        const rows = archive.prepare('SELECT game_id, hand_no FROM hands ORDER BY hand_no').all()
        expect(rows.map((row) => row.hand_no)).toEqual([1, 2])
        expect(rows[0].game_id).toBe(rows[1].game_id)
      } finally {
        archive.close()
      }
    } finally {
      if (child?.exitCode === null && child.signalCode === null) await stop(child, 'SIGKILL')
      rmSync(directory, { recursive: true, force: true })
    }
  },
)
