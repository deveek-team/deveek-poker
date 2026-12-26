import { testToken } from '../tests/test-token.ts'
import { execFileSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { strict as assert } from 'node:assert'
import { Client } from '@colyseus/sdk'

const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim()
const name = 'deveek-local-check-' + process.pid
const id = docker(
  'run',
  '--rm',
  '--detach',
  '--name',
  name,
  '-p',
  '127.0.0.1::2567',
  process.env.POKER_IMAGE || 'deveek-poker-poker',
)
async function until(fn) {
  for (let i = 0; i < 100; i++) {
    if (await fn()) return
    await delay(80)
  }
  throw new Error('smoke test timeout')
}
try {
  const address = 'http://' + docker('port', id, '2567/tcp')
  await until(() =>
    fetch(address + '/health')
      .then((r) => r.ok)
      .catch(() => false),
  )
  assert.match(await (await fetch(address)).text(), /Lulu Poker/)
  const host = await new Client(address).create('poker', { token: await testToken(address, 'test_0001'), profile: { name: 'test_0001', joker: 'mint' } })
  let state
  host.onMessage('snapshot', (s) => (state = s))
  const guest = await new Client(address).joinById(host.roomId, { token: await testToken(address, 'test_0002'), profile: { name: 'test_0002', joker: 'gold' } })
  guest.onMessage('snapshot', () => {})
  host.send('cmd', { op: 'start' })
  await until(() => state?.phase === 'preflop')
  assert.equal(state.me, state.actor)
  host.send('cmd', { op: 'move', hand: state.hand, turn: state.turn, move: { type: 'fold' } })
  await until(() => state.phase === 'result')
  assert.equal(state.history[0].amount, 20)
  const saved = JSON.parse(
    docker(
      'exec',
      id,
      'node',
      '-e',
      `
    const db=new (require('node:sqlite').DatabaseSync)('/game/data/poker.sqlite',{readOnly:true})
    const row=db.prepare('select summary,room_id,state from hands join room_snapshots using(game_id)').get()
    console.log(JSON.stringify({ hand: JSON.parse(row.summary), room: row.room_id, table: JSON.parse(row.state).table }))
  `,
    ),
  )
  assert.equal(saved.room, host.roomId)
  assert.deepEqual(saved.hand, state.history[0])
  assert.deepEqual(saved.table.history, [saved.hand])
  assert.deepEqual(saved.table.players.map((p) => p.chips), state.players.map((p) => p.chips))
  assert.ok(!JSON.stringify(saved).match(/"cards"|"deck"|"token"/))
  await guest.leave()
  await host.leave()
  console.log('Container HTTP + WebSocket + SQLite results and room checkpoint verified')
} catch (e) {
  console.error(docker('logs', id))
  throw e
} finally {
  docker('stop', '--time', '4', id)
}
