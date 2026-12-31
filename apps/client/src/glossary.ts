/**
 * Central concept glossary & keyword matcher for Lulu Poker's Challenge Mode
 * and Super (Skill) Mode hover tooltips.
 *
 * Every numerical claim here matches the live rules in
 * `packages/poker-engine/src/challenge.ts`, `packages/poker-engine/src/jokers.ts`,
 * and `packages/protocol/src/index.ts`.
 */

import type { TooltipData, TooltipRow } from './Tooltip'

export type TooltipTone = 'neutral' | 'blue' | 'gold' | 'purple' | 'orange' | 'red' | 'green'

export type ConceptId =
  | 'gilded'
  | 'wild_card'
  | 'super_hands'
  | 'card_tags'
  | 'ban_draw'
  | 'print_card'
  | 'lowball_flip'
  | 'hook_enemy'
  | 'exclusive_board'
  | 'gold_upgrade'
  | 'blank_joker'
  | 'ch_cooldown'
  | 'skill_cooldown'
  | 'wax_lives'
  | 'black_gold'
  | 'combo_synergy'
  | 'mult_cap'
  | 'deck_trim'
  | 'suit_purge'
  | 'rule_warp'
  | 'force_dare'
  | 'frost_freeze'
  | 'lion_roar'
  | 'tail_wag'
  | 'skill_peek'
  | 'next_player'
  | 'last_bettor'
  | 'deck_tail'
  | 'bb_unit'
  | 'ante'
  | 'squid_game'
  | 'board_peek'
  | 'seven_two'
  | 'open_card'
  | 'bluff_win'
  | 'showdown'
  | 'pocket_pair'
  | 'high_bar_tax'
  | 'fold_tax'
  | 'ko_clear'
  | 'lulu_crown'
  | 'allin'
  | 'pot_bounty'
  | 'ascension'
  | 'super_mode'
  | 'super_events'
  | 'dual_river'
  | 'arcade_shield'
  | 'stash_card'
  | 'duplicate_cards'

export interface ConceptSpec {
  id: ConceptId
  title: string
  badge: string
  tone: TooltipTone
  summary: string
  /** Higher priority concepts are surfaced first when auto-attaching (max 3 per tooltip). */
  priority: number
  /** Patterns used to auto-detect this concept in item/joker/skill/relic descriptions. */
  patterns?: readonly RegExp[]
  /** Optional scope restriction so Skill-Mode-only terms don't pollute Challenge tooltips and vice versa. */
  scope?: 'challenge' | 'skills' | 'both'
  /** Exact substrings highlighted inside main tooltip copy when this concept is attached. */
  highlights?: readonly string[]
}

export const CONCEPTS: Record<ConceptId, ConceptSpec> = {
  gilded: {
    id: 'gilded',
    title: '★ 镀金（镀金牌）',
    badge: '卡牌强化',
    tone: 'gold',
    priority: 100,
    scope: 'challenge',
    patterns: [/镀金/],
    highlights: ['镀金牌', '镀金'],
    summary:
      '永久强化牌库中的指定牌。赢池时，你的手牌或公共牌每含 1 张镀金牌，额外 +18% 筹码与 +10 黑金。',
  },
  wild_card: {
    id: 'wild_card',
    title: '★ 鬼牌（万能牌 W*）',
    badge: '超规机制',
    tone: 'gold',
    priority: 99,
    scope: 'both',
    patterns: [/鬼牌|万能牌/],
    highlights: ['万能鬼牌', '鬼牌', '万能牌'],
    summary:
      '万能鬼牌可当成任意点数与任意花色，可凑出五条、同花四条与同花五条等超规牌型；倒置比小模式下会自动选取最有利的最小化牌。',
  },
  super_hands: {
    id: 'super_hands',
    title: '👑 超规牌型（五条 / 同花五条）',
    badge: '超规牌力',
    tone: 'gold',
    priority: 97,
    scope: 'both',
    patterns: [/五条|同花葫芦|同花四条|同花五条|超规牌型/],
    highlights: ['五条', '同花葫芦', '同花四条', '同花五条', '超规牌型'],
    summary:
      '凌驾皇家同花顺之上的四大超规牌型：五条 < 同花葫芦 < 同花四条 < 同花五条！万能鬼牌、借牌拓印与点数/花色改写均可触发。',
  },
  card_tags: {
    id: 'card_tags',
    title: '✦ 单牌贴标（双花 / 浮动 ±1）',
    badge: '牌靴工坊',
    tone: 'purple',
    priority: 96,
    scope: 'challenge',
    patterns: [/贴标|双花色|双花|浮动|±1/],
    highlights: ['贴标', '双花色', '双花', '浮动 ±1', '±1'],
    summary:
      '仅对你本人计力生效的单牌永久附魔：「双花」同色双花色（♥↔♦ / ♠↔♣）互认；「±1」点数可上下浮动 1 点凑顺子、对子或五条，且复印时完整继承！',
  },
  ban_draw: {
    id: 'ban_draw',
    title: '🚫 禁抽（单向滤牌）',
    badge: '黑市专属',
    tone: 'red',
    priority: 95,
    scope: 'challenge',
    patterns: [/禁抽/],
    highlights: ['禁抽'],
    summary:
      '午夜黑市专属单向滤牌：指定点数（最多 5 种）或花色（最多 2 种）后，你本人发底牌与重抽永远跳过它们，但公共牌与对手照常会摸到！',
  },
  print_card: {
    id: 'print_card',
    title: '🖨 印牌（永久复印）',
    badge: '牌靴工坊',
    tone: 'blue',
    priority: 94,
    scope: 'challenge',
    patterns: [/印牌|印入|复印|塞进牌库/],
    highlights: ['印牌', '印入', '复印'],
    summary:
      '印牌副本继承原牌的双花和 ±1 贴标。副本和塞入牌库的鬼牌仅你能抽到，原牌仍可发给对手或翻成公共牌。',
  },
  lowball_flip: {
    id: 'lowball_flip',
    title: '🔄 倒置（比小模式）',
    badge: '规则颠覆',
    tone: 'purple',
    priority: 94,
    scope: 'both',
    patterns: [/倒置|比小|反转/],
    highlights: ['倒置', '比小', '反转'],
    summary:
      '本手摊牌改为「牌型越小、单牌越低越赢」（高牌通杀对子与大牌）！翻牌或转牌翻转后，对手仍有后街空间应对或反杀。',
  },
  hook_enemy: {
    id: 'hook_enemy',
    title: '🪝 套牢（禁弃牌）',
    badge: '操盘控行',
    tone: 'orange',
    priority: 93,
    scope: 'both',
    patterns: [/套牢|钩住|禁止弃牌|不可弃牌|强制跟注/],
    highlights: ['套牢', '钩住', '不可弃牌', '禁止弃牌'],
    summary:
      '钩住指定对手并下注（超级模式上限 1 倍底池），被套牢者本轮不可弃牌，必须跟注或加注反击；若第三方再加注超出则自动解钩。',
  },
  exclusive_board: {
    id: 'exclusive_board',
    title: '🌑 独享暗公牌',
    badge: '扩牌机制',
    tone: 'purple',
    priority: 92,
    scope: 'both',
    patterns: [/独享|专属公牌|暗公牌/],
    highlights: ['独享', '专属公牌', '暗公牌'],
    summary:
      '仅对你本人可见且仅你可用来凑型的专属公共牌，对手既看不到也无法使用；摊牌时将在触发日志中公开揭晓。',
  },
  lulu_crown: {
    id: 'lulu_crown',
    title: '👑 王座威压',
    badge: '终局机制',
    tone: 'red',
    priority: 98,
    scope: 'challenge',
    patterns: [/王座威压/],
    highlights: ['王座威压'],
    summary:
      '终局 Boss 觉醒噜噜每手按序轮换：王座加戏（禁平跟）→ 王座冰封（禁加注）→ 血月悬赏（首加注 +2 BB）→ 午夜抽税（低于两对抽税 20%），并切换进攻与伏击牌风。',
  },
  force_dare: {
    id: 'force_dare',
    title: '⚔ 加戏（禁平跟）',
    badge: '牌桌规则',
    tone: 'red',
    priority: 95,
    scope: 'both',
    patterns: [/加戏|不能平跟|禁平跟|不可平跟/],
    highlights: ['强制加戏', '加戏', '不能平跟', '禁平跟', '不可平跟'],
    summary:
      '发动并下注后，本轮对手不能平跟，只能加注、全下或弃牌；一旦有人加注即解除限制。',
  },
  frost_freeze: {
    id: 'frost_freeze',
    title: '❄ 冰封（禁加注）',
    badge: '牌桌规则',
    tone: 'blue',
    priority: 95,
    scope: 'both',
    patterns: [/冰封|禁止再加注|无法再加注|封锁加注/],
    highlights: ['冰封', '禁止再加注', '封锁加注', '绝对零度'],
    summary:
      '下注并冰封后，本轮全桌无人可再加注，其余玩家只能跟注或弃牌。',
  },
  lion_roar: {
    id: 'lion_roar',
    title: '🦁 狮吼（禁过牌）',
    badge: '技能规则',
    tone: 'orange',
    priority: 95,
    scope: 'skills',
    patterns: [/狮吼/],
    highlights: ['狮吼'],
    summary:
      '过牌并狮吼后，下家本轮不能过牌，必须主动下注或弃牌。',
  },
  tail_wag: {
    id: 'tail_wag',
    title: '🦊 摇尾巴（亮牌下注）',
    badge: '技能规则',
    tone: 'orange',
    priority: 95,
    scope: 'skills',
    patterns: [/摇尾巴|跟注者须亮一张/],
    highlights: ['摇尾巴', '跟注者须亮一张'],
    summary:
      '翻牌或转牌亮 1 张底牌下注（需至少一名对手留有可加注筹码），对手跟注须自选亮出 1 张未亮底牌，改选加注可免亮。',
  },
  rule_warp: {
    id: 'rule_warp',
    title: '✦ 规则篡改',
    badge: '专属牌力',
    tone: 'purple',
    priority: 92,
    scope: 'challenge',
    patterns: [/规则篡改/],
    highlights: ['规则篡改', '浅水同花', '红黑同花', '断桥顺子', '环绕天顺', '红心万花', '小对飞升', '7-2 死神'],
    summary:
      '仅对你本人生效的特殊牌力判定（如 4 张同花、断桥顺子、小对飞升、7-2 视作 AA 等），桌上对手仍按标准德州扑克计力。',
  },
  squid_game: {
    id: 'squid_game',
    title: '🦑 鱿鱼游戏',
    badge: '牌桌规则',
    tone: 'orange',
    priority: 90,
    scope: 'skills',
    patterns: [/鱿鱼/],
    highlights: ['鱿鱼'],
    summary:
      '3 人及以上在局生效（每只 1 BB）：每手主池唯一赢家得 1 只鱿鱼；场上仅剩最后 1 人为 0 鱿鱼时立即结算，由落单者向其余每人按「鱿鱼数 × 1 BB」赔付。',
  },
  board_peek: {
    id: 'board_peek',
    title: '偷看公共牌',
    badge: '牌桌规则',
    tone: 'blue',
    priority: 90,
    scope: 'skills',
    patterns: [/偷看公共牌/],
    highlights: ['偷看公共牌'],
    summary:
      '弃牌、出局或本手结束后，点击未翻开的公共牌，只有你能看到牌面，持续 1 秒。对局中偷看与外围对赌只能选一种。',
  },
  seven_two: {
    id: 'seven_two',
    title: '🃏 7-2 赏金',
    badge: '牌桌规则',
    tone: 'gold',
    priority: 88,
    scope: 'both',
    patterns: [/7-2/],
    highlights: ['7-2 赏金', '7-2'],
    summary:
      '手持 7 与 2（不限花色）独赢主池并在摊牌或弃牌后亮牌领赏，本手其余参与者每人额外向你支付设定倍数的 BB 赏金。',
  },
  high_bar_tax: {
    id: 'high_bar_tax',
    title: '⚖ 大牌门槛 / 抽税',
    badge: '负面词条',
    tone: 'red',
    priority: 86,
    scope: 'challenge',
    patterns: [/大牌门槛|奖金抽税|低于两对|低牌抽税|午夜抽税/],
    highlights: ['大牌门槛', '奖金抽税', '低牌抽税', '午夜抽税'],
    summary:
      '摊牌赢池时若最终牌型低于两对（仅高牌或一对），赢得的筹码会按比例扣税（大牌门槛 25%，觉醒噜噜午夜抽税 20%）。',
  },
  fold_tax: {
    id: 'fold_tax',
    title: '💸 怯战税',
    badge: '负面词条',
    tone: 'orange',
    priority: 85,
    scope: 'challenge',
    patterns: [/怯战税/],
    highlights: ['怯战税'],
    summary:
      '翻牌前每次弃牌都会额外扣除 0.5 BB 筹码，强迫你积极入池或择机施压。',
  },
  skill_peek: {
    id: 'skill_peek',
    title: '👁 偷看（私密情报）',
    badge: '情报规则',
    tone: 'blue',
    priority: 84,
    scope: 'both',
    patterns: [/偷看|私密查看/],
    highlights: ['偷看', '私密查看'],
    summary:
      '偷看结果仅你自己可见，其余玩家只会看到你发动了技能，无法得知具体牌面。',
  },
  next_player: {
    id: 'next_player',
    title: '↻ 下家',
    badge: '座位指向',
    tone: 'blue',
    priority: 82,
    scope: 'skills',
    patterns: [/下家/],
    highlights: ['下家'],
    summary:
      '指顺时针方向下一位仍在局中、尚未弃牌的玩家。',
  },
  last_bettor: {
    id: 'last_bettor',
    title: '🎯 最后下注者',
    badge: '目标指向',
    tone: 'blue',
    priority: 82,
    scope: 'skills',
    patterns: [/最后下注者|下注者/],
    highlights: ['最后下注者', '下注者'],
    summary:
      '指本轮最后主动下注或加注的玩家；他人平跟不会转移目标。',
  },
  deck_tail: {
    id: 'deck_tail',
    title: '🎴 牌库尾重抽 / 重发',
    badge: '发牌规则',
    tone: 'purple',
    priority: 80,
    scope: 'skills',
    patterns: [/重抽|重发|替换一张底牌|牌库牌/],
    highlights: ['重抽', '重发'],
    summary:
      '重抽底牌与重发公共牌均从牌库尾部取牌，不会打乱已预看的后续公共牌顺序。',
  },
  gold_upgrade: {
    id: 'gold_upgrade',
    title: '★ 鎏金觉醒（Lv.2）',
    badge: '小丑养成',
    tone: 'gold',
    priority: 78,
    scope: 'challenge',
    patterns: [/鎏金觉醒|鎏金版|★鎏金/],
    highlights: ['鎏金觉醒', '鎏金'],
    summary:
      '在午夜黑市或奇遇可将小丑升至 Lv.2 鎏金版，永久大幅提升被动数值或缩短主动技能冷却。',
  },
  pot_bounty: {
    id: 'pot_bounty',
    title: '🧲 底池赏金',
    badge: '额外奖池',
    tone: 'gold',
    priority: 76,
    scope: 'challenge',
    patterns: [/向底池注|向当前底池注入|血月赏金|火焰池|赏金，主池赢家独吞/],
    highlights: ['血月赏金', '火焰池', '赏金'],
    summary:
      '直接额外注入当前主池的赏金筹码（不扣双方本金），结算时由主池赢家独吞（平分主池时均分）。',
  },
  open_card: {
    id: 'open_card',
    title: '🃏 公开底牌 / 亮牌',
    badge: '牌桌规则',
    tone: 'purple',
    priority: 75,
    scope: 'both',
    patterns: [/公开.*底牌|亮出.*底牌|亮 1 张暗牌|小牌公开|小点数底牌自动公开|公开牌/],
    highlights: ['公开底牌', '亮出的底牌', '公开自己 1 张底牌', '暗牌', '亮一张'],
    summary:
      '向全桌公开的底牌在本手内无法收回，全桌对手均可据此调整判断与读牌。',
  },
  wax_lives: {
    id: 'wax_lives',
    title: '♥ 火漆命',
    badge: '闯关容错',
    tone: 'red',
    priority: 74,
    scope: 'challenge',
    patterns: [/火漆命|重铸火漆|献祭 1 命/],
    highlights: ['火漆命', '火漆'],
    summary:
      '挑战闯关的容错命数（1–3 阶 3 命，4–5 阶 2 命）。本关筹码归零或手数耗尽未达目标时扣 1 命并补发 1 件应急道具，可立即重战本关；归零则挑战结束。',
  },
  black_gold: {
    id: 'black_gold',
    title: '🪙 黑金币',
    badge: '局外货币',
    tone: 'gold',
    priority: 72,
    scope: 'challenge',
    patterns: [/黑金币|黑金/],
    highlights: ['黑金币', '黑金'],
    summary:
      '肉鸽爬塔货币，通过过关赏金、盈余折算、剩手速通、清台及经济构筑获得；用于午夜黑市招募小丑、买秘技/道具、鎏金觉醒与牌库手术。',
  },
  deck_trim: {
    id: 'deck_trim',
    title: '✂ 牌库瘦身（删牌）',
    badge: '牌库手术',
    tone: 'purple',
    priority: 70,
    scope: 'challenge',
    patterns: [/删去|删 3 张|永久撕掉|牌库每少|牌库 ≤45/],
    highlights: ['删去', '永久撕掉', '牌库 ≤45'],
    summary:
      '从你的牌库永久删除指定牌，最少保留 20 张。对手和公共牌仍能抽到原牌。',
  },
  suit_purge: {
    id: 'suit_purge',
    title: '♠ 花色提纯',
    badge: '牌库手术',
    tone: 'blue',
    priority: 70,
    scope: 'challenge',
    patterns: [/提纯|非红心牌|非.*花色/],
    highlights: ['提纯'],
    summary:
      '从你的牌库随机删除至多 3 张其他花色的牌，最少保留 20 张。对手和公共牌不受影响。',
  },
  ch_cooldown: {
    id: 'ch_cooldown',
    title: '⏱ 主动冷却',
    badge: '技能机制',
    tone: 'purple',
    priority: 66,
    scope: 'challenge',
    patterns: [/冷却|刷冷却|主动冷却/],
    highlights: ['冷却', '主动冷却'],
    summary:
      '主动技能发动后需间隔指定手数恢复；每关开局自动清零，也可靠「怀表魔术师」或「刷新怀表」提前刷新。',
  },
  skill_cooldown: {
    id: 'skill_cooldown',
    title: '⏱ 技能冷却（2 / 3 手）',
    badge: '技能机制',
    tone: 'purple',
    priority: 66,
    scope: 'skills',
    summary:
      '超级模式技能分两档冷却：快技用后第 2 手恢复，高影响绝技用后第 3 手恢复；触发「全员充能」异象时全桌立即清零。',
  },
  mult_cap: {
    id: 'mult_cap',
    title: '⚡ 赢池倍率软上限',
    badge: '结算机制',
    tone: 'green',
    priority: 65,
    scope: 'challenge',
    summary:
      '单手所有赢池百分比加成在 +125% 内 100% 线性累加，超出部分按 50% 递增，软上限封顶 +205%；配合重注或底池赏金收益更高。',
  },
  combo_synergy: {
    id: 'combo_synergy',
    title: '⚡ 连携组合',
    badge: '构筑引擎',
    tone: 'green',
    priority: 64,
    scope: 'challenge',
    patterns: [/连携/],
    highlights: ['连携组合', '连携'],
    summary:
      '持有同一引擎 2 件及以上协同组件时自动点亮；黑市也会根据你已有构筑标签提高协同商品的出现概率。',
  },
  ante: {
    id: 'ante',
    title: '🪙 底注（Ante）',
    badge: '牌桌规则',
    tone: 'orange',
    priority: 62,
    scope: 'challenge',
    patterns: [/底注/],
    highlights: ['重额底注', '底注'],
    summary:
      '每手发牌前全桌每人强制投入底池的固定筹码（常规 0.2 BB，开启「重额底注」时为 0.5 BB）。',
  },
  bb_unit: {
    id: 'bb_unit',
    title: '💰 BB（大盲注）',
    badge: '计量单位',
    tone: 'gold',
    priority: 58,
    scope: 'both',
    patterns: [/\bBB\b|个大盲/],
    highlights: ['BB', '大盲'],
    summary:
      '当前盲注级别的大盲注额（例如 10/20 盲注时 1 BB = 20 筹码）。「+X BB」会随升盲同步放大。',
  },
  pocket_pair: {
    id: 'pocket_pair',
    title: '🂡 口袋对子',
    badge: '起手牌型',
    tone: 'green',
    priority: 56,
    scope: 'challenge',
    patterns: [/口袋对|22–77|变对子/],
    highlights: ['口袋对子', '口袋对', '变口袋对'],
    summary:
      '发牌时手里的两张底牌点数相同（如 AA、KK、77）；也可用「镜像戏师」或「镜面克隆」强行造出。',
  },
  bluff_win: {
    id: 'bluff_win',
    title: '🦊 不摊牌逼退',
    badge: '赢池方式',
    tone: 'orange',
    priority: 54,
    scope: 'challenge',
    patterns: [/逼退|不摊牌/],
    highlights: ['不摊牌', '逼退'],
    summary:
      '通过下注或加注迫使全部对手弃牌，无需进入摊牌直接赢下底池。',
  },
  showdown: {
    id: 'showdown',
    title: '🃏 摊牌',
    badge: '结算阶段',
    tone: 'blue',
    priority: 48,
    scope: 'challenge',
    patterns: [/摊牌/],
    highlights: ['摊牌'],
    summary:
      '河牌下注结束或全下补牌完毕后，仍在局玩家亮出底牌比较最佳五张牌力决出赢家。',
  },
  allin: {
    id: 'allin',
    title: '🔥 全下（All-In）',
    badge: '下注动作',
    tone: 'red',
    priority: 50,
    scope: 'challenge',
    patterns: [/全下/],
    highlights: ['全下'],
    summary:
      '将剩余全部筹码推入底池；搭配「不死鸟」「免死保险」「绝境河杀符」可在全下失利时保底或改命。',
  },
  ko_clear: {
    id: 'ko_clear',
    title: '🏆 达标 / 清台破关',
    badge: '胜利条件',
    tone: 'green',
    priority: 60,
    scope: 'challenge',
    summary:
      '在手数用尽前达到目标筹码，或淘汰本桌全部对手（清台），均可立即破关；清台额外获 +25 速通黑金。',
  },
  blank_joker: {
    id: 'blank_joker',
    title: '🃏 白板小丑载体',
    badge: '卡面说明',
    tone: 'neutral',
    priority: 40,
    scope: 'challenge',
    summary:
      '肉鸽爬塔专属小丑的统一像素卡面：外框颜色标示稀有度（灰普通 / 蓝稀有 / 金传说），顶栏标明流派，实战效果与正式立绘小丑完全一致。',
  },
  ascension: {
    id: 'ascension',
    title: '👑 赌注阶位（1–5 阶）',
    badge: '难度梯度',
    tone: 'purple',
    priority: 60,
    scope: 'challenge',
    summary:
      '通关当前最高阶位即解锁下一阶。阶位越高目标筹码、对手筹码与黑市物价越高，4 阶起仅余 2 枚火漆命并全程重额底注。',
  },
  super_mode: {
    id: 'super_mode',
    title: '✨ 超级模式（24 小丑 + 牌桌异象）',
    badge: '游戏模式',
    tone: 'purple',
    priority: 90,
    scope: 'skills',
    summary:
      '全员携带独一无二的改规主动技（扩牌、万能鬼牌、天地互换、焚桌烧牌、倒置比小、双河跑马、船长铁钩、复活币等），支持五条/同花五条等超规牌型，并默认每 3 手触发全局「牌桌异象」。',
  },
  super_events: {
    id: 'super_events',
    title: '⚡ 超级牌桌异象（每 3 手）',
    badge: '超级模式',
    tone: 'gold',
    priority: 88,
    scope: 'skills',
    summary:
      '开启后每第 3 手随机触发 8 种全局狂野规则之一（全员扩容 3 底牌、六张公牌、倒置之夜、浅水狂欢、双河决战、全员充能、狂潮底注、暗牌狂潮），且绝不连续重复。',
  },
  dual_river: {
    id: 'dual_river',
    title: '🌊 双河戏法（Run It Twice）',
    badge: '控牌机制',
    tone: 'blue',
    priority: 86,
    scope: 'skills',
    patterns: [/平行河牌|双河/],
    highlights: ['平行河牌', '双河'],
    summary:
      '摊牌时从牌库多跑 1 张平行河牌，每个底池对半拆成两份，分别按河 1 与河 2 独立决出赢家（单数零头归河 1）。',
  },
  arcade_shield: {
    id: 'arcade_shield',
    title: '🛡 复活币（弃牌退半注）',
    badge: '保命护盾',
    tone: 'green',
    priority: 85,
    scope: 'skills',
    patterns: [/退回已投入筹码|护盾/],
    highlights: ['护盾', '退回已投入筹码'],
    summary:
      '开启后本手任意街次主动弃牌，立刻从底池收回你已投入筹码的 50%（筹码 100% 守恒，适合重锤偷鸡或止损）。',
  },
  stash_card: {
    id: 'stash_card',
    title: '🍯 袖口藏牌（跨手带入）',
    badge: '跨手魔术',
    tone: 'gold',
    priority: 84,
    scope: 'skills',
    patterns: [/藏进袖口|下局开局自动带入/],
    highlights: ['藏进袖口', '下局开局自动带入'],
    summary:
      '将当前 1 张常规底牌藏进袖口并立刻补抽 1 张新牌继续本手；下一手开局自动取出藏牌作为你的起手牌之一。',
  },
  duplicate_cards: {
    id: 'duplicate_cards',
    title: '✦ 改牌与拓印重牌',
    badge: '超规规则',
    tone: 'purple',
    priority: 72,
    scope: 'skills',
    patterns: [/拓印|点数 \+1|全部底牌染成/],
    highlights: ['拓印', '点数 +1', '全部底牌染成'],
    summary:
      '点数拨盘、点金染花与借花献佛可能产生与场上相同的牌面，超级模式原生支持五条、同花葫芦、同花四条与同花五条计力！',
  },
}

/**
 * Extracts up to `limit` relevant, non-redundant concept specs from text plus explicit concept IDs.
 * Sorted by concept priority so the most impactful concepts (e.g., 镀金, 加戏, 冰封, 规则篡改) always appear first.
 */
export function resolveConcepts(options: {
  text?: string
  scope: 'challenge' | 'skills'
  explicit?: readonly ConceptId[]
  exclude?: readonly ConceptId[]
  limit?: number
}): ConceptSpec[] {
  const { text = '', scope, explicit = [], exclude = [], limit = 3 } = options
  const excluded = new Set(exclude)
  const found = new Set<ConceptId>()

  for (const id of explicit) {
    if (!excluded.has(id) && CONCEPTS[id]) found.add(id)
  }

  if (text) {
    for (const spec of Object.values(CONCEPTS)) {
      if (excluded.has(spec.id) || found.has(spec.id)) continue
      if (spec.scope && spec.scope !== 'both' && spec.scope !== scope) continue
      if (spec.patterns?.some((re) => re.test(text))) {
        found.add(spec.id)
      }
    }
  }

  return [...found]
    .map((id) => CONCEPTS[id])
    .sort((a, b) => b.priority - a.priority)
    .slice(0, limit)
}

/**
 * Collects highlightable keywords corresponding to the attached concept cards
 * so the main tooltip body can visually accent the exact terms explained below/beside it.
 */
export function collectHighlightTerms(concepts: readonly ConceptSpec[]): string[] {
  const set = new Set<string>()
  for (const c of concepts) {
    for (const h of c.highlights ?? []) set.add(h)
  }
  return [...set].sort((a, b) => b.length - a.length)
}

export function buildConceptTip(
  id: ConceptId,
  overrides?: {
    title?: string
    badge?: string
    subtitle?: string
    body?: string
    rows?: readonly TooltipRow[]
    extraConcepts?: readonly ConceptId[]
  },
): TooltipData {
  const spec = CONCEPTS[id]
  const concepts = (overrides?.extraConcepts ?? [])
    .filter((cid) => cid !== id && Boolean(CONCEPTS[cid]))
    .map((cid) => CONCEPTS[cid])
  return {
    title: overrides?.title ?? spec.title,
    badge: overrides?.badge ?? spec.badge,
    subtitle: overrides?.subtitle,
    body: overrides?.body ?? spec.summary,
    tone: spec.tone,
    rows: overrides?.rows,
    concepts: concepts.length ? concepts : undefined,
  }
}
