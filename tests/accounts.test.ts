import { expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isTestUser } from '@deveek/protocol'
import { archive } from '../apps/server/src/archive'

it('resolves concurrent registrations by normalized name and issues independent sessions', async () => {
  const db = await archive('', ':memory:')
  try {
    const credentials = [
      { name: '月亮ABC', password: 'first' },
      { name: ' 月亮ａｂｃ ', password: 'second' },
    ]
    const results = await Promise.all(credentials.map((c) => db.login(c)))
    expect(results.filter((r) => r === 'invalid')).toHaveLength(1)
    const index = results.findIndex((r) => typeof r === 'object')
    const first = results[index]
    const second = await db.login({ ...credentials[index], name: '月亮abc' })
    if (typeof first === 'string' || typeof second === 'string') throw Error('Login failed')
    expect(first.token).not.toBe(second.token)
    expect(await db.verify({ ...first, name: '另一位玩家' })).toBe(false)
    await db.logout(first)
    expect(await db.verify(first)).toBe(false)
    expect(await db.verify(second)).toBe(true)
  } finally {
    await db.close()
  }
})

it('requires the original device key once, persists login across restarts and rejects expired sessions', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'poker-accounts-'))
  const path = join(dir, 'old.sqlite')
  const legacyKey = 'a'.repeat(32)
  const credentials = { name: '星星', password: 'the password' }
  const old = new DatabaseSync(path)
  old.exec('CREATE TABLE poker_users (username TEXT PRIMARY KEY, key_hash TEXT NOT NULL)')
  old
    .prepare('INSERT INTO poker_users VALUES (?,?)')
    .run(credentials.name, createHash('sha256').update(legacyKey).digest('hex'))
  old.close()
  let db = await archive('', path)
  try {
    expect(await db.login(credentials)).toBe('legacy')
    const session = await db.login({ ...credentials, legacyKey, joker: 'prism' })
    if (typeof session === 'string') throw Error('Migration failed')
    await db.close()
    db = await archive('', path)
    expect(await db.verify(session)).toBe(true)
    expect(await db.login({ ...credentials, password: 'different', legacyKey, joker: 'moon' })).toBe('invalid')
    expect(await db.login(credentials)).toHaveProperty('joker', 'prism')
    const saved = new DatabaseSync(path)
    expect(saved.prepare('SELECT key_hash FROM poker_users').get()?.key_hash).not.toContain(
      credentials.password,
    )
    expect(
      saved.prepare('SELECT token_hash FROM poker_sessions WHERE token_hash=?').get(session.token),
    ).toBeUndefined()
    saved.exec('UPDATE poker_sessions SET expires_at=0')
    saved.close()
    expect(await db.verify(session)).toBe(false)
  } finally {
    await db.close()
    rmSync(dir, { recursive: true })
  }
})

it('identifies test accounts by naming pattern and database flag', async () => {
  expect(isTestUser('test_0001')).toBe(true)
  expect(isTestUser('TEST_9999')).toBe(true)
  expect(isTestUser('test_42')).toBe(false)
  expect(isTestUser('test_abcd')).toBe(false)

  const dir = mkdtempSync(join(tmpdir(), 'poker-test-accounts-'))
  const file = join(dir, 'db.sqlite')
  const db = await archive('', file)
  try {
    const testSession = await db.login({ name: 'test_0001', password: 'pw' })
    const normalSession = await db.login({ name: '普通玩家', password: 'pw' })
    if (typeof testSession === 'string' || typeof normalSession === 'string') {
      throw Error('Login failed')
    }
    expect(testSession.isTest).toBe(true)
    expect(normalSession.isTest).toBe(false)

    const raw = new DatabaseSync(file)
    raw.exec("UPDATE poker_users SET is_test=TRUE WHERE username='普通玩家'")
    raw.close()
    const flagged = await db.accountState('普通玩家')
    expect(flagged.isTest).toBe(true)
  } finally {
    await db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
