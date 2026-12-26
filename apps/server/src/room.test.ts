import type { Client } from '@colyseus/core'
import { Table } from '@deveek/poker-engine'
import { DEFAULT_RULES } from '@deveek/protocol'
import { setImmediate } from 'node:timers/promises'
import { expect, it } from 'vitest'
import { archive } from './archive'
import { roomClass } from './room'

it('releases only the unfinished seat when a player drops before join confirmation', async () => {
  const storage = await archive('', ':memory:')
  const PokerRoom = roomClass(storage)
  const room = new PokerRoom()
  room.table = new Table(DEFAULT_RULES)
  const host = { sessionId: 'host' } as Client
  // Colyseus keeps this queue until the client confirms it has joined.
  const guest = { sessionId: 'guest', _enqueuedMessages: [] } as unknown as Client
  const auth = (name: string) => ({ profile: { name, joker: 'classic' as const }, compact: true })
  try {
    room.onJoin(host, {}, auth('test_0001'))
    room.onJoin(guest, {}, auth('test_0002'))
    room.onDrop(guest)
    // Without a reconnection reservation Colyseus calls onLeave immediately.
    room.onLeave(guest)
    await setImmediate()
    expect(room.table.players).toMatchObject([{ name: 'test_0001', online: true }])
    room.onJoin({ sessionId: 'new' } as Client, {}, auth('test_0002'))
    expect(room.table.players.map((p) => p.online)).toEqual([true, true])
  } finally {
    room.onDispose()
    await storage.close()
  }
})
