import { DatabaseSync, type StatementSync } from 'node:sqlite'
import { accounts, isTestUser } from './accounts'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import pg from 'pg'
import { usernameKey, type Ranking, type Summary } from '@deveek/protocol'
import { BOT_PROFILES } from '@deveek/poker-engine/command'

export interface Archive extends ReturnType<typeof accounts> {
  write: (id: string, hand: Summary) => Promise<void>
  rankings: () => Promise<Ranking[]>
  close: () => Promise<void>
}
// Rebuild once from persisted results, then count only successful inserts.
function leaderboard() {
  const legacyBots = new Set(BOT_PROFILES.map((p) => p.name))
  const totals = new Map<string, Omit<Ranking, 'rank'>>()
  let sortedCache: { key: string; row: Omit<Ranking, 'rank'> }[] | undefined
  function count({ players }: Summary) {
    if (players.some(({ bot, name }) => bot ?? legacyBots.has(name))) return
    for (const { name, net } of players) {
      const key = usernameKey(name)
      const total = totals.get(key) ?? { name, net: 0, hands: 0 }
      total.hands++
      total.net += net
      totals.set(key, total)
    }
    sortedCache = undefined
  }
  function rankings(testUsers: Set<string>) {
    if (!sortedCache) {
      sortedCache = [...totals.entries()]
        .filter(([key]) => !isTestUser(key))
        .map(([key, row]) => ({ key, row }))
        .sort((a, b) => b.row.net - a.row.net || a.row.name.localeCompare(b.row.name, 'zh'))
    }
    const result: Ranking[] = []
    let rank = 0
    for (let i = 0; i < sortedCache.length; i++) {
      const { key, row } = sortedCache[i]
      if (testUsers.has(key)) continue
      if (!result.length || row.net !== result[result.length - 1].net) rank = result.length + 1
      result.push({ ...row, rank })
    }
    return result
  }
  return { count, rankings }
}

// Store outcomes and identity hashes. No deck, private cards, or reconnection identifiers.
export async function archive(
  url = process.env.DATABASE_URL,
  path = process.env.POKER_DB || 'data/poker.sqlite',
): Promise<Archive> {
  const { count, rankings } = leaderboard()
  const ddl =
    'CREATE TABLE IF NOT EXISTS hands (game_id TEXT, hand_no INTEGER, ended_at TEXT NOT NULL, summary TEXT NOT NULL, PRIMARY KEY(game_id, hand_no));' +
    'CREATE TABLE IF NOT EXISTS poker_users (username TEXT PRIMARY KEY, key_hash TEXT NOT NULL, is_test BOOLEAN NOT NULL DEFAULT FALSE);' +
    'CREATE TABLE IF NOT EXISTS poker_sessions (token_hash TEXT PRIMARY KEY, username TEXT NOT NULL REFERENCES poker_users(username), expires_at BIGINT NOT NULL);' +
    'CREATE INDEX IF NOT EXISTS poker_sessions_expiry ON poker_sessions(expires_at)'
  const row = (id: string, h: Summary) => [id, h.hand, new Date().toISOString(), JSON.stringify(h)] as const
  if (url) {
    const pool = new pg.Pool({ connectionString: url })
    await pool.query(ddl)
    await pool.query('ALTER TABLE poker_users ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT FALSE')
    await pool.query('ALTER TABLE poker_users ADD COLUMN IF NOT EXISTS joker TEXT')
    await pool.query("UPDATE poker_users SET is_test=TRUE WHERE NOT is_test AND username ~ '^test_[0-9]{4}$'")
    let after = ['', 0]
    for (;;) {
      const { rows } = await pool.query(
        'SELECT game_id, hand_no, summary FROM hands WHERE (game_id, hand_no) > ($1,$2) ORDER BY game_id, hand_no LIMIT 500',
        after,
      )
      for (const row of rows) count(JSON.parse(row.summary))
      if (rows.length < 500) break
      after = [rows.at(-1).game_id, rows.at(-1).hand_no]
    }
    return {
      async rankings() {
        const { rows } = await pool.query('SELECT username FROM poker_users WHERE is_test')
        return rankings(new Set(rows.map(row => row.username)))
      },
      ...accounts(async (sql, ...args) => {
        let index = 0
        return (await pool.query(sql.replaceAll('?', () => '$' + ++index), args)).rows[0]
      }),
      async write(id, h) {
        await pool.query('INSERT INTO hands VALUES ($1,$2,$3,$4)', [...row(id, h)])
        count(h)
      },
      close: () => pool.end(),
    }
  }
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  if (path !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;')
  }
  db.exec(ddl)
  if (!db.prepare('PRAGMA table_info(poker_users)').all().some(row => row.name === 'is_test'))
    db.exec('ALTER TABLE poker_users ADD COLUMN is_test BOOLEAN NOT NULL DEFAULT FALSE')
  if (!db.prepare('PRAGMA table_info(poker_users)').all().some(row => row.name === 'joker'))
    db.exec('ALTER TABLE poker_users ADD COLUMN joker TEXT')
  db.exec("UPDATE poker_users SET is_test=TRUE WHERE NOT is_test AND username GLOB 'test_[0-9][0-9][0-9][0-9]'")
  const tests = db.prepare('SELECT username FROM poker_users WHERE is_test')
  for (const { summary } of db.prepare('SELECT summary FROM hands').iterate()) count(JSON.parse(String(summary)))
  const insert = db.prepare('INSERT INTO hands VALUES (?,?,?,?)')
  const prepared = new Map<string, StatementSync>()
  const getStmt = (sql: string) => {
    let stmt = prepared.get(sql)
    if (!stmt) {
      stmt = db.prepare(sql)
      prepared.set(sql, stmt)
    }
    return stmt
  }
  return {
    async rankings() {
      return rankings(new Set(tests.all().map(row => String(row.username))))
    },
    ...accounts(async (sql, ...args) => getStmt(sql).get(...args)),
    async write(id, h) {
      insert.run(...row(id, h))
      count(h)
    },
    async close() {
      db.close()
    },
  }
}
