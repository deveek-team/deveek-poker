import type { Card, JokerId } from './index.ts'

export type ChallengeComplexity = 'simple' | 'medium' | 'complex'

export type ChallengeArchetype = '扩牌' | '魔术' | '超规' | '先知' | '操盘' | '牌靴'

export type ChallengeRarity = 'common' | 'rare' | 'legendary'

/** Permanent single-card enchantments attached in the Midnight Workshop or mid-hand (`贴标`). */
export type ChallengeCardTag = 'dual_suit' | 'float_rank'

export interface ChallengeHandMods {
  /** Any 4 cards of the same suit count as a Flush (above Straight, below true 5-card Flush). */
  fourFlush?: boolean
  /** Any 4 consecutive ranks count as a Straight (above Trips, below true 5-card Straight). */
  fourStraight?: boolean
  /** 5 cards of the same color (♥♦ or ♠♣) count as a Flush. */
  redBlackFlush?: boolean
  /** 5 cards with at most 1 rank gap count as a Straight. */
  gapStraight?: boolean
  /** Aces wrap around for Straights (J-Q-K-A-2, Q-K-A-2-3, K-A-2-3-4). */
  wrapStraight?: boolean
  /** Heart hole cards count as any suit for forming Flushes / Straight Flushes. */
  heartsWildSuit?: boolean
  /** Heart hole cards count as dual red suits (♥♦) for flushes (`红心回春`). */
  heartsDualRed?: boolean
  /** Spade magic: 4 spades count as a Flush, and Lv.2 merges ♣/♦ hole cards as ♠. */
  spadeFourFlush?: boolean
  spadeMergeAllBlack?: boolean
  /** Pocket pairs 22–88 evaluate as +4 ranks higher (e.g. 22 -> 66, 88 -> QQ). */
  pocketBoost?: boolean
  /** Holding 7 & 2 evaluates as pocket Aces (AA) at showdown. */
  sevenTwoAsAces?: boolean
  /** Exclusive dark community cards usable ONLY by the human player (`独享`). */
  exclusiveBoard?: Card[]
  /** Single-card enchantments (`贴标`: dual_suit / float_rank). */
  cardTags?: Record<Card, ChallengeCardTag[]>
  /** Reverse showdown ranking this hand: lowest hand wins (`反转 · 倒置审判`). */
  invertShowdown?: boolean
  /** Enables super hands (Five of a Kind, Flush House, Flush Four, Flush Five) & Wild Jokers (`W*`). */
  superHands?: boolean
}

export const CHALLENGE_JOKER_IDS = [
  // 扩牌流 (Card Expansion · 6)
  'ch_third_hand',
  'ch_extra_draw',
  'ch_sixth_board',
  'ch_private_card',
  'ch_run_twice',
  'ch_borrow_card',
  // 魔术流 (Sleight, Swap, Burn, Paint, Stash · 6)
  'ch_sleight',
  'ch_board_swap',
  'ch_pickpocket',
  'ch_pyro',
  'ch_suit_painter',
  'ch_sleeve_pocket',
  // 超规流 (Super Hands, Print, Wilds, Dial, Lowball · 6)
  'ch_copier',
  'ch_wild_joker',
  'ch_clone_ace',
  'ch_rank_dial',
  'ch_lowball',
  'ch_spade',
  // 先知流 (Oracle, Scry, X-Ray, Radar, Expose · 6)
  'ch_moon',
  'ch_crystal',
  'ch_xray',
  'ch_radar',
  'ch_intimidator',
  'ch_lulu',
  // 操盘流 (Hook, Disarm, Skip Street, Dealer Crown, Rewind, Poison · 6)
  'ch_hook',
  'ch_disarm',
  'ch_skip_street',
  'ch_dealer_crown',
  'ch_rewind',
  'ch_poison',
  // 牌靴流 (Shred, Trim, Enchant, Cooldown, Black Market, Heart Draw · 6)
  'ch_shredder',
  'ch_scissor',
  'ch_enchanter',
  'ch_clock',
  'ch_gold',
  'ch_heart',
] as const

export type BuiltInChallengeJokerId = (typeof CHALLENGE_JOKER_IDS)[number]
/** Allows both built-in jokers and runtime-registered blank jokers (`blank_*`). */
export type ChallengeJokerId = BuiltInChallengeJokerId | `blank_${string}`

export type ChallengeActiveSkillId =
  | 'extra_draw_skill'
  | 'borrow_card_skill'
  | 'sleight_swap'
  | 'board_swap_skill'
  | 'pickpocket_skill'
  | 'pyro_burn_skill'
  | 'paint_suit_skill'
  | 'sleeve_stash_skill'
  | 'copier_print_skill'
  | 'clone_rank_skill'
  | 'rank_dial_skill'
  | 'lowball_flip_skill'
  | 'moon_scry'
  | 'xray_peek'
  | 'intimidate_show'
  | 'lulu_dare_skill'
  | 'hook_enemy_skill'
  | 'disarm_enemy_skill'
  | 'skip_street_skill'
  | 'poison_enemy_skill'
  | 'scissor_shred'
  | 'enchant_hole_skill'

export type ChallengeBotPersonaId =
  | 'fish_caller'
  | 'nit_shark'
  | 'maniac_aggro'
  | 'trap_master'
  | 'balanced_pro'

export const CHALLENGE_RELIC_IDS = [
  // 规则篡改 (8)
  'four_flush',
  'four_straight',
  'red_black_flush',
  'gap_straight',
  'wrap_straight',
  'hearts_wild_suit',
  'pocket_boost',
  'seven_two_reaper',
  // 扩容、印牌与偏抽 (8)
  'extra_hole_charm',
  'extra_board_charm',
  'wild_amulet',
  'must_high_card',
  'must_suited',
  'must_connected',
  'slim_box',
  'print_press',
  // 情报、悔牌与黑市运转 (6)
  'xray_lens',
  'river_miracle',
  'gadget_pouch',
  'vip_card',
  'deep_stack',
  'phoenix_feather',
] as const

export type ChallengeRelicId = (typeof CHALLENGE_RELIC_IDS)[number]

export const CHALLENGE_ITEM_IDS = [
  // 牌面与手牌操控 (6)
  'swap_hole',
  'mulligan_hand',
  'board_swap_item',
  'burn_board',
  'paint_suit',
  'mirror_hole',
  // 超规、情报与控行 (6)
  'inject_wild',
  'peek_enemy',
  'hook_call',
  'freeze_street',
  'flip_lowball',
  'reset_cd',
] as const

export type ChallengeItemId = (typeof CHALLENGE_ITEM_IDS)[number]

export const CHALLENGE_MUTATOR_IDS = [
  'turbo_blinds',
  'heavy_ante',
  'seven_two_hell',
  'exposed_low',
  'high_bar',
  'fold_tax',
  'short_clock',
] as const

export type ChallengeMutatorId = (typeof CHALLENGE_MUTATOR_IDS)[number]

export type BossPowerId =
  | 'iron_tax'
  | 'blood_frenzy'
  | 'frost_lock'
  | 'turn_rewind'
  | 'twin_pressure'
  | 'mind_drain'
  | 'lulu_crown'

export type ChallengeComboId =
  | 'five_of_a_kind_forge'
  | 'ten_choose_five'
  | 'four_card_god'
  | 'board_heist'
  | 'oracle_hook'
  | 'lowball_ambush'
  | 'pure_shoe'
  | 'sleeve_combo'
  | 'infinite_sleight'
  | 'safe_bully'
  | 'timeline_lock'
  | 'enchanted_rainbow'

export interface ChallengeSquadJoker {
  id: ChallengeJokerId
  level: 1 | 2
  wait: number
}

export interface ChallengeItemSlot {
  slot: number
  id: ChallengeItemId
}

export type ChallengeTargetKind = 'hole' | 'board' | 'enemy' | 'hiddenEnemy' | 'holeAndBoard'

export interface ChallengeActiveOption {
  jokerId: ChallengeJokerId
  skillId: ChallengeActiveSkillId
  name: string
  text: string
  needsTarget?: ChallengeTargetKind
  postflopOnly?: boolean
  ready: boolean
  wait: number
  disabledReason?: string
}

export interface ChallengePendingSkill {
  jokerId: ChallengeJokerId
  skillId: 'moon_scry'
  cards: Card[]
  prompt: string
  options: { value: string; label: string }[]
}

export interface ChallengeEnemyPersonaView {
  persona: ChallengeBotPersonaId
  label: string
  tip: string
  isBoss?: boolean
}

export interface ChallengeActiveComboView {
  id: ChallengeComboId
  name: string
  tip: string
  pieces: string[]
}

export interface ChallengeTableView {
  ascension: number
  act: number
  stage: number
  stageName: string
  stageKind: 'normal' | 'elite' | 'boss'
  bossName?: string
  bossTitle?: string
  bossPowerId?: BossPowerId
  bossPowerText?: string
  bossActiveRule?: string
  targetChips: number
  hand: number
  maxHands: number
  ante: number
  nextBlindHand?: number
  nextBig?: number
  lives: number
  maxLives: number
  gold: number
  mutators: ChallengeMutatorId[]
  squad: ChallengeSquadJoker[]
  activeSkills: ChallengeActiveOption[]
  pendingSkill?: ChallengePendingSkill
  relics: ChallengeRelicId[]
  maxRelics: number
  items: ChallengeItemSlot[]
  deckSize: number
  gildedCards: Card[]
  cardTags: Record<Card, ChallengeCardTag[]>
  bannedRanks: string[]
  bannedSuits: string[]
  exclusiveBoard: Card[]
  stashedCard?: Card
  lowballActive: boolean
  hookedSeat?: number
  radarSummary?: string
  oracleCards: Card[]
  activeBuffs: string[]
  activeCombos: ChallengeActiveComboView[]
  lastBonusNotes: string[]
  enemyPersonas: Record<number, ChallengeEnemyPersonaView>
  playerArt?: JokerId
  stageOutcome?: 'cleared' | 'life_lost' | 'run_lost' | 'run_won'
}
