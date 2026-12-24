import { testToken } from '../tests/test-token.ts'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { strict as assert } from 'node:assert'
import { setTimeout as delay } from 'node:timers/promises'
import { Client } from '@colyseus/sdk'

const cwd = mkdtempSync(join(tmpdir(), 'deveek-test-'))
execFileSync('unzip', ['-q', 'release/LuluPoker.zip', '-d', cwd])
const url = 'http://127.0.0.1:26581'
const proc = spawn(process.execPath, ['LuluPoker/start.mjs'], {
  env: { PATH: process.env.PATH, PORT: '26581' },
  cwd,
  stdio: 'inherit',
})
const end = once(proc, 'exit')
async function until(check) {
  for (let i = 0; i < 100; i++) {
    if (proc.exitCode !== null) throw new Error('portable server quit')
    if (await check()) return
    await delay(60)
  }
  throw new Error('timeout')
}
try {
  await until(() =>
    fetch(url + '/health')
      .then((r) => r.ok)
      .catch(() => false),
  )
  assert.match(await (await fetch(url)).text(), /Lulu Poker/)
  const r = await new Client(url).create('poker', { token: await testToken(url, 'test_0001'), profile: { name: 'test_0001', joker: 'classic' } })
  let current
  r.onMessage('snapshot', (v) => (current = v))
  const g = await new Client(url).joinById(r.roomId, { token: await testToken(url, 'test_0002'), profile: { name: 'test_0002', joker: 'gold' } })
  g.onMessage('snapshot', () => {})
  r.send('cmd', { op: 'start' })
  await until(() => current?.phase === 'preflop')
  assert.equal(current.players[1].cards.length, 0)
  r.send('cmd', { op: 'move', hand: current.hand, turn: current.turn, move: { type: 'fold' } })
  await until(() => current.phase === 'result')
  assert.equal(current.history[0].players[1].net, 10)
  await r.leave()
  await g.leave()
  console.log('Standalone archive verified over HTTP and WebSocket')
} finally {
  proc.kill('SIGTERM')
  await end
}
