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
  JOKER_DRAFT_SECONDS,
  RulesSchema,
  type Card,
  type Command,
  type Profile,
  type Rules,
  type SevenTwoBounty,
  type SkillJoker,
  type Snapshot,
  type SuperTableEventId,
} from '@deveek/protocol'

export interface PracticeOptions {
  seats: number
  mode?: Rules['mode']
  wildEvents?: boolean
  stack?: Rules['stack']
  big?: Rules['big']
  seconds?: Rules['seconds']
  sevenTwoBounty?: SevenTwoBounty
  squidGame?: boolean
  allowBoardPeek?: boolean
  nextHandSeconds?: Rules['nextHandSeconds']
}

export interface PracticeDebugSession {
  setHeroJoker: (joker: SkillJoker) => void
  resetCooldown: () => void
  forceSuperEvent: (event?: SuperTableEventId) => void
  expireDraft: () => void
  setChips: (seat: number, chips: number) => void
  eliminateBot: (seat?: number) => void
  triggerOutcome: (kind: 'win' | 'loss') => void
  startNextHand: (deck?: Card[]) => void
  getState: () => {
    mode: NonNullable<Rules['mode']>
    wildEvents: boolean
    allowBoardPeek: boolean
    phase: Snapshot['phase']
    hand: number
    turn: number
    seats: number
    aliveBots: number
    eliminatedBots: number
    practiceOutcome?: Snapshot['practiceOutcome']
    joker: Profile['joker']
    jokerWait: number
    superEvent?: SuperTableEventId
    effectLogCount: number
  }
}

// Local practice owns only this session. The network transport never receives these commands.
export function openPractice(
  profile: Profile,
  options: PracticeOptions,
  publish: (s: Snapshot) => void,
  notice: (text: string) => void,
) {
  const mode: NonNullable<Rules['mode']> = options.mode === 'skills' ? 'skills' : 'classic'
  const wildEvents = options.wildEvents ?? DEFAULT_RULES.wildEvents
  const stack = options.stack ?? DEFAULT_RULES.stack
  const big = options.big ?? DEFAULT_RULES.big
  const seconds = options.seconds ?? DEFAULT_RULES.seconds
  const sevenTwoBounty = options.sevenTwoBounty ?? DEFAULT_RULES.sevenTwoBounty
  const squidGame = options.squidGame ?? DEFAULT_RULES.squidGame
  const nextHandSeconds = options.nextHandSeconds ?? DEFAULT_RULES.nextHandSeconds
  const table = new Table(
    RulesSchema.parse({
      ...DEFAULT_RULES,
      limit: options.seats,
      stack,
      big,
      seconds,
      mode,
      wildEvents,
      nextHandSeconds,
      sevenTwoBounty,
      squidGame,
      allowBoardPeek: options.allowBoardPeek ?? DEFAULT_RULES.allowBoardPeek,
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
    const foughtAnyBot = bots.length > 0 || table.eliminatedPlayers.length > 0
    return foughtAnyBot && bots.every((b) => b.chips === 0) ? 'win' : undefined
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
    if ((!table.current && !table.nextHandDelayMs && table.phase !== 'draft') || paused || closed) return
    deadline = Date.now() + pending
    timer = window.setTimeout(() => {
      const p = table.current
      if (closed) return
      const prevHeat = p?.heat
      const wasFolded = p?.folded
      if (table.nextHandDelayMs) table.start()
      else if (table.phase === 'draft') table.expireDraft()
      else if (p?.bot) playBot(table)
      else if (p) table.timeout()
      if (p && prevHeat !== 'allin' && p.heat === 'allin') scheduleSocial(planAllInReaction(table, p))
      if (p && !wasFolded && p.folded) scheduleSocial(planBotSideBets(table, 'fold'))
      update()
    }, pending)
    const p = table.current
    if (p && !p.bot && !table.nextHandDelayMs && table.phase !== 'draft') {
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
      pending =
        nextHand ||
        (table.phase === 'draft'
          ? JOKER_DRAFT_SECONDS * 1000
          : table.revealDelayMs + (table.current?.bot ? BOT_THINK_MS : table.rules.seconds * 1000))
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
    if (closed || table.idle || table.rules.mode === 'skills' || table.current !== me || me.cards.length !== 2) {
      return undefined
    }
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
  const debugSession: PracticeDebugSession | undefined = import.meta.env.DEV
    ? {
        setHeroJoker(joker: SkillJoker) {
          if (closed) return
          if (table.phase === 'draft') table.expireDraft()
          me.joker = joker
          me.jokerWait = 0
          update()
        },
        resetCooldown() {
          if (closed) return
          me.jokerWait = 0
          update()
        },
        forceSuperEvent(event?: SuperTableEventId) {
          if (closed) return
          table.setForcedSuperEvent(event)
          update()
        },
        expireDraft() {
          if (closed || table.phase !== 'draft') return
          table.expireDraft()
          update()
        },
        setChips(seat: number, chips: number) {
          if (closed) return
          const target = table.players.find((q) => q.seat === seat)
          if (!target) return
          target.chips = Math.max(0, Math.trunc(chips))
          clearTimeout(timer)
          clearTimeout(nudgeTimer)
          scheduled = -1
          update()
        },
        eliminateBot(seat?: number) {
          if (closed) return
          if (table.phase === 'draft') table.expireDraft()
          if (table.phase === 'waiting') table.start()
          const target =
            seat !== undefined
              ? table.players.find((q) => q.seat === seat && q.bot && q.chips > 0)
              : table.players.find((q) => q.bot && q.chips > 0)
          if (!target) return
          for (let guard = 0; guard < 64 && !table.idle && table.current; guard++) {
            const cur = table.current
            const ch = table.choices()
            if (cur === me) {
              table.move(cur.seat, ch.call ? { type: 'call' } : { type: 'check' })
            } else {
              try {
                table.move(cur.seat, { type: 'fold' })
              } catch {
                table.move(cur.seat, ch.call ? { type: 'call' } : { type: 'check' })
              }
            }
          }
          if (target.chips > 0) {
            me.chips += target.chips
            target.chips = 0
          }
          clearTimeout(timer)
          clearTimeout(nudgeTimer)
          scheduled = -1
          update()
        },
        triggerOutcome(kind: 'win' | 'loss') {
          if (closed) return
          if (table.phase === 'draft') table.expireDraft()
          if (table.phase === 'waiting') table.start()
          for (let guard = 0; guard < 64 && !table.idle && table.current; guard++) {
            const cur = table.current
            const ch = table.choices()
            const preferFold = kind === 'win' ? cur.bot : cur === me
            if (preferFold) {
              try {
                table.move(cur.seat, { type: 'fold' })
              } catch {
                table.move(cur.seat, ch.call ? { type: 'call' } : { type: 'check' })
              }
            } else {
              table.move(cur.seat, ch.call ? { type: 'call' } : { type: 'check' })
            }
          }
          if (kind === 'win') {
            for (const bot of table.players) {
              if (!bot.bot || bot.chips <= 0) continue
              me.chips += bot.chips
              bot.chips = 0
            }
            if (me.chips === 0) me.chips = table.rules.stack
          } else {
            const recipient = table.players.find((q) => q.bot && q.chips > 0) ?? table.players.find((q) => q.bot)
            if (recipient && me.chips > 0) {
              recipient.chips += me.chips
            }
            me.chips = 0
          }
          clearTimeout(timer)
          clearTimeout(nudgeTimer)
          scheduled = -1
          update()
        },
        startNextHand(deck?: Card[]) {
          if (closed || !table.idle) return
          clearTimeout(timer)
          clearTimeout(nudgeTimer)
          scheduled = -1
          table.start(deck)
          update()
        },
        getState() {
          return {
            mode: table.rules.mode ?? 'classic',
            wildEvents: table.rules.wildEvents,
            allowBoardPeek: table.rules.allowBoardPeek,
            phase: table.phase,
            hand: table.hand,
            turn: table.turn,
            seats: table.players.length,
            aliveBots: table.players.filter((p) => p.bot && p.chips > 0).length,
            eliminatedBots: table.eliminatedPlayers.length,
            practiceOutcome: outcome(),
            joker: me.joker,
            jokerWait: me.jokerWait,
            superEvent: table.activeSuperEvent,
            effectLogCount: table.effectLogForSeat(me.seat).length,
          }
        },
      }
    : undefined
  return {
    send,
    gtoPosition,
    setCoachPaused,
    debugSession,
    config(): { profile: Profile } & Required<PracticeOptions> {
      return {
        profile,
        seats: Math.max(2, Math.min(table.rules.limit, table.players.length + table.eliminatedPlayers.length)),
        mode: table.rules.mode ?? 'classic',
        wildEvents: table.rules.wildEvents,
        stack: table.rules.stack,
        big: table.rules.big,
        seconds: table.rules.seconds,
        nextHandSeconds: table.rules.nextHandSeconds,
        sevenTwoBounty: table.rules.sevenTwoBounty,
        squidGame: table.rules.squidGame,
        allowBoardPeek: table.rules.allowBoardPeek,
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
