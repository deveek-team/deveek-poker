import { Table, RuleError } from '@deveek/poker-engine'
import { execute } from '@deveek/poker-engine/command'
import { BOT_THINK_MS, playBot } from '@deveek/poker-engine/bots'
import {
  applyBotSocialAction,
  planAllInReaction,
  planBotSideBets,
  planPeekResponse,
  planResultReactions,
  planSlowTurnNudge,
  planThrowReaction,
  type BotSocialAction,
} from '@deveek/poker-engine/social'
import type { GtoPosition } from '@deveek/poker-engine/gto'
import {
  DEFAULT_RULES,
  RulesSchema,
  type Command,
  type Profile,
  type Rules,
  type SevenTwoBounty,
  type Snapshot,
} from '@deveek/protocol'

// Local practice owns only this session. The network transport never receives these commands.
export function openPractice(
  profile: Profile,
  seats: number,
  publish: (s: Snapshot) => void,
  notice: (text: string) => void,
  sevenTwoBounty: SevenTwoBounty = DEFAULT_RULES.sevenTwoBounty,
  squidGame: boolean = DEFAULT_RULES.squidGame,
  nextHandSeconds: Rules['nextHandSeconds'] = DEFAULT_RULES.nextHandSeconds,
) {
  const table = new Table(
    RulesSchema.parse({
      ...DEFAULT_RULES,
      limit: seats,
      stack: 2000,
      nextHandSeconds,
      sevenTwoBounty,
      squidGame,
    }),
    { noRebuy: true },
  )
  const me = table.add(profile)
  let scheduled = -1
  let resultTurn = -1
  let reactedResultHand = 0
  let settleAt = 0
  let settlePending = 0
  let deadline = 0
  let pending = 0
  let timer: number | undefined
  let nudgeTimer: number | undefined
  const socialTimers = new Set<number>()
  let closed = false
  let coachPaused = false
  const shouldPause = () => document.hidden || coachPaused
  let paused = shouldPause()

  function outcome(): Snapshot['practiceOutcome'] {
    if (table.phase !== 'result') return undefined
    if (me.chips === 0) return 'loss'
    const bots = table.players.filter((p) => p.bot)
    return bots.length > 0 && bots.every((b) => b.chips === 0) ? 'win' : undefined
  }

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
    clearTimeout(nudgeTimer)
    if ((!table.current && !table.nextHandDelayMs) || paused || closed) return
    deadline = Date.now() + pending
    timer = window.setTimeout(() => {
      const p = table.current
      if (closed) return
      const prevHeat = p?.heat
      const wasFolded = p?.folded
      if (table.nextHandDelayMs) table.start()
      else if (p?.bot) playBot(table)
      else if (p) table.timeout()
      if (p && prevHeat !== 'allin' && p.heat === 'allin') scheduleSocial(planAllInReaction(table, p))
      if (p && !wasFolded && p.folded) scheduleSocial(planBotSideBets(table, 'fold'))
      update()
    }, pending)
    const p = table.current
    if (p && !p.bot && !table.nextHandDelayMs) {
      const nudgeDelay = table.revealDelayMs + Math.max(8500, Math.round(table.rules.seconds * 550))
      if (nudgeDelay < pending - 1500) {
        nudgeTimer = window.setTimeout(() => {
          if (!closed && !paused && table.current === p) scheduleSocial(planSlowTurnNudge(table, p))
        }, nudgeDelay)
      }
    }
  }

  function update() {
    if (closed) return
    const practiceOutcome = outcome()
    if (practiceOutcome && me.away) me.away = false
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
    const nextHand = practiceOutcome ? 0 : table.nextHandDelay(table.settleDelayMs - remainingSettle)
    const turn = table.idle && !nextHand ? -1 : table.turn
    if (scheduled !== turn) {
      clearTimeout(timer)
      clearTimeout(nudgeTimer)
      scheduled = turn
      deadline = 0
      pending = nextHand || table.revealDelayMs + (table.current?.bot ? BOT_THINK_MS : table.rules.seconds * 1000)
      schedule()
    }
    publish({
      ...table.view(me.seat),
      code: '',
      host: me.seat,
      ...(practiceOutcome ? { practiceOutcome } : {}),
      deadline: paused ? 0 : deadline,
      now: Date.now(),
    })
  }

  function syncPause() {
    if (closed) return
    const hidden = shouldPause()
    if (paused === hidden) return
    paused = hidden
    clearTimeout(timer)
    clearTimeout(nudgeTimer)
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

  function setCoachPaused(next: boolean) {
    if (closed || coachPaused === next) return
    coachPaused = next
    syncPause()
  }

  function gtoPosition(): GtoPosition | undefined {
    if (closed || table.idle || table.current !== me || me.cards.length !== 2) return undefined
    return table.gtoPosition()
  }

  function send(cmd: Command) {
    if (closed) return
    const wasCoachPaused = coachPaused
    const activeDeadline = paused ? Date.now() + Math.max(pending, 1) : deadline
    if (wasCoachPaused) {
      coachPaused = false
      paused = shouldPause()
    }
    try {
      if (cmd.op === 'rebuy') {
        notice('单人练习模式不可补充筹码')
      } else if (cmd.op !== 'reviewRebuy') {
        if (outcome() && (cmd.op === 'lobby' || cmd.op === 'sitOut' || cmd.op === 'start')) return
        const prevHeat = me.heat
        execute(table, me, me.seat, activeDeadline, cmd)
        if (cmd.op === 'throwItem') {
          const latest = table.view(me.seat).itemThrows?.at(-1)
          if (latest && latest.from === me.id) scheduleSocial(planThrowReaction(table, latest))
        } else if (cmd.op === 'requestPeek') {
          const target = table.players.find((q) => q.id === cmd.to)
          const pendingReq = target?.bot ? table.view(target.seat).peekRequests?.find((r) => r.fromId === me.id) : undefined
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
    if (wasCoachPaused && !paused && scheduled === table.turn) schedule()
    update()
  }

  for (let i = 1; i < table.rules.limit; i++) execute(table, me, me.seat, 0, { op: 'addBot' })
  table.start()
  update()
  document.addEventListener('visibilitychange', syncPause)
  return {
    send,
    gtoPosition,
    setCoachPaused,
    config() {
      return {
        profile,
        seats: Math.max(2, Math.min(table.rules.limit, table.players.length)),
        nextHandSeconds: table.rules.nextHandSeconds,
        sevenTwoBounty: table.rules.sevenTwoBounty,
        squidGame: table.rules.squidGame,
      }
    },
    close() {
      closed = true
      clearTimeout(timer)
      clearTimeout(nudgeTimer)
      for (const id of socialTimers) clearTimeout(id)
      socialTimers.clear()
      document.removeEventListener('visibilitychange', syncPause)
    },
  }
}
