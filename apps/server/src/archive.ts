import { DatabaseSync, type StatementSync } from 'node:sqlite'
import { accounts, isTestUser } from './accounts'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import pg from 'pg'
import { usernameKey, type Ranking, type Summary } from '@deveek/protocol'
import { BOT_PROFILES } from '@deveek/poker-engine/command'

export interface RoomCheckpoint {
  roomId: string
  gameId: string
  expiresAt: number
  state: unknown
}

export interface Archive extends ReturnType<typeof accounts> {
  write: (id: string, hand: Summary) => Promise<void>
  update: (id: string, hand: Summary) => Promise<void>
  saveRoom: (snapshot: RoomCheckpoint, hand?: Summary) => Promise<void>
  loadRooms: (now: number) => Promise<RoomCheckpoint[]>
  removeRoom: (roomId: string, gameId: string) => Promise<void>
  rankings: () => Promise<Ranking[]>
  close: () => Promise<void>
}

// A short room number can be reused, but a late save or cleanup must not
// overwrite the next game's checkpoint. Both databases enforce this on write.
const saveCheckpoint = `INSERT INTO room_snapshots (room_id, game_id, expires_at, state) VALUES (?,?,?,?)
  ON CONFLICT (room_id) DO UPDATE SET game_id=excluded.game_id, expires_at=excluded.expires_at, state=excluded.state
  WHERE room_snapshots.game_id=excluded.game_id OR room_snapshots.expires_at<=?`
const saveHand = `INSERT INTO hands (game_id, hand_no, ended_at, summary) VALUES (?,?,?,?)
  ON CONFLICT (game_id, hand_no) DO UPDATE SET summary=excluded.summary`
const removeCheckpoint = 'DELETE FROM room_snapshots WHERE room_id=? AND game_id=?'
const expireCheckpoints = 'DELETE FROM room_snapshots WHERE expires_at<=?'
const readCheckpoints = 'SELECT room_id, game_id, expires_at, state FROM room_snapshots WHERE expires_at>?'

function checkpointRow(snapshot: RoomCheckpoint) {
  return [snapshot.roomId, snapshot.gameId, snapshot.expiresAt, JSON.stringify(snapshot.state), Date.now()] as const
}

function readCheckpoint(row: Record<string, unknown>): RoomCheckpoint {
  let state: unknown
  try {
    state = JSON.parse(String(row.state))
  } catch {
    // The room validator can reject one unreadable checkpoint without blocking startup.
    state = null
  }
  return { roomId: String(row.room_id), gameId: String(row.game_id), expiresAt: Number(row.expires_at), state }
}

function postgres(sql: string) {
  let index = 0
  return sql.replaceAll('?', () => '$' + ++index)
}

// Rebuild once from persisted results, then apply only committed changes.
function leaderboard() {
  type Result = Pick<Summary['players'][number], 'bot' | 'name' | 'net'>
  const legacyBots = new Set(BOT_PROFILES.map((p) => p.name))
  const totals = new Map<string, Omit<Ranking, 'rank'>>()
  const counted = new Map<string, Result[]>()
  let sortedCache: { key: string; row: Omit<Ranking, 'rank'> }[] | undefined
  function apply(players: Result[], sign: 1 | -1) {
    if (players.some(({ bot, name }) => bot ?? legacyBots.has(name))) return
    for (const { name, net } of players) {
      const key = usernameKey(name)
      const total = totals.get(key) ?? { name, net: 0, hands: 0 }
      total.hands += sign
      total.net += sign * net
      if (total.hands <= 0) totals.delete(key)
      else totals.set(key, total)
    }
    sortedCache = undefined
  }
  function count(hand: Summary, gameId?: string) {
    // A late bounty can mutate the original summary in place.
    const players = hand.players.map(({ bot, name, net }) => ({ bot, name, net }))
    apply(players, 1)
    if (gameId !== undefined) counted.set(`${gameId}:${hand.hand}`, players)
  }
  function replace(gameId: string, hand: Summary) {
    const key = `${gameId}:${hand.hand}`
    const previous = counted.get(key)
    if (previous) apply(previous, -1)
    count(hand, gameId)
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
  return { count, replace, rankings }
}

// Only the engine's between-hand state belongs in room_snapshots, never an active table or a client ticket.
export async function archive(
  url = process.env.DATABASE_URL,
  path = process.env.POKER_DB || 'data/poker.sqlite',
): Promise<Archive> {
  const { count, replace, rankings } = leaderboard()
  const ddl =
    'CREATE TABLE IF NOT EXISTS hands (game_id TEXT, hand_no INTEGER, ended_at TEXT NOT NULL, summary TEXT NOT NULL, PRIMARY KEY(game_id, hand_no));' +
    'CREATE TABLE IF NOT EXISTS room_snapshots (room_id TEXT PRIMARY KEY, game_id TEXT NOT NULL, expires_at BIGINT NOT NULL, state TEXT NOT NULL);' +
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
      for (const row of rows) count(JSON.parse(row.summary), String(row.game_id))
      if (rows.length < 500) break
      after = [rows.at(-1).game_id, rows.at(-1).hand_no]
    }
    return {
      async rankings() {
        const { rows } = await pool.query('SELECT username FROM poker_users WHERE is_test')
        return rankings(new Set(rows.map(row => row.username)))
      },
      ...accounts(async (sql, ...args) => (await pool.query(postgres(sql), args)).rows[0]),
      async saveRoom(snapshot, hand) {
        const client = await pool.connect()
        try {
          await client.query('BEGIN')
          const saved = await client.query(postgres(saveCheckpoint), [...checkpointRow(snapshot)])
          if (saved.rowCount !== 1) throw new Error('Room number belongs to a different game')
          if (hand) await client.query(postgres(saveHand), [...row(snapshot.gameId, hand)])
          await client.query('COMMIT')
        } catch (error) {
          await client.query('ROLLBACK')
          throw error
        } finally {
          client.release()
        }
        if (hand) replace(snapshot.gameId, hand)
      },
      async loadRooms(now) {
        await pool.query(postgres(expireCheckpoints), [now])
        return (await pool.query(postgres(readCheckpoints), [now])).rows.map(readCheckpoint)
      },
      async removeRoom(roomId, gameId) {
        await pool.query(postgres(removeCheckpoint), [roomId, gameId])
      },
      async write(id, h) {
        await pool.query('INSERT INTO hands VALUES ($1,$2,$3,$4)', [...row(id, h)])
        count(h, id)
      },
      async update(id, h) {
        await pool.query('UPDATE hands SET summary=$1 WHERE game_id=$2 AND hand_no=$3', [JSON.stringify(h), id, h.hand])
        replace(id, h)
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
  for (const { game_id, summary } of db.prepare('SELECT game_id, summary FROM hands').iterate()) {
    count(JSON.parse(String(summary)), String(game_id))
  }
  const insert = db.prepare('INSERT INTO hands VALUES (?,?,?,?)')
  const updateHand = db.prepare('UPDATE hands SET summary=? WHERE game_id=? AND hand_no=?')
  const save = db.prepare(saveCheckpoint)
  const settle = db.prepare(saveHand)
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
    async saveRoom(snapshot, hand) {
      db.exec('BEGIN IMMEDIATE')
      try {
        if (save.run(...checkpointRow(snapshot)).changes !== 1) throw new Error('Room number belongs to a different game')
        if (hand) settle.run(...row(snapshot.gameId, hand))
        db.exec('COMMIT')
      } catch (error) {
        if (db.isTransaction) db.exec('ROLLBACK')
        throw error
      }
      if (hand) replace(snapshot.gameId, hand)
    },
    async loadRooms(now) {
      getStmt(expireCheckpoints).run(now)
      return getStmt(readCheckpoints).all(now).map(readCheckpoint)
    },
    async removeRoom(roomId, gameId) {
      getStmt(removeCheckpoint).run(roomId, gameId)
    },
    async write(id, h) {
      insert.run(...row(id, h))
      count(h, id)
    },
    async update(id, h) {
      updateHand.run(JSON.stringify(h), id, h.hand)
      replace(id, h)
    },
    async close() {
      db.close()
    },
  }
}
