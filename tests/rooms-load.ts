import { testToken } from './test-token'
import { spawn } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { Client, type Room } from '@colyseus/sdk'
import { DEFAULT_RULES, MAX_SEATS, JOKERS, type Snapshot, type Move, type Command } from '@deveek/protocol'

const rooms = Number(process.env.ROOMS || 50)
const rounds = Number(process.env.ROUNDS || 12)
const port = Number(process.env.LOAD_PORT || 26581)
assert(Number.isInteger(rooms) && rooms > 0 && rooms <= 60)
assert(Number.isInteger(rounds) && rounds > 0 && rounds <= 20)
const url = 'http://127.0.0.1:' + port
const client = () => new Client(url)
const directory = mkdtempSync(join(tmpdir(), 'deveek-test-'))
const db = join(directory, 'results.sqlite')
const start = Date.now()
let snapshots = 0,
  actions = 0,
  reconnects = 0
const latencies: number[] = []
const loadName = (index: number, n: number) => 'test_' + (5000 + index * MAX_SEATS + n)
const options = async (index: number, n: number) => ({
  token: await testToken(url, loadName(index, n)),
  profile: { name: loadName(index, n), joker: JOKERS[n].id },
  // The load driver explicitly starts each hand after all tables finish.
  rules: { ...DEFAULT_RULES, nextHandSeconds: 0 },
})
const service = spawn(process.execPath, ['apps/server/dist/main.mjs'], {
  env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), POKER_DB: db, DATABASE_URL: '' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const exited = once(service, 'exit')
let started = false
service.stdout.on('data', (msg) => {
  if (String(msg).includes(url)) started = true
})
const problems: string[] = []
async function until(fn: () => unknown, where: string) {
  const limit = Date.now() + 15000
  while (!fn()) {
    if (problems.length) throw Error(problems[0])
    if (service.exitCode !== null || Date.now() > limit) throw Error(where + ' timed out')
    await delay(5)
  }
}
class Player {
  view!: Snapshot
  ended = false
  constructor(
    public room: Room,
    public index: number,
  ) {
    room.reconnection.enabled = false
    room.onMessage('notice', (msg: string) => problems.push(msg))
    room.onMessage('snapshot', (v: Snapshot) => {
      snapshots++
      if (v.code !== room.roomId || v.players.some((p) => p.name !== loadName(index, p.seat)))
        problems.push('wrong table')
      if (v.phase !== 'result' && v.players.some((p) => p.seat !== v.me && (p.cards.length || p.rank)))
        problems.push('unexpected private hand')
      if (
        v.phase === 'result' &&
        v.players.some((p) => p.status === 'folded' && p.seat !== v.me && p.cards.length)
      )
        problems.push('folded hand visible')
      this.view = v
    })
    room.onLeave(() => {
      if (!this.ended) problems.push('unexpected disconnection')
    })
    this.send({ op: 'sync' })
  }
  send(command: Command) {
    this.room.send('cmd', command)
  }
  async close(consent = true) {
    this.ended = true
    await this.room.leave(consent)
  }
}
const games: Player[][] = Array.from({ length: rooms }, () => [])
async function fill(g: Player[], i: number) {
  g.push(new Player(await client().create('poker', await options(i, 0)), i))
  for (let seat = 1; seat < MAX_SEATS; seat++) {
    g.push(new Player(await client().joinById(g[0].room.roomId, await options(i, seat)), i))
  }
  await until(() => g.every((p) => p.view?.players.length === MAX_SEATS), 'join')
  assert.equal(new Set(g.map((p) => p.view.me)).size, MAX_SEATS)
  assert.deepEqual(
    g[0].view.players.map((p) => p.joker),
    g.map((_, seat) => JOKERS[seat].id),
  )
}
async function reconnect(g: Player[], i: number) {
  const index = i % MAX_SEATS
  const prev = g[index]
  const before = prev.view
  const again = prev.room.reconnectionToken
  await prev.close(false)
  const watcher = g[(index + 1) % MAX_SEATS]
  await until(() => !watcher.view.players[index].online, 'drop')
  const replacement = new Player(await client().reconnect(again), i)
  g[index] = replacement
  await until(() => replacement.view?.players[index].online && watcher.view.players[index].online, 'rejoin')
  assert.equal(replacement.view.me, before.me)
  assert.equal(replacement.view.deadline, before.deadline)
  assert.equal(replacement.view.turn, before.turn)
  assert.deepEqual(replacement.view.players[index], before.players[index])
  reconnects++
}
async function play(g: Player[], index: number, hand: number) {
  g[0].send({ op: 'start' })
  await until(() => g.every((p) => p.view.hand === hand && p.view.phase === 'preflop'), 'deal')
  assert.equal(new Set(g.flatMap((p) => p.view.players.flatMap((q) => q.cards))).size, MAX_SEATS * 2)
  if (hand === 1) await reconnect(g, index)
  const host = g[0]
  let steps = 0
  while (host.view.phase !== 'result') {
    const { turn, actor } = host.view
    const current = g[actor]
    await until(() => current.view.turn === turn, 'action owner')
    const choices = current.view.choices!
    const move: Move =
      hand % 3 === 0
        ? { type: 'fold' }
        : hand % 3 === 2 && steps === 0
          ? { type: 'raise', to: 40 }
          : { type: choices.call ? 'call' : 'check' }
    const at = performance.now()
    current.send({ op: 'move', turn, hand, move })
    await until(() => g.every((p) => p.view.turn > turn), 'broadcast')
    latencies.push(performance.now() - at)
    actions++
    assert(++steps <= MAX_SEATS * 4)
  }
  assert.equal(steps, hand % 3 === 0 ? MAX_SEATS - 1 : MAX_SEATS * 4)
  const summary = host.view.history[0]
  assert.equal(summary.amount, hand % 3 === 0 ? 20 : MAX_SEATS * (hand % 3 === 2 ? 40 : 20))
  for (const guest of g) {
    const v = guest.view
    assert.deepEqual(v.history[0], summary)
    assert.deepEqual(v.board, host.view.board)
    assert.deepEqual(v.pots, host.view.pots)
    assert.equal(
      v.players.reduce((s, p) => s + p.chips, 0),
      MAX_SEATS * DEFAULT_RULES.stack,
    )
    assert.equal(v.players.flatMap((p) => p.cards).length, hand % 3 === 0 ? 2 : MAX_SEATS * 2)
    if (hand % 3 !== 0) assert.deepEqual(v.players, host.view.players)
  }
}
try {
  await until(() => started, 'server')
  await Promise.all(games.map(fill))
  assert.equal(new Set(games.map((g) => g[0].view.code)).size, rooms)
  const joinedMs = Date.now() - start
  for (let n = 1; n <= rounds; n++) {
    // Model several consecutive hands without exceeding the normal per-player send limit.
    const at = Date.now()
    await Promise.all(games.map((g, i) => play(g, i, n)))
    if (n !== rounds) await delay(Math.max(0, 1050 - (Date.now() - at)))
  }
  assert.deepEqual(problems, [])
  const archive = new DatabaseSync(db, { readOnly: true })
  const entries = archive.prepare('SELECT game_id, hand_no, summary FROM hands').all()
  archive.close()
  assert.equal(entries.length, rooms * rounds)
  assert.equal(new Set(entries.map((r) => r.game_id)).size, rooms)
  const saved = new Set(entries.map((r) => String(r.summary)))
  for (const g of games) for (const hand of g[0].view.history) assert(saved.has(JSON.stringify(hand)))
  latencies.sort((a, b) => a - b)
  const pct = (p: number) => Math.round(latencies[Math.ceil(p * latencies.length) - 1])
  const stats = {
    rooms,
    clients: rooms * MAX_SEATS,
    rounds,
    hands: rounds * rooms,
    actions,
    snapshots,
    reconnects,
    archived: entries.length,
    joinedMs,
    elapsedMs: Date.now() - start,
    allClientsMs: { p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), max: pct(1) },
  }
  mkdirSync('release/verification', { recursive: true })
  writeFileSync('release/verification/rooms-load.json', JSON.stringify(stats, null, 2))
  console.log(stats)
} finally {
  await Promise.allSettled(
    games
      .flat()
      .filter((p) => !p.ended)
      .map((p) => p.close()),
  )
  service.kill('SIGTERM')
  await exited
  rmSync(directory, { recursive: true, force: true })
}
