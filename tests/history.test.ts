import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it } from 'vitest'
import { DEFAULT_RULES, HISTORY_LIMIT } from '@deveek/protocol'
import { Table } from '@deveek/poker-engine'
import { archive } from '../apps/server/src/archive'
import { RoomSaver } from '../apps/server/src/recovery'

function pair(first: string, second: string, bot = false) {
  const table = new Table({ ...DEFAULT_RULES, stack: 1000 })
  table.add({ name: first, joker: 'classic' })
  table.add({ name: second, joker: 'classic' }, bot)
  return table
}

it.each(['classic', 'skills'] as const)('keeps one public preflop result per dealt player in %s practice', mode => {
  const t = new Table({ ...DEFAULT_RULES, mode }, { noRebuy: true })
  const hero = t.add({ name: '甲', joker: 'prism' })
  hero.joker = 'prism'
  t.add({ name: '乙', joker: 'honey' }, true)
  const deck = ['As', 'Ks', 'Ad', 'Kd', '4c', '2c', '5h', '9d', '6c', '3s', '7c', 'Kh'] as const
  t.start([...deck])
  t.move(t.actor, { type: 'raise', to: 40 })
  t.move(t.actor, { type: 'raise', to: 80 })
  t.move(t.actor, { type: 'call' })
  expect(t.view(0).history).toHaveLength(0)
  t.move(t.actor, { type: 'fold' })
  for (const seat of [0, 1]) {
    const rows = t.view(seat).history[0].players
    expect(rows.map(row => row.preflop)).toEqual(['raise', 'raise'])
    for (const row of rows) expect(row).not.toHaveProperty('showdownPair')
  }
  t.start([...deck])
  t.move(t.actor, { type: 'call' })
  t.move(t.actor, { type: 'check' })
  t.move(t.actor, { type: 'fold' })
  expect(t.view(0).history[0].players.map(row => row.preflop)).toEqual([null, 'call'])
})

it('keeps settled net across log expiry, lobby, gifts and seat changes', () => {
  const t = pair('甲', '乙')
  const [a, b] = t.players
  for (let i = 0; i < 21; i++) {
    t.start()
    t.move(t.actor, { type: 'fold' })
  }
  expect(t.history).toHaveLength(HISTORY_LIMIT)
  t.giftChips(b, a.id, 100)
  t.lobby()
  t.leave(a)
  const replacement = t.add({ name: '丙', joker: 'classic' })
  t.restore(a)
  t.start()
  expect(t.view(a.seat).players).toMatchObject([
    { id: replacement.id, handsPlayed: 0, sessionNet: 0 },
    { id: b.id, handsPlayed: 21, sessionNet: 10 },
    { id: a.id, handsPlayed: 21, sessionNet: -10 },
  ])
  expect(t.history[0].log.join(' ')).toContain('第 21 手')
})

it('ranks humans across rooms and restarts, with shared ranks and legacy results', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'poker-history-'))
  const file = join(dir, 'history.sqlite')
  let db = await archive('', file)
  try {
    for (const [id, table] of [pair('Alice', '乙'), pair('Ａlice', '丙'), pair('丁', '乙', true)].entries()) {
      table.start()
      table.move(table.actor, { type: 'fold' })
      await db.write(String(id), table.history[0])
      await expect(db.write(String(id), table.history[0])).rejects.toThrow()
    }
    const rows = await db.rankings()
    expect(rows.map(({ rank, hands, net }) => [rank, hands, net])).toEqual([
      [1, 1, 10], [1, 1, 10], [3, 2, -20],
    ])
    await db.close()
    const legacy = new DatabaseSync(file)
    legacy.prepare('INSERT INTO hands VALUES (?,?,?,?)').run('old', 1, '2026-01-01', JSON.stringify({
      players: [{ name: '黑桃七', net: -10 }, { name: '乙', net: 10 }],
    }))
    legacy.close()
    db = await archive('', file)
    expect(await db.rankings()).toEqual(rows)
  } finally {
    await db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

it('counts only all-human hands when a bot joins the same room', async () => {
  const db = await archive('', ':memory:')
  try {
    const table = pair('甲', '黑桃七')
    table.start()
    table.move(table.actor, { type: 'fold' })
    await db.write('room', table.history[0])
    const rows = await db.rankings()
    expect(rows).toMatchObject([
      { name: '黑桃七', net: 10, hands: 1, rank: 1 },
      { name: '甲', net: -10, hands: 1, rank: 2 },
    ])
    table.lobby()
    table.add({ name: '机器人', joker: 'classic' }, true)
    table.start()
    table.move(table.actor, { type: 'fold' })
    table.move(table.actor, { type: 'fold' })
    await db.write('room', table.history[0])
    expect(await db.rankings()).toEqual(rows)
  } finally {
    await db.close()
  }
})

it('removes test users before ranking, including legacy results after a restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'poker-rank-'))
  const file = join(dir, 'db.sqlite')
  let db = await archive('', file)
  try {
    for (const name of ['test_0001', 'test_42', '普通玩家'])
      await db.login({ name, password: 'test-password' })
    const game = pair('普通玩家', 'ＴＥＳＴ_0001')
    game.start()
    game.move(game.actor, { type: 'fold' })
    await db.write('one', game.history[0])
    const expected = [{ name: '普通玩家', net: -10, rank: 1, hands: 1 }]
    expect(await db.rankings()).toMatchObject(expected)
    await db.close()
    const raw = new DatabaseSync(file)
    expect(raw.prepare('SELECT username FROM poker_users WHERE is_test').all()).toEqual([{ username: 'test_0001' }])
    raw.exec('ALTER TABLE poker_users DROP COLUMN is_test')
    raw.close()
    db = await archive('', file)
    expect(await db.rankings()).toMatchObject(expected)
    const migrated = new DatabaseSync(file)
    expect(migrated.prepare('SELECT username FROM poker_users WHERE is_test').all()).toEqual([{ username: 'test_0001' }])
    migrated.exec("UPDATE poker_users SET is_test=TRUE WHERE username='普通玩家'")
    migrated.close()
    expect(await db.rankings()).toEqual([])
  } finally {
    await db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

it('updates archived hand and leaderboard totals when 7-2 bounty is claimed after fold', async () => {
  const db = await archive('', ':memory:')
  try {
    const table = pair('甲', '乙')
    // Dealer=0 -> order: seat 1 (乙), seat 0 (甲). Give seat 1 7s 2d and seat 0 folds preflop.
    table.start(['7s', 'Kc', '2d', 'Qc', '3c', '4h', '5s', '6c', '8d', '9h', 'Ad', 'Ac'])
    table.move(table.actor, { type: 'fold' })
    await db.write('bounty-room', table.history[0])
    expect(await db.rankings()).toMatchObject([
      { name: '乙', net: 10, hands: 1, rank: 1, stats: { uncontested: 1, bounties: 0, bestNet: 10 } },
      { name: '甲', net: -10, hands: 1, rank: 2 },
    ])
    table.showHand(table.players[1])
    await db.update('bounty-room', table.history[0])
    await db.update('bounty-room', table.history[0])
    expect(await db.rankings()).toMatchObject([
      { name: '乙', net: 70, hands: 1, rank: 1, stats: { bounties: 1, bountyChips: 60, bestNet: 70, longestStreak: 1 } },
      { name: '甲', net: -70, hands: 1, rank: 2 },
    ])
  } finally {
    await db.close()
  }
})

it('limits leaderboard data to identified online classic hands and follows account avatars', async () => {
  const db = await archive('', ':memory:')
  try {
    const table = pair('甲', '乙')
    table.start(['As', 'Ks', 'Ad', 'Kd', '4c', '2c', '5h', '9d', '6c', '3s', '7c', 'Kh'])
    table.move(table.actor, { type: 'fold' })
    const hand = table.history[0]
    expect(hand.mode).toBe('classic')
    for (const row of table.view(1).history[0].players) {
      expect(row).not.toHaveProperty('showdownRank')
      expect(row).not.toHaveProperty('showdownPair')
    }
    await db.write('unknown', { ...hand, mode: undefined })
    await db.write('super', { ...hand, mode: 'skills' })
    expect(await db.rankings()).toEqual([])
    await db.login({ name: '乙', joker: 'lion', password: 'test-password' })
    await db.write('online', hand)
    expect(await db.rankings()).toMatchObject([
      { name: '乙', joker: 'lion', hands: 1, stats: { showdowns: 0, pocketPairs: 0, aces: 0, biggestPot: 20 } },
      { name: '甲', joker: 'classic', hands: 1, stats: { kings: 0 } },
    ])
    await db.avatar('乙', 'moon')
    expect((await db.rankings())[0].joker).toBe('moon')
    await db.update('online', { ...hand, mode: 'skills' })
    expect(await db.rankings()).toEqual([])
  } finally {
    await db.close()
  }
})

it('counts public showdown ranks for both players, split pots and all-in river kills', async () => {
  const db = await archive('', ':memory:')
  try {
    const deal = async (id: string, deck: string[]) => {
      const t = pair('甲', '乙')
      t.start(deck)
      t.move(t.actor, { type: 'raise', to: 1000 })
      t.move(t.actor, { type: 'call' })
      await db.write(id, t.history[0])
    }
    await deal('river', ['As', 'Ks', 'Ad', 'Kd', '4c', '2c', '5h', '9d', '6c', '3s', '7c', 'Kh'])
    await deal('cooler', ['Ah', '9s', 'As', 'Ts', '4c', 'Ad', 'Ks', 'Js', '6c', 'Qs', '7c', 'Ac'])
    await deal('split', ['2s', '3s', '4s', '5s', '6c', 'Th', 'Jh', 'Qh', '7c', 'Kh', '8c', 'Ah'])
    const [a, b] = await db.rankings()
    expect(a).toMatchObject({
      name: '甲', net: 2000, hands: 3,
      stats: {
        longestStreak: 1, biggestPot: 2000, bestNet: 1000, worstNet: 0, mainWins: 2, splits: 1,
        showdowns: 3, entered: 3, raised: 3, allIns: 3, allInWins: 2, riverKills: 1, kings: 1,
        showdownRanks: [0, 0, 0, 1, 0, 0, 0, 0, 1, 1],
      },
    })
    expect(b.stats).toMatchObject({
      pocketPairs: 2, aces: 2, kings: 0, entered: 3, raised: 0, worstNet: -1000,
      showdownRanks: [0, 1, 0, 0, 0, 0, 0, 1, 0, 1],
    })
    expect(JSON.stringify([a, b])).not.toMatch(/"log"|"board"|"cards"|"players"/)
  } finally {
    await db.close()
  }
})

it('persists new online stats beyond room history and rebuilds them after restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'poker-stats-'))
  const file = join(dir, 'stats.sqlite')
  let db = await archive('', file)
  try {
    const table = pair('甲', '乙')
    const saver = new RoomSaver(db, '123456', 'stats-room')
    const capture = () => saver.capture(table, 0, Date.now() + 60_000)
    capture()
    // A royal flush beats four aces without busting either player.
    const deck = ['Ah', 'Ks', 'Ad', 'Ts', '4c', 'As', 'Ac', 'Js', '6c', 'Qs', '7c', '2d']
    table.start(deck)
    table.move(table.actor, { type: 'raise', to: 60 })
    table.move(table.actor, { type: 'call' })
    while (!table.idle) table.move(table.actor, { type: 'check' })
    capture()
    for (let i = 0; i < HISTORY_LIMIT; i++) {
      table.start(deck)
      table.move(table.actor, { type: 'fold' })
      capture()
    }
    await saver.close(false)
    expect(table.history.at(-1)?.hand).toBe(2)
    const rows = await db.rankings()
    expect(rows).toMatchObject([
      { name: '甲', hands: HISTORY_LIMIT + 1, stats: { showdowns: 1, raised: 1, bestNet: 60 } },
      { name: '乙', hands: HISTORY_LIMIT + 1, stats: { showdowns: 1, aces: 1, entered: 1 } },
    ])
    expect(rows[0].stats.showdownRanks[9]).toBe(1)
    expect(rows[1].stats.showdownRanks[7]).toBe(1)
    await db.close()
    db = await archive('', file)
    expect(await db.rankings()).toEqual(rows)
  } finally {
    await db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

it('keeps squid transfers in the same hand as a late bounty', () => {
  const t = pair('甲', '乙')
  t.add({ name: '丙', joker: 'classic' })
  t.players[0].squids = 1
  t.start(['As', '7s', 'Qs', 'Ac', '2d', 'Qd', '4c', '2c', '5h', '9d', '6c', '3s', '7c', 'Kh'])
  t.move(t.actor, { type: 'fold' })
  t.move(t.actor, { type: 'fold' })
  expect(t.showHand(t.players[2])).toBe(true)
  expect(t.history[0].players.map(p => p.squidNet)).toEqual([20, -40, 20])
  expect(t.history[0].players.map(p => p.net)).toEqual(t.players.map(p => p.sessionNet))
})
