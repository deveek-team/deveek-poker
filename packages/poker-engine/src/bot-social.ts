import {
  isSevenTwo,
  type Emote,
  type ItemThrow,
  type PeekDecision,
  type PeekRequest,
  type ThrowItem,
} from '@deveek/protocol'
import { botProfileByJoker, botProfileByName, type BotStyle } from './bot-styles'
import { RuleError, type Player, type Table } from './index'

export type BotSocialAction =
  | { kind: 'emote'; botId: number; emote: Emote; delayMs: number }
  | { kind: 'chat'; botId: number; text: string; delayMs: number }
  | { kind: 'throw'; botId: number; toId: number; item: ThrowItem; delayMs: number }
  | { kind: 'showHand'; botId: number; hand: number; delayMs: number }
  | { kind: 'respondPeek'; botId: number; requestId: number; decision: PeekDecision; delayMs: number }
  | { kind: 'sideBet'; botId: number; hand: number; targetId: number; amount: number; delayMs: number }

type Group = 'bold' | 'tricky' | 'dramatic' | 'cool'

function styleGroup(bot: Player): Group {
  const style: BotStyle = (botProfileByJoker(bot.joker) ?? botProfileByName(bot.name))?.style ?? 'gtoBalanced'
  if (style === 'lag' || style === 'threeBetManiac' || style === 'overbettor') return 'bold'
  if (style === 'trapper' || style === 'checkRaiser' || style === 'creative') return 'tricky'
  if (style === 'nit' || style === 'callingStation') return 'dramatic'
  return 'cool'
}

const pick = <T>(list: readonly T[], rng: () => number): T => list[Math.floor(rng() * list.length)]

const FRIENDLY_ITEMS: readonly ThrowItem[] = ['flower', 'heart', 'chip']

const HOSTILE_RETALIATE: Record<Group, readonly ThrowItem[]> = {
  bold: ['bomb', 'tomato', 'poop'],
  tricky: ['snow', 'egg', 'tomato'],
  dramatic: ['snow', 'egg'],
  cool: ['snow', 'chip'],
}

const THROW_FRIENDLY_QUIPS: Record<Group, readonly string[]> = {
  bold: ['谢啦老板！这把算你一份', '大气！牌桌上咱慢慢聊'],
  tricky: ['糖衣炮弹？我收下了～', '先礼后兵是吧，懂了'],
  dramatic: ['哇谢谢！手气突然变好了', '好暖心，我都不忍心加注了'],
  cool: ['收到，礼尚往来', '多谢捧场'],
}

const THROW_HOSTILE_QUIPS: Record<Group, readonly string[]> = {
  bold: ['敢砸我？走着瞧！', '加倍奉还！'],
  tricky: ['手滑了吧？记住你了', '别急嘛，牌桌上见真章'],
  dramatic: ['呜呜别针对我啊！', '轻点砸，头发都乱了'],
  cool: ['精准命中，算你狠', '冷静，别被情绪带偏'],
}

const RIVER_KILL_WIN_QUIPS = ['河牌之神眷顾我！', '这都能翻盘，太爽了！', '心脏受不了啦！']
const RIVER_KILL_LOSE_QUIPS = ['这都能河杀我？！', '我直接破防了…', '河牌针对我是吧！']
const COOLER_QUIPS = ['这也太冤家了！', '神仙打架！', '离谱，全撞一块了']
const SEVEN_TWO_WIN_QUIPS = ['7-2 战神参上！', '感谢各位老板打赏～', '7-2 都能赢，今天无敌！']
const SEVEN_TWO_PAY_QUIPS = ['居然真是 7-2？！', '我的赏金啊…', '被 7-2 制裁了！']
const SQUID_LOSE_QUIPS = ['又剩我一个 0 鱿鱼？！', '鱿鱼税交麻了…', '下轮我第一个抢鱿鱼！']
const SQUID_WIN_QUIPS = ['鱿鱼到手，舒服！', '谢谢老板的鱿鱼红包～', '这波鱿鱼赚翻了！']
const SIDE_BET_WIN_QUIPS = ['外围眼光无敌！', '弃牌比打牌还赚！', '外围赢麻了哈哈！']
const SIDE_BET_PLACE_QUIPS = [
  (name: string) => `外围押 ${name}，谁敢接？`,
  (name: string) => `我看好 ${name} 拿下这把！`,
  (name: string) => `给 ${name} 下一注外围助威！`,
]
const SLOW_TURN_QUIPS = ['思考人生呢？', '咖啡都凉了～', '快出手吧，等花儿谢了']
const BIG_WIN_QUIPS: Record<Group, readonly string[]> = {
  bold: ['全收！还有谁？', '气势不能输！'],
  tricky: ['计划通～', '刚好落进圈套里'],
  dramatic: ['呼——吓死我了，还好赢了', '今天运气在线！'],
  cool: ['合理收池', '稳健拿下'],
}
const BIG_LOSE_QUIPS: Record<Group, readonly string[]> = {
  bold: ['不算，下把赢回来！', '行，算你厉害'],
  tricky: ['失算了失算了…', '这把算我交学费'],
  dramatic: ['救命，筹码蒸发了！', '心态要裂开了'],
  cool: ['波动正常，下一手', '打得不错'],
}

export function planThrowReaction(
  table: Table,
  event: ItemThrow,
  rng = Math.random,
): BotSocialAction[] {
  const sender = table.players.find((p) => p.id === event.from)
  const target = table.players.find((p) => p.id === event.to)
  // Never react to another bot's throw so bots cannot enter retaliation loops.
  if (!sender || sender.bot || !target || !target.bot || !target.online || target.left) return []
  const group = styleGroup(target)
  const friendly = FRIENDLY_ITEMS.includes(event.item)
  const roll = rng()
  if (roll > 0.78) return []

  const actions: BotSocialAction[] = []
  const baseDelay = 950 + Math.floor(rng() * 550)
  if (friendly) {
    if (roll < 0.32) {
      actions.push({
        kind: 'throw',
        botId: target.id,
        toId: sender.id,
        item: event.item === 'flower' ? 'heart' : 'flower',
        delayMs: baseDelay,
      })
    } else if (roll < 0.58) {
      actions.push({ kind: 'emote', botId: target.id, emote: pick(['gg', 'rich'], rng), delayMs: baseDelay })
    } else {
      actions.push({
        kind: 'chat',
        botId: target.id,
        text: pick(THROW_FRIENDLY_QUIPS[group], rng),
        delayMs: baseDelay,
      })
    }
    return actions
  }

  if (group === 'bold' && roll < 0.55) {
    actions.push({
      kind: 'throw',
      botId: target.id,
      toId: sender.id,
      item: pick(HOSTILE_RETALIATE[group], rng),
      delayMs: baseDelay,
    })
    if (rng() < 0.45) {
      actions.push({
        kind: 'chat',
        botId: target.id,
        text: pick(THROW_HOSTILE_QUIPS[group], rng),
        delayMs: baseDelay + 260,
      })
    }
  } else if (roll < 0.35) {
    actions.push({
      kind: 'throw',
      botId: target.id,
      toId: sender.id,
      item: pick(HOSTILE_RETALIATE[group], rng),
      delayMs: baseDelay,
    })
  } else if (roll < 0.6) {
    const emotes: readonly Emote[] =
      group === 'dramatic' ? ['cry', 'sweat'] : group === 'bold' ? ['spotlight', 'allin'] : ['sweat', 'bluff']
    actions.push({ kind: 'emote', botId: target.id, emote: pick(emotes, rng), delayMs: baseDelay })
  } else {
    actions.push({
      kind: 'chat',
      botId: target.id,
      text: pick(THROW_HOSTILE_QUIPS[group], rng),
      delayMs: baseDelay,
    })
  }
  return actions
}

export function planAllInReaction(
  table: Table,
  shover: Player,
  rng = Math.random,
): BotSocialAction[] {
  if (table.phase === 'result' || table.phase === 'waiting' || table.phase === 'draft') return []
  const candidates = table.players.filter((p) => p.bot && p.online && !p.left && p.id !== shover.id)
  if (!candidates.length || rng() > 0.48) return []
  const bot = pick(candidates, rng)
  const group = styleGroup(bot)
  const emotes: readonly Emote[] =
    group === 'bold' ? ['allin', 'spotlight'] : group === 'dramatic' ? ['sweat'] : ['allin', 'sweat']
  return [{
    kind: 'emote',
    botId: bot.id,
    emote: pick(emotes, rng),
    delayMs: 550 + Math.floor(rng() * 500),
  }]
}

export function planResultReactions(
  table: Table,
  settleDelayMs: number,
  rng = Math.random,
): BotSocialAction[] {
  if (table.phase !== 'result') return []
  const actions: BotSocialAction[] = []
  const base = Math.max(250, settleDelayMs + 280)
  const bots = table.players.filter((p) => p.bot && p.online && !p.left && p.cards.length === 2)
  if (!bots.length) return []

  const mainWinners = table.pots[0]?.winners ?? []
  const soleWinner = mainWinners.length === 1 ? table.players.find((p) => p.seat === mainWinners[0]) : undefined

  // 1. If a bot won outright with 7-2 by fold and bounty is enabled, auto-reveal to claim 7-2 bounty!
  if (
    soleWinner &&
    soleWinner.bot &&
    table.rules.sevenTwoBounty > 0 &&
    !table.bounty &&
    isSevenTwo(soleWinner.cards) &&
    soleWinner.shown.length < 2
  ) {
    actions.push({ kind: 'showHand', botId: soleWinner.id, hand: table.hand, delayMs: base })
    actions.push(
      rng() < 0.55
        ? { kind: 'chat', botId: soleWinner.id, text: pick(SEVEN_TWO_WIN_QUIPS, rng), delayMs: base + 180 }
        : { kind: 'emote', botId: soleWinner.id, emote: 'bluff', delayMs: base + 180 },
    )
    const payerBot = bots.find((b) => b.id !== soleWinner.id && b.chips > 0)
    if (payerBot && rng() < 0.65) {
      actions.push({
        kind: 'chat',
        botId: payerBot.id,
        text: pick(SEVEN_TWO_PAY_QUIPS, rng),
        delayMs: base + 650,
      })
    }
    return actions
  }

  // 2. Existing 7-2 bounty already claimed at showdown.
  if (table.bounty) {
    const winnerBot = bots.find((b) => b.id === table.bounty!.winnerId)
    if (winnerBot) {
      actions.push({ kind: 'chat', botId: winnerBot.id, text: pick(SEVEN_TWO_WIN_QUIPS, rng), delayMs: base + 150 })
    }
    const victimBot = bots.find((b) => b.id !== table.bounty!.winnerId)
    if (victimBot && rng() < 0.7) {
      actions.push({ kind: 'emote', botId: victimBot.id, emote: 'cry', delayMs: base + 550 })
    }
    return actions
  }

  // 2.5 Squid Game settlement reaction!
  if (table.squidSettlement) {
    const sq = table.squidSettlement
    const loserBot = bots.find((b) => b.id === sq.loserId)
    if (loserBot) {
      actions.push({ kind: 'chat', botId: loserBot.id, text: pick(SQUID_LOSE_QUIPS, rng), delayMs: base + 140 })
    }
    const topWinner = sq.transfers.reduce<(typeof sq.transfers)[number] | undefined>(
      (best, t) => (!best || t.squids > best.squids ? t : best),
      undefined,
    )
    const winnerBot = topWinner ? bots.find((b) => b.id === topWinner.toId) : undefined
    if (winnerBot && rng() < 0.7) {
      actions.push({ kind: 'chat', botId: winnerBot.id, text: pick(SQUID_WIN_QUIPS, rng), delayMs: base + 420 })
    }
    return actions
  }

  // 2.6 Settled side-bet reaction!
  if (table.sideBetResult?.status === 'settled') {
    const winningBot = table.sideBetResult.payouts
      .filter((p) => p.net > 0)
      .map((p) => bots.find((b) => b.id === p.id))
      .find(Boolean)
    if (winningBot && rng() < 0.65) {
      actions.push({ kind: 'chat', botId: winningBot.id, text: pick(SIDE_BET_WIN_QUIPS, rng), delayMs: base + 220 })
      return actions
    }
  }

  // 3. Dramatic highlight (river kill / cooler).
  if (table.highlight) {
    const hl = table.highlight
    const winnerBot = bots.find((b) => b.id === hl.winnerId)
    const loserBot = hl.loserId !== undefined ? bots.find((b) => b.id === hl.loserId) : undefined
    if (hl.kind === 'riverKill') {
      if (winnerBot) {
        actions.push({ kind: 'chat', botId: winnerBot.id, text: pick(RIVER_KILL_WIN_QUIPS, rng), delayMs: base + 120 })
      }
      if (loserBot) {
        actions.push(
          rng() < 0.6
            ? { kind: 'chat', botId: loserBot.id, text: pick(RIVER_KILL_LOSE_QUIPS, rng), delayMs: base + 420 }
            : { kind: 'emote', botId: loserBot.id, emote: 'cry', delayMs: base + 420 },
        )
      }
      if (!winnerBot && !loserBot && rng() < 0.7) {
        actions.push({ kind: 'emote', botId: pick(bots, rng).id, emote: 'gg', delayMs: base + 350 })
      }
      return actions
    }
    if (hl.kind === 'cooler') {
      const reactor = loserBot ?? winnerBot ?? pick(bots, rng)
      actions.push({ kind: 'chat', botId: reactor.id, text: pick(COOLER_QUIPS, rng), delayMs: base + 250 })
      return actions
    }
  }

  // 4. Regular big pot / fold-bluff / bust reactions (lightweight, max 1 bot).
  const bigPot = table.amount >= 14 * table.rules.big
  const winnerBot = soleWinner?.bot ? soleWinner : undefined
  if (winnerBot && (bigPot || table.pots[0]?.rank === '其余玩家弃牌')) {
    const roll = rng()
    if (bigPot && roll < 0.45) {
      const group = styleGroup(winnerBot)
      actions.push(
        rng() < 0.45
          ? { kind: 'chat', botId: winnerBot.id, text: pick(BIG_WIN_QUIPS[group], rng), delayMs: base + 150 }
          : { kind: 'emote', botId: winnerBot.id, emote: pick(['rich', 'gg'], rng), delayMs: base + 150 },
      )
      return actions
    }
    if (table.pots[0]?.rank === '其余玩家弃牌' && roll < 0.24) {
      actions.push({ kind: 'emote', botId: winnerBot.id, emote: 'bluff', delayMs: base + 200 })
      return actions
    }
  }

  const bigLoserBot = bots.find(
    (b) => b.won === 0 && (b.heat === 'allin' || b.invested >= 12 * table.rules.big),
  )
  if (bigLoserBot && rng() < 0.48) {
    const group = styleGroup(bigLoserBot)
    actions.push(
      rng() < 0.42
        ? { kind: 'chat', botId: bigLoserBot.id, text: pick(BIG_LOSE_QUIPS[group], rng), delayMs: base + 220 }
        : { kind: 'emote', botId: bigLoserBot.id, emote: pick(['cry', 'sweat'], rng), delayMs: base + 220 },
    )
    return actions
  }

  // Cheer when human wins a big showdown pot!
  if (soleWinner && !soleWinner.bot && bigPot && rng() < 0.35) {
    actions.push({ kind: 'emote', botId: pick(bots, rng).id, emote: 'gg', delayMs: base + 300 })
  }
  return actions
}

export function planSlowTurnNudge(
  table: Table,
  thinkingPlayer: Player,
  rng = Math.random,
): BotSocialAction[] {
  if (thinkingPlayer.bot || table.current !== thinkingPlayer) return []
  const bots = table.players.filter((p) => p.bot && p.online && !p.left && p.cards.length > 0)
  if (!bots.length || rng() > 0.48) return []
  const bot = pick(bots, rng)
  return [
    rng() < 0.65
      ? { kind: 'emote', botId: bot.id, emote: 'sleep', delayMs: 0 }
      : { kind: 'chat', botId: bot.id, text: pick(SLOW_TURN_QUIPS, rng), delayMs: 0 },
  ]
}

export function planPeekResponse(
  table: Table,
  request: PeekRequest,
  rng = Math.random,
): BotSocialAction[] {
  const bot = table.players.find((p) => p.id === request.toId)
  if (!bot || !bot.bot || !bot.online || bot.left) return []
  const group = styleGroup(bot)
  const roll = rng()
  let decision: PeekDecision
  if (group === 'tricky') {
    decision = roll < 0.22 ? 'reject' : roll < 0.42 ? 'always' : 'allow'
  } else if (group === 'bold') {
    decision = roll < 0.14 ? 'reject' : roll < 0.45 ? 'always' : 'allow'
  } else {
    decision = roll < 0.1 ? 'reject' : roll < 0.4 ? 'always' : 'allow'
  }
  const delayMs = 650 + Math.floor(rng() * 450)
  const actions: BotSocialAction[] = [
    { kind: 'respondPeek', botId: bot.id, requestId: request.id, decision, delayMs },
  ]
  if (decision === 'reject' && rng() < 0.65) {
    actions.push({ kind: 'emote', botId: bot.id, emote: 'bluff', delayMs: delayMs + 120 })
  } else if (decision === 'always' && rng() < 0.45) {
    actions.push({ kind: 'emote', botId: bot.id, emote: 'gg', delayMs: delayMs + 120 })
  }
  return actions
}

export function planBotSideBets(
  table: Table,
  trigger: 'humanBet' | 'fold',
  rng = Math.random,
): BotSocialAction[] {
  if (table.phase !== 'preflop' && table.phase !== 'flop' && table.phase !== 'turn' && table.phase !== 'river') {
    return []
  }
  const livePlayers = table.players.filter((p) => p.cards.length === 2 && !p.folded && p.online && !p.left)
  if (livePlayers.length < 2) return []
  const alreadyBet = new Set(table.sideBets.map((b) => b.bettorId))
  const eligibleBots = table.players.filter(
    (p) =>
      p.bot &&
      p.online &&
      !p.left &&
      (p.folded || p.cards.length === 0) &&
      !p.sawHiddenCards &&
      !p.jokerPrivate &&
      !alreadyBet.has(p.id) &&
      p.chips >= table.rules.big * 2,
  )
  if (!eligibleBots.length) return []

  const existingTargets = new Set(table.sideBets.map((b) => b.targetId))
  const actions: BotSocialAction[] = []

  // When a human placed a side bet and nobody is on the opposite side yet, a bot eagerly matches it!
  if (trigger === 'humanBet') {
    if (rng() > 0.78) return []
    const bot = pick(eligibleBots, rng)
    const opposite = livePlayers.filter((p) => !existingTargets.has(p.id))
    const target = opposite.length ? pick(opposite, rng) : pick(livePlayers, rng)
    const bbCount = 1 + Math.floor(rng() * 3) // 1..3 BB
    const amount = Math.min(bot.chips, bbCount * table.rules.big)
    if (amount < table.rules.big) return []
    const delayMs = 650 + Math.floor(rng() * 650)
    actions.push({ kind: 'sideBet', botId: bot.id, hand: table.hand, targetId: target.id, amount, delayMs })
    if (rng() < 0.65) {
      actions.push({
        kind: 'chat',
        botId: bot.id,
        text: pick(SIDE_BET_PLACE_QUIPS, rng)(target.name),
        delayMs: delayMs + 180,
      })
    }
    return actions
  }

  // On folds, bots occasionally start a light side-bet pool (only using public info!).
  if (table.sideBets.length >= 2 || rng() > 0.28) return []
  const bot = pick(eligibleBots, rng)
  const opposite = livePlayers.filter((p) => !existingTargets.has(p.id))
  const target = opposite.length ? pick(opposite, rng) : pick(livePlayers, rng)
  const bbCount = 1 + Math.floor(rng() * 2) // 1..2 BB
  const amount = Math.min(bot.chips, bbCount * table.rules.big)
  if (amount < table.rules.big) return []
  const delayMs = 800 + Math.floor(rng() * 700)
  actions.push({ kind: 'sideBet', botId: bot.id, hand: table.hand, targetId: target.id, amount, delayMs })
  if (rng() < 0.45) {
    actions.push({
      kind: 'chat',
      botId: bot.id,
      text: pick(SIDE_BET_PLACE_QUIPS, rng)(target.name),
      delayMs: delayMs + 200,
    })
  }
  return actions
}

export function applyBotSocialAction(table: Table, action: BotSocialAction): boolean {
  const bot = table.players.find((p) => p.id === action.botId && p.bot && p.online && !p.left)
  if (!bot) return false
  try {
    switch (action.kind) {
      case 'emote':
        table.sendEmote(bot, action.emote)
        return true
      case 'chat':
        table.sendChat(bot, action.text)
        return true
      case 'throw':
        table.throwItem(bot, action.toId, action.item)
        return true
      case 'showHand':
        if (table.hand !== action.hand || table.phase !== 'result') return false
        return Boolean(table.showHand(bot))
      case 'respondPeek':
        table.respondPeek(bot, action.requestId, action.decision)
        return true
      case 'sideBet':
        if (table.hand !== action.hand) return false
        table.placeSideBet(bot, action.targetId, action.amount)
        return true
    }
  } catch (e) {
    if (e instanceof RuleError) return false
    throw e
  }
}
