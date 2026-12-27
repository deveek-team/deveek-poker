import { randomUUID } from 'node:crypto'
import { DEFAULT_RULES } from '@deveek/protocol'
import { Table } from '@deveek/poker-engine'
import { expect, it } from 'vitest'
import { archive } from './archive'
import { RestoredRoom, RoomSaver, ROOM_TTL } from './recovery'

it('keeps a late arrival’s gift but rolls back the unsettled side bet and blinds', async () => {
  const db = await archive('', ':memory:')
  try {
    const saver = new RoomSaver(db, '123456', randomUUID())
    const t = new Table(DEFAULT_RULES)
    const a = t.add({ name: '甲', joker: 'gold' })
    t.add({ name: '乙', joker: 'honey' })
    const expiresAt = Date.now() + ROOM_TTL
    saver.capture(t, 0, expiresAt)
    t.start()
    const late = t.add({ name: '丙', joker: 'mint' })
    saver.capture(t, 0, expiresAt)
    t.placeSideBet(late, a.id, 100)
    t.giftChips(late, a.id, 20)
    saver.gift({ id: 1, from: late.id, to: a.id, amount: 20 }, expiresAt)
    await saver.close(false)
    const [record] = await db.loadRooms(Date.now())
    const room = new RestoredRoom(record)
    expect(room.table.players.map((p) => p.chips)).toEqual([1020, 1000, 980])
    expect(room.table.sideBets).toEqual([])
    expect(room.table.hand).toBe(0)
    expect(room.table.add({ name: '丁', joker: 'gold' }).id).toBe(3)
    expect(await db.loadRooms(expiresAt)).toEqual([])
  } finally {
    await db.close()
  }
})

it('restores returning members without reserving a vacated seat or resetting debt and cooldown', async () => {
  const db = await archive('', ':memory:')
  try {
    const saver = new RoomSaver(db, '654321', randomUUID())
    const t = new Table({ ...DEFAULT_RULES, mode: 'skills' })
    const a = t.add({ name: '甲', joker: 'gold' })
    const b = t.add({ name: '乙', joker: 'honey' })
    b.jokerWait = 2
    b.sessionNet = -123
    b.squidDebts.set(a.id, 70)
    t.leave(b)
    t.add({ name: '丙', joker: 'mint' })
    const bot = t.add({ name: '黑桃七', joker: 'spade' }, true)
    t.leave(bot)
    saver.capture(t, 0, Date.now() + ROOM_TTL)
    await saver.close(false)
    const [saved] = await db.loadRooms(Date.now())
    const { table, members: users } = new RestoredRoom(saved)
    const returning = users.get('乙')!
    expect(returning).toMatchObject({ left: true, online: false, jokerWait: 2, sessionNet: -123 })
    expect(users.has(bot.name)).toBe(false)
    expect(table.view(a.seat).departedPlayers).toEqual(t.view(a.seat).departedPlayers)
    const legacy = structuredClone(saved)
    const state = legacy.state as { departed: { bot?: boolean }[] }
    state.departed = state.departed.filter((p) => !p.bot)
    delete state.departed[0].bot
    const previous = new RestoredRoom(legacy)
    expect(previous.members.get('乙')?.sessionNet).toBe(-123)
    expect(previous.table.view(a.seat).departedPlayers).toMatchObject([{ id: b.id, bot: false, sessionNet: -123 }])
    table.restore(returning)
    expect(returning.seat).toBe(2)
    expect(table.view(a.seat).departedPlayers).toMatchObject([{ id: bot.id, bot: true }])
    table.rebuy(returning)
    expect(table.players.map((p) => p.chips)).toEqual([1070, 1000, 1930])
  } finally {
    await db.close()
  }
})

it('saves credited rebuys during a draft without restoring draft choices or dealing automatically', async () => {
  const db = await archive('', ':memory:')
  try {
    const t = new Table({ ...DEFAULT_RULES, mode: 'skills' })
    const a = t.add({ name: '甲', joker: 'classic' })
    t.add({ name: '乙', joker: 'classic' })
    const saver = new RoomSaver(db, '123456', randomUUID())
    saver.capture(t, 0, Date.now() + ROOM_TTL)
    t.start()
    expect(t.phase).toBe('draft')
    t.rebuy(a)
    saver.capture(t, 0, Date.now() + ROOM_TTL)
    await saver.close(false)
    const [record] = await db.loadRooms(Date.now())
    const { table } = new RestoredRoom(record)
    expect(table.phase).toBe('waiting')
    expect(table.players[0].chips).toBe(2000)
    expect(JSON.stringify(record.state)).not.toMatch(/"draft"|"deck"|"offers"|"cards"|"token"/)
  } finally {
    await db.close()
  }
})
