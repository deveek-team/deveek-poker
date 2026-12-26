import {
  CHALLENGE_JOKER_IDS,
  type BossPowerId,
  type BuiltInChallengeJokerId,
  type ChallengeActiveComboView,
  type ChallengeActiveSkillId,
  type ChallengeArchetype,
  type ChallengeBotPersonaId,
  type ChallengeComboId,
  type ChallengeComplexity,
  type ChallengeHandMods,
  type ChallengeItemId,
  type ChallengeJokerId,
  type ChallengeMutatorId,
  type ChallengeRarity,
  type ChallengeRelicId,
  type ChallengeTargetKind,
  type JokerId,
  type SkillJoker,
} from '@deveek/protocol'
import type { BotStyle } from './bot-styles'

export type SynergyTag =
  | 'expand_hole'
  | 'expand_board'
  | 'swap_burn'
  | 'paint_flush'
  | 'print_wild'
  | 'straight_mod'
  | 'lowball'
  | 'oracle_peek'
  | 'hook_control'
  | 'tempo_cd'
  | 'thin_ban'
  | 'enchant_stash'

export interface ChallengeJokerEffectParams {
  /** Extra hole cards dealt at [Lv1, Lv2]. */
  extraHole?: readonly [number, number]
  /** Extra flop cards dealt at [Lv1, Lv2]. */
  extraFlop?: readonly [number, number]
  /** Extra river cards dealt at [Lv1, Lv2]. */
  extraRiver?: readonly [number, number]
  /** Exclusive dark community cards dealt for human at [Lv1, Lv2]. */
  exclusiveBoardCount?: readonly [number, number]
  /** Parallel extra river runouts at [Lv1, Lv2]. */
  extraRunouts?: readonly [number, number]
  /** Wild cards injected on recruit/upgrade at [Lv1, Lv2]. */
  wildInject?: readonly [number, number]
  /** Fold refund fraction at [Lv1, Lv2]. */
  foldRefund?: readonly [number, number]
  /** Survival floor % of start stack at [Lv1, Lv2]. */
  saveFloor?: readonly [number, number]
  /** Extra stage hands at [Lv1, Lv2]. */
  extraHands?: readonly [number, number]
  /** Gold bonus at [Lv1, Lv2]. */
  goldBonus?: readonly [number, number]
  /** Shop discount multiplier at [Lv1, Lv2], e.g. [0.8, 0.7]. */
  shopDiscount?: readonly [number, number]
}

export interface ChallengeJokerSpec {
  id: ChallengeJokerId
  name: string
  /** Core mechanic keyword(s) from docs/CHALLENGE_MECHANICS.md. */
  verb: string
  archetype: ChallengeArchetype
  rarity: ChallengeRarity
  complexity: ChallengeComplexity
  kind: 'passive' | 'active'
  tags?: readonly SynergyTag[]
  /** Optional formal portrait art from /art/<id>.png. Undefined => rendered as a Blank Joker Card. */
  art?: JokerId
  sigil: string
  accent: string
  text: string
  goldText: string
  price: number
  active?: {
    skillId: ChallengeActiveSkillId
    name: string
    cooldown: readonly [number, number]
    needsTarget?: ChallengeTargetKind
    postflopOnly?: boolean
  }
  params?: ChallengeJokerEffectParams
  /** Optional custom trigger for runtime-registered Blank Jokers in dev/test. */
  customTrigger?: 'any_win' | 'showdown_win' | 'bluff_win' | 'super_hand'
}

export const BUILTIN_CHALLENGE_JOKERS: Record<BuiltInChallengeJokerId, ChallengeJokerSpec> = {
  // === 扩牌流 (Card Expansion · 6) ===
  ch_third_hand: {
    id: 'ch_third_hand',
    name: '第三只手',
    verb: '扩容',
    archetype: '扩牌',
    rarity: 'rare',
    complexity: 'simple',
    kind: 'passive',
    tags: ['expand_hole'],
    sigil: '+1🃏',
    accent: '#38bdf8',
    text: '每手起手多发 1 张底牌（3 张底牌 8 选 5）。',
    goldText: '起手多发 2 张底牌（4 张底牌 9 选 5）！',
    price: 115,
    params: { extraHole: [1, 2] },
  },
  ch_extra_draw: {
    id: 'ch_extra_draw',
    name: '暗抽一手',
    verb: '扩容',
    archetype: '扩牌',
    rarity: 'common',
    complexity: 'simple',
    kind: 'active',
    tags: ['expand_hole', 'tempo_cd'],
    sigil: '＋🃏',
    accent: '#60a5fa',
    text: '主动：从牌库 2 选 1 择优多摸 1 张底牌（最高 5 张）。',
    goldText: '冷却 1 手，升级为 3 选 1 择优精准补牌！',
    price: 90,
    active: {
      skillId: 'extra_draw_skill',
      name: '择优暗抽',
      cooldown: [2, 1],
    },
  },
  ch_sixth_board: {
    id: 'ch_sixth_board',
    name: '第六公牌',
    verb: '扩桌',
    archetype: '扩牌',
    rarity: 'rare',
    complexity: 'simple',
    kind: 'passive',
    tags: ['expand_board'],
    sigil: '6桌',
    accent: '#22d3ee',
    text: '河牌圈连发 2 张河牌（全桌共 6 张公共牌）。',
    goldText: '翻牌多发 1 张 + 河牌多发 1 张（共 7 张公牌）！',
    price: 105,
    params: { extraFlop: [0, 1], extraRiver: [1, 1] },
  },
  ch_private_card: {
    id: 'ch_private_card',
    name: '私享暗牌',
    verb: '独享',
    archetype: '扩牌',
    rarity: 'legendary',
    complexity: 'simple',
    kind: 'passive',
    tags: ['expand_board', 'expand_hole'],
    sigil: '🔒',
    accent: '#a78bfa',
    text: '翻牌时额外发 1 张仅你自己可用的专属公牌。',
    goldText: '翻牌与转牌各发 1 张专属公牌（共 2 张独享）。',
    price: 125,
    params: { exclusiveBoardCount: [1, 2] },
  },
  ch_run_twice: {
    id: 'ch_run_twice',
    name: '平行河牌',
    verb: '双跑',
    archetype: '扩牌',
    rarity: 'legendary',
    complexity: 'medium',
    kind: 'passive',
    tags: ['expand_board', 'hook_control'],
    sigil: '⑂',
    accent: '#818cf8',
    text: '河牌摊牌将输时，自动平行多跑 1 张河牌，任赢其一即胜。',
    goldText: '平行多跑 2 张备用河牌（三线河牌任赢其一即胜）。',
    price: 125,
    params: { extraRunouts: [1, 2] },
  },
  ch_borrow_card: {
    id: 'ch_borrow_card',
    name: '借花献佛',
    verb: '借牌',
    archetype: '扩牌',
    rarity: 'rare',
    complexity: 'simple',
    kind: 'active',
    tags: ['expand_hole', 'oracle_peek'],
    sigil: '⧉',
    accent: '#34d399',
    text: '主动：翻牌后复制 1 名对手最大底牌加入自己手牌。',
    goldText: '冷却 1 手，顺便看穿该对手全部底牌。',
    price: 100,
    active: {
      skillId: 'borrow_card_skill',
      name: '借牌入掌',
      cooldown: [2, 1],
      needsTarget: 'enemy',
      postflopOnly: true,
    },
  },

  // === 魔术流 (Swap, Burn, Paint, Stash · 6) ===
  ch_sleight: {
    id: 'ch_sleight',
    name: '袖里乾坤',
    verb: '换牌',
    archetype: '魔术',
    rarity: 'common',
    complexity: 'simple',
    kind: 'active',
    tags: ['swap_burn', 'tempo_cd'],
    sigil: '⇄',
    accent: '#ff7066',
    text: '主动：暗弃 1 张底牌并从牌库随机重抽。',
    goldText: '冷却 1 手，每次换牌自动从牌库 2 选 1 挑最好的。',
    price: 85,
    active: {
      skillId: 'sleight_swap',
      name: '暗换底牌',
      cooldown: [1, 1],
      needsTarget: 'hole',
    },
  },
  ch_board_swap: {
    id: 'ch_board_swap',
    name: '天地互换',
    verb: '互换',
    archetype: '魔术',
    rarity: 'legendary',
    complexity: 'simple',
    kind: 'active',
    tags: ['swap_burn', 'expand_board'],
    sigil: '⇅',
    accent: '#fb923c',
    text: '主动：翻牌后用废底牌偷走 1 张危险公牌，拆毁对手牌面。',
    goldText: '冷却缩至 1 手，每手都能精准偷走对手赖以成牌的公牌。',
    price: 120,
    active: {
      skillId: 'board_swap_skill',
      name: '底公互换',
      cooldown: [2, 1],
      needsTarget: 'holeAndBoard',
      postflopOnly: true,
    },
  },
  ch_pickpocket: {
    id: 'ch_pickpocket',
    name: '顺手牵羊',
    verb: '互换',
    archetype: '魔术',
    rarity: 'rare',
    complexity: 'simple',
    kind: 'active',
    tags: ['swap_burn', 'lowball'],
    sigil: '🤏',
    accent: '#f472b6',
    text: '主动：拿最差牌换对手最大牌（倒置比小时自动反向塞大牌！）。',
    goldText: '冷却缩至 1 手，且顺便看清对手剩余暗牌。',
    price: 105,
    active: {
      skillId: 'pickpocket_skill',
      name: '偷梁换柱',
      cooldown: [2, 1],
      needsTarget: 'enemy',
    },
  },
  ch_pyro: {
    id: 'ch_pyro',
    name: '焚牌魔术师',
    verb: '烧牌',
    archetype: '魔术',
    rarity: 'rare',
    complexity: 'simple',
    kind: 'active',
    tags: ['swap_burn'],
    sigil: '🔥',
    accent: '#ef4444',
    text: '主动：翻牌后彻底烧毁 1 张公牌（不补牌，桌面至少留 2 张，冷却 1 手）。',
    goldText: '每手最多可发动 2 次（连烧 2 张公牌，不补牌，桌面至少留 2 张）！',
    price: 100,
    active: {
      skillId: 'pyro_burn_skill',
      name: '焚毁公牌',
      cooldown: [1, 1],
      needsTarget: 'board',
      postflopOnly: true,
    },
  },
  ch_suit_painter: {
    id: 'ch_suit_painter',
    name: '染花画师',
    verb: '变牌',
    archetype: '魔术',
    rarity: 'common',
    complexity: 'simple',
    kind: 'active',
    tags: ['paint_flush', 'print_wild'],
    sigil: '🎨',
    accent: '#59b5ff',
    text: '主动：选 1 张底牌作目标花色染全手（翻后顺带染最新公牌）。',
    goldText: '冷却 1 手，翻牌后连染最新 2 张公共牌冲天同花！',
    price: 90,
    active: {
      skillId: 'paint_suit_skill',
      name: '全手染花',
      cooldown: [2, 1],
      needsTarget: 'hole',
    },
  },
  ch_sleeve_pocket: {
    id: 'ch_sleeve_pocket',
    name: '锦囊暗袋',
    verb: '藏牌',
    archetype: '魔术',
    rarity: 'rare',
    complexity: 'simple',
    kind: 'active',
    tags: ['enchant_stash', 'print_wild'],
    sigil: '🎒',
    accent: '#f59e0b',
    text: '主动：拓印 1 张非鬼底牌存进袖口（本手保留），下局替换最差牌。',
    goldText: '冷却 1 手，下局改为直接额外带入手牌（变相扩容 +1）！',
    price: 100,
    active: {
      skillId: 'sleeve_stash_skill',
      name: '袖口藏牌',
      cooldown: [2, 1],
      needsTarget: 'hole',
    },
  },

  // === 超规流 (Super Hands, Print, Wilds, Dial, Lowball · 6) ===
  ch_copier: {
    id: 'ch_copier',
    name: '黑市复印机',
    verb: '印牌',
    archetype: '超规',
    rarity: 'legendary',
    complexity: 'simple',
    kind: 'active',
    tags: ['print_wild', 'enchant_stash'],
    sigil: '🖨',
    accent: '#10b981',
    text: '主动：将你最大 1 张底牌永久复制 1 份进牌库（满库时自动替换最低牌）。',
    goldText: '冷却 1 手，且复制牌立刻塞 1 份到下张公牌顶！',
    price: 115,
    active: {
      skillId: 'copier_print_skill',
      name: '印牌入库',
      cooldown: [2, 1],
    },
  },
  ch_wild_joker: {
    id: 'ch_wild_joker',
    name: '鬼牌魔匠',
    verb: '印牌·鬼牌',
    archetype: '超规',
    rarity: 'legendary',
    complexity: 'complex',
    kind: 'passive',
    tags: ['print_wild', 'paint_flush'],
    sigil: '★',
    accent: '#facc15',
    text: '入队与每过一关各塞 1 张万能鬼牌（★），对手发牌永不摸鬼牌！',
    goldText: '立刻再塞 1 张万能鬼牌（★），牌库鬼牌上限提至 6 张！',
    price: 135,
    params: { wildInject: [1, 1] },
  },
  ch_clone_ace: {
    id: 'ch_clone_ace',
    name: '镜像变对',
    verb: '变牌',
    archetype: '超规',
    rarity: 'rare',
    complexity: 'simple',
    kind: 'active',
    tags: ['print_wild', 'swap_burn'],
    sigil: '🂡',
    accent: '#4ade80',
    text: '主动：将最低底牌克隆成与最高底牌同点同花（配鬼牌升格 A）。',
    goldText: '冷却 1 手，手牌 ≥3 张时一次同步克隆 2 张！',
    price: 110,
    active: {
      skillId: 'clone_rank_skill',
      name: '完全克隆',
      cooldown: [2, 1],
    },
  },
  ch_rank_dial: {
    id: 'ch_rank_dial',
    name: '点数拨盘',
    verb: '变牌',
    archetype: '超规',
    rarity: 'common',
    complexity: 'simple',
    kind: 'active',
    tags: ['straight_mod', 'print_wild'],
    sigil: '▲1',
    accent: '#2dd4bf',
    text: '主动：将指定 1 张底牌点数 +1 阶（K 升 A，轻松连顺）。',
    goldText: '改为将全部底牌同时点数 +1 阶！',
    price: 85,
    active: {
      skillId: 'rank_dial_skill',
      name: '升阶 +1',
      cooldown: [1, 1],
      needsTarget: 'hole',
    },
  },
  ch_lowball: {
    id: 'ch_lowball',
    name: '倒置裁判',
    verb: '反转',
    archetype: '超规',
    rarity: 'legendary',
    complexity: 'complex',
    kind: 'active',
    tags: ['lowball', 'oracle_peek'],
    sigil: '⟲',
    accent: '#e879f9',
    text: '主动：开启倒置审判——本手摊牌牌型越小越赢！',
    goldText: '冷却 2 手，开启时把你最大底牌换成不凑对的 2–7 低牌。',
    price: 115,
    active: {
      skillId: 'lowball_flip_skill',
      name: '倒置比小',
      cooldown: [3, 2],
    },
  },
  ch_spade: {
    id: 'ch_spade',
    name: '黑桃魔术',
    verb: '变牌·改型',
    archetype: '超规',
    rarity: 'common',
    complexity: 'simple',
    kind: 'passive',
    tags: ['paint_flush'],
    art: 'spade',
    sigil: '♠',
    accent: '#9db7d9',
    text: '开局把手牌中所有♣自动变♠，且 4 张♠即成同花。',
    goldText: '手牌所有♣与♦均视为♠凑同花，4 张♠即成同花！',
    price: 95,
  },

  // === 先知流 (Oracle, Scry, X-Ray, Radar, Expose · 6) ===
  ch_moon: {
    id: 'ch_moon',
    name: '月夜占卜',
    verb: '控顶',
    archetype: '先知',
    rarity: 'rare',
    complexity: 'simple',
    kind: 'active',
    tags: ['oracle_peek', 'tempo_cd'],
    art: 'moon',
    sigil: '☾',
    accent: '#b794ff',
    text: '主动：翻牌后偷看牌库顶 3 张，选 1 张作下张公牌。',
    goldText: '冷却缩至 1 手，连续两街精准定制转牌与河牌。',
    price: 105,
    active: {
      skillId: 'moon_scry',
      name: '三选控顶',
      cooldown: [2, 1],
      postflopOnly: true,
    },
  },
  ch_crystal: {
    id: 'ch_crystal',
    name: '预言水晶球',
    verb: '看牌',
    archetype: '先知',
    rarity: 'rare',
    complexity: 'simple',
    kind: 'passive',
    tags: ['oracle_peek', 'hook_control'],
    sigil: '🔮',
    accent: '#c084fc',
    text: '翻牌前自动在日志板预言即将发出的前 2 张翻牌。',
    goldText: '翻牌前直接预言全部 3 张翻牌 + 转牌！',
    price: 95,
  },
  ch_xray: {
    id: 'ch_xray',
    name: '透视老千',
    verb: '看牌·控行',
    archetype: '先知',
    rarity: 'common',
    complexity: 'simple',
    kind: 'active',
    tags: ['oracle_peek', 'lowball', 'hook_control'],
    sigil: '👁',
    accent: '#46efad',
    text: '主动：看穿 1 名对手全部暗牌，且翻牌后同步冻结对手本街加注！',
    goldText: '冷却缩至 1 手，同时播报对方当前牌型并看穿下张公牌。',
    price: 90,
    active: {
      skillId: 'xray_peek',
      name: '透视定身',
      cooldown: [2, 1],
      needsTarget: 'enemy',
    },
  },
  ch_radar: {
    id: 'ch_radar',
    name: '读心雷达',
    verb: '看牌·换牌',
    archetype: '先知',
    rarity: 'common',
    complexity: 'simple',
    kind: 'passive',
    tags: ['oracle_peek', 'hook_control'],
    sigil: '📡',
    accent: '#38bdf8',
    text: '翻牌自动播报领先/落后；若落后，每手自动免费重抽 1 次最差底牌！',
    goldText: '落后自救改为 2 选 1 择优重抽，且领先时自动看穿最强对手 1 张暗牌！',
    price: 95,
  },
  ch_intimidator: {
    id: 'ch_intimidator',
    name: '暗巷威压',
    verb: '明牌·换牌',
    archetype: '先知',
    rarity: 'rare',
    complexity: 'medium',
    kind: 'active',
    tags: ['oracle_peek', 'swap_burn'],
    sigil: '⚡',
    accent: '#f97316',
    text: '主动：迫对手亮 1 张暗牌，并把其另 1 张底牌强行重抽成 ≤8 低牌！',
    goldText: '冷却 1 手，直接迫对手全亮并将高牌全部重抽成 ≤7 低牌！',
    price: 100,
    active: {
      skillId: 'intimidate_show',
      name: '威压拆牌',
      cooldown: [2, 1],
      needsTarget: 'hiddenEnemy',
    },
  },
  ch_lulu: {
    id: 'ch_lulu',
    name: '狗尾巴戏法',
    verb: '明牌·控行',
    archetype: '先知',
    rarity: 'rare',
    complexity: 'simple',
    kind: 'active',
    tags: ['hook_control', 'oracle_peek'],
    art: 'lulu',
    sigil: '🦊',
    accent: '#ffb548',
    text: '主动：公开 1 张底牌，本轮对手禁平跟；逼退全桌获 +20 金与道具！',
    goldText: '冷却 1 手，逼退全桌额外获 +35 金并立刻免费摸 1 张道具！',
    price: 95,
    active: {
      skillId: 'lulu_dare_skill',
      name: '明牌加戏',
      cooldown: [2, 1],
      postflopOnly: true,
    },
    params: { goldBonus: [20, 35] },
  },

  // === 操盘流 (Hook, Disarm, Skip Street, Dealer Crown, Rewind, Poison · 6) ===
  ch_hook: {
    id: 'ch_hook',
    name: '套牢钩',
    verb: '控行',
    archetype: '操盘',
    rarity: 'legendary',
    complexity: 'simple',
    kind: 'active',
    tags: ['hook_control', 'oracle_peek'],
    sigil: '🪝',
    accent: '#fb7185',
    text: '主动：翻牌后锁定 1 名对手，本轮他必须跟注、禁止弃牌！',
    goldText: '冷却缩至 2 手，且翻牌前也能直接套牢对手！',
    price: 120,
    active: {
      skillId: 'hook_enemy_skill',
      name: '套牢强跟',
      cooldown: [3, 2],
      needsTarget: 'enemy',
      postflopOnly: true,
    },
  },
  ch_disarm: {
    id: 'ch_disarm',
    name: '缴械射线',
    verb: '烧牌',
    archetype: '操盘',
    rarity: 'rare',
    complexity: 'simple',
    kind: 'active',
    tags: ['swap_burn', 'hook_control'],
    sigil: '🔫',
    accent: '#f43f5e',
    text: '主动：翻牌后烧毁 1 名对手 1 张底牌（本手他少 1 张牌）。',
    goldText: '冷却缩至 2 手，必定精准烧毁对手点数最大的底牌！',
    price: 110,
    active: {
      skillId: 'disarm_enemy_skill',
      name: '烧毁敌牌',
      cooldown: [3, 2],
      needsTarget: 'enemy',
      postflopOnly: true,
    },
  },
  ch_skip_street: {
    id: 'ch_skip_street',
    name: '时光快进',
    verb: '跳街',
    archetype: '操盘',
    rarity: 'rare',
    complexity: 'simple',
    kind: 'active',
    tags: ['hook_control', 'expand_board'],
    sigil: '⏭',
    accent: '#06b6d4',
    text: '主动：转牌平跟/无加注时直接提前摊牌结算，杜绝河杀！',
    goldText: '冷却 1 手，翻牌圈平跟/无加注时也能直接提前摊牌！',
    price: 100,
    active: {
      skillId: 'skip_street_skill',
      name: '提前摊牌',
      cooldown: [2, 1],
      postflopOnly: true,
    },
  },
  ch_dealer_crown: {
    id: 'ch_dealer_crown',
    name: '永恒庄家',
    verb: '抢位',
    archetype: '操盘',
    rarity: 'rare',
    complexity: 'simple',
    kind: 'passive',
    tags: ['hook_control', 'tempo_cd'],
    sigil: '♛',
    accent: '#fbbf24',
    text: '你永久霸占庄家位（永远最后行动，且不交大小盲）。',
    goldText: '永久庄家，每次后位加注赢池额外获 +20 黑金。',
    price: 105,
    params: { goldBonus: [0, 20] },
  },
  ch_rewind: {
    id: 'ch_rewind',
    name: '偷鸡保险',
    verb: '悔牌',
    archetype: '操盘',
    rarity: 'common',
    complexity: 'simple',
    kind: 'passive',
    tags: ['hook_control', 'thin_ban'],
    sigil: '↩',
    accent: '#60a5fa',
    text: '主动弃牌时，立刻退回本手已投入筹码的 50%。',
    goldText: '弃牌退回 70%，且每关首次全下输光保底留 25% 筹码。',
    price: 90,
    params: { foldRefund: [0.5, 0.7], saveFloor: [0, 0.25] },
  },
  ch_poison: {
    id: 'ch_poison',
    name: '塞废老千',
    verb: '塞废·换牌',
    archetype: '操盘',
    rarity: 'common',
    complexity: 'simple',
    kind: 'active',
    tags: ['lowball', 'swap_burn'],
    sigil: '☠',
    accent: '#a3e635',
    text: '主动：往对手下局塞废牌（带倒置裁判改为塞高牌），并重抽最差牌。',
    goldText: '冷却 1 手，往所有对手下局各塞 1 张针对牌！',
    price: 85,
    active: {
      skillId: 'poison_enemy_skill',
      name: '塞废重抽',
      cooldown: [2, 1],
    },
  },

  // === 牌靴流 (Shred, Trim, Enchant, Cooldown, Economy, Must-Draw · 6) ===
  ch_shredder: {
    id: 'ch_shredder',
    name: '弃牌碎纸机',
    verb: '删牌',
    archetype: '牌靴',
    rarity: 'common',
    complexity: 'simple',
    kind: 'passive',
    tags: ['thin_ban', 'hook_control'],
    sigil: '🗑',
    accent: '#a78bfa',
    text: '弃牌自动永久删掉手里未贴标的 ≤9 低牌（保护高牌与贴标牌）并 +10 金。',
    goldText: '弃牌删 ≤9 废牌并返还 +20 黑金，绝不误伤高牌与附魔牌！',
    price: 90,
    params: { goldBonus: [10, 20] },
  },
  ch_scissor: {
    id: 'ch_scissor',
    name: '碎牌剪刀',
    verb: '删牌·换牌',
    archetype: '牌靴',
    rarity: 'rare',
    complexity: 'simple',
    kind: 'active',
    tags: ['thin_ban', 'swap_burn'],
    sigil: '✂',
    accent: '#c084fc',
    text: '主动：永久撕掉手里 1 张底牌并重抽（牌库下限 20 张）。',
    goldText: '冷却缩至 1 手，且重抽必定跳过 2–6 低牌！',
    price: 95,
    active: {
      skillId: 'scissor_shred',
      name: '永久撕牌',
      cooldown: [2, 1],
      needsTarget: 'hole',
    },
  },
  ch_enchanter: {
    id: 'ch_enchanter',
    name: '附魔印章',
    verb: '贴标',
    archetype: '牌靴',
    rarity: 'rare',
    complexity: 'medium',
    kind: 'active',
    tags: ['enchant_stash', 'paint_flush', 'straight_mod'],
    sigil: '🏷',
    accent: '#f472b6',
    text: '主动：永久给 1 张底牌贴「双花色」与「浮动±1」标签。',
    goldText: '冷却 1 手，贴标同时附带镀金（抽到立得 +15 黑金）。',
    price: 100,
    active: {
      skillId: 'enchant_hole_skill',
      name: '单牌贴标',
      cooldown: [2, 1],
      needsTarget: 'hole',
    },
  },
  ch_clock: {
    id: 'ch_clock',
    name: '怀表魔术师',
    verb: '节奏',
    archetype: '牌靴',
    rarity: 'rare',
    complexity: 'simple',
    kind: 'passive',
    tags: ['tempo_cd'],
    art: 'clock',
    sigil: '⏳',
    accent: '#ffce77',
    text: '每关手数 +2；每赢 1 手，全队主动冷却额外 -1 手。',
    goldText: '每关手数 +3；每赢 1 手，全队主动冷却立刻清零！',
    price: 105,
    params: { extraHands: [2, 3] },
  },
  ch_gold: {
    id: 'ch_gold',
    name: '日耀黑商',
    verb: '牌靴·经济',
    archetype: '牌靴',
    rarity: 'common',
    complexity: 'simple',
    kind: 'passive',
    tags: ['thin_ban', 'print_wild'],
    art: 'gold',
    sigil: '☀',
    accent: '#ffd155',
    text: '每赢 1 手获 +25 黑金，黑市商品与手术服务享 8 折。',
    goldText: '每赢 1 手获 +40 黑金，黑市 7 折且首次刷新免费！',
    price: 90,
    params: { goldBonus: [25, 40], shopDiscount: [0.8, 0.7] },
  },
  ch_heart: {
    id: 'ch_heart',
    name: '红心引力',
    verb: '必抽·贴标',
    archetype: '牌靴',
    rarity: 'common',
    complexity: 'simple',
    kind: 'passive',
    tags: ['paint_flush', 'thin_ban'],
    art: 'heart',
    sigil: '♥',
    accent: '#ff5964',
    text: '起手必带至少 1 张♥，且手牌中的♥在凑同花时双算♥♦。',
    goldText: '起手必带 2 张♥（必同花起手），且每关首次免死留 20% 筹码。',
    price: 95,
    params: { saveFloor: [0, 0.2] },
  },
}

/** Dynamic runtime registry for Blank Jokers so new mechanics can be prototyped without art assets. */
const CUSTOM_BLANK_JOKERS = new Map<ChallengeJokerId, ChallengeJokerSpec>()

export function registerBlankJoker(spec: Omit<ChallengeJokerSpec, 'art'> & { id: `blank_${string}` }) {
  const full: ChallengeJokerSpec = { ...spec, art: undefined }
  CUSTOM_BLANK_JOKERS.set(full.id, full)
  return full
}

export function unregisterBlankJoker(id: `blank_${string}`) {
  CUSTOM_BLANK_JOKERS.delete(id)
}

export function clearCustomBlankJokers() {
  CUSTOM_BLANK_JOKERS.clear()
}

export function getChallengeJokerSpec(id: ChallengeJokerId): ChallengeJokerSpec {
  const custom = CUSTOM_BLANK_JOKERS.get(id)
  if (custom) return custom
  return BUILTIN_CHALLENGE_JOKERS[id as BuiltInChallengeJokerId] ?? BUILTIN_CHALLENGE_JOKERS.ch_third_hand
}

export function allChallengeJokerIds(): ChallengeJokerId[] {
  return [...CHALLENGE_JOKER_IDS, ...CUSTOM_BLANK_JOKERS.keys()]
}

export function isBlankChallengeJoker(spec: Pick<ChallengeJokerSpec, 'art'>): boolean {
  return !spec.art
}

// === Relics (22 Rule-Breaking & Mechanic-Driven Relics, Max 5 Equipped) ===
export interface RelicSpec {
  id: ChallengeRelicId
  name: string
  verb: string
  rarity: ChallengeRarity
  archetype: ChallengeArchetype
  complexity: ChallengeComplexity
  tags?: readonly SynergyTag[]
  text: string
  price: number
  handMod?: keyof ChallengeHandMods
}

export const CHALLENGE_RELICS: Record<ChallengeRelicId, RelicSpec> = {
  // 规则篡改 (8)
  four_flush: {
    id: 'four_flush',
    name: '浅水同花',
    verb: '改型',
    rarity: 'legendary',
    archetype: '超规',
    complexity: 'simple',
    tags: ['paint_flush'],
    text: '任意 4 张同花色即算同花（高过顺子；配迷你顺子可出 4 张同花顺）。',
    price: 155,
    handMod: 'fourFlush',
  },
  four_straight: {
    id: 'four_straight',
    name: '迷你顺子',
    verb: '改型',
    rarity: 'legendary',
    archetype: '超规',
    complexity: 'simple',
    tags: ['straight_mod'],
    text: '任意 4 张连续点数即算顺子（如 6-7-8-9；高过三条）。',
    price: 150,
    handMod: 'fourStraight',
  },
  red_black_flush: {
    id: 'red_black_flush',
    name: '红黑同花',
    verb: '改型',
    rarity: 'rare',
    archetype: '超规',
    complexity: 'medium',
    tags: ['paint_flush'],
    text: '同色即同花（♥♦ 互认、♠♣ 互认），凑 5 张同色即成同花。',
    price: 135,
    handMod: 'redBlackFlush',
  },
  gap_straight: {
    id: 'gap_straight',
    name: '断桥顺子',
    verb: '改型',
    rarity: 'rare',
    archetype: '超规',
    complexity: 'medium',
    tags: ['straight_mod'],
    text: '5 张顺子允许中间缺 1 个点数（如 5-6-8-9-10）。',
    price: 115,
    handMod: 'gapStraight',
  },
  wrap_straight: {
    id: 'wrap_straight',
    name: '环绕天顺',
    verb: '改型',
    rarity: 'common',
    archetype: '超规',
    complexity: 'simple',
    tags: ['straight_mod'],
    text: 'A 可首尾连顺（Q-K-A-2-3、K-A-2-3-4 均算顺子）。',
    price: 85,
    handMod: 'wrapStraight',
  },
  hearts_wild_suit: {
    id: 'hearts_wild_suit',
    name: '红心万花',
    verb: '改型',
    rarity: 'legendary',
    archetype: '超规',
    complexity: 'complex',
    tags: ['paint_flush'],
    text: '手牌中的♥在凑同花或同花顺时可视作任意花色。',
    price: 150,
    handMod: 'heartsWildSuit',
  },
  pocket_boost: {
    id: 'pocket_boost',
    name: '阶梯升格',
    verb: '改型',
    rarity: 'rare',
    archetype: '超规',
    complexity: 'simple',
    tags: ['print_wild'],
    text: '手中 22–88 口袋对摊牌视为点数 +4 阶（22→66，88→QQ）。',
    price: 105,
    handMod: 'pocketBoost',
  },
  seven_two_reaper: {
    id: 'seven_two_reaper',
    name: '7-2 死神',
    verb: '改型',
    rarity: 'legendary',
    archetype: '超规',
    complexity: 'medium',
    tags: ['lowball', 'print_wild'],
    text: '手牌含 7 与 2 摊牌视作口袋 AA，赢池再获 +30 黑金。',
    price: 130,
    handMod: 'sevenTwoAsAces',
  },

  // 扩容、印牌与偏抽 (8)
  extra_hole_charm: {
    id: 'extra_hole_charm',
    name: '暗袖扩容袋',
    verb: '扩容',
    rarity: 'legendary',
    archetype: '扩牌',
    complexity: 'simple',
    tags: ['expand_hole'],
    text: '每手起手固定多发 1 张底牌（可与小丑叠加，最高 5 张底牌！）。',
    price: 160,
  },
  extra_board_charm: {
    id: 'extra_board_charm',
    name: '六街秘桌',
    verb: '扩桌',
    rarity: 'rare',
    archetype: '扩牌',
    complexity: 'simple',
    tags: ['expand_board'],
    text: '每手河牌自动多发 1 张公共牌（桌面至少 6 张公牌）。',
    price: 120,
  },
  wild_amulet: {
    id: 'wild_amulet',
    name: '鬼牌护符',
    verb: '印牌·鬼牌',
    rarity: 'legendary',
    archetype: '超规',
    complexity: 'medium',
    tags: ['print_wild'],
    text: '立刻往牌库塞 1 张万能鬼牌（★），每次过关再多塞 1 张！',
    price: 155,
  },
  must_high_card: {
    id: 'must_high_card',
    name: '贵族血统',
    verb: '必抽',
    rarity: 'rare',
    archetype: '牌靴',
    complexity: 'simple',
    tags: ['thin_ban', 'print_wild'],
    text: '每手起手必定抽到至少 1 张 J/Q/K/A 高牌。',
    price: 110,
  },
  must_suited: {
    id: 'must_suited',
    name: '同花引力',
    verb: '必抽',
    rarity: 'rare',
    archetype: '牌靴',
    complexity: 'simple',
    tags: ['paint_flush', 'thin_ban'],
    text: '每手起手前 2 张底牌必定同花色！',
    price: 115,
  },
  must_connected: {
    id: 'must_connected',
    name: '连张磁场',
    verb: '必抽',
    rarity: 'common',
    archetype: '牌靴',
    complexity: 'simple',
    tags: ['straight_mod', 'thin_ban'],
    text: '每手起手前 2 张底牌必定连张或口袋对（点数差 ≤ 1）。',
    price: 100,
  },
  slim_box: {
    id: 'slim_box',
    name: '极简牌盒',
    verb: '删牌',
    rarity: 'common',
    archetype: '牌靴',
    complexity: 'simple',
    tags: ['thin_ban'],
    text: '立刻永久删除 4 张最低点数牌，此后每过一关自动再删 2 张低牌。',
    price: 95,
  },
  print_press: {
    id: 'print_press',
    name: '便携印刷机',
    verb: '印牌',
    rarity: 'rare',
    archetype: '超规',
    complexity: 'simple',
    tags: ['print_wild'],
    text: '立刻复制 1 张最高牌入库，此后每次过关再自动复制 1 张（轻松五条！）。',
    price: 120,
  },

  // 情报、悔牌与黑市运转 (6)
  xray_lens: {
    id: 'xray_lens',
    name: '透视单片镜',
    verb: '看牌',
    rarity: 'rare',
    archetype: '先知',
    complexity: 'simple',
    tags: ['oracle_peek'],
    text: '翻牌前预看第 1 张翻牌，翻牌后自动看穿最强对手的全部暗牌！',
    price: 100,
  },
  river_miracle: {
    id: 'river_miracle',
    name: '绝境河杀符',
    verb: '悔牌',
    rarity: 'rare',
    archetype: '操盘',
    complexity: 'medium',
    tags: ['hook_control', 'expand_board'],
    text: '每关 1 次：全下到河牌将输时，自动烧掉河牌重发一次。',
    price: 105,
  },
  gadget_pouch: {
    id: 'gadget_pouch',
    name: '千术工具带',
    verb: '节奏',
    rarity: 'common',
    archetype: '魔术',
    complexity: 'simple',
    tags: ['tempo_cd', 'swap_burn'],
    text: '立刻获赠 1 件老千道具，每过一关再送 1 件，每关首手全冷却 -1。',
    price: 90,
  },
  vip_card: {
    id: 'vip_card',
    name: '黑市黑金卡',
    verb: '牌靴·经济',
    rarity: 'common',
    archetype: '牌靴',
    complexity: 'simple',
    tags: ['thin_ban', 'print_wild'],
    text: '黑市全部商品与商人禁抽/印牌服务享 75 折，每次进店首次刷新免费。',
    price: 85,
  },
  deep_stack: {
    id: 'deep_stack',
    name: '筹码厚盾',
    verb: '节奏',
    rarity: 'common',
    archetype: '操盘',
    complexity: 'simple',
    tags: ['hook_control', 'tempo_cd'],
    text: '每关起始筹码永久 +450，且每关手数上限 +1。',
    price: 95,
  },
  phoenix_feather: {
    id: 'phoenix_feather',
    name: '不死火羽',
    verb: '悔牌',
    rarity: 'rare',
    archetype: '操盘',
    complexity: 'simple',
    tags: ['hook_control'],
    text: '每关首次全下输光时，保底留住 25% 起始筹码并送 1 个换牌手套。',
    price: 110,
  },
}

// === Cheat Consumables (12 Pure-Mechanic Tactical Items) ===
export interface ItemSpec {
  id: ChallengeItemId
  name: string
  verb: string
  rarity: ChallengeRarity
  complexity: ChallengeComplexity
  tags?: readonly SynergyTag[]
  text: string
  price: number
  needsTarget?: ChallengeTargetKind
  postflopOnly?: boolean
}

export const CHALLENGE_ITEMS: Record<ChallengeItemId, ItemSpec> = {
  swap_hole: {
    id: 'swap_hole',
    name: '换牌手套',
    verb: '换牌',
    rarity: 'common',
    complexity: 'simple',
    tags: ['swap_burn'],
    text: '暗弃自己 1 张底牌并从牌库随机重抽。',
    price: 35,
    needsTarget: 'hole',
  },
  mulligan_hand: {
    id: 'mulligan_hand',
    name: '大洗牌券',
    verb: '换牌',
    rarity: 'common',
    complexity: 'simple',
    tags: ['swap_burn', 'expand_hole'],
    text: '将手里全部底牌弃掉，立刻重发等量新底牌。',
    price: 40,
  },
  board_swap_item: {
    id: 'board_swap_item',
    name: '偷天换日符',
    verb: '互换',
    rarity: 'rare',
    complexity: 'simple',
    tags: ['swap_burn', 'expand_board'],
    text: '翻牌后将自己 1 张底牌与桌上 1 张公牌互换。',
    price: 50,
    needsTarget: 'holeAndBoard',
    postflopOnly: true,
  },
  burn_board: {
    id: 'burn_board',
    name: '焚牌火柴',
    verb: '烧牌',
    rarity: 'common',
    complexity: 'simple',
    tags: ['swap_burn'],
    text: '翻牌后彻底烧毁指定 1 张公共牌（不补牌，桌面至少留 2 张）。',
    price: 40,
    needsTarget: 'board',
    postflopOnly: true,
  },
  paint_suit: {
    id: 'paint_suit',
    name: '染花油墨',
    verb: '变牌',
    rarity: 'common',
    complexity: 'simple',
    tags: ['paint_flush'],
    text: '把手里全部底牌立刻染成第 1 张底牌的花色。',
    price: 35,
  },
  mirror_hole: {
    id: 'mirror_hole',
    name: '镜面克隆',
    verb: '变牌',
    rarity: 'rare',
    complexity: 'simple',
    tags: ['print_wild'],
    text: '把最低底牌完全克隆成与最高底牌同点数同花色。',
    price: 45,
  },
  inject_wild: {
    id: 'inject_wild',
    name: '万能贴纸',
    verb: '变牌·鬼牌',
    rarity: 'legendary',
    complexity: 'simple',
    tags: ['print_wild', 'paint_flush'],
    text: '本手将手里最差 1 张底牌临时变成万能鬼牌（★）！',
    price: 60,
  },
  peek_enemy: {
    id: 'peek_enemy',
    name: '透视眼镜',
    verb: '看牌',
    rarity: 'common',
    complexity: 'simple',
    tags: ['oracle_peek'],
    text: '立刻看穿 1 名对手的全部暗牌。',
    price: 35,
    needsTarget: 'enemy',
  },
  hook_call: {
    id: 'hook_call',
    name: '套牢铁钩',
    verb: '控行',
    rarity: 'rare',
    complexity: 'simple',
    tags: ['hook_control'],
    text: '翻牌后锁定 1 名对手，本轮你下注后他必须跟注、禁止弃牌！',
    price: 55,
    needsTarget: 'enemy',
    postflopOnly: true,
  },
  freeze_street: {
    id: 'freeze_street',
    name: '冰封和牌',
    verb: '控行',
    rarity: 'common',
    complexity: 'simple',
    tags: ['hook_control', 'expand_board'],
    text: '翻牌后冻结本街加注，全员只能过牌或平跟。',
    price: 35,
    postflopOnly: true,
  },
  flip_lowball: {
    id: 'flip_lowball',
    name: '倒置沙漏',
    verb: '反转',
    rarity: 'rare',
    complexity: 'simple',
    tags: ['lowball'],
    text: '开启本手倒置审判——摊牌牌型越小越赢！',
    price: 50,
  },
  reset_cd: {
    id: 'reset_cd',
    name: '刷新怀表',
    verb: '节奏',
    rarity: 'common',
    complexity: 'simple',
    tags: ['tempo_cd'],
    text: '清零全队所有小丑主动冷却，并令本关手数上限 +1。',
    price: 45,
  },
}

// === Stage Mutators (7 Clear Table Rules) ===
export interface MutatorSpec {
  id: ChallengeMutatorId
  name: string
  complexity: ChallengeComplexity
  text: string
  severity: 'warn' | 'danger'
}

export const CHALLENGE_MUTATORS: Record<ChallengeMutatorId, MutatorSpec> = {
  turbo_blinds: {
    id: 'turbo_blinds',
    name: '急速升盲',
    complexity: 'simple',
    text: '每 2 手盲注翻阶，节奏更快、底池更大。',
    severity: 'warn',
  },
  heavy_ante: {
    id: 'heavy_ante',
    name: '重额底注',
    complexity: 'simple',
    text: '每手开局全员缴纳 0.5 BB 底注，底池天然膨胀。',
    severity: 'warn',
  },
  seven_two_hell: {
    id: 'seven_two_hell',
    name: '7-2 修罗场',
    complexity: 'simple',
    text: '开启 5 BB 7-2 赏金，拿 7-2 赢池全桌重赏。',
    severity: 'warn',
  },
  exposed_low: {
    id: 'exposed_low',
    name: '暗夜明牌',
    complexity: 'simple',
    text: '每手发牌后，你点数最低的 1 张底牌自动公开。',
    severity: 'danger',
  },
  high_bar: {
    id: 'high_bar',
    name: '大牌门槛',
    complexity: 'simple',
    text: '本关仅两对及以上赢池才可触发全额超规与奇遇赏金。',
    severity: 'danger',
  },
  fold_tax: {
    id: 'fold_tax',
    name: '怯战税',
    complexity: 'simple',
    text: '翻牌前每次弃牌额外扣 0.5 BB 筹码。',
    severity: 'warn',
  },
  short_clock: {
    id: 'short_clock',
    name: '极限快桌',
    complexity: 'simple',
    text: '本关起始手数 -1，每手博弈更紧凑。',
    severity: 'warn',
  },
}

// === Starting Blessings (6 Pure-Gameplay Build Seeds) ===
export interface StartingBlessing {
  id: 'gold_vault' | 'relic_gift' | 'deck_cut' | 'deep_pockets' | 'gadget_kit' | 'duo_pact'
  name: string
  complexity: ChallengeComplexity
  text: string
}

export const STARTING_BLESSINGS: readonly StartingBlessing[] = [
  {
    id: 'gold_vault',
    name: '午夜启动金',
    complexity: 'simple',
    text: '开局多得 +120 黑金，进黑市直接禁抽、印牌、买核心。',
  },
  {
    id: 'relic_gift',
    name: '规则魔盒',
    complexity: 'simple',
    text: '开局随机获得 1 件强力规则篡改或扩容秘技护符。',
  },
  {
    id: 'deck_cut',
    name: '禁抽印牌包',
    complexity: 'simple',
    text: '开局永久禁抽点数 2 与 3，并额外印入 1 张 A♠。',
  },
  {
    id: 'deep_pockets',
    name: '厚本入桌',
    complexity: 'simple',
    text: '每关起始筹码 +350，并塞入 1 张万能鬼牌（★）进牌库。',
  },
  {
    id: 'gadget_kit',
    name: '老千军火库',
    complexity: 'simple',
    text: '开局获赠万能贴纸、偷天换日符、套牢铁钩与倒置沙漏。',
  },
  {
    id: 'duo_pact',
    name: '双丑起航',
    complexity: 'simple',
    text: '开局多招募 1 张同流派玩法小丑双核启动，初始黑金降至 20。',
  },
]

// === 12 True Mechanical Combo Engines (Zero Stat-Stick Multipliers!) ===
export interface ChallengeComboSpec {
  id: ChallengeComboId
  name: string
  tip: string
  jokers: readonly BuiltInChallengeJokerId[]
  relics: readonly ChallengeRelicId[]
  items?: readonly ChallengeItemId[]
  /** At least one of these core IDs (or extraCondition) must be owned so combos never false-trigger! */
  requiredAny?: readonly (BuiltInChallengeJokerId | ChallengeRelicId | ChallengeItemId)[]
  minPieces: number
  extraCondition?: (ctx: {
    deckSize: number
    wildCount: number
    bannedCount: number
    taggedCount: number
    activeJokerCount: number
  }) => boolean
}

export const CHALLENGE_COMBOS: readonly ChallengeComboSpec[] = [
  {
    id: 'five_of_a_kind_forge',
    name: '五条造神',
    tip: '印牌复印 + 鬼牌/镜像克隆，突破 52 张上限轰出五条/同花四条/同花五条！',
    jokers: ['ch_copier', 'ch_wild_joker', 'ch_clone_ace'],
    relics: ['wild_amulet', 'print_press'],
    items: ['inject_wild', 'mirror_hole'],
    requiredAny: ['ch_copier', 'ch_wild_joker', 'wild_amulet', 'print_press', 'ch_clone_ace'],
    minPieces: 2,
    extraCondition: ({ wildCount }) => wildCount >= 2,
  },
  {
    id: 'ten_choose_five',
    name: '十选五核弹',
    tip: '多张底牌叠加多张公牌/专属暗牌，每手在 9~12 张牌里挑最强神牌碾压！',
    jokers: ['ch_third_hand', 'ch_extra_draw', 'ch_sixth_board', 'ch_private_card', 'ch_borrow_card'],
    relics: ['extra_hole_charm', 'extra_board_charm'],
    requiredAny: ['ch_third_hand', 'extra_hole_charm', 'ch_sixth_board', 'extra_board_charm', 'ch_private_card'],
    minPieces: 2,
  },
  {
    id: 'four_card_god',
    name: '四牌成神',
    tip: '四张同花 + 四张顺子同步解锁，4 张同花连张直接算四张同花顺！',
    jokers: ['ch_suit_painter', 'ch_spade', 'ch_rank_dial', 'ch_heart'],
    relics: ['four_flush', 'four_straight', 'red_black_flush', 'hearts_wild_suit', 'gap_straight'],
    items: ['paint_suit'],
    requiredAny: ['four_flush', 'four_straight'],
    minPieces: 2,
  },
  {
    id: 'board_heist',
    name: '偷天换日',
    tip: '翻牌后把好公牌换进自己手里、把垃圾塞给对手、再烧掉坏公牌彻底控场！',
    jokers: ['ch_board_swap', 'ch_pickpocket', 'ch_pyro', 'ch_disarm'],
    relics: ['gadget_pouch'],
    items: ['board_swap_item', 'burn_board'],
    requiredAny: ['ch_board_swap', 'ch_pickpocket', 'ch_pyro', 'board_swap_item'],
    minPieces: 2,
  },
  {
    id: 'oracle_hook',
    name: '先知宰猪',
    tip: '靠水晶球/透视/占卜提前锁定胜局，拿大牌时直接挂套牢钩逼对手必须买单！',
    jokers: ['ch_hook', 'ch_crystal', 'ch_moon', 'ch_xray', 'ch_radar'],
    relics: ['xray_lens'],
    items: ['hook_call', 'peek_enemy'],
    requiredAny: ['ch_hook', 'hook_call'],
    minPieces: 2,
  },
  {
    id: 'lowball_ambush',
    name: '倒置反杀',
    tip: '把大牌塞给对手、自己留散牌，等对手拿大牌重注时反手开倒置审判比小通杀！',
    jokers: ['ch_lowball', 'ch_pickpocket', 'ch_poison', 'ch_xray'],
    relics: ['xray_lens'],
    items: ['flip_lowball'],
    requiredAny: ['ch_lowball', 'flip_lowball'],
    minPieces: 2,
  },
  {
    id: 'pure_shoe',
    name: '极纯牌靴',
    tip: '局内弃牌碎纸+撕牌，配黑市禁抽点数/花色与必抽秘技，自己满手天牌对手摸垃圾！',
    jokers: ['ch_shredder', 'ch_scissor', 'ch_gold', 'ch_heart'],
    relics: ['slim_box', 'must_high_card', 'must_suited', 'must_connected', 'vip_card'],
    minPieces: 2,
    extraCondition: ({ deckSize, bannedCount }) => deckSize <= 44 || bannedCount >= 2,
  },
  {
    id: 'sleeve_combo',
    name: '袖口叠牌',
    tip: '用锦囊暗袋跨手存一张大牌，下局直接用镜像克隆或染花画师瞬间变神牌！',
    jokers: ['ch_sleeve_pocket', 'ch_clone_ace', 'ch_suit_painter', 'ch_copier'],
    relics: ['pocket_boost'],
    requiredAny: ['ch_sleeve_pocket'],
    minPieces: 2,
  },
  {
    id: 'infinite_sleight',
    name: '永动魔术',
    tip: '怀表魔术师赢池刷冷却 + 多张主动魔术小丑，每手连放一整套千术连招！',
    jokers: ['ch_clock', 'ch_sleight', 'ch_extra_draw', 'ch_rank_dial'],
    relics: ['gadget_pouch'],
    items: ['reset_cd'],
    requiredAny: ['ch_clock', 'reset_cd'],
    minPieces: 2,
    extraCondition: ({ activeJokerCount }) => activeJokerCount >= 2,
  },
  {
    id: 'safe_bully',
    name: '无伤操盘',
    tip: '永恒庄家永久后位 + 偷鸡保险弃牌退半，敢放胆施压加戏、遇埋伏无伤撤退！',
    jokers: ['ch_dealer_crown', 'ch_rewind', 'ch_lulu', 'ch_intimidator'],
    relics: ['phoenix_feather', 'deep_stack'],
    items: ['freeze_street'],
    requiredAny: ['ch_dealer_crown', 'ch_rewind', 'ch_lulu'],
    minPieces: 2,
  },
  {
    id: 'timeline_lock',
    name: '时间线锁死',
    tip: '领先时用时光快进转牌提前摊牌防河杀，落后时靠平行河牌/绝境河杀符改命！',
    jokers: ['ch_skip_street', 'ch_run_twice', 'ch_moon'],
    relics: ['river_miracle'],
    requiredAny: ['ch_skip_street', 'ch_run_twice'],
    minPieces: 2,
  },
  {
    id: 'enchanted_rainbow',
    name: '附魔牌库',
    tip: '附魔印章给牌贴满双花色与浮动±1标签，联动同花/顺子改型几乎每手成大牌！',
    jokers: ['ch_enchanter', 'ch_spade', 'ch_heart', 'ch_rank_dial'],
    relics: ['four_flush', 'four_straight', 'wrap_straight', 'gap_straight'],
    requiredAny: ['ch_enchanter'],
    minPieces: 2,
    extraCondition: ({ taggedCount }) => taggedCount >= 2,
  },
]

export function detectActiveCombos(state: {
  squad: readonly { id: ChallengeJokerId }[]
  relics: readonly ChallengeRelicId[]
  items?: readonly ChallengeItemId[]
  deckSize: number
  wildCount?: number
  bannedCount?: number
  taggedCount?: number
  gildedCount?: number
}): ChallengeActiveComboView[] {
  const squadSet = new Set(state.squad.map((j) => j.id))
  const relicSet = new Set(state.relics)
  const itemSet = new Set(state.items ?? [])
  const activeJokerCount = state.squad.filter((j) => Boolean(getChallengeJokerSpec(j.id).active)).length

  const out: ChallengeActiveComboView[] = []
  for (const combo of CHALLENGE_COMBOS) {
    const pieces: string[] = []
    for (const jid of combo.jokers) {
      if (squadSet.has(jid)) pieces.push(getChallengeJokerSpec(jid).name)
    }
    for (const rid of combo.relics) {
      if (relicSet.has(rid)) pieces.push(CHALLENGE_RELICS[rid].name)
    }
    for (const iid of combo.items ?? []) {
      if (itemSet.has(iid)) pieces.push(CHALLENGE_ITEMS[iid].name)
    }
    const coreCount = pieces.length
    const hasBonus = Boolean(
      combo.extraCondition?.({
        deckSize: state.deckSize,
        wildCount: state.wildCount ?? 0,
        bannedCount: state.bannedCount ?? 0,
        taggedCount: state.taggedCount ?? 0,
        activeJokerCount,
      }),
    )
    const hasRequired =
      !combo.requiredAny ||
      combo.requiredAny.some(
        (id) =>
          squadSet.has(id as ChallengeJokerId) ||
          relicSet.has(id as ChallengeRelicId) ||
          itemSet.has(id as ChallengeItemId),
      ) ||
      (combo.id === 'enchanted_rainbow' && (state.taggedCount ?? 0) >= 2)
    if (!hasRequired) continue
    if (coreCount >= combo.minPieces || (coreCount >= 1 && hasBonus && coreCount + 1 >= combo.minPieces)) {
      if (hasBonus && coreCount < combo.minPieces) {
        if (combo.id === 'pure_shoe') pieces.push(`禁抽/薄牌`)
        else if (combo.id === 'five_of_a_kind_forge') pieces.push(`鬼牌×${state.wildCount ?? 0}`)
        else if (combo.id === 'enchanted_rainbow') pieces.push(`贴标×${state.taggedCount ?? 0}`)
        else if (combo.id === 'infinite_sleight') pieces.push(`主动小丑×${activeJokerCount}`)
      }
      out.push({
        id: combo.id,
        name: combo.name,
        tip: combo.tip,
        pieces,
      })
    }
  }
  return out
}

// === Challenge Bot Personas (Distinct Per-Stage AI Profiles) ===
export interface ChallengeBotPersonaSpec {
  id: ChallengeBotPersonaId
  label: string
  tip: string
  baseStyle: BotStyle
  influence: number
  callBias: number
  bluffRate: number
  foldToBigBetBias: number
  checkRaiseRate: number
  preflopOpenRate: number
}

export const CHALLENGE_BOT_PERSONAS: Record<ChallengeBotPersonaId, ChallengeBotPersonaSpec> = {
  fish_caller: {
    id: 'fish_caller',
    label: '黏人鱼群',
    tip: '爱跟注极少弃对子，拿大牌重注榨干或套牢钩收割',
    baseStyle: 'callingStation',
    influence: 0.78,
    callBias: 0.42,
    bluffRate: 0.08,
    foldToBigBetBias: -0.35,
    checkRaiseRate: 0.04,
    preflopOpenRate: 0.25,
  },
  nit_shark: {
    id: 'nit_shark',
    label: '紧凶老狐',
    tip: '起手严谨易弃边缘牌，适合加戏偷鸡或套牢钩留人',
    baseStyle: 'nit',
    influence: 0.76,
    callBias: -0.25,
    bluffRate: 0.12,
    foldToBigBetBias: 0.36,
    checkRaiseRate: 0.12,
    preflopOpenRate: 0.18,
  },
  maniac_aggro: {
    id: 'maniac_aggro',
    label: '狂暴赌徒',
    tip: '高频加注乱炸底池，扩牌成大牌或倒置比小反杀极爽',
    baseStyle: 'threeBetManiac',
    influence: 0.82,
    callBias: 0.12,
    bluffRate: 0.38,
    foldToBigBetBias: -0.1,
    checkRaiseRate: 0.24,
    preflopOpenRate: 0.52,
  },
  trap_master: {
    id: 'trap_master',
    label: '暗巷伏击',
    tip: '强牌爱过牌设伏再反加，用透视/雷达防陷阱再用互换拆牌',
    baseStyle: 'checkRaiser',
    influence: 0.78,
    callBias: 0.08,
    bluffRate: 0.18,
    foldToBigBetBias: 0.05,
    checkRaiseRate: 0.42,
    preflopOpenRate: 0.28,
  },
  balanced_pro: {
    id: 'balanced_pro',
    label: '王座大师',
    tip: '攻守均衡少送破绽，需靠超规构筑与牌面操控正面击溃',
    baseStyle: 'gtoBalanced',
    influence: 0.35,
    callBias: 0.02,
    bluffRate: 0.22,
    foldToBigBetBias: 0,
    checkRaiseRate: 0.18,
    preflopOpenRate: 0.34,
  },
}

// === Boss Catalog (7 Mechanic-Driven Bosses That Fight Back!) ===
export interface ChallengeBossSpec {
  id: BossPowerId
  act: 1 | 2 | 3
  name: string
  title: string
  complexity: ChallengeComplexity
  powerText: string
  taunt: string
  persona: ChallengeBotPersonaId
  art: SkillJoker
  /** Extra hole cards dealt to the Boss itself! */
  bossExtraHole?: number
}

export const CHALLENGE_BOSSES: Record<BossPowerId, ChallengeBossSpec> = {
  iron_tax: {
    id: 'iron_tax',
    act: 1,
    name: '铁壁暴君',
    title: '铁壁暴君 · 强制加戏',
    complexity: 'simple',
    powerText: 'Boss 翻后首次下注禁平跟（只能加注或弃牌），逼你正面硬刚。',
    taunt: '在这张桌子上，只准加注，不准软弱跟注！',
    persona: 'maniac_aggro',
    art: 'duo',
  },
  blood_frenzy: {
    id: 'blood_frenzy',
    act: 1,
    name: '血月三手鲨',
    title: '血月三手鲨 · 三底嗜血',
    complexity: 'simple',
    powerText: 'Boss 自己起手发 3 张底牌，且每手首次加注额外注入 2 BB 赏金池。',
    taunt: '你以为只有你能多拿牌？来比谁的大牌更疯！',
    persona: 'maniac_aggro',
    art: 'scarlet',
    bossExtraHole: 1,
  },
  frost_lock: {
    id: 'frost_lock',
    act: 1,
    name: '寒霜裁判',
    title: '寒霜裁判 · 冰封焚牌',
    complexity: 'simple',
    powerText: 'Boss 翻牌首次下注即冻结加注，并在转牌重洗 1 张翻牌扰乱牌面。',
    taunt: '牌面和加注权，全归我冻结！',
    persona: 'nit_shark',
    art: 'glacier',
  },
  turn_rewind: {
    id: 'turn_rewind',
    act: 2,
    name: '时间荷官',
    title: '时间荷官 · 逆转公牌',
    complexity: 'medium',
    powerText: '转牌或河牌翻开时，若 Boss 仅高牌或低对，每手自动重发 1 张公牌。',
    taunt: '发得不好？那就把时间倒回一秒。',
    persona: 'balanced_pro',
    art: 'clock',
  },
  twin_pressure: {
    id: 'twin_pressure',
    act: 2,
    name: '双子老千',
    title: '双子老千 · 三手扒牌',
    complexity: 'medium',
    powerText: 'Boss 起手 3 张底牌，且偶数手翻牌后强行抽换你的 1 张底牌！',
    taunt: '好牌留给我，烂牌归你！',
    persona: 'maniac_aggro',
    art: 'blaze',
    bossExtraHole: 1,
  },
  mind_drain: {
    id: 'mind_drain',
    act: 2,
    name: '暗月读心师',
    title: '暗月读心师 · 透视压迫',
    complexity: 'simple',
    powerText: '你的最低底牌强制公开；Boss 根据你的明牌精准加注或偷鸡。',
    taunt: '你的暗牌在我眼里一清二楚。',
    persona: 'trap_master',
    art: 'moon',
  },
  lulu_crown: {
    id: 'lulu_crown',
    act: 3,
    name: '觉醒噜噜',
    title: '午夜之主 · 觉醒狗尾巴噜噜',
    complexity: 'complex',
    powerText: 'Boss 起手 3 张底牌，轮换狂暴/伏击牌风与王座威压（加戏/冰封/抽换/重发河牌）。',
    taunt: '欢迎登上午夜王座——用你的全部超规构筑与我决战！',
    persona: 'balanced_pro',
    art: 'lulu',
    bossExtraHole: 1,
  },
}

// === Shop Operations Metadata (for Complexity Audit & Docs) ===
export interface ShopOpSpec {
  id: string
  name: string
  complexity: ChallengeComplexity
  text: string
}

export const CHALLENGE_SHOP_OPS: readonly ShopOpSpec[] = [
  { id: 'shop_joker', name: '招募/升级小丑', complexity: 'simple', text: '买小丑入队（最多 4 张），升级至 Lv.2 增强玩法或减冷却。' },
  { id: 'shop_relic', name: '购买/出售秘技', complexity: 'simple', text: '买规则篡改或扩容秘技（上限 5 件），可卖旧换新。' },
  { id: 'shop_ban_rank', name: '商人禁抽点数', complexity: 'simple', text: '指定某点数只有你自己永不抽到（对手照常抽到，最多禁 5 个）。' },
  { id: 'shop_ban_suit', name: '商人禁抽花色', complexity: 'simple', text: '指定某花色只有你自己永不抽到（对手照常抽到，最多禁 2 种）。' },
  { id: 'shop_print', name: '永久印牌/塞鬼牌', complexity: 'simple', text: '永久复制 1 张高牌进牌库（凑五条！），或高价塞入万能鬼牌。' },
  { id: 'shop_trim', name: '永久删牌', complexity: 'simple', text: '从全桌牌库永久删去指定低牌或异色牌（下限 20 张）。' },
  { id: 'shop_tag', name: '单牌贴标附魔', complexity: 'simple', text: '给牌库单牌贴「双花色」「浮动±1」或「镀金(+15金)」标签。' },
]

export const MYSTERY_EVENT_COMPLEXITY: Record<
  'devil_bargain' | 'dealer_blackbox' | 'midnight_forge' | 'alley_oracle',
  { name: string; complexity: ChallengeComplexity }
> = {
  devil_bargain: { name: '魔鬼赌约', complexity: 'simple' },
  dealer_blackbox: { name: '荷官黑箱', complexity: 'simple' },
  midnight_forge: { name: '午夜印牌炉', complexity: 'simple' },
  alley_oracle: { name: '暗巷神谕', complexity: 'simple' },
}

export interface ComplexityAuditCategory {
  category: string
  total: number
  simple: number
  medium: number
  complex: number
}

export interface ComplexityAuditReport {
  total: number
  simple: number
  medium: number
  complex: number
  simplePct: number
  mediumPct: number
  complexPct: number
  passesQuota: boolean
  byCategory: ComplexityAuditCategory[]
}

export function auditChallengeComplexity(): ComplexityAuditReport {
  const tally = (category: string, items: readonly { complexity: ChallengeComplexity }[]): ComplexityAuditCategory => {
    let simple = 0
    let medium = 0
    let complex = 0
    for (const it of items) {
      if (it.complexity === 'simple') simple++
      else if (it.complexity === 'medium') medium++
      else complex++
    }
    return { category, total: items.length, simple, medium, complex }
  }

  const byCategory: ComplexityAuditCategory[] = [
    tally('挑战小丑', Object.values(BUILTIN_CHALLENGE_JOKERS)),
    tally('开局赐福', STARTING_BLESSINGS),
    tally('秘技护符', Object.values(CHALLENGE_RELICS)),
    tally('老千道具', Object.values(CHALLENGE_ITEMS)),
    tally('黑市操作', CHALLENGE_SHOP_OPS),
    tally('神秘奇遇', Object.values(MYSTERY_EVENT_COMPLEXITY)),
    tally('环境词条', Object.values(CHALLENGE_MUTATORS)),
    tally('关底 Boss', Object.values(CHALLENGE_BOSSES)),
  ]

  const total = byCategory.reduce((s, c) => s + c.total, 0)
  const simple = byCategory.reduce((s, c) => s + c.simple, 0)
  const medium = byCategory.reduce((s, c) => s + c.medium, 0)
  const complex = byCategory.reduce((s, c) => s + c.complex, 0)
  const pct = (n: number) => Math.round((n / Math.max(1, total)) * 1000) / 10
  const simplePct = pct(simple)
  const mediumPct = pct(medium)
  const complexPct = pct(complex)

  return {
    total,
    simple,
    medium,
    complex,
    simplePct,
    mediumPct,
    complexPct,
    passesQuota: simplePct >= 70 && mediumPct <= 20 && complexPct <= 10,
    byCategory,
  }
}
