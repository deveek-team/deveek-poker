interface Stack {
  chips: number
  bet: number
  actedAt: number
}

export interface BettingSeat extends Stack {
  seat: number
  invested: number
  folded: boolean
}

export function bettingChoices(p: Stack, bet: number, lastRaise: number, opponentCanAct: boolean) {
  const maxTo = p.bet + p.chips
  return {
    call: Math.min(p.chips, bet - p.bet),
    minTo: Math.min(bet + lastRaise, maxTo),
    maxTo,
    canRaise: opponentCanAct && (p.actedAt < 0 || bet - p.actedAt >= lastRaise) && maxTo > bet,
  }
}

export function owesAction(p: Stack, bet: number, ableCount: number) {
  return p.bet < bet || (ableCount > 1 && p.actedAt < 0)
}

export function uncalled<T extends { invested: number }>(players: readonly T[]) {
  let top = players[0]
  let second = 0
  for (let i = 1; i < players.length; i++) {
    const p = players[i]
    if (p.invested > top.invested) {
      second = top.invested
      top = p
    } else {
      second = Math.max(second, p.invested)
    }
  }
  return { top, excess: top.invested - second }
}
