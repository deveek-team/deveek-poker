import {
  DEFAULT_JOKER,
  JOKER_SKILLS,
  SUIT_GLYPH,
  jokerOf,
  rankLabel,
  type Card,
  type ChallengeActiveComboView,
  type ChallengeBotPersonaId,
  type ChallengeItemId,
  type ChallengeJokerId,
  type ChallengeMutatorId,
  type ChallengeRelicId,
  type ChallengeTableView,
  type JokerId,
} from '@deveek/protocol'
import {
  CHALLENGE_BOT_PERSONAS,
  CHALLENGE_COMBOS,
  CHALLENGE_ITEMS,
  CHALLENGE_MUTATORS,
  CHALLENGE_RELICS,
  MIN_DECK_SIZE,
  getChallengeJokerSpec,
  isBlankChallengeJoker,
  type AscensionSpec,
  type ChallengeRunState,
  type StartingBlessing,
} from '@deveek/poker-engine/challenge'
import { CONCEPTS, resolveConcepts, type ConceptId, type TooltipTone } from './glossary'
import type { TooltipData, TooltipRow } from './Tooltip'

const RARITY_LABEL = { common: '普通', rare: '稀有', legendary: '传说' } as const

function rarityTone(rarity: 'common' | 'rare' | 'legendary'): TooltipTone {
  return rarity === 'legendary' ? 'gold' : rarity === 'rare' ? 'blue' : 'neutral'
}

function matchingCombosFor(
  kind: 'joker' | 'relic' | 'item',
  id: string,
  owned?: {
    squad?: readonly { id: ChallengeJokerId }[]
    relics?: readonly ChallengeRelicId[]
    items?: readonly ChallengeItemId[]
  },
): string[] {
  if (!owned) return []
  const squadSet = new Set((owned.squad ?? []).map((j) => j.id))
  const relicSet = new Set(owned.relics ?? [])
  const itemSet = new Set(owned.items ?? [])
  const names: string[] = []
  for (const c of CHALLENGE_COMBOS) {
    const belongs =
      (kind === 'joker' && c.jokers.includes(id as (typeof c.jokers)[number])) ||
      (kind === 'relic' && c.relics.includes(id as ChallengeRelicId)) ||
      (kind === 'item' && Boolean(c.items?.includes(id as ChallengeItemId)))
    if (!belongs) continue
    const alreadyHasOther =
      c.jokers.some((j) => (kind !== 'joker' || j !== id) && squadSet.has(j)) ||
      c.relics.some((r) => (kind !== 'relic' || r !== id) && relicSet.has(r)) ||
      (c.items ?? []).some((i) => (kind !== 'item' || i !== id) && itemSet.has(i))
    if (alreadyHasOther) names.push(c.name)
  }
  return names
}

export function buildChallengeJokerTip(
  id: ChallengeJokerId,
  opts?: {
    level?: 1 | 2
    wait?: number
    ready?: boolean
    disabledReason?: string
    inTable?: boolean
    showUpgradeHint?: boolean
    upgradeCost?: number
    owned?: {
      squad?: readonly { id: ChallengeJokerId }[]
      relics?: readonly ChallengeRelicId[]
      items?: readonly ChallengeItemId[]
    }
  },
): TooltipData {
  const spec = getChallengeJokerSpec(id)
  const level = opts?.level ?? 1
  const isGold = level >= 2
  const rows: TooltipRow[] = []

  if (!isGold) {
    rows.push({
      label: opts?.upgradeCost !== undefined ? `★ 鎏金觉醒 Lv.2（${opts.upgradeCost} 金）` : '★ 鎏金觉醒 Lv.2',
      text: spec.goldText,
      tone: 'gold',
    })
  } else {
    rows.push({
      label: '★ 已鎏金觉醒（Lv.2）',
      text: `基础 Lv.1 效果：${spec.text}`,
      tone: 'gold',
    })
  }

  if (spec.active && opts?.inTable) {
    rows.push({
      label: `主动技能 · ${spec.active.name}`,
      text: opts.ready
        ? '当前就绪！点击可直接发动。'
        : opts.disabledReason
          ? `当前不可用：${opts.disabledReason}`
          : opts.wait
            ? `冷却中 · 剩余 ${opts.wait} 手恢复`
            : '轮到你行动时可发动。',
      tone: opts.ready ? 'purple' : 'neutral',
    })
  }

  const synergies = matchingCombosFor('joker', id, opts?.owned)
  if (synergies.length) {
    rows.push({
      label: '⚡ 与当前构筑协同',
      text: synergies.join(' · '),
      tone: 'green',
    })
  }

  const explicit: ConceptId[] = []
  if (spec.active) explicit.push('ch_cooldown')
  if (opts?.showUpgradeHint) explicit.push('gold_upgrade')
  if (isBlankChallengeJoker(spec)) explicit.push('blank_joker')

  const subtitle = spec.active
    ? `主动小丑 · ${spec.active.name}（冷却 ${spec.active.cooldown[0]}→${spec.active.cooldown[1]} 手${spec.active.postflopOnly ? ' · 翻牌后' : ''}）`
    : '常驻被动小丑 · 满足条件自动触发'

  const concepts = resolveConcepts({
    text: `${spec.text} ${spec.goldText}`,
    scope: 'challenge',
    explicit,
  })

  return {
    title: `${spec.name}${isGold ? ' ★Lv.2' : ''}`,
    badge: `${RARITY_LABEL[spec.rarity]} · ${spec.archetype}`,
    subtitle,
    body: isGold ? spec.goldText : spec.text,
    tone: isGold ? 'gold' : rarityTone(spec.rarity),
    rows,
    concepts,
  }
}

export function buildChallengeJokerSupplementTip(
  id: ChallengeJokerId,
  opts?: {
    level?: 1 | 2
    showUpgradeRow?: boolean
    showCooldownRow?: boolean
    upgradeCost?: number
    owned?: {
      squad?: readonly { id: ChallengeJokerId }[]
      relics?: readonly ChallengeRelicId[]
      items?: readonly ChallengeItemId[]
    }
  },
): TooltipData | undefined {
  const spec = getChallengeJokerSpec(id)
  const level = opts?.level ?? 1
  const isGold = level >= 2
  const rows: TooltipRow[] = []

  if (opts?.showCooldownRow && spec.active) {
    rows.push({
      label: `主动技能 · ${spec.active.name}`,
      text: `冷却 ${spec.active.cooldown[0]}→${spec.active.cooldown[1]} 手（每关开局清零）${spec.active.postflopOnly ? ' · 仅翻牌后可用' : ' · 任意街次可用'}`,
      tone: 'purple',
    })
  }

  if (opts?.showUpgradeRow && !isGold) {
    rows.push({
      label: opts.upgradeCost !== undefined ? `★ 鎏金觉醒 Lv.2（${opts.upgradeCost} 金）` : '★ 鎏金觉醒 Lv.2',
      text: spec.goldText,
      tone: 'gold',
    })
  }

  const synergies = matchingCombosFor('joker', id, opts?.owned)
  if (synergies.length) {
    rows.push({
      label: '⚡ 与当前构筑协同',
      text: synergies.join(' · '),
      tone: 'green',
    })
  }

  const sourceText =
    opts?.showUpgradeRow && !isGold
      ? `${spec.text} ${spec.goldText}`
      : isGold
        ? spec.goldText
        : spec.text
  const concepts = resolveConcepts({
    text: sourceText,
    scope: 'challenge',
  })

  if (rows.length > 0) {
    return {
      title: `${spec.name}${isGold ? ' ★Lv.2' : ''}`,
      badge: '补充预览',
      tone: isGold ? 'gold' : rarityTone(spec.rarity),
      rows,
      concepts: concepts.length ? concepts : undefined,
    }
  }
  return concepts.length ? { concepts } : undefined
}

export function buildChallengeRelicTip(
  id: ChallengeRelicId,
  opts?: {
    sellRefund?: number
    owned?: {
      squad?: readonly { id: ChallengeJokerId }[]
      relics?: readonly ChallengeRelicId[]
      items?: readonly ChallengeItemId[]
    }
  },
): TooltipData {
  const r = CHALLENGE_RELICS[id]
  const rows: TooltipRow[] = []
  const explicit: ConceptId[] = []

  if (r.handMod) {
    explicit.push('rule_warp')
  }

  const synergies = matchingCombosFor('relic', id, opts?.owned)
  if (synergies.length) {
    rows.push({
      label: '⚡ 与当前构筑协同',
      text: synergies.join(' · '),
      tone: 'green',
    })
  }

  if (opts?.sellRefund !== undefined) {
    rows.push({
      label: '黑市回收',
      text: `点击「卖 +${opts.sellRefund}」可半价出售并腾出秘技栏位。`,
      tone: 'neutral',
    })
  }

  const concepts = resolveConcepts({
    text: `${r.name} ${r.text}`,
    scope: 'challenge',
    explicit,
  })

  return {
    title: r.name,
    badge: `${RARITY_LABEL[r.rarity]}秘技 · ${r.archetype}`,
    subtitle: r.handMod ? '规则篡改秘技 · 全局生效' : '常驻秘技护符 · 全局生效',
    body: r.text,
    tone: rarityTone(r.rarity),
    rows: rows.length ? rows : undefined,
    concepts,
  }
}

export function buildChallengeRelicSupplementTip(
  id: ChallengeRelicId,
  opts?: {
    owned?: {
      squad?: readonly { id: ChallengeJokerId }[]
      relics?: readonly ChallengeRelicId[]
      items?: readonly ChallengeItemId[]
    }
  },
): TooltipData | undefined {
  const r = CHALLENGE_RELICS[id]
  const rows: TooltipRow[] = []
  const explicit: ConceptId[] = r.handMod ? ['rule_warp'] : []

  const synergies = matchingCombosFor('relic', id, opts?.owned)
  if (synergies.length) {
    rows.push({
      label: '⚡ 与当前构筑协同',
      text: synergies.join(' · '),
      tone: 'green',
    })
  }

  const concepts = resolveConcepts({
    text: `${r.name} ${r.text}`,
    scope: 'challenge',
    explicit,
  })

  if (rows.length > 0) {
    return {
      title: r.name,
      badge: '构筑协同',
      tone: rarityTone(r.rarity),
      rows,
      concepts: concepts.length ? concepts : undefined,
    }
  }
  return concepts.length ? { concepts } : undefined
}

export function buildChallengeItemTip(
  id: ChallengeItemId,
  opts?: {
    inTable?: boolean
    usable?: boolean
    disabledReason?: string
    owned?: {
      squad?: readonly { id: ChallengeJokerId }[]
      relics?: readonly ChallengeRelicId[]
      items?: readonly ChallengeItemId[]
    }
  },
): TooltipData {
  const it = CHALLENGE_ITEMS[id]
  const rows: TooltipRow[] = []

  if (opts?.inTable) {
    rows.push({
      label: '使用状态',
      text: opts.usable
        ? '当前可用！点击立即发动（消耗 1 件）。'
        : opts.disabledReason
          ? `暂不可用：${opts.disabledReason}`
          : '轮到你行动时可使用。',
      tone: opts.usable ? 'orange' : 'neutral',
    })
  }

  const synergies = matchingCombosFor('item', id, opts?.owned)
  if (synergies.length) {
    rows.push({
      label: '⚡ 与当前构筑协同',
      text: synergies.join(' · '),
      tone: 'green',
    })
  }

  const targetHint =
    it.needsTarget === 'hole'
      ? '需选一张底牌'
      : it.needsTarget === 'board'
        ? '需选一张公牌'
        : it.needsTarget === 'holeAndBoard'
          ? '需选底牌与公牌'
          : it.needsTarget
            ? '需指定一名对手'
            : '点击立即生效'
  const timingHint = it.postflopOnly ? '仅翻牌后可用' : '任意街次可用'

  const concepts = resolveConcepts({
    text: `${it.name} ${it.text}`,
    scope: 'challenge',
  })

  return {
    title: it.name,
    badge: '老千道具',
    subtitle: `消耗品 · ${timingHint} · ${targetHint}`,
    body: it.text,
    tone: 'orange',
    rows: rows.length ? rows : undefined,
    concepts,
  }
}

export function buildChallengeItemSupplementTip(
  id: ChallengeItemId,
  opts?: {
    owned?: {
      squad?: readonly { id: ChallengeJokerId }[]
      relics?: readonly ChallengeRelicId[]
      items?: readonly ChallengeItemId[]
    }
  },
): TooltipData | undefined {
  const it = CHALLENGE_ITEMS[id]
  const rows: TooltipRow[] = []

  const synergies = matchingCombosFor('item', id, opts?.owned)
  if (synergies.length) {
    rows.push({
      label: '⚡ 与当前构筑协同',
      text: synergies.join(' · '),
      tone: 'green',
    })
  }

  const concepts = resolveConcepts({
    text: `${it.name} ${it.text}`,
    scope: 'challenge',
  })

  if (rows.length > 0) {
    return {
      title: it.name,
      badge: '构筑协同',
      tone: 'orange',
      rows,
      concepts: concepts.length ? concepts : undefined,
    }
  }
  return concepts.length ? { concepts } : undefined
}

export function buildChallengeBlessingSupplementTip(blessing: StartingBlessing): TooltipData | undefined {
  const rows: TooltipRow[] = []
  if (blessing.id === 'gadget_kit') {
    rows.push({
      label: '内含 4 件老千道具',
      text: '万能贴纸（变鬼牌）· 偷天换日符（底牌公牌互换）· 套牢铁钩（禁弃牌）· 倒置沙漏（比小反转）。',
      tone: 'orange',
    })
  }

  const concepts = resolveConcepts({
    text: blessing.text,
    scope: 'challenge',
  })

  if (rows.length > 0) {
    return {
      title: blessing.name,
      badge: '道具明细',
      tone: 'gold',
      rows,
      concepts: concepts.length ? concepts : undefined,
    }
  }
  return concepts.length ? { concepts } : undefined
}

export function buildAscensionTip(asc: AscensionSpec, locked: boolean): TooltipData {
  const rows: TooltipRow[] = [
    {
      label: '难度参数',
      text: `火漆命 ${asc.lives} 枚 · 手数 ${asc.handDelta >= 0 ? `+${asc.handDelta}` : asc.handDelta} · 对手筹码 ×${asc.enemyStackMult.toFixed(2)} · 黑市物价 ×${asc.shopPriceMult.toFixed(2)}`,
      tone: 'purple',
    },
    {
      label: '分幕目标倍率',
      text: `第一幕 ×${asc.actTargetMult[0]} · 第二幕 ×${asc.actTargetMult[1]} · 第三幕 ×${asc.actTargetMult[2]}`,
      tone: 'gold',
    },
  ]
  if (locked) {
    rows.push({
      label: '解锁条件',
      text: `通关 ${asc.level - 1} 阶挑战后解锁本阶位。`,
      tone: 'red',
    })
  }
  const concepts = resolveConcepts({
    text: asc.summary,
    scope: 'challenge',
    explicit: ['wax_lives'],
    limit: 2,
  })
  return {
    title: asc.name,
    badge: locked ? '未解锁' : `${asc.level} 阶`,
    subtitle: asc.subtitle,
    body: asc.summary,
    tone: locked ? 'neutral' : 'purple',
    rows,
    concepts,
  }
}

export function buildChallengeMutatorSupplementTip(id: ChallengeMutatorId): TooltipData | undefined {
  const m = CHALLENGE_MUTATORS[id]
  const exclude: ConceptId[] = id === 'fold_tax' ? ['fold_tax'] : []
  const concepts = resolveConcepts({
    text: `${m.name} ${m.text}`,
    scope: 'challenge',
    exclude,
    limit: 2,
  })
  return concepts.length ? { concepts } : undefined
}

export function buildChallengeBossSupplementTip(opts: {
  bossTitle?: string
  bossPowerText?: string
  bossActiveRule?: string
}): TooltipData | undefined {
  const concepts = resolveConcepts({
    text: `${opts.bossTitle ?? ''} ${opts.bossPowerText ?? ''} ${opts.bossActiveRule ?? ''}`,
    scope: 'challenge',
    limit: 2,
  })
  return concepts.length ? { concepts } : undefined
}

export function buildChallengeEnemyTip(opts: {
  name: string
  persona: ChallengeBotPersonaId
  isBoss?: boolean
  bossTitle?: string
  bossPowerText?: string
  bossActiveRule?: string
}): TooltipData {
  const pSpec = CHALLENGE_BOT_PERSONAS[opts.persona]
  const rows: TooltipRow[] = []

  if (opts.isBoss && opts.bossPowerText) {
    rows.push({
      label: `牌风 · ${pSpec.label}`,
      text: pSpec.tip,
      tone: 'blue',
    })
  }
  if (opts.bossActiveRule) {
    rows.push({
      label: '本手生效威压',
      text: opts.bossActiveRule,
      tone: 'gold',
    })
  }

  const concepts = resolveConcepts({
    text: `${opts.bossTitle ?? ''} ${opts.bossPowerText ?? ''} ${opts.bossActiveRule ?? ''}`,
    scope: 'challenge',
    limit: 2,
  })

  return {
    title: opts.isBoss && opts.bossTitle ? opts.bossTitle : opts.name,
    badge: opts.isBoss ? '关底 BOSS' : pSpec.label,
    subtitle: opts.isBoss ? '本关 Boss 专属机制' : '人机牌风与克制策略',
    body: opts.isBoss && opts.bossPowerText ? opts.bossPowerText : pSpec.tip,
    tone: opts.isBoss ? 'red' : 'blue',
    rows: rows.length ? rows : undefined,
    concepts,
  }
}

export function buildGildedCardTip(
  card: Card,
  opts: {
    isGilded: boolean
    isMissing?: boolean
    isBanned?: boolean
    mode?: 'view' | 'trim' | 'gild' | 'print' | 'tag_dual' | 'tag_float'
    count?: number
    tags?: readonly ('dual_suit' | 'float_rank')[]
    relics?: readonly ChallengeRelicId[]
    squad?: readonly { id: ChallengeJokerId }[]
    gildedCount?: number
  },
): TooltipData {
  const isWild = card === 'W*'
  const label = isWild ? '鬼牌★' : `${rankLabel(card)}${SUIT_GLYPH[card[1]]}`
  const rows: TooltipRow[] = []

  if (opts.count && opts.count > 1) {
    rows.push({
      label: `印牌张数 ×${opts.count}`,
      text: `当前牌库中含有 ${opts.count} 张完全相同的 ${label}，可助你凑出五条/同花五条！`,
      tone: 'blue',
    })
  }
  if (opts.tags?.includes('dual_suit')) {
    rows.push({
      label: '✦ 双花色贴标',
      text: '红牌（♥♦）互认、黑牌（♠♣）互认，仅对你本人计力生效。',
      tone: 'purple',
    })
  }
  if (opts.tags?.includes('float_rank')) {
    rows.push({
      label: '✦ 浮动 ±1 贴标',
      text: '计力时点数可当做原值、+1 或 -1 使用，极易凑出顺子、同花顺与五条。',
      tone: 'purple',
    })
  }
  if (opts.isBanned) {
    rows.push({
      label: '🚫 已设为己方禁抽',
      text: '你发底牌与重抽永远跳过该牌，但公共牌与对手照常会摸到。',
      tone: 'red',
    })
  }

  if (opts.isMissing) {
    return {
      title: `${label} · 已剔除`,
      badge: '牌库瘦身',
      body: '该牌已从你的牌库中永久移除，本轮挑战不再发出。',
      tone: 'neutral',
    }
  }

  if (opts.mode === 'print') {
    return {
      title: `复印印牌 · ${label}`,
      badge: '点击印牌',
      body: `点击永久复印 1 张 ${label} 塞进牌库（继承该牌的贴标），冲击五条、同花四条与同花五条！`,
      tone: 'blue',
      rows: rows.length ? rows : undefined,
      concepts: [CONCEPTS.super_hands],
    }
  }

  if (opts.mode === 'tag_dual' || opts.mode === 'tag_float') {
    const tagName = opts.mode === 'tag_dual' ? '双花色（♥↔♦ / ♠↔♣）' : '点数浮动 ±1'
    return {
      title: `贴标 · ${label}`,
      badge: opts.mode === 'tag_dual' ? '双花贴标' : '±1 贴标',
      body: `点击为 ${label} 永久贴上「${tagName}」附魔（仅对你本人计力生效，复印时会继承）。`,
      tone: 'purple',
      rows: rows.length ? rows : undefined,
    }
  }

  if (opts.isGilded) {
    if (opts.mode === 'trim') {
      rows.push({
        label: '手术台操作',
        text: '当前处于「点牌删除」模式，点击将移除这张镀金牌。',
        tone: 'red',
      })
    }
    return {
      title: `★ 镀金牌 · ${label}`,
      badge: '镀金强化',
      subtitle: '手牌或公共牌出现均生效',
      body: '赢池时，你的手牌或公共牌每含 1 张镀金牌，额外 +18% 筹码与 +10 黑金。',
      tone: 'gold',
      rows: rows.length ? rows : undefined,
    }
  }

  if (opts.mode === 'gild') {
    return {
      title: `镀金 · ${label}`,
      badge: '点击镀金',
      body: `点击为 ${label} 永久贴上镀金：此后每手赢池只要手牌或公共牌含它，立刻获得 +18% 筹码与 +10 黑金。`,
      tone: 'gold',
      rows: rows.length ? rows : undefined,
    }
  }

  if (opts.mode === 'trim') {
    return {
      title: `删除 · ${label}`,
      badge: '点击剔除',
      body: `点击将 ${label} 从牌库永久剔除（牌库下限 ${MIN_DECK_SIZE} 张），拉高核心牌出现率。`,
      tone: 'red',
      rows: rows.length ? rows : undefined,
    }
  }

  return {
    title: isWild ? '★ 万能鬼牌' : `牌库牌 · ${label}`,
    badge: isWild ? '万能鬼牌' : '牌库中',
    body: isWild
      ? '万能鬼牌可化作任意点数与花色（仅你与公共牌可摸出），倒置比小模式下会自动选取最有利的最小化牌。'
      : '当前牌库中的扑克牌；可在午夜黑市工坊删牌、镀金、印牌、贴标或设置禁抽。',
    tone: isWild ? 'gold' : 'neutral',
    rows: rows.length ? rows : undefined,
    concepts: isWild ? [CONCEPTS.super_hands] : undefined,
  }
}

export function buildChallengeComboTip(combo: ChallengeActiveComboView): TooltipData {
  const concepts = resolveConcepts({
    text: combo.tip,
    scope: 'challenge',
    limit: 2,
  })
  return {
    title: `⚡ ${combo.name}`,
    badge: '已激活连携',
    subtitle: `触发组件：${combo.pieces.join(' + ')}`,
    body: combo.tip,
    tone: 'green',
    concepts: concepts.length ? concepts : undefined,
  }
}

export function buildChallengeSquadSummaryTip(hud: ChallengeTableView): TooltipData {
  const rows: TooltipRow[] = hud.squad.map((j) => {
    const spec = getChallengeJokerSpec(j.id)
    const status = spec.active ? (j.wait > 0 ? ` · 冷却 ${j.wait} 手` : ' · 主动就绪') : ' · 被动'
    return {
      label: `${spec.name}${j.level >= 2 ? ' ★Lv.2' : ' Lv.1'}${status}`,
      text: j.level >= 2 ? spec.goldText : spec.text,
      tone: j.level >= 2 ? 'gold' : spec.active ? 'purple' : 'neutral',
    }
  })
  if (hud.activeBuffs.length) {
    rows.push({
      label: '本手生效增益',
      text: hud.activeBuffs.join(' · '),
      tone: 'green',
    })
  }
  const concepts = hud.gildedCards.length > 0 ? [CONCEPTS.gilded] : undefined
  return {
    title: '我的挑战阵容',
    badge: `${hud.squad.length} 丑 · ${hud.relics.length} 秘技 · ${hud.items.length} 道具`,
    subtitle: `牌库 ${hud.deckSize} 张 · ★ ${hud.gildedCards.length} 张镀金牌`,
    tone: 'purple',
    rows,
    concepts,
    footer: '点击右上或左上角构筑栏可查看完整牌库与连携',
  }
}

/** Concepts whose summary is already a paraphrase of the skill's own text. */
const SKILL_SELF_PARAPHRASE_CONCEPTS: Partial<Record<JokerId, readonly ConceptId[]>> = {
  glacier: ['frost_freeze'],
  lion: ['lion_roar'],
  honey: ['stash_card'],
  arcade: ['arcade_shield'],
  pond: ['dual_river'],
  orbit: ['exclusive_board'],
  negative: ['lowball_flip'],
  mint: ['skill_peek'],
  lulu: ['open_card'],
}

function skillExtraConcepts(jokerId: JokerId) {
  if (jokerId === DEFAULT_JOKER) return []
  const skill = JOKER_SKILLS[jokerId]
  return resolveConcepts({
    text: `${skill.name} ${skill.text}`,
    scope: 'skills',
    exclude: SKILL_SELF_PARAPHRASE_CONCEPTS[jokerId],
    limit: 3,
  })
}

export function buildSkillJokerTip(
  jokerId: JokerId,
  opts?: {
    playerName?: string
    wait?: number
    readyNow?: boolean
    inLobby?: boolean
    contextNote?: string
  },
): TooltipData {
  const card = jokerOf(jokerId)
  if (jokerId === DEFAULT_JOKER) {
    return {
      title: card.name,
      badge: '无技能',
      subtitle: opts?.playerName ? `持有者：${opts.playerName}` : '超级模式默认头像',
      body: '经典小丑在超级模式下不携带技能；开局三选一时可从 3 张技能小丑中挑选本局角色。',
      tone: 'neutral',
      concepts: [CONCEPTS.super_mode],
    }
  }
  const skill = JOKER_SKILLS[jokerId]
  const waiting = Boolean(opts?.wait && opts.wait > 0)
  const badge = opts?.inLobby
    ? `${skill.tag} · ${skill.name}`
    : waiting
      ? `冷却 ${opts!.wait} 手`
      : opts?.readyNow
        ? '当前可发动'
        : '已就绪'

  const subtitleParts = [
    opts?.playerName ? `${opts.playerName} 的小丑` : undefined,
    `${skill.tag}主动技「${skill.name}」`,
    `用后第 ${skill.cooldown} 手恢复`,
  ].filter(Boolean)

  const rows: TooltipRow[] = []
  if (opts?.contextNote) {
    rows.push({
      label: '当前状态',
      text: opts.contextNote,
      tone: waiting ? 'neutral' : 'gold',
    })
  }

  const concepts = skillExtraConcepts(jokerId)

  return {
    title: `${card.name} · ${skill.name}`,
    badge,
    subtitle: subtitleParts.join(' · '),
    body: skill.text,
    tone: waiting ? 'neutral' : 'purple',
    rows: rows.length ? rows : undefined,
    concepts: concepts.length ? concepts : undefined,
  }
}

export function buildSkillJokerSupplementTip(jokerId: JokerId): TooltipData | undefined {
  const concepts = skillExtraConcepts(jokerId)
  return concepts.length ? { concepts } : undefined
}

export function buildConceptCardsTip(ids: readonly ConceptId[]): TooltipData | undefined {
  const concepts = ids.map((id) => CONCEPTS[id]).filter(Boolean)
  return concepts.length ? { concepts } : undefined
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

export function buildChallengeEventChoiceSupplementTip(label: string, detail: string): TooltipData | undefined {
  const concepts = resolveConcepts({
    text: `${label} ${detail}`,
    scope: 'challenge',
    limit: 3,
  })
  return concepts.length ? { concepts } : undefined
}

export function buildChallengeBuffTip(buffLabel: string): TooltipData {
  const map: Record<string, { desc: string; tone: TooltipTone }> = {
    '倒置审判（比小）': {
      desc: '本手摊牌改为「牌型越小、单牌越低越赢」（高牌通杀对子与大牌）！',
      tone: 'purple',
    },
    加戏就绪: {
      desc: '本手下次下注将强制加戏，对手不可平跟，只能加注、全下或弃牌；一旦有人加注即解除限制。',
      tone: 'red',
    },
  }
  const exact = map[buffLabel]
  if (exact) {
    return {
      title: buffLabel,
      badge: '本手生效',
      body: exact.desc,
      tone: exact.tone,
    }
  }
  if (buffLabel.startsWith('套牢：')) {
    return {
      title: buffLabel,
      badge: '操盘控行',
      body: '该对手本轮被套牢钩锁死，不可弃牌且必须跟注或加注反击；第三方再加注超出则自动解钩。',
      tone: 'orange',
    }
  }
  if (buffLabel.startsWith('独享公牌')) {
    return {
      title: buffLabel,
      badge: '独享暗公牌',
      body: '仅对你本人可见并计入成牌的专属公共牌，对手不可见也不能使用；摊牌时在触发日志中揭晓。',
      tone: 'purple',
    }
  }
  if (buffLabel.startsWith('袖口藏牌')) {
    return {
      title: buffLabel,
      badge: '袖口藏牌',
      body: '已将一张底牌藏入袖口，将在下一手开局自动塞回你的手牌。',
      tone: 'blue',
    }
  }
  if (buffLabel.startsWith('血月池')) {
    return {
      title: buffLabel,
      badge: '底池赏金',
      body: '本手额外注入主池的赏金筹码（不扣双方本金），结算时由主池赢家独吞（平分主池时均分）。',
      tone: 'gold',
    }
  }
  return {
    title: buffLabel,
    badge: '本手生效',
    body: '当前手牌正在生效的挑战构筑效果。',
    tone: 'green',
  }
}

export function buildChallengeStartStackTip(run: ChallengeRunState, effectiveStack: number): TooltipData {
  const actBase = run.act === 1 ? 1600 : run.act === 2 ? 2200 : 2800
  const rows: TooltipRow[] = [
    {
      label: `第 ${run.act} 幕基础本金`,
      text: `${actBase.toLocaleString('en-US')}（一/二/三幕分别为 1,600 / 2,200 / 2,800）`,
      tone: 'neutral',
    },
  ]
  if (run.bonusStack > 0) {
    rows.push({ label: '赐福与奇遇永久加成', text: `+${run.bonusStack.toLocaleString('en-US')}`, tone: 'green' })
  }
  if (run.relics.includes('deep_stack')) {
    rows.push({ label: '秘技 · 筹码厚盾', text: '+550', tone: 'gold' })
  }
  return {
    title: `每关起始本金 · ${effectiveStack.toLocaleString('en-US')}`,
    badge: '本金构成',
    body: '每进入新关卡牌桌时携带的起始筹码量，随幕次升级和构筑增益提升。',
    tone: 'blue',
    rows,
  }
}
