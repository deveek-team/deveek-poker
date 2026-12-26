/**
 * Interactive Headless Playtester CLI for Solo Challenge Mode ("午夜赌局").
 * Lets human testers or AI playtester subagents play real multi-stage runs step-by-step
 * (or chain commands via `act "cmd1; cmd2; ..."`), experiencing all 25 gameplay verbs,
 * Merchant Ban/Print/Wild/Tag workshops, Bosses, Super Hands, and Combos firsthand!
 *
 * Usage:
 *   pnpm exec tsx scripts/challenge-play-cli.ts <session> new [--starter ch_third_hand] [--blessing deck_cut] [--asc 1] [--seed 42] [--jokers a,b] [--relics r1,r2] [--items i1] [--ban-ranks 2,3] [--ban-suits c] [--print As,As] [--wilds 2] [--gold 200]
 *   pnpm exec tsx scripts/challenge-play-cli.ts <session> status
 *   pnpm exec tsx scripts/challenge-play-cli.ts <session> enter
 *   pnpm exec tsx scripts/challenge-play-cli.ts <session> act "skill ch_suit_painter; move raise 160; next"
 *   pnpm exec tsx scripts/challenge-play-cli.ts <session> catalog [jokers|relics|items|combos]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  HAND_NAMES,
  SUIT_GLYPH,
  WILD_CARD,
  isWildCard,
  type Card,
  type ChallengeCardTag,
  type ChallengeItemId,
  type ChallengeJokerId,
  type ChallengeRelicId,
} from '@deveek/protocol'
import {
  BUILTIN_CHALLENGE_JOKERS,
  CHALLENGE_COMBOS,
  CHALLENGE_ITEMS,
  CHALLENGE_RELICS,
  MAX_BANNED_RANKS,
  MAX_BANNED_SUITS,
  MAX_DECK_SIZE,
  MAX_ITEM_SLOTS,
  MAX_SQUAD_JOKERS,
  MAX_WILD_CARDS,
  MYSTERY_EVENTS,
  advanceToNextStage,
  applyRewardChoice,
  chooseRouteOption,
  computeEffectiveStartStack,
  computeHandMods,
  createChallengeRun,
  createLiveStageTable,
  currentStageKey,
  getChallengeJokerSpec,
  getEffectiveStageSpec,
  grantRelicToRun,
  resolveMysteryEvent,
  shopAddWild,
  shopBanRank,
  shopBanSuit,
  shopBuyItem,
  shopBuyJoker,
  shopBuyLife,
  shopBuyRelic,
  shopDismissJoker,
  shopGildCard,
  shopPrintCard,
  shopPurgeSuit,
  shopReroll,
  shopSellRelic,
  shopTagCard,
  shopTrimCard,
  shopUpgradeCost,
  shopUpgradeJoker,
  starterOffer,
  type ChallengeRunState,
  type LiveStageController,
  type StartingBlessing,
} from '@deveek/poker-engine/challenge'
import { evaluateChallengeHand } from '../packages/poker-engine/src/challenge-eval'
import { cardText } from '../packages/poker-engine/src/jokers'

const SESSION_DIR = resolve(process.cwd(), '.local/playtest')

interface ReplayAction {
  cmd: string
  args: string[]
}

interface PersistedSession {
  run: ChallengeRunState
  /** Actions taken inside the current live stage table so the exact deterministic table replays identically! */
  stageStartRunSnapshot?: ChallengeRunState
  stageActions: ReplayAction[]
}

function sessionPath(name: string) {
  mkdirSync(SESSION_DIR, { recursive: true })
  const safe = name.replace(/[^a-zA-Z0-9_-]/g, '_')
  return resolve(SESSION_DIR, `${safe}.json`)
}

function saveSession(name: string, s: PersistedSession) {
  writeFileSync(sessionPath(name), JSON.stringify(s), 'utf8')
}

function loadSession(name: string): PersistedSession {
  const p = sessionPath(name)
  if (!existsSync(p)) {
    throw new Error(`Session "${name}" not found. Create it with: new [options]`)
  }
  return JSON.parse(readFileSync(p, 'utf8')) as PersistedSession
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

function fmtCard(c: Card, tags?: Record<Card, ChallengeCardTag[]>): string {
  const base = cardText(c)
  const ts = tags?.[c]
  if (!ts?.length) return base
  const badge = ts.map((t) => (t === 'dual_suit' ? '双花' : '±1')).join('/')
  return `${base}[${badge}]`
}

function stepBotsToHumanOrResult(ctrl: LiveStageController) {
  let guard = 0
  while (!ctrl.table.idle && ctrl.table.current?.bot) {
    if (++guard > 200) throw new Error('Bot turn loop guard')
    ctrl.playCurrentBot()
  }
}

function replayStage(session: PersistedSession): { run: ChallengeRunState; ctrl?: LiveStageController } {
  if (!session.stageStartRunSnapshot) return { run: session.run }
  const run = clone(session.stageStartRunSnapshot)
  const ctrl = createLiveStageTable(run, { name: '试玩者', joker: 'lulu' })
  ctrl.table.start()
  stepBotsToHumanOrResult(ctrl)
  for (const act of session.stageActions) {
    executeTableAction(ctrl, act.cmd, act.args, true)
  }
  return { run, ctrl }
}

function executeTableAction(
  ctrl: LiveStageController,
  cmd: string,
  args: string[],
  silent = false,
): string {
  const t = ctrl.table
  const me = ctrl.human
  const say = (msg: string) => (silent ? '' : msg)

  if (cmd === 'skill') {
    const jid = args[0] as ChallengeJokerId
    const target = args[1] !== undefined ? (/^\d+$/.test(args[1]) ? Number(args[1]) : args[1]) : undefined
    const err = ctrl.useSquadSkill(jid, target)
    if (err) throw new Error(err)
    stepBotsToHumanOrResult(ctrl)
    return say(`发动技能 ${jid}${target !== undefined ? ` (${target})` : ''}`)
  }
  if (cmd === 'resolve') {
    const err = ctrl.resolvePendingSkill(args[0] ?? '0')
    if (err) throw new Error(err)
    stepBotsToHumanOrResult(ctrl)
    return say(`完成技能抉择: ${args[0] ?? '0'}`)
  }
  if (cmd === 'item') {
    const slot = Number(args[0] ?? 0)
    const target = args[1] !== undefined ? (/^\d+$/.test(args[1]) ? Number(args[1]) : args[1]) : undefined
    const err = ctrl.useItem(slot, target)
    if (err) throw new Error(err)
    stepBotsToHumanOrResult(ctrl)
    return say(`使用道具槽 #${slot}`)
  }
  if (cmd === 'move') {
    const kind = (args[0] ?? 'check').toLowerCase()
    const choices = t.view(me.seat).choices
    if (!choices) throw new Error('当前不是你的行动回合（如本手已结束请执行 next）')
    if (kind === 'fold') t.move(me.seat, { type: 'fold' })
    else if (kind === 'check') t.move(me.seat, { type: 'check' })
    else if (kind === 'call') t.move(me.seat, { type: 'call' })
    else if (kind === 'allin') {
      if (choices.canRaise) t.move(me.seat, { type: 'raise', to: choices.maxTo })
      else t.move(me.seat, { type: 'call' })
    } else if (kind === 'raise' || kind === 'bet') {
      const raw = args[1] ? Number(args[1]) : choices.minTo
      const to = Math.max(choices.minTo, Math.min(choices.maxTo, Math.round(raw)))
      t.move(me.seat, { type: 'raise', to })
    } else {
      throw new Error(`未知行动: ${kind}（支持 fold/check/call/raise <amt>/allin）`)
    }
    stepBotsToHumanOrResult(ctrl)
    return say(`执行行动 ${kind}${args[1] ? ' ' + args[1] : ''}`)
  }
  if (cmd === 'next') {
    if (t.phase === 'result') {
      const outcome = ctrl.finalizeStageIfDone()
      if (outcome) return say(`本关结算：${outcome}`)
      t.start()
      stepBotsToHumanOrResult(ctrl)
      return say(`发第 ${t.hand} 手牌`)
    }
    throw new Error(`当前处于 ${t.phase}，尚未进入结算`)
  }
  throw new Error(`未知牌桌命令: ${cmd}`)
}

function formatState(run: ChallengeRunState, ctrl?: LiveStageController): string {
  const lines: string[] = []
  const wilds = run.deck.filter(isWildCard).length
  lines.push(
    `=== 午夜赌局 [阶${run.ascension}] 第${run.act}幕-第${run.stage}关 | 阶段:${run.phase} | 命:${run.lives}/${run.maxLives} | 黑金:${run.gold} | 牌库:${run.deck.length}(鬼★:${wilds}) ===`,
  )
  lines.push(
    `阵容(${run.squad.length}/${MAX_SQUAD_JOKERS}): ` +
      run.squad
        .map((j, i) => {
          const sp = getChallengeJokerSpec(j.id)
          return `[${i}]${sp.name}(${j.id},Lv${j.level}${sp.active ? `,CD:${j.wait}` : ''})`
        })
        .join(' | '),
  )
  lines.push(
    `秘技(${run.relics.length}/5): ` +
      (run.relics.length ? run.relics.map((r, i) => `[${i}]${CHALLENGE_RELICS[r].name}(${r})`).join(' | ') : '无'),
  )
  lines.push(
    `道具(${run.items.length}/${MAX_ITEM_SLOTS}): ` +
      (run.items.length ? run.items.map((it, i) => `[${i}]${CHALLENGE_ITEMS[it].name}(${it})`).join(' | ') : '无'),
  )
  if (run.bannedRanks.length || run.bannedSuits.length) {
    lines.push(
      `禁抽: 点数[${run.bannedRanks.join(',') || '无'}] 花色[${run.bannedSuits.map((s) => SUIT_GLYPH[s]).join(',') || '无'}]`,
    )
  }
  if (Object.keys(run.cardTags).length) {
    const tagStr = Object.entries(run.cardTags)
      .slice(0, 6)
      .map(([c, ts]) => `${cardText(c)}(${ts.join(',')})`)
      .join(' ')
    lines.push(`贴标牌: ${tagStr}`)
  }

  if (ctrl) {
    const t = ctrl.table
    const me = ctrl.human
    const hud = ctrl.buildHud()
    const view = t.view(me.seat)
    const mods = computeHandMods(run.relics, run.squad, run.cardTags, {
      exclusiveBoard: hud.exclusiveBoard,
      invertShowdown: hud.lowballActive,
    })
    const ev = me.cards.length ? evaluateChallengeHand(me.cards, t.board, mods) : undefined

    lines.push('')
    lines.push(
      `[牌桌] ${hud.stageName} (${hud.stageKind}) | 手数 ${hud.hand}/${hud.maxHands} | 目标 ${hud.targetChips} | 我的筹码 ${me.chips} | 盲注 ${t.currentBig} | 底池 ${t.amount} | 街:${t.phase}`,
    )
    if (hud.bossPowerText) lines.push(`[Boss] ${hud.bossTitle}: ${hud.bossPowerText}`)
    if (hud.bossActiveRule) lines.push(`[本手王座规则] ${hud.bossActiveRule}`)
    if (hud.activeCombos.length) {
      lines.push(`[已激活连携] ${hud.activeCombos.map((c) => `${c.name}(${c.pieces.join('+')})`).join(' | ')}`)
    }
    if (hud.oracleCards.length) lines.push(`[水晶球预言] 即将翻出: ${hud.oracleCards.map(cardText).join(' ')}`)
    if (hud.radarSummary) lines.push(`[雷达] ${hud.radarSummary}`)
    if (hud.activeBuffs.length) lines.push(`[状态] ${hud.activeBuffs.join(' | ')}`)

    lines.push(
      `公牌(${t.board.length}): ${t.board.length ? t.board.map((c, i) => `[${i}]${fmtCard(c, run.cardTags)}`).join(' ') : '未发'}` +
        (hud.exclusiveBoard.length ? `  + 独享暗公牌: ${hud.exclusiveBoard.map(cardText).join(' ')}` : ''),
    )
    lines.push(
      `我的底牌(${me.cards.length}): ${me.cards.map((c, i) => `[${i}]${fmtCard(c, run.cardTags)}`).join(' ')}` +
        (ev ? `  => 当前牌型: 【${ev.rank}${ev.modNote && ev.modNote !== ev.rank ? ` · ${ev.modNote}` : ''}】` : ''),
    )

    lines.push('对手:')
    for (const p of t.players) {
      if (!p.bot) continue
      const persona = hud.enemyPersonas[p.seat]
      const shownStr = p.shown.length ? ` 明牌:${p.shown.map(cardText).join(' ')}` : ''
      const revealStr = t.phase === 'result' && !p.folded && p.cards.length > 0 ? ` 摊牌:${p.cards.map(cardText).join(' ')}` : ''
      const hookStr = hud.hookedSeat === p.seat ? ' [🪝被套牢禁弃]' : ''
      lines.push(
        `  id=${p.id} seat=${p.seat} ${p.name}(${persona?.label ?? ''}) 筹:${p.chips} 押:${p.bet} 底牌数:${p.cards.length} ${p.folded ? '已弃' : p.last || ''}${shownStr}${revealStr}${hookStr}`,
      )
    }

    if (hud.pendingSkill) {
      lines.push(`[待抉择技能] ${hud.pendingSkill.prompt}`)
      for (const o of hud.pendingSkill.options) lines.push(`  resolve ${o.value}  => ${o.label}`)
    } else if (view.choices) {
      const c = view.choices
      lines.push(
        `[轮到你行动] 需跟:${c.call} | ${c.canRaise ? `可加注 ${c.minTo}~${c.maxTo}` : '本街禁加注'}${view.noCall ? ' [禁平跟!]' : ''}${view.mustBet ? ' [须下注!]' : ''}`,
      )
      const readySkills = hud.activeSkills.filter((a) => a.ready)
      if (readySkills.length) {
        lines.push(
          '可用技能: ' +
            readySkills
              .map((a) => `${a.jokerId}(${a.name}${a.needsTarget ? ` target:${a.needsTarget}` : ''})`)
              .join(' | '),
        )
      }
    } else if (t.phase === 'result') {
      lines.push(`[本手结算] ${t.pots.map((p) => `池${p.amount} 赢家seat:${p.winners.join(',')} (${p.rank})`).join(' ; ')}`)
      if (hud.lastBonusNotes.length) lines.push(`[结算触发] ${hud.lastBonusNotes.join(' | ')}`)
      if (!hud.stageOutcome) lines.push('-> 输入 next 发下一手或结算本关')
    }

    const recentLogs = (view.effectLog ?? []).slice(-6)
    if (recentLogs.length) {
      lines.push('[近期触发日志]')
      for (const e of recentLogs) lines.push(`  · [H${e.hand}] ${e.title}: ${e.detail}${e.delta ? ` (${e.delta})` : ''}`)
    }
    return lines.join('\n')
  }

  if (run.phase === 'map') {
    if (run.stage === 2 && !run.selectedStage) {
      const fork = run.routeForks[run.act]
      lines.push('\n[路线抉择] 输入 route 0 或 route 1:')
      fork.forEach((f, i) => lines.push(`  [${i}] ${f.title} (${f.badge}) — ${f.subtitle}`))
    } else {
      const st = getEffectiveStageSpec(run)
      lines.push(`\n[下一关] ${st.id} ${st.name} (${st.kind}) | 目标 ${st.targetChips} | 本金 ${computeEffectiveStartStack(run)} | ${st.tableHint}`)
      if (st.bossPowerText) lines.push(`  Boss: ${st.bossTitle} — ${st.bossPowerText}`)
      lines.push('-> 输入 enter 进入牌桌')
    }
  } else if (run.phase === 'event' && run.activeEventId) {
    const ev = MYSTERY_EVENTS[run.activeEventId]
    lines.push(`\n[奇遇] ${ev.title}: ${ev.story}`)
    for (const c of ev.choices(run)) {
      lines.push(`  event ${c.id}  => ${c.label}${c.disabledReason ? ` [不可用:${c.disabledReason}]` : ''}`)
    }
  } else if (run.phase === 'reward' && run.rewardOptions) {
    lines.push(`\n[过关战利品] 输入 reward ${run.rewardOptions.map((_, i) => i).join(' / ')}:`)
    run.rewardOptions.forEach((o, i) => lines.push(`  [${i}] ${o.title} — ${o.subtitle}`))
  } else if (run.phase === 'shop' && run.shop) {
    const s = run.shop
    lines.push('\n[午夜黑市] 货架:')
    lines.push('  小丑: ' + s.jokers.map((o, i) => `[${i}]${getChallengeJokerSpec(o.id).name}(${o.id}) ${o.sold ? '售罄' : o.price + '金'}`).join(' | '))
    lines.push('  秘技: ' + s.relics.map((o, i) => `[${i}]${CHALLENGE_RELICS[o.id].name}(${o.id}) ${o.sold ? '售罄' : o.price + '金'}`).join(' | '))
    lines.push('  道具: ' + s.items.map((o, i) => `[${i}]${CHALLENGE_ITEMS[o.id].name}(${o.id}) ${o.sold ? '售罄' : o.price + '金'}`).join(' | '))
    const lv1Squad = run.squad
      .map((j, i) => ({ j, i, sp: getChallengeJokerSpec(j.id) }))
      .filter((x) => x.j.level < 2)
    if (lv1Squad.length) {
      lines.push(
        `  可升级 Lv.2 (${shopUpgradeCost(run)}金): ` +
          lv1Squad.map((x) => `[${x.i}]${x.sp.name}→${x.sp.goldText}`).join(' | '),
      )
    }
    lines.push(
      `  手术台: ban-rank(${run.bannedRanks.length >= MAX_BANNED_RANKS ? '已满' : `${s.banRankPrice}金`},${run.bannedRanks.length}/${MAX_BANNED_RANKS}) | ban-suit(${run.bannedSuits.length >= MAX_BANNED_SUITS ? '已满' : `${s.banSuitPrice}金`},${run.bannedSuits.length}/${MAX_BANNED_SUITS}) | print(${s.printPrice}金) | add-wild(${s.wildBought ? '已购' : wilds >= MAX_WILD_CARDS ? '已满' : `${s.wildPrice}金`}) | tag(${s.tagPrice}金,dual_suit|float_rank) | trim(${s.trimPrice}金) | reroll(${s.rerollCost}金) | heal(${s.healBought ? '已购' : s.healPrice + '金'})`,
    )
    lines.push('-> 输入 shop leave 离开黑市前往下一关')
  } else if (run.phase === 'victory' || run.phase === 'defeat') {
    lines.push(`\n=== 挑战结束: ${run.phase === 'victory' ? '🏆 通关胜利！' : '💀 挑战失败'} ===`)
    lines.push(
      `过关:${run.stats.stagesCleared} | 手数:${run.stats.handsPlayed}(胜${run.stats.handsWon}) | 技能:${run.stats.skillsUsed} | 道具:${run.stats.itemsUsed} | 超规牌型:${run.stats.superHandsCount} | 倒置胜:${run.stats.lowballWins} | 套牢:${run.stats.hookWins} | 最高牌型:${run.stats.bestHandName}`,
    )
  }
  return lines.join('\n')
}

function handleSingleCmd(sessionName: string, session: PersistedSession, cmd: string, args: string[]): string {
  if (cmd === 'status') {
    const { run, ctrl } = replayStage(session)
    return formatState(run, ctrl)
  }

  if (cmd === 'enter') {
    if (session.run.phase !== 'map') throw new Error(`当前在 ${session.run.phase}，无法 enter`)
    if (session.run.stage === 2 && !session.run.selectedStage) {
      throw new Error('第 2 关请先使用 route 0 (精英桌) 或 route 1 (奇遇)')
    }
    session.run.phase = 'table'
    session.stageStartRunSnapshot = clone(session.run)
    session.stageActions = []
    saveSession(sessionName, session)
    const { run, ctrl } = replayStage(session)
    return formatState(run, ctrl)
  }

  if (cmd === 'route') {
    const idx = Number(args[0] ?? 0)
    if (!chooseRouteOption(session.run, idx)) throw new Error('当前无需选路线')
    if (session.run.phase === 'table') {
      session.stageStartRunSnapshot = clone(session.run)
      session.stageActions = []
    }
    saveSession(sessionName, session)
    const { run, ctrl } = replayStage(session)
    return formatState(run, ctrl)
  }

  if (cmd === 'event') {
    const msg = resolveMysteryEvent(session.run, args[0] ?? '')
    saveSession(sessionName, session)
    return `${msg}\n` + formatState(session.run)
  }

  if (cmd === 'reward') {
    const msg = applyRewardChoice(session.run, Number(args[0] ?? 0))
    saveSession(sessionName, session)
    return `${msg}\n` + formatState(session.run)
  }

  if (cmd === 'shop') {
    const sub = args[0]
    let err: string | undefined
    if (sub === 'leave') {
      advanceToNextStage(session.run)
    } else if (sub === 'buy-joker') err = shopBuyJoker(session.run, Number(args[1]))
    else if (sub === 'upgrade') err = shopUpgradeJoker(session.run, Number(args[1]))
    else if (sub === 'dismiss') err = shopDismissJoker(session.run, Number(args[1]))
    else if (sub === 'buy-relic') err = shopBuyRelic(session.run, Number(args[1]))
    else if (sub === 'sell-relic') err = shopSellRelic(session.run, Number(args[1]))
    else if (sub === 'buy-item') err = shopBuyItem(session.run, Number(args[1]))
    else if (sub === 'reroll') err = shopReroll(session.run)
    else if (sub === 'ban-rank') err = shopBanRank(session.run, args[1] ?? '2')
    else if (sub === 'ban-suit') err = shopBanSuit(session.run, args[1] ?? 'c')
    else if (sub === 'print') err = shopPrintCard(session.run, args[1] ?? 'As')
    else if (sub === 'add-wild') err = shopAddWild(session.run)
    else if (sub === 'tag') err = shopTagCard(session.run, args[1] ?? 'As', (args[2] as ChallengeCardTag) ?? 'dual_suit')
    else if (sub === 'trim') err = shopTrimCard(session.run, args[1] ?? '2c')
    else if (sub === 'purge-suit') err = shopPurgeSuit(session.run, args[1] ?? 's')
    else if (sub === 'gild') err = shopGildCard(session.run, args[1] ?? 'As')
    else if (sub === 'heal') err = shopBuyLife(session.run)
    else throw new Error(`未知商店指令: ${sub}`)
    if (err) throw new Error(err)
    saveSession(sessionName, session)
    return formatState(session.run)
  }

  if (['skill', 'resolve', 'item', 'move', 'next'].includes(cmd)) {
    if (!session.stageStartRunSnapshot) throw new Error('尚未进入牌桌，请先 enter')
    const { run, ctrl } = replayStage(session)
    if (!ctrl) throw new Error('牌桌控制器未初始化')
    const msg = executeTableAction(ctrl, cmd, args, false)
    const outcome = ctrl.table.phase === 'result' ? ctrl.finalizeStageIfDone() : undefined
    if (outcome) {
      // ALWAYS print full final hand showdown & logs BEFORE transitioning so players see the exact river & enemy cards!
      const finalShowdownView = formatState(run, ctrl)
      if (outcome === 'life_lost') {
        // Keep run.selectedStage locked when retrying an X-2 elite stage so players can't route-hop for free items!
        run.phase = 'map'
        session.run = run
        session.stageStartRunSnapshot = undefined
        session.stageActions = []
      } else {
        session.run = run
        session.stageStartRunSnapshot = undefined
        session.stageActions = []
      }
      saveSession(sessionName, session)
      return `${msg}\n${finalShowdownView}\n\n★ 本关结果: ${outcome}\n` + formatState(session.run)
    }
    session.stageActions.push({ cmd, args })
    session.run = run
    saveSession(sessionName, session)
    return `${msg}\n` + formatState(run, ctrl)
  }

  throw new Error(`未知命令: ${cmd}`)
}

function parseFlags(args: string[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) {
      const key = args[i].slice(2)
      const val = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : '1'
      out[key] = val
    }
  }
  return out
}

function main() {
  const [sessionName, cmd, ...rest] = process.argv.slice(2)
  if (!sessionName || !cmd) {
    console.log('Usage: tsx scripts/challenge-play-cli.ts <session> <new|status|enter|route|event|move|skill|resolve|item|next|reward|shop|act|catalog> [args...]')
    process.exit(1)
  }

  if (cmd === 'catalog') {
    const kind = rest[0] ?? 'all'
    if (kind === 'all' || kind === 'jokers') {
      console.log('=== 36 张挑战小丑 ===')
      for (const sp of Object.values(BUILTIN_CHALLENGE_JOKERS)) {
        console.log(`  ${sp.id.padEnd(18)} [${sp.archetype}/${sp.verb}] ${sp.name}: ${sp.text}`)
      }
    }
    if (kind === 'all' || kind === 'relics') {
      console.log('=== 22 件秘技护符 ===')
      for (const sp of Object.values(CHALLENGE_RELICS)) {
        console.log(`  ${sp.id.padEnd(18)} [${sp.verb}] ${sp.name}: ${sp.text}`)
      }
    }
    if (kind === 'all' || kind === 'items') {
      console.log('=== 12 件老千道具 ===')
      for (const sp of Object.values(CHALLENGE_ITEMS)) {
        console.log(`  ${sp.id.padEnd(18)} [${sp.verb}] ${sp.name}: ${sp.text}`)
      }
    }
    if (kind === 'all' || kind === 'combos') {
      console.log('=== 12 大连携组合 ===')
      for (const c of CHALLENGE_COMBOS) {
        console.log(`  ${c.id.padEnd(20)} ${c.name}: ${c.tip}`)
      }
    }
    return
  }

  if (cmd === 'new') {
    const flags = parseFlags(rest)
    const seed = Number(flags.seed ?? (Date.now() & 0x7fffffff))
    const asc = Number(flags.asc ?? 1)
    const starter = (flags.starter as ChallengeJokerId | undefined) ?? starterOffer(seed)[0]
    const blessing = (flags.blessing as StartingBlessing['id'] | undefined) ?? 'gold_vault'
    const run = createChallengeRun(starter, blessing, asc, seed)
    if (flags.gold) run.gold = Number(flags.gold)
    if (flags.jokers) {
      for (const jid of flags.jokers.split(',').map((s) => s.trim()).filter(Boolean) as ChallengeJokerId[]) {
        if (run.squad.length < MAX_SQUAD_JOKERS && !run.squad.some((j) => j.id === jid)) {
          run.squad.push({ id: jid, level: 1, wait: 0 })
          const wi = getChallengeJokerSpec(jid).params?.wildInject?.[0] ?? 0
          for (let k = 0; k < wi && run.deck.length < MAX_DECK_SIZE; k++) run.deck.push(WILD_CARD)
        }
      }
    }
    if (flags.relics) {
      for (const rid of flags.relics.split(',').map((s) => s.trim()).filter(Boolean) as ChallengeRelicId[]) {
        grantRelicToRun(run, rid)
      }
    }
    if (flags.items) {
      for (const iid of flags.items.split(',').map((s) => s.trim()).filter(Boolean) as ChallengeItemId[]) {
        if (run.items.length < MAX_ITEM_SLOTS) run.items.push(iid)
      }
    }
    if (flags['ban-ranks']) {
      for (const r of flags['ban-ranks'].split(',').map((s) => s.trim()).filter(Boolean)) {
        if (!run.bannedRanks.includes(r) && run.bannedRanks.length < MAX_BANNED_RANKS) run.bannedRanks.push(r)
      }
    }
    if (flags['ban-suits']) {
      for (const s of flags['ban-suits'].split(',').map((s) => s.trim()).filter(Boolean)) {
        if (!run.bannedSuits.includes(s) && run.bannedSuits.length < MAX_BANNED_SUITS) run.bannedSuits.push(s)
      }
    }
    if (flags.print) {
      for (const c of flags.print.split(',').map((s) => s.trim()).filter(Boolean)) {
        if (run.deck.length < MAX_DECK_SIZE) run.deck.push(c)
      }
    }
    if (flags.wilds) {
      for (let k = 0; k < Number(flags.wilds) && run.deck.length < MAX_DECK_SIZE; k++) run.deck.push(WILD_CARD)
    }
    if (flags.stage) {
      const [a, st] = flags.stage.split('-').map(Number)
      if (a >= 1 && a <= 3) run.act = a as 1 | 2 | 3
      if (st >= 1 && st <= 3) run.stage = st as 1 | 2 | 3
      run.selectedStage = run.actStages[currentStageKey(run)]
    }
    const session: PersistedSession = { run, stageActions: [] }
    saveSession(sessionName, session)
    console.log(formatState(run))
    return
  }

  const session = loadSession(sessionName)
  if (cmd === 'act') {
    const chain = rest.join(' ').split(';').map((s) => s.trim()).filter(Boolean)
    let lastOut = ''
    for (const step of chain) {
      const parts = step.split(/\s+/)
      const c = parts[0]
      const a = parts.slice(1)
      lastOut = handleSingleCmd(sessionName, session, c, a)
    }
    console.log(lastOut)
    return
  }

  console.log(handleSingleCmd(sessionName, session, cmd, rest))
}

try {
  main()
} catch (e) {
  console.error('ERROR:', e instanceof Error ? e.message : String(e))
  process.exit(1)
}
