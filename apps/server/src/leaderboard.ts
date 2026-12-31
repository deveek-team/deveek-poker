import {
  DEFAULT_JOKER, isTestUser, ProfileSchema, usernameKey,
  type HandResult, type Ranking, type RankingStats, type Summary,
} from '@deveek/protocol'

// Only scalar results survive aggregation. In particular, don't retain logs, boards or bounty cards.
function result(hand: Summary, p: HandResult) {
  const main = hand.pots[0]
  const mainWin = main?.winners.includes(p.seat)
  return {
    net: p.net,
    sideBetOnly: p.sideBetOnly,
    preflop: p.preflop,
    allIn: p.allIn,
    rank: p.showdownRank,
    pair: p.showdownPair,
    mainWin,
    split: mainWin && main.winners.length > 1,
    pot: mainWin && main.winners.length === 1 ? main.amount : 0,
    highlight: hand.highlight?.winnerId === p.id ? hand.highlight.kind : undefined,
    bounty: hand.bounty?.winnerId === p.id ? hand.bounty.total : 0,
    lostSquid: hand.squidSettlement?.loserId === p.id,
    sideBetWin: (p.sideBetNet ?? 0) > 0,
  }
}

type Result = ReturnType<typeof result>
type Total = Pick<Ranking, 'name' | 'hands' | 'net' | 'stats'>
interface PlayerHistory {
  name: string
  games: Map<string, Map<number, Result>>
  total?: Total
}

function summarize(player: PlayerHistory): Total {
  const stats: RankingStats = {
    bestNet: 0, worstNet: 0, longestStreak: 0, biggestPot: 0,
    mainWins: 0, splits: 0, uncontested: 0, showdowns: 0, showdownRanks: Array(10).fill(0),
    pocketPairs: 0, aces: 0, kings: 0, entered: 0, raised: 0, allIns: 0, allInWins: 0,
    riverKills: 0, coolers: 0, bounties: 0, bountyChips: 0, squidLosses: 0, sideBetWins: 0,
  }
  let hands = 0, net = 0
  for (const game of player.games.values()) {
    let previous = 0, streak = 0
    for (const [hand, r] of [...game].sort(([a], [b]) => a - b)) {
      net += r.net
      if (r.sideBetWin) stats.sideBetWins++
      if (r.sideBetOnly) continue
      hands++
      stats.bestNet = Math.max(stats.bestNet, r.net)
      stats.worstNet = Math.min(stats.worstNet, r.net)
      stats.biggestPot = Math.max(stats.biggestPot, r.pot)
      streak = r.net > 0 ? (hand === previous + 1 ? streak + 1 : 1) : 0
      stats.longestStreak = Math.max(stats.longestStreak, streak)
      previous = hand
      if (r.mainWin) {
        if (r.split) stats.splits++
        else stats.mainWins++
        if (r.rank === undefined) stats.uncontested++
      }
      if (r.rank !== undefined) {
        stats.showdowns++
        stats.showdownRanks[r.rank]++
        if (r.pair) stats.pocketPairs++
        if (r.pair === 'AA') stats.aces++
        if (r.pair === 'KK') stats.kings++
      }
      if (r.preflop) stats.entered++
      if (r.preflop === 'raise') stats.raised++
      if (r.allIn) {
        stats.allIns++
        if (r.net > 0) stats.allInWins++
      }
      if (r.highlight === 'riverKill') stats.riverKills++
      if (r.highlight === 'cooler') stats.coolers++
      if (r.bounty) {
        stats.bounties++
        stats.bountyChips += r.bounty
      }
      if (r.lostSquid) stats.squidLosses++
    }
  }
  return { name: player.name, hands, net, stats }
}

export function leaderboard() {
  const players = new Map<string, PlayerHistory>()
  const seats = new Map<string, string[]>()
  let sorted: [string, Total][] | undefined

  // A late bounty may change a record, a streak and even the sign of a hand.
  // Invalidate only the players in the previous or new version of this hand.
  function record(gameId: string, hand: Summary) {
    const id = gameId + ':' + hand.hand
    for (const key of seats.get(id) ?? []) {
      const player = players.get(key)!
      const game = player.games.get(gameId)!
      game.delete(hand.hand)
      if (!game.size) player.games.delete(gameId)
      if (!player.games.size) players.delete(key)
      player.total = undefined
      sorted = undefined
    }
    seats.delete(id)
    if (hand.mode !== 'classic' || hand.players.some(p => p.bot !== false)) return
    const keys: string[] = []
    for (const p of hand.players) {
      const key = usernameKey(p.name)
      if (isTestUser(key)) continue
      const player: PlayerHistory = players.get(key) ?? { name: p.name, games: new Map() }
      const game = player.games.get(gameId) ?? new Map<number, Result>()
      game.set(hand.hand, result(hand, p))
      player.games.set(gameId, game)
      player.total = undefined
      players.set(key, player)
      keys.push(key)
    }
    if (keys.length) {
      seats.set(id, keys)
      sorted = undefined
    }
  }

  function rankings(accounts: Record<string, unknown>[]) {
    const profiles = new Map(accounts.map(row => [String(row.username), row]))
    sorted ??= [...players].map(([key, player]): [string, Total] => [key, player.total ??= summarize(player)])
      .filter(([, row]) => row.hands > 0)
      .sort(([, a], [, b]) => b.net - a.net || a.name.localeCompare(b.name, 'zh'))
    const rows: Ranking[] = []
    let rank = 0
    for (const [key, row] of sorted) {
      const profile = profiles.get(key)
      if (profile?.is_test) continue
      const joker = ProfileSchema.shape.joker.safeParse(profile?.joker).data ?? DEFAULT_JOKER
      if (row.net !== rows.at(-1)?.net) rank = rows.length + 1
      rows.push({ ...row, rank, joker })
    }
    return rows
  }
  return { record, rankings }
}
