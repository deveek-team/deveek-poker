import { matchMaker } from '@colyseus/core'
import { checkpointPlayer, player, Table, type Player, type TableCheckpoint } from '@deveek/poker-engine'
import {
  EMPTY_ROOM_MINUTES,
  MAX_SEATS,
  ProfileSchema,
  usernameKey,
  type ChipGift,
  type Summary,
} from '@deveek/protocol'
import { z } from 'zod'
import type { Archive, RoomCheckpoint } from './archive'
import { logFailure } from './diagnostics'

export const ROOM_TTL = EMPTY_ROOM_MINUTES * 60_000

// A player who explicitly left can still reclaim their chips if a seat is free.
// Never persist the live Player object, including when cards haven't been cleared.
const departedPlayer = ProfileSchema.extend({
  id: z.int().nonnegative(),
  // Older rooms saved only former human players.
  bot: z.boolean().default(false),
  seat: z
    .int()
    .min(0)
    .max(MAX_SEATS - 1),
  chips: z.int().nonnegative(),
  jokerWait: z.int().nonnegative(),
  handsPlayed: z.int().nonnegative(),
  sessionNet: z.int(),
  winStreak: z.int().nonnegative(),
  tiltHands: z.int().nonnegative(),
  squidDebts: z.array(z.tuple([z.int().nonnegative(), z.int().positive()])),
})
const roomState = z.object({
  owner: z
    .int()
    .min(-1)
    .max(MAX_SEATS - 1),
  departed: z.array(departedPlayer),
  table: z.unknown(),
})
type State = Omit<z.infer<typeof roomState>, 'table'> & { table: TableCheckpoint }

// Only the startup code can pass a real instance through Colyseus' shallow
// option merge. A JSON create request must never select a room ID or a seat.
export class RestoredRoom {
  readonly table: Table
  readonly owner: number
  readonly members = new Map<string, Player>()

  constructor(readonly saved: RoomCheckpoint) {
    if (
      !/^[1-9]\d{5}$/.test(saved.roomId) ||
      !z.uuid().safeParse(saved.gameId).success ||
      !Number.isSafeInteger(saved.expiresAt)
    )
      throw new Error('Invalid room metadata')
    const { owner, departed, table } = roomState.parse(saved.state)
    this.table = Table.fromCheckpoint(table)
    this.owner = owner
    const ids = new Set(this.table.players.map((p) => p.id))
    for (const p of this.table.players) {
      if (!p.bot) this.members.set(usernameKey(p.name), p)
    }
    for (const data of departed) {
      const key = usernameKey(data.name)
      if (
        (!data.bot && this.members.has(key)) ||
        ids.has(data.id) ||
        data.id >= (table as TableCheckpoint).nextPlayerId ||
        data.seat >= this.table.rules.limit
      )
        throw new Error('Invalid former member')
      ids.add(data.id)
      const former = {
        ...player(data.seat, data, data.chips, data.bot, data.id),
        ...data,
        squidDebts: new Map(data.squidDebts),
        left: true,
        online: false,
      }
      this.table.departedPlayers.set(former.id, former)
      if (!former.bot) this.members.set(key, former)
    }
    if (!this.members.size) throw new Error('Room without members')
  }
}

export async function restoreRooms(storage: Archive) {
  await matchMaker.onReady
  for (const saved of await storage.loadRooms(Date.now())) {
    let restore: RestoredRoom
    try {
      restore = new RestoredRoom(saved)
    } catch (error) {
      // Isolate an incompatible record without printing the room or its contents.
      logFailure('invalidRoomCheckpoint', error)
      continue
    }
    await matchMaker.createRoom('poker', { restore })
  }
}

export class RoomSaver {
  private latest?: State
  private writing?: Promise<void>
  private readonly queue: { snapshot: RoomCheckpoint; hand?: Summary }[] = []

  constructor(
    private storage: Archive,
    private roomId: string,
    private gameId: string,
  ) {}

  capture(table: Table, owner: number, expiresAt: number) {
    const previous = this.latest
    // In a running hand only membership and explicit transfers survive. Never
    // infer someone's stable balance from a live stack after blinds or side bets.
    if (!table.idle && !previous) return
    const saved = table.idle ? table.checkpoint() : { ...previous!.table }
    const ids = new Set(table.players.filter((p) => !p.left).map((p) => p.id))
    const stable = new Map<number, TableCheckpoint['players'][number]>()
    if (!table.idle && table.phase !== 'draft' && previous) {
      for (const p of previous.table.players) stable.set(p.id, p)
      for (const p of previous.departed) {
        stable.set(p.id, { ...p, away: false, squids: 0, stashedCard: undefined })
      }
    }
    if (!table.idle) {
      saved.players = table.players
        .filter((p) => !p.left)
        .map((p) => {
          const row = checkpointPlayer(stable.get(p.id) ?? p, ids)
          row.seat = p.seat
          row.away = p.away
          saved.nextPlayerId = Math.max(saved.nextPlayerId, p.id + 1)
          return row
        })
    }
    const departed = [...table.departedPlayers.values(), ...table.players.filter((p) => p.left)]
      .map((p) => departedPlayer.parse(checkpointPlayer(stable.get(p.id) ?? p, ids)))
    this.latest = { table: saved, owner, departed }
    const changed =
      previous &&
      (saved.hand !== previous.table.hand || (saved.history[0]?.bounty && !previous.table.history[0]?.bounty))
    this.persist(expiresAt, changed ? saved.history[0] : undefined)
  }

  // Gifts are independent of the outcome. Apply them to the stable balance,
  // never to a copy of the live bets, blinds or an unfinished hand.
  gift(gift: ChipGift, expiresAt: number) {
    if (!this.latest) return
    const saved = structuredClone(this.latest)
    const from = saved.table.players.find((p) => p.id === gift.from)
    const to = saved.table.players.find((p) => p.id === gift.to)
    if (!from || !to || from.chips < gift.amount || !Number.isSafeInteger(to.chips + gift.amount)) {
      throw new Error('Inconsistent transfer')
    }
    from.chips -= gift.amount
    to.chips += gift.amount
    this.latest = saved
    this.persist(expiresAt)
  }

  persist(expiresAt: number, hand?: Summary) {
    if (!this.latest) return
    const snapshot = { roomId: this.roomId, gameId: this.gameId, expiresAt, state: this.latest }
    // Coalesce waiting snapshots during slow writes. Never skip a settlement.
    const last = this.queue.at(-1)
    if (this.queue.length > 1 && last && !last.hand) this.queue.pop()
    this.queue.push({ snapshot, hand })
    this.writing ??= this.flush()
  }

  private async flush() {
    try {
      while (this.queue.length) {
        const { snapshot, hand } = this.queue[0]
        await this.storage.saveRoom(snapshot, hand)
        this.queue.shift()
      }
    } catch (error) {
      // Keep the failed transaction at the head for the next save or heartbeat.
      logFailure('roomSaveFailed', error)
    } finally {
      this.writing = undefined
    }
  }

  async close(expired: boolean) {
    await this.writing
    if (this.queue.length) await this.flush()
    if (expired) await this.storage.removeRoom(this.roomId, this.gameId)
  }
}
