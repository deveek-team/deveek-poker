import { SKILL_JOKERS, usernameKey, type Ranking } from '@deveek/protocol'

// Shared by the local preview and browser layout tests. No accounts or archive writes.
export function previewRankings(name: string): Ranking[] {
  const leaders = ['薄荷汽水', '北极星', name, '小方块', '夜航', '大西洋', '三叶草', '很长很长很长很长的玩家名']
  return Array.from({ length: 22 }, (_, i) => {
    const player = leaders[i] ?? '玩家' + (i + 1)
    const hands = 205 - i * 3
    const rare = i < 3
    return {
      rank: i + 1,
      name: i !== 2 && usernameKey(player) === usernameKey(name) ? '示例牌手' + i : player,
      hands,
      net: [10452, 10148, 8297, 7258, 4274, 80, 20][i] ?? -20 * (i - 6),
      joker: SKILL_JOKERS[(i * 7 + 9) % SKILL_JOKERS.length],
      stats: {
        mainWins: 52, splits: 2, biggestPot: 4600, bestNet: 2870, worstNet: -1040, longestStreak: 5,
        showdowns: rare ? 56 : 55, showdownRanks: [4, 13, 15, 8, 8, 4, 3, +(i === 1), +(i === 2), +(i === 0)],
        entered: 98, raised: 26, allIns: 9, allInWins: 6, uncontested: 23, pocketPairs: 10, aces: 2, kings: 1,
        riverKills: 3, coolers: 1, bounties: 2, bountyChips: 420, squidLosses: 6, sideBetWins: 4,
      },
    }
  })
}
