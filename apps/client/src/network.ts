import type { Room } from '@colyseus/sdk'
import { Capacitor } from '@capacitor/core'
import {
  BOARD_PEEK_MS,
  CHAT_HISTORY_LIMIT,
  CHAT_MS,
  EFFECT_LOG_LIMIT,
  EMOTE_MS,
  HISTORY_LIMIT,
  THROW_MS,
  usernameKey,
  type ChatMessage,
  type ChipGift,
  type Command,
  type EffectLogEntry,
  type Profile,
  type Session,
  type Rules,
  type Snapshot,
  type Summary,
} from '@deveek/protocol'
import type { GtoPosition } from '@deveek/poker-engine/gto'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { openPractice, PracticeDebugSession, PracticeOptions } from './practice'

export interface PracticeCoach {
  gtoPosition: () => GtoPosition | undefined
  setPaused: (paused: boolean) => void
}

export interface PracticeDebugApi extends PracticeDebugSession {
  start: (options?: Partial<PracticeOptions>) => Promise<boolean>
}

export const native = Capacitor.isNativePlatform()
export const lanDebug = Capacitor.getPlatform()==='android'&&location.protocol==='http:'
export function parseEndpoint(input:string){
  const address=new URL(input.trim())
  if(address.username||address.password||address.pathname!=='/'||address.search||address.hash)throw new Error()
  if(address.protocol==='https:')return address.origin
  const local=/^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(address.hostname)
  if(address.protocol==='http:'&&(!native||lanDebug&&local))return address.origin
  throw new Error()
}
const base = import.meta.env.VITE_POKER_URL || (native ? '' : location.origin)
export const endpoint = () => localStorage.getItem('poker-server') || base
export const debug = import.meta.env.DEV && new URLSearchParams(location.search).has('debug')
export const account = (name: string) => 'poker-user:' + endpoint() + ':' + usernameKey(name)
const recentKey = (name: string) => account(name) + ':room'
export const recentRoom = (name: string) => localStorage.getItem(recentKey(name))
type Status = 'ready' | 'offline' | 'joining' | 'playing' | 'reconnecting'
export function messageOf(e: unknown) {
  const message = e instanceof Error ? e.message : String(e)
  if (/房间已满|locked|full/i.test(message)) return '房间已满，请稍后再试'
  if (/not found|invalid room|expired|not available|not defined|not exist/i.test(message))
    return '找不到房间，请核对房间号'
  if (/已在房间/.test(message)) return '该用户已在房间内，请先退出原窗口'
  if (message.includes('请等待原玩家重返房间')) return '请等待原玩家重返房间'
  if (/与陪练重名/.test(message)) return '用户名与陪练重名，请房主先移除陪练'
  if (/用户名/.test(message)) return '请检查用户名与房间设置'
  return '无法连接牌桌，请检查网络和服务器地址'
}

type WireSnapshot = Omit<Snapshot, 'history' | 'chat'> & {
  history?: Summary[]
  historyDelta?: Summary
  chat?: ChatMessage[]
  chatDelta?: ChatMessage[]
  effectLogDelta?: EffectLogEntry[]
}

export type ClientSnapshot = Snapshot & {
  sessionKey: number
  localDeadline: number
  chipGifts?: ChipGift[]
  localThrowStarts?: Record<number, number>
  localLastThrowAt?: number
  localEmoteStarts?: Record<number, number>
  localChatStarts?: Record<number, number>
  localBoardPeekStarts?: Record<number, number>
}

export interface PendingTracker {
  has: (scope: string) => boolean
  is: (scope: string, target: string) => boolean
  target: (scope: string) => string | undefined
  slow: (scope: string, target?: string) => boolean
  value: <T = unknown>(scope: string) => T | undefined
}

export const emptyPending: PendingTracker = {
  has: () => false,
  is: () => false,
  target: () => undefined,
  slow: () => false,
  value: () => undefined,
}

interface PendingDescriptor {
  scope: string
  target: string
  value?: unknown
  replace?: boolean
  isResolved: (next: WireSnapshot) => boolean
}

interface PendingEntry extends PendingDescriptor {
  slow: boolean
  slowTimer: number
  timeoutTimer: number
}

const PENDING_SLOW_MS = 450
const PENDING_TIMEOUT_MS = 4000

function describePending(cmd: Command, prev?: WireSnapshot): PendingDescriptor | undefined {
  switch (cmd.op) {
    case 'move': {
      const target = cmd.move.type === 'fold'
        ? 'fold'
        : cmd.move.type === 'raise'
          ? 'raise'
          : cmd.move.type === 'check' && cmd.move.joker
            ? 'skill'
            : 'call'
      return {
        scope: 'turn',
        target,
        isResolved: (next) => next.hand !== cmd.hand || next.turn !== cmd.turn || next.actor !== next.me || !next.choices,
      }
    }
    case 'skill': {
      const hadPending = Boolean(prev?.skillPending)
      const prevPendingId = prev?.skillPending?.id
      return {
        scope: 'turn',
        target: hadPending ? 'skillPending:' + (cmd.choice ?? '') : 'skill',
        isResolved: (next) =>
          next.hand !== cmd.hand
          || next.turn !== cmd.turn
          || Boolean(next.skillPending) !== hadPending
          || next.skillPending?.id !== prevPendingId
          || (!hadPending && !next.skill),
      }
    }
    case 'selectJoker':
      return {
        scope: 'draft',
        target: cmd.joker,
        isResolved: (next) => next.phase !== 'draft' || !next.draft || next.draft.options.length === 0,
      }
    case 'showHand':
      return {
        scope: 'showHand',
        target: 'showHand',
        isResolved: (next) => next.hand !== cmd.hand || !next.canShowHand,
      }
    case 'peekBoard': {
      const prevStartedAt = prev?.boardPeeks?.find((p) => p.slot === cmd.slot)?.startedAt
      return {
        scope: 'peekBoard:' + cmd.slot,
        target: String(cmd.slot),
        isResolved: (next) =>
          next.hand !== cmd.hand ||
          next.board.length > cmd.slot ||
          Boolean(next.boardPeeks?.some((p) => p.slot === cmd.slot && p.startedAt !== prevStartedAt)),
      }
    }
    case 'requestPeek':
      return {
        scope: 'requestPeek:' + cmd.to,
        target: String(cmd.to),
        isResolved: (next) => {
          const st = next.players.find((p) => p.id === cmd.to)?.peekState
          return next.hand !== cmd.hand || (st !== 'canRequest' && st !== 'canInstant')
        },
      }
    case 'respondPeek':
      return {
        scope: 'respondPeek:' + cmd.id,
        target: cmd.decision,
        isResolved: (next) => !(next.peekRequests ?? []).some((r) => r.id === cmd.id),
      }
    case 'setSevenTwoBounty':
      return {
        scope: 'sevenTwoBounty',
        target: String(cmd.bounty),
        value: cmd.bounty,
        replace: true,
        isResolved: (next) => next.rules.sevenTwoBounty === cmd.bounty || next.phase !== 'waiting',
      }
    case 'setSquidGame':
      return {
        scope: 'squidGame',
        target: String(cmd.enabled),
        value: cmd.enabled,
        replace: true,
        isResolved: (next) => next.rules.squidGame === cmd.enabled || next.phase !== 'waiting',
      }
    case 'setWildEvents':
      return {
        scope: 'wildEvents',
        target: String(cmd.enabled),
        value: cmd.enabled,
        replace: true,
        isResolved: (next) => next.rules.wildEvents === cmd.enabled || next.phase !== 'waiting',
      }
    case 'sideBet': {
      const prevAmt = prev?.sideBets?.find((b) => b.bettorSeat === prev.me)?.amount ?? 0
      return {
        scope: 'sideBet',
        target: String(cmd.target),
        isResolved: (next) =>
          next.hand !== cmd.hand ||
          (next.sideBets?.find((b) => b.bettorSeat === next.me)?.amount ?? 0) > prevAmt,
      }
    }
    case 'settleAfterHand':
      return {
        scope: 'room',
        target: 'settleAfterHand',
        isResolved: (next) => next.hand !== cmd.hand || Boolean(next.settleAfterHand) === cmd.enabled,
      }
    case 'start': {
      const prevPhase = prev?.phase
      const prevHand = prev?.hand
      return {
        scope: 'room',
        target: 'start',
        isResolved: (next) => next.phase !== prevPhase || next.hand !== prevHand,
      }
    }
    case 'lobby':
      return {
        scope: 'room',
        target: 'lobby',
        isResolved: (next) => next.phase !== 'result',
      }
    case 'addBot': {
      const prevCount = prev?.players.length ?? -1
      return {
        scope: 'addBot',
        target: 'addBot',
        isResolved: (next) => next.players.length !== prevCount || next.phase !== 'waiting',
      }
    }
    case 'removeBot':
      return {
        scope: 'removeBot:' + cmd.seat,
        target: String(cmd.seat),
        isResolved: (next) => !next.players.some((p) => p.seat === cmd.seat) || next.phase !== 'waiting',
      }
    case 'setNextHandSeconds':
      return {
        scope: 'nextHandSeconds',
        target: String(cmd.seconds),
        value: cmd.seconds,
        replace: true,
        isResolved: (next) => next.rules.nextHandSeconds === cmd.seconds || next.phase !== 'waiting',
      }
    case 'sitOut':
      return {
        scope: 'sitOut',
        target: cmd.away ? 'away' : 'back',
        isResolved: (next) => next.players.find((p) => p.seat === next.me)?.away === cmd.away,
      }
    case 'rebuy': {
      const prevId = prev?.rebuy?.id
      const prevStatus = prev?.rebuy?.status
      return {
        scope: 'rebuy',
        target: 'rebuy',
        isResolved: (next) => next.rebuy?.id !== prevId || next.rebuy?.status !== prevStatus,
      }
    }
    case 'reviewRebuy':
      return {
        scope: 'reviewRebuy:' + cmd.id,
        target: cmd.approve ? 'approve' : 'reject',
        isResolved: (next) => !(next.pendingRebuys ?? []).some((r) => r.id === cmd.id),
      }
    default:
      return undefined
  }
}

export function usePoker(notify: (msg: string) => void, session: Session, logout: () => void, profile?: Profile) {
  const ticketKey = account(session.name) + ':seat'
  const server = endpoint()
  const [view, setView] = useState<ClientSnapshot>()
  const [status, setStatus] = useState<Status>('offline')
  const [offlineConfirmed, setOfflineConfirmed] = useState<boolean>(
    () => !endpoint() || (typeof navigator !== 'undefined' && navigator.onLine === false),
  )
  const [pendingVersion, setPendingVersion] = useState(0)
  const viewRef = useRef<WireSnapshot | undefined>(undefined)
  const pendingMap = useRef(new Map<string, PendingEntry>())
  const room = useRef<Room | undefined>(undefined)
  const local=useRef<ReturnType<typeof openPractice>|undefined>(undefined)
  const practiceStarter = useRef<typeof openPractice | undefined>(undefined)
  const sessionKeyRef = useRef(0)
  const busy = useRef(false)
  const generation = useRef(0)
  const healthRequest = useRef(0)
  function bumpPending() {
    setPendingVersion((n) => n + 1)
  }
  function clearPending(scope?: string) {
    const map = pendingMap.current
    if (scope !== undefined) {
      const entry = map.get(scope)
      if (!entry) return
      clearTimeout(entry.slowTimer)
      clearTimeout(entry.timeoutTimer)
      map.delete(scope)
      bumpPending()
      return
    }
    if (!map.size) return
    for (const entry of map.values()) {
      clearTimeout(entry.slowTimer)
      clearTimeout(entry.timeoutTimer)
    }
    map.clear()
    bumpPending()
  }
  function reconcilePending(snapshot: WireSnapshot) {
    const map = pendingMap.current
    if (!map.size) return
    let changed = false
    for (const [scope, entry] of map) {
      if (!entry.isResolved(snapshot)) continue
      clearTimeout(entry.slowTimer)
      clearTimeout(entry.timeoutTimer)
      map.delete(scope)
      changed = true
    }
    if (changed) bumpPending()
  }
  function publish(snapshot: WireSnapshot) {
    viewRef.current = snapshot
    reconcilePending(snapshot)
    const now = performance.now()
    const localDeadline = now + Math.max(0, snapshot.deadline - snapshot.now)
    const sessionKey = sessionKeyRef.current
    setView((previous) => {
      const sameRoom = previous?.code === snapshot.code && previous?.sessionKey === sessionKey
      const recent = sameRoom && previous.turn === snapshot.turn
        ? previous.chipGifts
        : undefined
      const prevHistory = sameRoom ? previous.history : []
      const history = snapshot.history
        ?? (snapshot.historyDelta
          ? [snapshot.historyDelta, ...prevHistory.filter((h) => h.hand !== snapshot.historyDelta!.hand)].slice(0, HISTORY_LIMIT)
          : prevHistory)
      const prevChat = sameRoom ? previous.chat : []
      const chat = snapshot.chat
        ?? (snapshot.chatDelta?.length
          ? [...prevChat, ...snapshot.chatDelta.filter((m) => !prevChat.some((old) => old.id === m.id))].slice(-CHAT_HISTORY_LIMIT)
          : prevChat)
      const prevEffectLog = sameRoom ? (previous.effectLog ?? []) : []
      const effectLog = snapshot.effectLog
        ?? (snapshot.effectLogDelta?.length
          ? [...prevEffectLog, ...snapshot.effectLogDelta.filter((e) => !prevEffectLog.some((old) => old.id === e.id))].slice(-EFFECT_LOG_LIMIT)
          : prevEffectLog)
      const { historyDelta: _delta, chatDelta: _chatDelta, effectLogDelta: _effectLogDelta, ...rest } = snapshot
      let localEmoteStarts: Record<number, number> | undefined
      let localChatStarts: Record<number, number> | undefined
      for (const p of snapshot.players) {
        const prevPlayer = sameRoom ? previous.players.find((q) => q.id === p.id) : undefined
        if (p.emote) {
          const prevStart = prevPlayer?.emote?.startedAt === p.emote.startedAt
            ? previous?.localEmoteStarts?.[p.id]
            : undefined
          ;(localEmoteStarts ??= {})[p.id] = prevStart ?? (now - (snapshot.now - p.emote.startedAt))
        }
        if (p.chat) {
          const prevStart = prevPlayer?.chat?.id === p.chat.id
            ? previous?.localChatStarts?.[p.id]
            : undefined
          ;(localChatStarts ??= {})[p.id] = prevStart ?? (now - (snapshot.now - p.chat.startedAt))
        }
      }
      let localThrowStarts: Record<number, number> | undefined
      let localLastThrowAt = sameRoom ? previous?.localLastThrowAt : undefined
      const selfId = snapshot.players.find((p) => p.seat === snapshot.me)?.id
      for (const ev of snapshot.itemThrows ?? []) {
        const prevStart = sameRoom ? previous?.localThrowStarts?.[ev.id] : undefined
        const startAt = prevStart ?? (now - (snapshot.now - ev.startedAt))
        ;(localThrowStarts ??= {})[ev.id] = startAt
        if (ev.from === selfId) {
          localLastThrowAt = Math.max(localLastThrowAt ?? -Infinity, startAt)
        }
      }
      let localBoardPeekStarts: Record<number, number> | undefined
      const activeBoardPeeks = (snapshot.boardPeeks ?? []).filter(
        (pk) => snapshot.now - pk.startedAt < BOARD_PEEK_MS,
      )
      for (const pk of activeBoardPeeks) {
        const prevPeek = sameRoom && previous.hand === snapshot.hand
          ? previous.boardPeeks?.find((q) => q.slot === pk.slot)
          : undefined
        const prevStart = prevPeek?.startedAt === pk.startedAt
          ? previous?.localBoardPeekStarts?.[pk.slot]
          : undefined
        ;(localBoardPeekStarts ??= {})[pk.slot] = prevStart ?? (now - Math.max(0, snapshot.now - pk.startedAt))
      }
      return {
        ...rest,
        sessionKey,
        boardPeeks: activeBoardPeeks.length ? activeBoardPeeks : undefined,
        history,
        chat,
        effectLog,
        localDeadline,
        // Keep the same animation clock per throw across turns and resume mid-flight on reconnect.
        localThrowStarts,
        localLastThrowAt,
        localEmoteStarts,
        localChatStarts,
        localBoardPeekStarts,
        chipGifts: snapshot.chipGift ? [...(recent ?? []), snapshot.chipGift].slice(-12) : recent,
      }
    })
  }
  const throwStarts = view?.localThrowStarts
  const activeThrows = view?.itemThrows
  useEffect(() => {
    if (!throwStarts || !activeThrows?.length) return
    const soonest = Math.min(
      ...activeThrows.map((ev) => (throwStarts[ev.id] ?? performance.now()) + THROW_MS[ev.item]),
    )
    const delay = Math.max(0, Math.ceil(soonest - performance.now()) + 4)
    const timer = setTimeout(() => {
      const cutoff = performance.now()
      setView((v) => {
        if (!v?.itemThrows?.length || !v.localThrowStarts) return v
        const nextStarts: Record<number, number> = {}
        const nextThrows = v.itemThrows.filter((ev) => {
          const at = v.localThrowStarts?.[ev.id]
          if (at === undefined || cutoff + 2 >= at + THROW_MS[ev.item]) return false
          nextStarts[ev.id] = at
          return true
        })
        if (nextThrows.length === v.itemThrows.length) return v
        return {
          ...v,
          itemThrows: nextThrows.length ? nextThrows : undefined,
          localThrowStarts: Object.keys(nextStarts).length ? nextStarts : undefined,
        }
      })
    }, delay)
    return () => clearTimeout(timer)
  }, [throwStarts, activeThrows])
  const emoteStarts = view?.localEmoteStarts
  useEffect(() => {
    if (!emoteStarts) return
    const entries = Object.entries(emoteStarts)
    if (!entries.length) return
    const soonest = Math.min(...entries.map(([, at]) => at + EMOTE_MS))
    const delay = Math.max(0, Math.ceil(soonest - performance.now()) + 4)
    const timer = setTimeout(() => {
      const cutoff = performance.now()
      setView((v) => {
        if (!v?.localEmoteStarts) return v
        let changed = false
        const nextStarts: Record<number, number> = {}
        const nextPlayers = v.players.map((p) => {
          const at = v.localEmoteStarts?.[p.id]
          if (p.emote && at !== undefined) {
            if (cutoff + 2 >= at + EMOTE_MS) {
              changed = true
              const { emote: _expired, ...rest } = p
              return rest
            }
            nextStarts[p.id] = at
          }
          return p
        })
        if (!changed) return v
        return {
          ...v,
          players: nextPlayers,
          localEmoteStarts: Object.keys(nextStarts).length ? nextStarts : undefined,
        }
      })
    }, delay)
    return () => clearTimeout(timer)
  }, [emoteStarts])
  const chatStarts = view?.localChatStarts
  useEffect(() => {
    if (!chatStarts) return
    const entries = Object.entries(chatStarts)
    if (!entries.length) return
    const soonest = Math.min(...entries.map(([, at]) => at + CHAT_MS))
    const delay = Math.max(0, Math.ceil(soonest - performance.now()) + 4)
    const timer = setTimeout(() => {
      const cutoff = performance.now()
      setView((v) => {
        if (!v?.localChatStarts) return v
        let changed = false
        const nextStarts: Record<number, number> = {}
        const nextPlayers = v.players.map((p) => {
          const at = v.localChatStarts?.[p.id]
          if (p.chat && at !== undefined) {
            if (cutoff + 2 >= at + CHAT_MS) {
              changed = true
              const { chat: _expired, ...rest } = p
              return rest
            }
            nextStarts[p.id] = at
          }
          return p
        })
        if (!changed) return v
        return {
          ...v,
          players: nextPlayers,
          localChatStarts: Object.keys(nextStarts).length ? nextStarts : undefined,
        }
      })
    }, delay)
    return () => clearTimeout(timer)
  }, [chatStarts])
  const boardPeekStarts = view?.localBoardPeekStarts
  useEffect(() => {
    if (!boardPeekStarts) return
    const entries = Object.entries(boardPeekStarts)
    if (!entries.length) return
    const soonest = Math.min(...entries.map(([, at]) => at + BOARD_PEEK_MS))
    const delay = Math.max(0, Math.ceil(soonest - performance.now()) + 4)
    const timer = setTimeout(() => {
      const cutoff = performance.now()
      setView((v) => {
        if (!v?.boardPeeks?.length || !v.localBoardPeekStarts) return v
        const nextStarts: Record<number, number> = {}
        const nextPeeks = v.boardPeeks.filter((pk) => {
          const at = v.localBoardPeekStarts?.[pk.slot]
          if (at === undefined || cutoff + 2 >= at + BOARD_PEEK_MS) return false
          nextStarts[pk.slot] = at
          return true
        })
        if (nextPeeks.length === v.boardPeeks.length) return v
        return {
          ...v,
          boardPeeks: nextPeeks.length ? nextPeeks : undefined,
          localBoardPeekStarts: Object.keys(nextStarts).length ? nextStarts : undefined,
        }
      })
    }, delay)
    return () => clearTimeout(timer)
  }, [boardPeekStarts])
  const isActive = () => Boolean(room.current || local.current) || busy.current
  async function health() {
    if (isActive() || document.hidden) return
    const serial=++healthRequest.current
    if(!endpoint()){setStatus('offline');setOfflineConfirmed(true);return}
    try {
      const r = await fetch(parseEndpoint(endpoint()) + '/health', { signal: AbortSignal.timeout(4000) })
      if ((await r.json()).game !== 'deveek-poker') throw new Error()
      if (!isActive()&&healthRequest.current===serial) {
        setStatus('ready')
        setOfflineConfirmed(false)
      }
    } catch {
      if (!isActive()&&healthRequest.current===serial) {
        setStatus('offline')
        setOfflineConfirmed(true)
      }
    }
  }
  function send(cmd: Command) {
    if (local.current) return local.current.send(cmd)
    const activeRoom = room.current
    if (!activeRoom) return
    const descriptor = describePending(cmd, viewRef.current)
    if (descriptor) {
      const map = pendingMap.current
      if (!descriptor.replace && map.has(descriptor.scope)) return
      if (map.has(descriptor.scope)) clearPending(descriptor.scope)
      const entry: PendingEntry = {
        ...descriptor,
        slow: false,
        slowTimer: window.setTimeout(() => {
          if (map.get(descriptor.scope) !== entry) return
          entry.slow = true
          bumpPending()
        }, PENDING_SLOW_MS),
        timeoutTimer: window.setTimeout(() => {
          if (map.get(descriptor.scope) !== entry) return
          clearPending(descriptor.scope)
          if (room.current === activeRoom) activeRoom.send('cmd', { op: 'sync' })
        }, PENDING_TIMEOUT_MS),
      }
      map.set(descriptor.scope, entry)
      bumpPending()
    }
    activeRoom.send('cmd', cmd)
  }
  function clear() {
    generation.current++
    clearPending()
    viewRef.current = undefined
    local.current?.close()
    local.current=undefined
    sessionStorage.removeItem(ticketKey)
    room.current = undefined
    busy.current = false
    setView(undefined)
    setStatus('offline')
    void health()
  }
  function leave() {
    const r = room.current
    clear()
    void r?.leave()
  }
  function restartPractice() {
    const current = local.current
    const startPractice = practiceStarter.current
    if (!current || !startPractice) return
    const cfg = current.config()
    clearPending()
    viewRef.current = undefined
    current.close()
    local.current = undefined
    sessionKeyRef.current++
    local.current = startPractice(
      cfg.profile,
      {
        seats: cfg.seats,
        mode: cfg.mode,
        wildEvents: cfg.wildEvents,
        stack: cfg.stack,
        big: cfg.big,
        seconds: cfg.seconds,
        sevenTwoBounty: cfg.sevenTwoBounty,
        squidGame: cfg.squidGame,
        allowBoardPeek: cfg.allowBoardPeek,
        nextHandSeconds: cfg.nextHandSeconds,
      },
      publish,
      notify,
    )
    setStatus('playing')
  }
  async function connect(
    options:
      | {
          profile: Profile
          rules?: Rules
          code?: string
          practice?: PracticeOptions
        }
      | { ticket: string },
  ) {
    if (isActive()) return false
    const isPractice = 'practice' in options && options.practice !== undefined
    if (!endpoint() && !isPractice) {
      notify('请先在设置中填写服务器地址')
      return false
    }
    const op = ++generation.current
    busy.current = true
    setStatus('ticket' in options ? 'reconnecting' : 'joining')
    try {
      if (isPractice) {
        const { openPractice } = await import('./practice')
        if (generation.current !== op) return false
        practiceStarter.current = openPractice
        sessionKeyRef.current++
        local.current = openPractice(options.profile, options.practice!, publish, notify)
        setStatus('playing')
        return true
      }
      const { Client } = await import('@colyseus/sdk')
      const client = new Client(parseEndpoint(server))
      const r =
        'ticket' in options
          ? await client.reconnect(options.ticket)
          : options.code
            ? await client.joinById(options.code, { profile: options.profile, token: session.token, compact: true })
            : await client.create('poker', { profile: options.profile, token: session.token, rules: options.rules, compact: true })
      if (generation.current !== op) {
        void r.leave()
        return false
      }
      r.reconnection.minUptime = 0
      room.current = r
      sessionKeyRef.current++
      if ('profile' in options) localStorage.setItem(recentKey(options.profile.name), r.roomId)
      const save = () => sessionStorage.setItem(ticketKey, r.reconnectionToken)
      save()
      r.onMessage('snapshot', (s: WireSnapshot) => {
        if (r !== room.current) return
        publish(s)
        setStatus('playing')
      })
      r.onMessage('notice', (msg: string) => {
        if (r !== room.current) return
        clearPending()
        notify(msg)
      })
      r.onDrop(() => {
        if (r === room.current) {
          clearPending()
          setStatus('reconnecting')
        }
      })
      r.onReconnect(() => {
        if (r !== room.current) return
        save()
        send({ op: 'sync' })
      })
      r.onLeave(() => {
        if (r === room.current) {
          clear()
          notify('连接已结束，请重新加入')
        }
      })
      r.onError((_code, message) => notify(messageOf(message)))
      send({ op: 'sync' })
      return true
    } catch (e) {
      if (generation.current !== op) return false
      if (e instanceof Error && e.message.includes('请重新登录')) {
        logout()
        return false
      }
      if (debug) console.warn(e)
      if ('ticket' in options) {
        sessionStorage.removeItem(ticketKey)
        notify('未能恢复座位，请重新加入')
      } else if (isPractice) notify('练习资源未加载，请联网打开一次游戏')
      else {
        const message = messageOf(e)
        if (message.includes('找不到房间') && options.code === recentRoom(options.profile.name))
          localStorage.removeItem(recentKey(options.profile.name))
        notify(message)
      }
      busy.current = false
      void health()
      setStatus('offline')
      return false
    } finally {
      if (op === generation.current) busy.current = false
    }
  }
  useEffect(() => {
    const ticket = sessionStorage.getItem(ticketKey)
    if (ticket) void connect({ ticket })
    else void health()
    const refresh = () => {
      if (document.hidden) return
      if (room.current) send({ op: 'sync' })
      else void health()
    }
    const handleOffline = () => {
      setOfflineConfirmed(true)
      if (!isActive()) setStatus('offline')
    }
    const handleOnline = () => {
      void health()
    }
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('offline', handleOffline)
    window.addEventListener('online', handleOnline)
    const timer = setInterval(health, 12000)
    return () => {
      clearPending()
      local.current?.close()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('online', handleOnline)
    }
  }, [])
  useEffect(() => {
    if (status !== 'ready' || view) return
    const timer = window.setTimeout(() => {
      void import('@colyseus/sdk').catch(() => {})
    }, 600)
    return () => clearTimeout(timer)
  }, [status, Boolean(view)])
  const pending = useMemo<PendingTracker>(() => ({
    has: (scope) => pendingMap.current.has(scope),
    is: (scope, target) => pendingMap.current.get(scope)?.target === target,
    target: (scope) => pendingMap.current.get(scope)?.target,
    slow: (scope, target) => {
      const entry = pendingMap.current.get(scope)
      return Boolean(entry?.slow && (target === undefined || entry.target === target))
    },
    value: <T = unknown>(scope: string) => pendingMap.current.get(scope)?.value as T | undefined,
  }), [pendingVersion])
  const gtoPosition = useCallback(() => local.current?.gtoPosition(), [])
  const setPracticePaused = useCallback((paused: boolean) => local.current?.setCoachPaused(paused), [])
  const coach = useMemo<PracticeCoach | undefined>(
    () => (view && !view.code && view.rules.mode !== 'skills' ? { gtoPosition, setPaused: setPracticePaused } : undefined),
    [view?.code, view?.rules.mode, Boolean(view), gtoPosition, setPracticePaused],
  )
  const profileRef = useRef<Profile>(profile ?? { name: session.name, joker: 'classic' })
  profileRef.current = profile ?? { name: session.name, joker: 'classic' }
  const connectRef = useRef(connect)
  connectRef.current = connect
  const leaveRef = useRef(leave)
  leaveRef.current = leave
  const practiceDebug = useMemo<PracticeDebugApi | undefined>(() => {
    if (!debug) return undefined
    const missing = () => notify('DEBUG · 请先进入单人练习牌桌')
    return {
      start: async (opts) => {
        if (room.current || local.current) leaveRef.current()
        return connectRef.current({
          profile: profileRef.current,
          practice: {
            seats: opts?.seats ?? 4,
            mode: opts?.mode ?? 'skills',
            wildEvents: opts?.wildEvents,
            stack: opts?.stack,
            big: opts?.big,
            seconds: opts?.seconds,
            sevenTwoBounty: opts?.sevenTwoBounty,
            squidGame: opts?.squidGame,
            allowBoardPeek: opts?.allowBoardPeek,
            nextHandSeconds: opts?.nextHandSeconds,
          },
        })
      },
      setHeroJoker: (joker) => {
        const dbg = local.current?.debugSession
        if (!dbg) return missing()
        dbg.setHeroJoker(joker)
      },
      resetCooldown: () => {
        const dbg = local.current?.debugSession
        if (!dbg) return missing()
        dbg.resetCooldown()
      },
      forceSuperEvent: (event) => {
        const dbg = local.current?.debugSession
        if (!dbg) return missing()
        dbg.forceSuperEvent(event)
      },
      expireDraft: () => {
        const dbg = local.current?.debugSession
        if (!dbg) return missing()
        dbg.expireDraft()
      },
      setChips: (seat, chips) => {
        const dbg = local.current?.debugSession
        if (!dbg) return missing()
        dbg.setChips(seat, chips)
      },
      eliminateBot: (seat) => {
        const dbg = local.current?.debugSession
        if (!dbg) return missing()
        dbg.eliminateBot(seat)
      },
      triggerOutcome: (kind) => {
        const dbg = local.current?.debugSession
        if (!dbg) return missing()
        dbg.triggerOutcome(kind)
      },
      startNextHand: (deck) => {
        const dbg = local.current?.debugSession
        if (!dbg) return missing()
        dbg.startNextHand(deck)
      },
      getState: () =>
        local.current?.debugSession?.getState() ?? {
          mode: 'classic',
          wildEvents: false,
          allowBoardPeek: false,
          phase: 'waiting',
          hand: 0,
          turn: 0,
          seats: 0,
          aliveBots: 0,
          eliminatedBots: 0,
          joker: profileRef.current.joker,
          jokerWait: 0,
          effectLogCount: 0,
        },
    }
  }, [notify])
  useEffect(() => {
    if (!debug || !practiceDebug) return
    const w = window as unknown as { __practiceDebug?: PracticeDebugApi }
    w.__practiceDebug = practiceDebug
    return () => {
      if (w.__practiceDebug === practiceDebug) delete w.__practiceDebug
    }
  }, [practiceDebug])
  return {
    logout,
    connect,
    view,
    send,
    pending,
    leave,
    restartPractice,
    coach,
    practiceDebug,
    status,
    offline: offlineConfirmed,
    health,
    drop: () => {
      if (debug) void room.current?.leave(false)
    },
  }
}
export type Network = ReturnType<typeof usePoker>
