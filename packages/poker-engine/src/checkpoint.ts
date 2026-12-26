import {
  BOARD_REVEAL_STYLES,
  HISTORY_LIMIT,
  ProfileSchema,
  RulesSchema,
  SUPER_TABLE_EVENTS,
  usernameKey,
  type BoardRevealStyle,
  type Rules,
  type Summary,
  type SuperTableEventId,
} from '@deveek/protocol'
import type { Player } from './index'

// The server owns this record. Only Table.view() may expose state to a client.
export interface TableCheckpoint {
  version: 1
  rules: Rules
  hand: number
  turn: number
  dealer: number
  small: number
  big: number
  revealStyle: BoardRevealStyle
  lastSuperEvent?: SuperTableEventId
  nextPlayerId: number
  players: CheckpointPlayer[]
  history: Summary[]
}

type CheckpointPlayer = Pick<
  Player,
  | 'id'
  | 'seat'
  | 'name'
  | 'joker'
  | 'bot'
  | 'chips'
  | 'away'
  | 'jokerWait'
  | 'handsPlayed'
  | 'sessionNet'
  | 'winStreak'
  | 'tiltHands'
  | 'squids'
  | 'stashedCard'
> & { squidDebts: [number, number][] }

// Keep a whitelist in both directions. In particular, never restore arbitrary
// Player attributes, hole cards, online state or permissions from stored data.
export function checkpointPlayer(p: Player | CheckpointPlayer, ids: Set<number>): CheckpointPlayer {
  return {
    id: p.id,
    seat: p.seat,
    name: p.name,
    joker: p.joker,
    bot: p.bot,
    chips: p.chips,
    away: p.away,
    jokerWait: p.jokerWait,
    handsPlayed: p.handsPlayed,
    sessionNet: p.sessionNet,
    winStreak: p.winStreak,
    tiltHands: p.tiltHands,
    squids: p.squids,
    stashedCard: p.stashedCard,
    squidDebts: [...p.squidDebts].filter(([id]) => ids.has(id)),
  }
}

function check(value: unknown): asserts value {
  if (!value) throw new Error('牌桌快照无效或版本不兼容')
}

const natural = (n: number) => Number.isSafeInteger(n) && n >= 0
const card = (value: string) => typeof value === 'string' && /^([2-9TJQKA][shdc]|W\*)$/.test(value)

export function readCheckpoint(input: unknown): TableCheckpoint {
  const data = input as TableCheckpoint
  check(data?.version === 1)
  const rules = RulesSchema.safeParse(data.rules)
  check(rules.success)
  const { limit } = rules.data
  check(natural(data.hand) && natural(data.turn) && natural(data.nextPlayerId))
  check([data.dealer, data.small, data.big].every((seat) => seat === -1 || (natural(seat) && seat < limit)))
  check(BOARD_REVEAL_STYLES.includes(data.revealStyle))
  check(data.lastSuperEvent === undefined || SUPER_TABLE_EVENTS.some((ev) => ev.id === data.lastSuperEvent))
  check(Array.isArray(data.players) && data.players.length <= limit)
  const ids = new Set<number>()
  const seats = new Set<number>()
  const names = new Set<string>()
  for (const p of data.players) {
    check(ProfileSchema.safeParse(p).success)
    const key = usernameKey(p.name)
    check(!names.has(key) && !ids.has(p.id) && !seats.has(p.seat))
    check(natural(p.id) && p.id < data.nextPlayerId && natural(p.seat) && p.seat < limit)
    check(typeof p.bot === 'boolean' && typeof p.away === 'boolean')
    check([p.chips, p.jokerWait, p.handsPlayed, p.winStreak, p.tiltHands, p.squids].every(natural))
    check(Number.isSafeInteger(p.sessionNet))
    check(
      p.stashedCard === undefined ||
        (rules.data.mode === 'skills' && p.joker === 'honey' && card(p.stashedCard)),
    )
    ids.add(p.id)
    names.add(key)
    seats.add(p.seat)
  }
  for (const p of data.players) {
    const creditors = new Set<number>()
    check(Array.isArray(p.squidDebts))
    for (const debt of p.squidDebts) {
      check(Array.isArray(debt) && debt.length === 2)
      const [to, amount] = debt
      check(ids.has(to) && to !== p.id && !creditors.has(to) && natural(amount) && amount > 0)
      creditors.add(to)
    }
  }
  check(Array.isArray(data.history) && data.history.length === Math.min(HISTORY_LIMIT, data.hand))
  for (const [i, hand] of data.history.entries()) {
    check(hand?.hand === data.hand - i && natural(hand.amount))
    check(Array.isArray(hand.board) && hand.board.every(card))
    check(Array.isArray(hand.log) && hand.log.every((line) => typeof line === 'string'))
    check(
      Array.isArray(hand.pots) &&
        hand.pots.every((pot) => natural(pot?.amount) && Array.isArray(pot.winners)),
    )
    check(
      Array.isArray(hand.players) &&
        hand.players.every(
          (p) =>
            natural(p?.id) &&
            typeof p.name === 'string' &&
            typeof p.bot === 'boolean' &&
            natural(p.seat) &&
            p.seat < limit &&
            natural(p.won) &&
            Number.isSafeInteger(p.net),
        ),
    )
  }
  return {
    ...data,
    rules: rules.data,
    players: data.players.map((p) => checkpointPlayer(p, ids)).sort((a, b) => a.seat - b.seat),
    history: structuredClone(data.history),
  }
}
