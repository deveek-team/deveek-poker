import type { JokerId, Move, SkillJoker } from '@deveek/protocol'

export interface PreflopStyle {
  /** Positive widens GTO opening range along the positional ladder; negative tightens it. */
  readonly openShift: number
  /** Multiplier on standard GTO opening raise size (e.g. 0.88 -> ~2.2 BB, 1.2 -> ~3.0 BB). */
  readonly openSizeMult: number
  /** Positive increases 3-bet/4-bet aggression in GTO spots; negative shifts toward call/fold. */
  readonly threeBetBias: number
  /** Positive increases preflop flat-calling defense; negative tightens calls. */
  readonly callBias: number
}

export interface PostflopStyle {
  readonly fold: number
  readonly check: number
  readonly call: number
  readonly smallRaise: number
  readonly largeRaise: number
  /** Extra weight on raises when facing a bet (encourages check-raises / counter-attacks). */
  readonly facingBetRaiseBoost?: number
}

export interface BotStyleSpec {
  readonly label: string
  readonly summary: string
  readonly preflop: PreflopStyle
  readonly postflop: PostflopStyle
}

/** 10 distinct GTO + personality archetypes. */
export const BOT_STYLES = {
  gtoBalanced: {
    label: '学院均衡',
    summary: '贴近标准 GTO 均衡频率，攻守与尺度高度平衡',
    preflop: { openShift: 0, openSizeMult: 1, threeBetBias: 0, callBias: 0 },
    postflop: { fold: 1, check: 1.05, call: 1.05, smallRaise: 1.15, largeRaise: 1.1 },
  },
  lag: {
    label: '松凶进攻',
    summary: '翻前开池偏宽，翻后高频持续施压与多街进攻',
    preflop: { openShift: 0.45, openSizeMult: 1.08, threeBetBias: 0.4, callBias: 0.05 },
    postflop: { fold: 0.45, check: 0.65, call: 1, smallRaise: 2.3, largeRaise: 3.8 },
  },
  nit: {
    label: '紧弱纪律',
    summary: '起手严谨克制，弃牌纪律强，重价值少轻诈',
    preflop: { openShift: -0.55, openSizeMult: 1, threeBetBias: -0.35, callBias: -0.45 },
    postflop: { fold: 2.35, check: 1.6, call: 1.2, smallRaise: 0.65, largeRaise: 0.3 },
  },
  creative: {
    label: '鬼才混打',
    summary: '边缘连张与小对子灵活混入，翻后爱用过牌与小注搅局',
    preflop: { openShift: 0.25, openSizeMult: 1, threeBetBias: 0.15, callBias: 0.15 },
    postflop: { fold: 0.95, check: 2.5, call: 0.85, smallRaise: 3.4, largeRaise: 0.45 },
  },
  trapper: {
    label: '埋伏慢打',
    summary: '强牌爱平跟与过牌隐藏牌力，诱导对手下注后反击',
    preflop: { openShift: -0.1, openSizeMult: 1, threeBetBias: -0.35, callBias: 0.35 },
    postflop: { fold: 1, check: 3.6, call: 2.1, smallRaise: 0.7, largeRaise: 0.5, facingBetRaiseBoost: 1.6 },
  },
  overbettor: {
    label: '极化重炮',
    summary: '偏好极化大注与超池重压，少平跟少下小注',
    preflop: { openShift: -0.05, openSizeMult: 1.2, threeBetBias: 0.3, callBias: -0.3 },
    postflop: { fold: 1.4, check: 1.2, call: 0.6, smallRaise: 0.5, largeRaise: 4.4 },
  },
  callingStation: {
    label: '黏人跟注',
    summary: '防守宽阔极少轻弃，偏爱跟注抓诈唬看摊牌',
    preflop: { openShift: 0.15, openSizeMult: 1, threeBetBias: -0.45, callBias: 0.55 },
    postflop: { fold: 0.4, check: 1.5, call: 3.6, smallRaise: 0.7, largeRaise: 0.4 },
  },
  smallBall: {
    label: '小球高频',
    summary: '小额开池高频看翻牌，翻后以高频小注与薄价值控池',
    preflop: { openShift: 0.25, openSizeMult: 0.88, threeBetBias: -0.15, callBias: 0.25 },
    postflop: { fold: 1.05, check: 0.75, call: 1.2, smallRaise: 4.2, largeRaise: 0.6 },
  },
  threeBetManiac: {
    label: '狂热再加',
    summary: '翻前高频 3-Bet 挤压，翻后面对下注强势反加争夺主动权',
    preflop: { openShift: 0.35, openSizeMult: 1.12, threeBetBias: 0.65, callBias: -0.2 },
    postflop: { fold: 0.55, check: 0.55, call: 0.75, smallRaise: 2.5, largeRaise: 3.4, facingBetRaiseBoost: 1.9 },
  },
  checkRaiser: {
    label: '暗夜伏击',
    summary: '紧凶起手搭配翻后先过牌设伏，擅长过牌加注反击',
    preflop: { openShift: -0.15, openSizeMult: 1, threeBetBias: 0.2, callBias: 0.05 },
    postflop: { fold: 1.1, check: 2.4, call: 0.9, smallRaise: 1.2, largeRaise: 2.6, facingBetRaiseBoost: 2.6 },
  },
} as const satisfies Record<string, BotStyleSpec>

export type BotStyle = keyof typeof BOT_STYLES

export interface BotProfile {
  readonly name: string
  readonly joker: SkillJoker
  readonly style: BotStyle
  readonly influence: number
}

/**
 * All 24 non-classic Jokers, each uniquely bound to a fixed bot name and a fixed
 * GTO + personality profile.
 */
export const BOT_PROFILES: readonly BotProfile[] = [
  { name: '黑桃七', joker: 'spade', style: 'lag', influence: 0.45 },
  { name: '薄荷汽水', joker: 'mint', style: 'nit', influence: 0.42 },
  { name: '日落', joker: 'gold', style: 'creative', influence: 0.44 },
  { name: '月光', joker: 'moon', style: 'trapper', influence: 0.42 },
  { name: '小红帽', joker: 'scarlet', style: 'overbettor', influence: 0.45 },
  { name: '绿豆冰', joker: 'glacier', style: 'callingStation', influence: 0.42 },
  { name: '大橘', joker: 'honey', style: 'smallBall', influence: 0.43 },
  { name: '火花', joker: 'blaze', style: 'threeBetManiac', influence: 0.45 },
  { name: '滴答', joker: 'clock', style: 'gtoBalanced', influence: 0.14 },
  { name: '夜游', joker: 'mask', style: 'checkRaiser', influence: 0.43 },
  { name: '星尘', joker: 'orbit', style: 'gtoBalanced', influence: 0.22 },
  { name: '金币', joker: 'diamond', style: 'smallBall', influence: 0.39 },
  { name: '小尾巴', joker: 'lulu', style: 'lag', influence: 0.41 },
  { name: '桃心糖', joker: 'heart', style: 'callingStation', influence: 0.38 },
  { name: '彩虹糖', joker: 'prism', style: 'creative', influence: 0.41 },
  { name: '双面客', joker: 'duo', style: 'overbettor', influence: 0.42 },
  { name: '胶片', joker: 'negative', style: 'trapper', influence: 0.39 },
  { name: '福来', joker: 'lion', style: 'threeBetManiac', influence: 0.43 },
  { name: '黑胡子', joker: 'captain', style: 'overbettor', influence: 0.44 },
  { name: '花吹雪', joker: 'sakura', style: 'smallBall', influence: 0.4 },
  { name: '像素侠', joker: 'arcade', style: 'lag', influence: 0.42 },
  { name: '三叶草', joker: 'pond', style: 'nit', influence: 0.38 },
  { name: '白手套', joker: 'mime', style: 'checkRaiser', influence: 0.41 },
  { name: '奶昔', joker: 'sundae', style: 'callingStation', influence: 0.37 },
]

const PROFILE_BY_NAME = new Map<string, BotProfile>(
  BOT_PROFILES.map((profile) => [profile.name, profile]),
)

const PROFILE_BY_JOKER = new Map<JokerId, BotProfile>(
  BOT_PROFILES.map((profile) => [profile.joker, profile]),
)

export function botProfileByName(name: string): BotProfile | undefined {
  return PROFILE_BY_NAME.get(name)
}

export function botProfileByJoker(joker: JokerId): BotProfile | undefined {
  return PROFILE_BY_JOKER.get(joker)
}

export function practiceBotOrder(random = Math.random): BotProfile[] {
  const order = [...BOT_PROFILES]
  for (let i = order.length - 1; i > 0; i--) {
    const next = Math.floor(random() * (i + 1))
    const bot = order[i]
    order[i] = order[next]
    order[next] = bot
  }
  return order
}

export interface ActionFrequency {
  move: Move
  probability: number
}

export interface StyleContext {
  readonly allInTo?: number
  readonly preflop?: boolean
  readonly facingBet?: boolean
}

export function styleStrategy(
  strategy: readonly ActionFrequency[],
  profile?: BotProfile,
  context?: StyleContext,
): readonly ActionFrequency[] {
  if (!profile) return strategy

  const leading = Math.max(...strategy.map((action) => action.probability))
  const influence = profile.influence * Math.min(1, (0.92 - leading) / 0.17)
  if (influence <= 0) return strategy

  const preference: PostflopStyle = BOT_STYLES[profile.style].postflop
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
  const facingRaiseBoost =
    context?.facingBet && !context?.preflop ? (preference.facingBetRaiseBoost ?? 1) : 1
  const tilted = strategy.map(({ move, probability }) => {
    if (!probability) return 0
    if (move.type !== 'raise') return probability * preference[move.type]
    if (allInTo !== undefined && move.to >= allInTo) {
      const cap = context?.preflop ? 1.15 : 1.75
      return probability * Math.min(cap, preference.largeRaise)
    }
    const size = low === high ? 0.5 : (move.to - low) / (high - low)
    const raiseWeight =
      preference.smallRaise + size * (preference.largeRaise - preference.smallRaise)
    return probability * raiseWeight * facingRaiseBoost
  })
  const total = tilted.reduce((sum, weight) => sum + weight, 0)
  if (total <= 0) return strategy
  // Blend with the original frequencies so each supported line retains most of its weight.
  return strategy.map(({ move, probability }, i) => ({
    move,
    probability: (1 - influence) * probability + (influence * tilted[i]) / total,
  }))
}
