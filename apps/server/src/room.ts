import { randomInt, randomUUID } from 'node:crypto'
import { Room, ServerError, type Client } from '@colyseus/core'
import {
  CommandSchema,
  DEFAULT_RULES,
  usernameKey,
  JOKER_DRAFT_SECONDS,
  JoinSchema,
  type Profile,
  type ChipGift,
  type RebuyRequest,
  type Snapshot,
} from '@deveek/protocol'
import { Table, RuleError, ensure, type Player } from '@deveek/poker-engine'
import { execute } from '@deveek/poker-engine/command'
import type { Archive } from './archive'
import { logFailure } from './diagnostics'
import { RestoredRoom, RoomSaver, ROOM_TTL } from './recovery'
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

const liveCodes = new Set<string>()
const generateCode = () => {
  let code: string
  do {
    code = String(randomInt(100000, 1000000))
  } while (liveCodes.has(code))
  liveCodes.add(code)
  return code
}

export function roomClass(storage: Archive) {
  return class PokerRoom extends Room {
    table!: Table
    private saver?: RoomSaver
    private shuttingDown = false
    private recovering = false
    private heartbeat?: ReturnType<typeof setInterval>
    private releaseSeats?: ReturnType<typeof setTimeout>
    private emptyUntil = 0
    private seats = new Map<string, Player>()
    private members = new Map<string, Player>()
    private dropped = new Map<Player, () => void>()
    private compactClients = new Set<string>()
    private sentHistoryHand = new Map<string, number>()
    private sentHistoryBounty = new Map<string, number>()
    private sentChatId = new Map<string, number>()
    private sentEffectLogId = new Map<string, number>()
    private expiry?: ReturnType<typeof setTimeout>
    private timer?: ReturnType<typeof setTimeout>
    private nudgeTimer?: ReturnType<typeof setTimeout>
    private socialTimers = new Set<ReturnType<typeof setTimeout>>()
    private handover?: ReturnType<typeof setTimeout>
    private deadline = 0
    private scheduled = -1
    private resultTurn = -1
    private resultAt = 0
    private reactedResultHand = 0
    private owner = -1
    private giftId = 0
    private rebuyId = 0
    private rebuys = new Map<Player, RebuyRequest>()
    private scheduleSocial(actions: BotSocialAction[]) {
      for (const action of actions) {
        const handle = setTimeout(() => {
          this.socialTimers.delete(handle)
          if (applyBotSocialAction(this.table, action)) this.updated(action.kind === 'showHand' ? 'table' : 'transient')
        }, action.delayMs)
        this.socialTimers.add(handle)
      }
    }
    private get expiresAt() {
      return this.emptyUntil || Date.now() + ROOM_TTL
    }
    private expireAt(deadline: number) {
      clearTimeout(this.expiry)
      this.emptyUntil = deadline
      this.expiry = setTimeout(() => {
        this.autoDispose = true
      }, Math.max(0, deadline - Date.now()))
    }
    onCreate(options: unknown) {
      const restore = (options as { restore?: unknown } | null)?.restore
      if (restore instanceof RestoredRoom) {
        this.table = restore.table
        this.roomId = restore.saved.roomId
        liveCodes.add(this.roomId)
        this.members = restore.members
        this.owner = restore.owner
        this.recovering = true
        this.autoDispose = false
        this.expireAt(restore.saved.expiresAt)
      } else {
        const input = JoinSchema.safeParse(options)
        if (!input.success) throw new ServerError(4200, '请检查用户名与房间设置')
        this.table = new Table(input.data.rules ?? DEFAULT_RULES)
        this.roomId = generateCode()
      }
      const gameId = restore instanceof RestoredRoom ? restore.saved.gameId : randomUUID()
      this.saver = new RoomSaver(storage, this.roomId, gameId)
      this.heartbeat = setInterval(() => {
        if (this.seats.size) this.saver?.persist(this.expiresAt)
      }, 60_000)
      // Allow a replacement connection while Colyseus still reserves a dropped session.
      this.maxClients = this.table.rules.limit + 1
      this.maxMessagesPerSecond = 15
      this.setPrivate(true)
      this.onMessage('cmd', (client, raw: unknown) => {
        const p = this.seats.get(client.sessionId)
        const input = CommandSchema.safeParse(raw)
        if (!p || !p.online || !input.success) {
          client.send('notice', '无效操作')
          return
        }
        try {
          if (input.data.op === 'sync') {
            this.sync(client, p, undefined, true)
            return
          }
          if (input.data.op === 'rebuy' || input.data.op === 'reviewRebuy') {
            if (input.data.op === 'rebuy') {
              const previous = this.rebuys.get(p)
              ensure(previous?.status !== 'pending' && previous?.status !== 'approved', '已有补码申请，请勿重复提交')
              this.rebuys.set(p, { id: ++this.rebuyId, playerId: p.id, status: 'pending' })
            } else {
              ensure(p.seat === this.owner, '仅房主可以审批补码')
              const { id, approve } = input.data
              const request = [...this.rebuys.values()].find((r) => r.id === id)
              ensure(request?.status === 'pending', '该申请已处理或失效')
              request.status = approve ? 'approved' : 'rejected'
            }
            this.updated()
            return
          }
          const cmd = input.data
          if (cmd.op === 'peekBoard') {
            execute(this.table, p, this.owner, this.deadline, cmd)
            this.sync(client, p)
            return
          }
          const beforeThrows = this.table.view(p.seat).itemThrows?.length ?? 0
          const prevHeat = p.heat
          const gift = execute(this.table, p, this.owner, this.deadline, cmd)
          if (cmd.op === 'throwItem') {
            const throws = this.table.view(p.seat).itemThrows
            const latest = throws && throws.length >= beforeThrows ? throws.at(-1) : undefined
            if (latest && latest.from === p.id) this.scheduleSocial(planThrowReaction(this.table, latest))
          } else if (cmd.op === 'requestPeek') {
            const target = this.table.players.find((q) => q.id === cmd.to)
            const pendingReq = target?.bot ? this.table.view(target.seat).peekRequests?.find((r) => r.fromId === p.id) : undefined
            if (pendingReq) this.scheduleSocial(planPeekResponse(this.table, pendingReq))
          } else if (cmd.op === 'sideBet') {
            this.scheduleSocial(planBotSideBets(this.table, 'humanBet'))
          } else if (cmd.op === 'move') {
            if (prevHeat !== 'allin' && p.heat === 'allin') this.scheduleSocial(planAllInReaction(this.table, p))
            if (cmd.move.type === 'fold') this.scheduleSocial(planBotSideBets(this.table, 'fold'))
          }
          const transient = ['chat', 'emote', 'throwItem', 'requestPeek', 'respondPeek', 'revokePeekAlways', 'settleAfterHand'].includes(cmd.op)
          this.updated(transient ? 'transient' : 'table', gift && {
            id: ++this.giftId,
            from: p.id,
            to: gift.recipient.id,
            amount: gift.amount,
          })
        } catch (e) {
          if (!(e instanceof RuleError)) throw e
          client.send('notice', e.message)
          this.sync(client, p)
        }
      })
    }

    async onAuth(_client: Client, raw: unknown) {
      const parsed = JoinSchema.safeParse(raw)
      if (!parsed.success) throw new ServerError(4200, '请检查用户名与房间设置')
      const { profile, token, compact } = parsed.data
      if (!await storage.verify({ name: profile.name, token })) throw new ServerError(4202, '请重新登录')
      return { profile, compact: Boolean(compact) }
    }
    onJoin(client: Client, _raw: unknown, auth: { profile: Profile; compact: boolean }) {
      const { profile, compact } = auth
      const key = usernameKey(profile.name)
      let p = this.members.get(key)
      if (this.recovering && !p) throw new ServerError(4205, '请等待原玩家重返房间')
      if (p?.online) throw new ServerError(4203, '该用户已在房间内')
      if ((!p || !this.table.players.includes(p)) && this.table.players.length >= this.table.rules.limit)
        throw new ServerError(4201, '房间已满，请等待新一手')
      if (this.table.players.some((q) => q.bot && usernameKey(q.name) === key))
        throw new ServerError(4204, '用户名与陪练重名，请房主先移除陪练')
      if (!p) {
        p = this.table.add(profile)
        this.members.set(key, p)
      } else if (p.left) {
        this.table.restore(p)
      } else {
        this.dropped.get(p)?.()
        this.dropped.delete(p)
        p.online = true
      }
      if (this.table.rules.mode !== 'skills') p.joker = profile.joker
      clearTimeout(this.expiry)
      this.emptyUntil = 0
      this.autoDispose = false
      if (compact) this.compactClients.add(client.sessionId)
      this.seats.set(client.sessionId, p)
      if (this.recovering) {
        this.recovering = false
        // Give the remaining original players time to reclaim their exact seats.
        const absent = this.table.players.filter((q) => !q.online)
        this.releaseSeats = setTimeout(() => {
          for (const q of absent) {
            if (!q.online && !q.left && !this.dropped.has(q)) this.table.leave(q)
          }
          this.updated('membership')
        }, 90_000)
        const oldHost = absent.find((q) => q.seat === this.owner)
        if (oldHost) this.scheduleHandover(oldHost)
      }
      if (!this.table.players.some((q) => q.seat === this.owner && !q.bot && !q.left && (q.online || this.handover)))
        this.owner = p.seat
      this.updated('membership')
    }
    private scheduleHandover(p: Player) {
      clearTimeout(this.handover)
      this.handover = setTimeout(() => {
        this.handover = undefined
        const next = [...this.seats.values()].find((q) => q.online)
        if (!p.online && next && this.owner === p.seat) {
          this.owner = next.seat
          this.updated('membership')
        }
      }, 15000)
    }
    onDrop(client: Client) {
      if (this.shuttingDown) return
      const p = this.seats.get(client.sessionId)
      if (!p) return
      p.online = false
      this.sentHistoryHand.delete(client.sessionId)
      this.sentHistoryBounty.delete(client.sessionId)
      this.sentChatId.delete(client.sessionId)
      this.sentEffectLogId.delete(client.sessionId)
      const pending = this.allowReconnection(client, 90)
      // Before join confirmation Colyseus returns a rejected Promise instead of
      // a cancellable reservation. It calls onLeave itself to release that seat.
      void pending.catch((reason: unknown) => {
        if (reason !== false) logFailure('reconnectionRejected', reason)
      })
      if (typeof pending.reject !== 'function') return
      this.dropped.set(p, () => {
        this.seats.delete(client.sessionId)
        this.compactClients.delete(client.sessionId)
        pending.reject(false)
      })
      if (this.owner === p.seat) this.scheduleHandover(p)
      this.updated()
    }
    onReconnect(client: Client) {
      const p = this.seats.get(client.sessionId)
      if (!p) return
      this.dropped.delete(p)
      this.sentHistoryHand.delete(client.sessionId)
      this.sentHistoryBounty.delete(client.sessionId)
      this.sentChatId.delete(client.sessionId)
      this.sentEffectLogId.delete(client.sessionId)
      p.online = true
      if (![...this.seats.values()].some((q) => q.seat === this.owner && q.online)) this.owner = p.seat
      this.updated()
    }
    onLeave(client: Client) {
      if (this.shuttingDown) return
      const p = this.seats.get(client.sessionId)
      if (!p) return
      this.seats.delete(client.sessionId)
      this.compactClients.delete(client.sessionId)
      this.sentHistoryHand.delete(client.sessionId)
      this.sentHistoryBounty.delete(client.sessionId)
      this.sentChatId.delete(client.sessionId)
      this.sentEffectLogId.delete(client.sessionId)
      this.dropped.delete(p)
      if (this.rebuys.get(p)?.status !== 'approved') this.rebuys.delete(p)
      this.table.leave(p)
      if (!this.seats.size) {
        this.expireAt(Date.now() + ROOM_TTL)
      }
      if (this.owner === p.seat)
        this.owner =
          ([...this.seats.values()].find((q) => q.online) ?? [...this.seats.values()][0])?.seat ?? -1
      this.updated('membership')
    }
    onBeforeShutdown() {
      // Closing sockets on SIGTERM must not look like voluntary departures.
      this.shuttingDown = true
      if (this.seats.size) this.saver?.persist(this.expiresAt)
      super.onBeforeShutdown()
    }
    async onDispose() {
      clearInterval(this.heartbeat)
      clearTimeout(this.releaseSeats)
      clearTimeout(this.expiry)
      clearTimeout(this.timer)
      clearTimeout(this.nudgeTimer)
      for (const handle of this.socialTimers) clearTimeout(handle)
      this.socialTimers.clear()
      clearTimeout(this.handover)
      await this.saver?.close(!this.shuttingDown)
      liveCodes.delete(this.roomId)
    }

    private sync(client: Client, p: Player, chipGift?: ChipGift, full = false) {
      const view = this.table.view(p.seat)
      const latestHand = view.history[0]?.hand ?? 0
      const latestBountyHand = view.history[0]?.bounty ? latestHand : 0
      const latestChatId = view.chat.at(-1)?.id ?? 0
      const latestEffectLogId = view.effectLog?.at(-1)?.id ?? 0
      const base = {
        ...view,
        code: this.roomId,
        host: this.owner,
        now: Date.now(),
        deadline: this.deadline,
        chipGift,
        rebuy: this.rebuys.get(p),
        pendingRebuys: p.seat === this.owner
          ? [...this.rebuys.values()].filter((r) => r.status === 'pending').sort((a, b) => a.id - b.id)
          : undefined,
      }
      if (!full && this.compactClients.has(client.sessionId)) {
        const previousHand = this.sentHistoryHand.get(client.sessionId)
        const previousBounty = this.sentHistoryBounty.get(client.sessionId) ?? 0
        const previousChatId = this.sentChatId.get(client.sessionId)
        const previousEffectLogId = this.sentEffectLogId.get(client.sessionId)
        if (previousHand !== undefined && previousChatId !== undefined && previousEffectLogId !== undefined) {
          const sameHistory = latestHand === previousHand
          const oneNewHand = latestHand === previousHand + 1 && view.history.length > 0
          const bountyUpdated = sameHistory && latestBountyHand > previousBounty && view.history.length > 0
          if (sameHistory || oneNewHand) {
            const { history: _omitHistory, chat: _omitChat, effectLog: _omitEffectLog, ...rest } = base
            const delta: Record<string, unknown> = { ...rest }
            if (oneNewHand || bountyUpdated) {
              this.sentHistoryHand.set(client.sessionId, latestHand)
              this.sentHistoryBounty.set(client.sessionId, latestBountyHand)
              delta.historyDelta = view.history[0]
            }
            if (latestChatId > previousChatId) {
              this.sentChatId.set(client.sessionId, latestChatId)
              delta.chatDelta = view.chat.filter((m) => m.id > previousChatId)
            }
            if (latestEffectLogId > previousEffectLogId) {
              this.sentEffectLogId.set(client.sessionId, latestEffectLogId)
              delta.effectLogDelta = (view.effectLog ?? []).filter((e) => e.id > previousEffectLogId)
            }
            client.send('snapshot', delta)
            return
          }
        }
      }
      this.sentHistoryHand.set(client.sessionId, latestHand)
      this.sentHistoryBounty.set(client.sessionId, latestBountyHand)
      this.sentChatId.set(client.sessionId, latestChatId)
      this.sentEffectLogId.set(client.sessionId, latestEffectLogId)
      client.send('snapshot', base as Snapshot)
    }
    private updated(change: 'table' | 'membership' | 'transient' = 'table', chipGift?: ChipGift) {
      if (this.shuttingDown) return
      const t = this.table
      // Credit before checking next-hand readiness, without changing any live bets.
      let credited = false
      if (t.idle || t.phase === 'draft') {
        for (const [player, request] of this.rebuys) {
          if (request.status !== 'approved') continue
          t.rebuy(player)
          request.status = 'credited'
          credited = true
        }
      }
      if (t.phase === 'result') {
        if (this.resultTurn !== t.turn) {
          this.resultTurn = t.turn
          this.resultAt = Date.now()
        }
      } else {
        this.resultTurn = -1
        this.resultAt = 0
      }
      const nextHand = t.nextHandDelay(this.resultAt ? Date.now() - this.resultAt : 0)
      // Rebuys, disconnects and returning to the lobby can change readiness without advancing the turn.
      const scheduled = t.idle && !nextHand ? -1 : t.turn
      if (this.scheduled !== scheduled) {
        clearTimeout(this.timer)
        clearTimeout(this.nudgeTimer)
        this.scheduled = scheduled
        this.deadline = 0
        const p = t.current
        if (nextHand) {
          this.deadline = Date.now() + nextHand
          this.timer = setTimeout(() => {
            if (t.nextHandDelayMs) t.start()
            this.updated()
          }, nextHand)
        } else if (t.phase === 'draft') {
          const wait = JOKER_DRAFT_SECONDS * 1000
          this.deadline = Date.now() + wait
          this.timer = setTimeout(() => {
            t.expireDraft()
            this.updated()
          }, wait)
        } else if (p) {
          const wait = t.revealDelayMs + (p.bot ? BOT_THINK_MS + randomInt(625) : t.rules.seconds * 1000)
          this.deadline = Date.now() + wait
          this.timer = setTimeout(() => {
            if (t.current !== p) return
            const prevHeat = p.heat
            const wasFolded = p.folded
            if (p.bot) playBot(t)
            else t.timeout()
            if (prevHeat !== 'allin' && p.heat === 'allin') this.scheduleSocial(planAllInReaction(t, p))
            if (!wasFolded && p.folded) this.scheduleSocial(planBotSideBets(t, 'fold'))
            this.updated()
          }, wait)
          if (!p.bot && t.players.some((q) => q.bot && q.online && !q.left)) {
            const nudgeDelay = t.revealDelayMs + Math.max(8500, Math.round(t.rules.seconds * 550))
            if (nudgeDelay < wait - 1500) {
              this.nudgeTimer = setTimeout(() => {
                if (t.current === p) this.scheduleSocial(planSlowTurnNudge(t, p))
              }, nudgeDelay)
            }
          }
        }
      }
      if (t.phase === 'result' && this.reactedResultHand !== t.hand) {
        this.reactedResultHand = t.hand
        this.scheduleSocial(planResultReactions(t, t.settleDelayMs))
      }
      try {
        if (credited || change === 'membership' || (t.idle && change !== 'transient')) {
          this.saver?.capture(t, this.owner, this.expiresAt)
        } else if (chipGift) this.saver?.gift(chipGift, this.expiresAt)
      } catch (error) {
        logFailure('roomSaveFailed', error)
      }
      for (const c of this.clients) {
        const p = this.seats.get(c.sessionId)
        if (p?.online) this.sync(c, p, chipGift)
      }
    }
  }
}
