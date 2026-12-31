import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it } from 'vitest'
import type { Summary } from '@deveek/protocol'
import { archive, type RoomCheckpoint } from './archive'

function snapshot(hand: number): RoomCheckpoint {
  return { roomId: '123456', gameId: 'first', expiresAt: Date.now() + 60_000, state: { hand } }
}

function result(hand: number): Summary {
  return {
    mode: 'classic',
    hand,
    amount: 20,
    board: [],
    pots: [],
    log: [],
    players: [
      { id: 0, seat: 0, name: '甲', net: -10, won: 0, bot: false },
      { id: 1, seat: 1, name: '乙', net: 10, won: 20, bot: false },
    ],
  }
}

it('commits before returning and restores one checkpoint with idempotent results and late bounties', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'poker-checkpoint-'))
  const file = join(dir, 'rooms.sqlite')
  let db = await archive('', file)
  const reader = new DatabaseSync(file, { readOnly: true })
  try {
    const first = db.saveRoom(snapshot(1), result(1))
    expect(reader.prepare('SELECT count(*) n FROM hands').get()?.n).toBe(1)
    expect(reader.prepare('SELECT count(*) n FROM room_snapshots').get()?.n).toBe(1)
    await first
    const hand = result(2)
    await db.saveRoom(snapshot(2), hand)
    hand.players[0].net -= 60
    hand.players[1].net += 60
    const saved = { ...snapshot(2), state: { hand: 2, bountyClaimed: true } }
    await db.saveRoom(saved, hand)
    await db.saveRoom(saved, hand)
    const rankings = await db.rankings()
    expect(rankings).toMatchObject([
      { name: '乙', hands: 2, net: 80 },
      { name: '甲', hands: 2, net: -80 },
    ])
    await db.close()
    db = await archive('', file)
    expect(await db.loadRooms(Date.now())).toEqual([saved])
    expect(await db.rankings()).toEqual(rankings)
    expect(reader.prepare('SELECT count(*) n FROM hands').get()?.n).toBe(2)
  } finally {
    reader.close()
    await db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

it('rolls back a checkpoint if inserting the settled hand fails', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'poker-checkpoint-'))
  const file = join(dir, 'rooms.sqlite')
  const db = await archive('', file)
  const raw = new DatabaseSync(file)
  try {
    const saved = snapshot(1)
    await db.saveRoom(saved, result(1))
    const rankings = await db.rankings()
    raw.exec("CREATE TRIGGER fail BEFORE INSERT ON hands BEGIN SELECT RAISE(ABORT, 'unavailable'); END")
    await expect(db.saveRoom(snapshot(2), result(2))).rejects.toThrow('unavailable')
    expect(await db.loadRooms(Date.now())).toEqual([saved])
    expect(await db.rankings()).toEqual(rankings)
    raw.exec('DROP TRIGGER fail')
    await db.saveRoom(snapshot(2), result(2))
    expect(raw.prepare('SELECT count(*) n FROM hands').get()?.n).toBe(2)
  } finally {
    raw.close()
    await db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

it('orders streaks by game and hand, skipping spectators and replacing old records', async () => {
  const db = await archive('', ':memory:')
  try {
    for (const n of [4, 2, 1]) await db.write('first', result(n))
    const spectator = result(3)
    Object.assign(spectator.players[1], { sideBetOnly: true, sideBetNet: 10, won: 0 })
    await db.write('first', spectator)
    await db.write('second', result(5))
    expect((await db.rankings())[0]).toMatchObject({
      name: '乙', hands: 4, net: 50, stats: { longestStreak: 2, sideBetWins: 1 },
    })
    await db.update('first', result(3))
    expect((await db.rankings())[0]).toMatchObject({
      hands: 5, net: 50, stats: { longestStreak: 4, sideBetWins: 0 },
    })
    await db.update('first', { ...result(3), mode: 'skills' })
    expect((await db.rankings())[0]).toMatchObject({ hands: 4, net: 40, stats: { longestStreak: 2 } })
  } finally {
    await db.close()
  }
})

it('expires only snapshots and protects a reused room number from stale writes and cleanup', async () => {
  const db = await archive('', ':memory:')
  try {
    const old = { ...snapshot(1), expiresAt: Date.now() - 1 }
    await db.saveRoom(old, result(1))
    const next = { ...snapshot(0), gameId: 'second' }
    await db.saveRoom(next)
    await expect(db.saveRoom(snapshot(2), result(2))).rejects.toThrow('different game')
    await db.removeRoom(old.roomId, old.gameId)
    expect(await db.loadRooms(next.expiresAt - 1)).toEqual([next])
    expect(await db.loadRooms(next.expiresAt)).toEqual([])
    expect(await db.loadRooms(next.expiresAt - 1)).toEqual([])
    expect(await db.rankings()).toMatchObject([{ hands: 1 }, { hands: 1 }])
    await db.saveRoom(next)
    await db.removeRoom(next.roomId, next.gameId)
    expect(await db.loadRooms(Date.now())).toEqual([])
  } finally {
    await db.close()
  }
})
