import { RuleError } from '@deveek/poker-engine'
import { execute } from '@deveek/poker-engine/command'
import { BOT_THINK_MS } from '@deveek/poker-engine/bots'
import {
  CHALLENGE_BOSSES,
  CHALLENGE_MUTATORS,
  DEFAULT_CHALLENGE_META,
  MAX_ASCENSION,
  createLiveStageTable,
  type ChallengeMetaProgress,
  type ChallengeRunState,
  type ChallengeStageSpec,
  type LiveStageController,
} from '@deveek/poker-engine/challenge'
import {
  applyBotSocialAction,
  planAllInReaction,
  planBotSideBets,
  planPeekResponse,
  planResultReactions,
  planThrowReaction,
  type BotSocialAction,
} from '@deveek/poker-engine/social'
import {
  usernameKey,
  type ChallengeJokerId,
  type Command,
  type Profile,
  type Snapshot,
} from '@deveek/protocol'

const metaKey = (name: string) => 'poker-challenge-meta:' + usernameKey(name)
const runKey = (name: string) => 'poker-challenge-run:' + usernameKey(name)

export function loadChallengeMeta(name: string): ChallengeMetaProgress {
  try {
    const raw = localStorage.getItem(metaKey(name))
    if (!raw) return { ...DEFAULT_CHALLENGE_META }
    const parsed = JSON.parse(raw) as Partial<ChallengeMetaProgress>
    return {
      maxUnlockedAscension: Math.max(
        1,
        Math.min(MAX_ASCENSION, Number(parsed.maxUnlockedAscension) || 1),
      ),
      bestClearedAscension: Math.max(0, Number(parsed.bestClearedAscension) || 0),
      totalRuns: Math.max(0, Number(parsed.totalRuns) || 0),
      totalWins: Math.max(0, Number(parsed.totalWins) || 0),
    }
  } catch {
    return { ...DEFAULT_CHALLENGE_META }
  }
}

export function saveChallengeMeta(name: string, meta: ChallengeMetaProgress) {
  try {
    localStorage.setItem(metaKey(name), JSON.stringify(meta))
  } catch {
    // Ignore storage quota errors in restricted webviews.
  }
}

function sanitizeSavedStage(stage: ChallengeStageSpec | undefined) {
  if (!stage) return
  if (Array.isArray(stage.mutators)) {
    stage.mutators = stage.mutators.filter((id) => id in CHALLENGE_MUTATORS)
  }
  if (typeof stage.tableHint === 'string') {
    stage.tableHint = stage.tableHint.replace('盲注与双倍鱿鱼', '盲注与重额底注')
  }
  delete (stage as unknown as Record<string, unknown>).squidGame
}

function sanitizeSavedRun(parsed: ChallengeRunState) {
  if (parsed.actStages && typeof parsed.actStages === 'object') {
    for (const st of Object.values(parsed.actStages)) sanitizeSavedStage(st)
  }
  sanitizeSavedStage(parsed.selectedStage)
  if (parsed.routeForks && typeof parsed.routeForks === 'object') {
    for (const opts of Object.values(parsed.routeForks)) {
      if (!Array.isArray(opts)) continue
      for (const opt of opts) {
        sanitizeSavedStage(opt.stageSpec)
        if (typeof opt.subtitle === 'string') {
          opt.subtitle = opt.subtitle.replace('紧凶暗室 + 双倍鱿鱼', '紧凶暗室 · 重额底注 + 急速升盲')
        }
        if ((opt.eventId as string | undefined) === 'squid_oracle') {
          opt.eventId = 'alley_oracle'
        }
      }
    }
  }
  if ((parsed.activeEventId as string | undefined) === 'squid_oracle') {
    parsed.activeEventId = 'alley_oracle'
  }
}

export function loadSavedChallengeRun(name: string): ChallengeRunState | undefined {
  try {
    const raw = localStorage.getItem(runKey(name))
    if (!raw) return undefined
    const parsed = JSON.parse(raw) as ChallengeRunState
    // Only restore v3 (mechanic-first solo roguelike schema) saves; ignore legacy v1/v2 saves cleanly.
    if (!parsed || parsed.version !== 3 || !Array.isArray(parsed.squad) || !parsed.squad.length) {
      return undefined
    }
    if (parsed.phase === 'victory' || parsed.phase === 'defeat') return undefined
    if (!Array.isArray(parsed.bannedRanks)) parsed.bannedRanks = []
    if (!Array.isArray(parsed.bannedSuits)) parsed.bannedSuits = []
    if (!parsed.cardTags || typeof parsed.cardTags !== 'object') parsed.cardTags = {}
    if (!Array.isArray(parsed.poisonQueue)) parsed.poisonQueue = []
    sanitizeSavedRun(parsed)
    // If the user refreshed mid-table, resume cleanly at the pre-stage map screen.
    if (parsed.phase === 'table') parsed.phase = 'map'
    return parsed
  } catch {
    return undefined
  }
}

export function saveChallengeRun(name: string, run: ChallengeRunState | undefined) {
  try {
    if (!run || run.phase === 'victory' || run.phase === 'defeat') {
      localStorage.removeItem(runKey(name))
      return
    }
    localStorage.setItem(runKey(name), JSON.stringify(run))
  } catch {
    // Ignore storage quota errors.
  }
}

export function recordRunStart(name: string): ChallengeMetaProgress {
  const meta = loadChallengeMeta(name)
  const next: ChallengeMetaProgress = {
    ...meta,
    totalRuns: meta.totalRuns + 1,
  }
  saveChallengeMeta(name, next)
  return next
}

export function recordRunProgress(
  name: string,
  run: ChallengeRunState,
  wonRun = false,
): ChallengeMetaProgress {
  const meta = loadChallengeMeta(name)
  const next: ChallengeMetaProgress = {
    maxUnlockedAscension: wonRun
      ? Math.min(MAX_ASCENSION, Math.max(meta.maxUnlockedAscension, run.ascension + 1))
      : meta.maxUnlockedAscension,
    bestClearedAscension: wonRun
      ? Math.max(meta.bestClearedAscension, run.ascension)
      : meta.bestClearedAscension,
    totalRuns: Math.max(1, meta.totalRuns),
    totalWins: wonRun ? meta.totalWins + 1 : meta.totalWins,
  }
  saveChallengeMeta(name, next)
  return next
}

export interface ChallengeTableOps {
  useSquadSkill: (jokerId: ChallengeJokerId, target?: string | number) => void
  resolvePendingSkill: (choice: string) => void
  useItem: (slot: number, target?: string | number) => void
  setInspectPaused: (paused: boolean) => void
  proceedAfterStage: () => void
  retryStage: () => void
  abandonRun: () => void
}

export interface ChallengeStageSession {
  send: (cmd: Command) => void
  useSquadSkill: (jokerId: ChallengeJokerId, target?: string | number) => void
  resolvePendingSkill: (choice: string) => void
  useItem: (slot: number, target?: string | number) => void
  setInspectPaused: (paused: boolean) => void
  debugGrantChips: (delta: number) => void
  debugRefresh: () => void
  debugInjectEffectLog: (count?: number) => void
  controller: LiveStageController
  close: () => void
}

export function openChallengeStage(
  run: ChallengeRunState,
  profile: Profile,
  publish: (s: Snapshot) => void,
  notice: (text: string) => void,
  onStageFinalized: (outcome: 'cleared' | 'life_lost' | 'run_lost' | 'run_won') => void,
): ChallengeStageSession {
  const controller = createLiveStageTable(run, profile)
  const { table, human: me, stage } = controller

  let scheduled = -1
  let resultTurn = -1
  let reactedResultHand = 0
  let finalizedNotified = false
  let settleAt = 0
  let settlePending = 0
  let debugLogSeq = 0
  let deadline = 0
  let pending = 0
  let timer: number | undefined
  const socialTimers = new Set<number>()
  let closed = false
  let inspectPaused = false
  const shouldPause = () => document.hidden || inspectPaused
  let paused = shouldPause()

  function scheduleSocial(actions: BotSocialAction[]) {
    if (closed) return
    for (const action of actions) {
      const id = window.setTimeout(() => {
        socialTimers.delete(id)
        if (closed || paused) return
        if (applyBotSocialAction(table, action)) update()
      }, action.delayMs)
      socialTimers.add(id)
    }
  }

  function schedule() {
    if ((!table.current && !table.nextHandDelayMs) || paused || closed) return
    if (controller.buildHud().stageOutcome && table.phase === 'result') return
    // No player action countdown in Solo Challenge mode: only schedule bot turns and next-hand dealing.
    if (!table.nextHandDelayMs && table.current && !table.current.bot) {
      deadline = 0
      return
    }
    deadline = Date.now() + pending
    timer = window.setTimeout(() => {
      const p = table.current
      if (closed) return
      const prevHeat = p?.heat
      const wasFolded = p?.folded
      if (table.nextHandDelayMs) {
        if (!controller.buildHud().stageOutcome) table.start()
      } else if (p?.bot) {
        controller.playCurrentBot()
      }
      if (p && prevHeat !== 'allin' && p.heat === 'allin') scheduleSocial(planAllInReaction(table, p))
      if (p && !wasFolded && p.folded) scheduleSocial(planBotSideBets(table, 'fold'))
      update()
    }, pending)
  }

  function update() {
    if (closed) return
    const outcome = controller.finalizeStageIfDone()
    if (outcome && !finalizedNotified) {
      finalizedNotified = true
      onStageFinalized(outcome)
    }
    if (outcome && me.away) me.away = false
    if (table.phase === 'result') {
      if (resultTurn !== table.turn) {
        resultTurn = table.turn
        settlePending = table.settleDelayMs
        settleAt = paused ? 0 : Date.now() + settlePending
      }
      if (reactedResultHand !== table.hand) {
        reactedResultHand = table.hand
        scheduleSocial(planResultReactions(table, table.settleDelayMs))
      }
    } else {
      resultTurn = -1
      settlePending = 0
      settleAt = 0
    }
    const remainingSettle = paused ? settlePending : Math.max(0, settleAt - Date.now())
    const nextHand = outcome ? 0 : table.nextHandDelay(table.settleDelayMs - remainingSettle)
    const turn = table.idle && !nextHand ? -1 : table.turn
    if (scheduled !== turn) {
      clearTimeout(timer)
      scheduled = turn
      deadline = 0
      pending = nextHand || (table.current?.bot ? table.revealDelayMs + BOT_THINK_MS : 0)
      schedule()
    }
    const hud = controller.buildHud()
    publish({
      ...table.view(me.seat),
      code: '',
      host: me.seat,
      deadline: paused ? 0 : deadline,
      now: Date.now(),
      challenge: hud,
    })
  }

  function syncPause() {
    if (closed) return
    const hidden = shouldPause()
    if (paused === hidden) return
    paused = hidden
    clearTimeout(timer)
    if (paused) {
      if (settleAt > 0) settlePending = Math.max(0, settleAt - Date.now())
      settleAt = 0
      if (deadline > 0) pending = Math.max(0, deadline - Date.now())
      deadline = 0
      update()
    } else {
      if (resultTurn === table.turn && settlePending > 0) settleAt = Date.now() + settlePending
      schedule()
      update()
    }
  }

  function setInspectPaused(next: boolean) {
    if (closed || inspectPaused === next) return
    inspectPaused = next
    syncPause()
  }

  function useSquadSkill(jokerId: ChallengeJokerId, target?: string | number) {
    if (closed) return
    const err = controller.useSquadSkill(jokerId, target)
    if (err) {
      notice(err)
      return
    }
    update()
  }

  function resolvePendingSkill(choice: string) {
    if (closed) return
    const err = controller.resolvePendingSkill(choice)
    if (err) {
      notice(err)
      return
    }
    update()
  }

  function useItem(slot: number, target?: string | number) {
    if (closed) return
    const err = controller.useItem(slot, target)
    if (err) {
      notice(err)
      return
    }
    update()
  }

  function send(cmd: Command) {
    if (closed) return
    const wasPaused = inspectPaused
    // Challenge mode has no player turn timeout; never reject player commands for deadline expiry.
    const activeDeadline = Number.MAX_SAFE_INTEGER
    if (wasPaused) {
      inspectPaused = false
      paused = shouldPause()
    }
    try {
      if (cmd.op === 'rebuy') {
        notice('肉鸽爬塔模式不可补充筹码')
      } else if (cmd.op !== 'reviewRebuy') {
        if (controller.buildHud().stageOutcome && (cmd.op === 'lobby' || cmd.op === 'sitOut' || cmd.op === 'start')) {
          return
        }
        if (cmd.op === 'lobby') return
        const prevHeat = me.heat
        execute(table, me, me.seat, activeDeadline, cmd)
        if (cmd.op === 'throwItem') {
          const latest = table.view(me.seat).itemThrows?.at(-1)
          if (latest && latest.from === me.id) scheduleSocial(planThrowReaction(table, latest))
        } else if (cmd.op === 'requestPeek') {
          const target = table.players.find((q) => q.id === cmd.to)
          const pendingReq = target?.bot
            ? table.view(target.seat).peekRequests?.find((r) => r.fromId === me.id)
            : undefined
          if (pendingReq) scheduleSocial(planPeekResponse(table, pendingReq))
        } else if (cmd.op === 'sideBet') {
          scheduleSocial(planBotSideBets(table, 'humanBet'))
        } else if (cmd.op === 'move') {
          if (prevHeat !== 'allin' && me.heat === 'allin') scheduleSocial(planAllInReaction(table, me))
          if (cmd.move.type === 'fold') scheduleSocial(planBotSideBets(table, 'fold'))
        }
      }
    } catch (e) {
      if (!(e instanceof RuleError)) throw e
      notice(e.message)
    }
    if (wasPaused && !paused && scheduled === table.turn) schedule()
    update()
  }

  table.start()
  const bossBotSpec = stage.bots.find((b) => b.isBoss && b.bossPower)
  if (bossBotSpec?.bossPower) {
    const bossPlayer = table.players.find((p) => p.bot && p.name === bossBotSpec.name)
    const taunt = CHALLENGE_BOSSES[bossBotSpec.bossPower]?.taunt
    if (bossPlayer && taunt) {
      scheduleSocial([
        {
          botId: bossPlayer.id,
          kind: 'chat',
          text: taunt,
          delayMs: 900,
        },
      ])
    }
  }
  update()
  document.addEventListener('visibilitychange', syncPause)

  return {
    send,
    useSquadSkill,
    resolvePendingSkill,
    useItem,
    setInspectPaused,
    debugGrantChips(delta: number) {
      if (closed) return
      table.grantChips(me, delta)
      update()
    },
    debugRefresh() {
      if (closed) return
      update()
    },
    debugInjectEffectLog(count?: number) {
      if (!import.meta.env.DEV || closed) return
      const curHand = Math.max(1, table.hand)
      if (typeof count === 'number' && count > 0) {
        const phases = ['preflop', 'flop', 'turn', 'river'] as const
        for (let i = 0; i < count; i++) {
          debugLogSeq++
          table.logEffect({
            hand: curHand,
            phase: phases[debugLogSeq % phases.length],
            source: debugLogSeq % 2 === 0 ? 'skill' : 'relic',
            title: `测试触发 #${debugLogSeq}`,
            detail: `第 ${curHand} 手追加测试效果（编号 #${debugLogSeq}）`,
            delta: `+${10 * debugLogSeq}%`,
            tone: debugLogSeq % 3 === 0 ? 'gold' : 'good',
          })
        }
        update()
        return
      }
      const prevHand = Math.max(1, curHand - 1)
      if (!table.effectLogForSeat(me.seat).some((e) => e.hand === 0)) {
        table.logEffect({
          hand: 0,
          phase: 'stage',
          source: 'relic',
          title: '黄金本金',
          detail: '本关开局额外补充起始筹码',
          delta: '+200筹',
          tone: 'gold',
        })
      }
      if (curHand > 1) {
        table.logEffect({
          hand: prevHand,
          phase: 'flop',
          source: 'relic',
          title: 'X 光镜片',
          detail: '翻牌偷看对手一张暗牌',
          tone: 'info',
          bySeat: {
            [me.seat]: { detail: '翻牌偷看对手暗牌 K♠', delta: 'K♠', private: true },
          },
        })
        table.logEffect({
          hand: prevHand,
          phase: 'showdown',
          source: 'skill',
          title: '对子王',
          detail: '两对赢池触发',
          delta: '+25%',
          tone: 'good',
        })
        table.logEffect({
          hand: prevHand,
          phase: 'showdown',
          source: 'summary',
          title: '赢池倍率结算',
          detail: '合计倍率 +25%（基池 320）',
          delta: '+80筹',
          tone: 'gold',
        })
      }
      debugLogSeq++
      table.logEffect({
        hand: curHand,
        phase: 'preflop',
        source: 'item',
        title: '换牌手套',
        detail: `暗弃 4♣ → 重抽 A♠（#${debugLogSeq}）`,
        delta: 'A♠',
        tone: 'info',
      })
      table.logEffect({
        hand: curHand,
        phase: 'flop',
        source: 'skill',
        title: '红心回血 ★',
        detail: '手牌含 ♥ 看到翻牌，立即回复筹码',
        delta: '+70筹',
        tone: 'good',
      })
      table.logEffect({
        hand: curHand,
        phase: 'turn',
        source: 'boss',
        title: '铁壁暴君 · 强制加戏',
        actor: '铁壁暴君',
        detail: '翻后首次下注禁平跟，只能加注或弃牌',
        delta: '禁平跟',
        tone: 'bad',
      })
      update()
    },
    controller,
    close() {
      closed = true
      clearTimeout(timer)
      for (const id of socialTimers) clearTimeout(id)
      socialTimers.clear()
      document.removeEventListener('visibilitychange', syncPause)
    },
  }
}
