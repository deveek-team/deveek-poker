import type { Move } from '@deveek/protocol'

const preferences = {
  aggressive: { fold: 0.45, check: 0.65, call: 1, smallRaise: 2.3, largeRaise: 4 },
  conservative: { fold: 2.4, check: 1.6, call: 1.25, smallRaise: 0.65, largeRaise: 0.3 },
  unorthodox: { fold: 0.95, check: 2.6, call: 0.85, smallRaise: 3.4, largeRaise: 0.45 },
  trapper: { fold: 1, check: 3.8, call: 2.2, smallRaise: 0.7, largeRaise: 0.45 },
  bigBettor: { fold: 1.45, check: 1.2, call: 0.6, smallRaise: 0.5, largeRaise: 4.4 },
  sticky: { fold: 0.4, check: 1.55, call: 3.5, smallRaise: 0.7, largeRaise: 0.4 },
  smallBettor: { fold: 1.05, check: 0.75, call: 1.2, smallRaise: 4.2, largeRaise: 0.65 },
}

export interface BotProfile {
  readonly name: string
  readonly style: keyof typeof preferences
  readonly influence: number
}

const PRACTICE_PROFILES: readonly BotProfile[] = [
  { name: '黑桃七', style: 'aggressive', influence: 0.45 },
  { name: '薄荷汽水', style: 'conservative', influence: 0.42 },
  { name: '日落', style: 'unorthodox', influence: 0.45 },
  { name: '月光', style: 'trapper', influence: 0.4 },
  { name: '小红帽', style: 'bigBettor', influence: 0.45 },
  { name: '绿豆冰', style: 'sticky', influence: 0.4 },
  { name: '大橘', style: 'smallBettor', influence: 0.43 },
]

const RESERVE_PROFILES: readonly BotProfile[] = [
  { name: '星尘', style: 'unorthodox', influence: 0.27 },
  { name: '火花', style: 'aggressive', influence: 0.42 },
  { name: '三叶草', style: 'conservative', influence: 0.29 },
  { name: '金币', style: 'unorthodox', influence: 0.4 },
  { name: '夜游', style: 'aggressive', influence: 0.36 },
]

export const BOT_PROFILES = [...PRACTICE_PROFILES, ...RESERVE_PROFILES]

export function practiceBotOrder(random = Math.random) {
  const order = [...PRACTICE_PROFILES]
  for (let i = order.length - 1; i > 0; i--) {
    const next = Math.floor(random() * (i + 1))
    const bot = order[i]
    order[i] = order[next]
    order[next] = bot
  }
  // A reserve can fill the last seat if the human uses one of the seven names.
  return [...order, ...RESERVE_PROFILES]
}

interface ActionFrequency {
  move: Move
  probability: number
}

export interface StyleContext {
  readonly allInTo?: number
  readonly preflop?: boolean
}

export function styleStrategy(
  strategy: readonly ActionFrequency[],
  profile?: BotProfile,
  context?: StyleContext,
) {
  if (!profile) return strategy

  const leading = Math.max(...strategy.map((action) => action.probability))
  const influence = profile.influence * Math.min(1, (0.92 - leading) / 0.17)
  if (influence <= 0) return strategy

  const preference = preferences[profile.style]
  const allInTo = context?.allInTo
  const raises = strategy.flatMap(({ move, probability }) =>
    probability > 0 && move.type === 'raise' ? [move.to] : [],
  )
  // Scale normal bet/raise sizes independently from an all-in so a large jam
  // neither squashes normal big raises nor absorbs the full largeRaise boost.
  const normalRaises = allInTo !== undefined ? raises.filter((to) => to < allInTo) : raises
  const scale = normalRaises.length ? normalRaises : raises
  const low = Math.min(...scale)
  const high = Math.max(...scale)
  const tilted = strategy.map(({ move, probability }) => {
    if (!probability) return 0
    if (move.type !== 'raise') return probability * preference[move.type]
    if (allInTo !== undefined && move.to >= allInTo) {
      const cap = context?.preflop ? 1.15 : 1.75
      return probability * Math.min(cap, preference.largeRaise)
    }
    const size = low === high ? 0.5 : (move.to - low) / (high - low)
    return probability * (preference.smallRaise + size * (preference.largeRaise - preference.smallRaise))
  })
  const total = tilted.reduce((sum, weight) => sum + weight, 0)
  // Blend with the original frequencies so each supported line retains most of its weight.
  return strategy.map(({ move, probability }, i) => ({
    move,
    probability: (1 - influence) * probability + (influence * tilted[i]) / total,
  }))
}
