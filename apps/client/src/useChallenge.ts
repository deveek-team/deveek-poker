import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  BOARD_PEEK_MS,
  CHAT_MS,
  EMOTE_MS,
  THROW_MS,
  WILD_CARD,
  type Card,
  type ChallengeCardTag,
  type ChallengeItemId,
  type ChallengeJokerId,
  type ChallengeRelicId,
  type Command,
  type EffectLogEntry,
  type Profile,
  type Snapshot,
} from '@deveek/protocol'
import {
  CHALLENGE_ITEMS,
  CHALLENGE_RELICS,
  MAX_ASCENSION,
  MAX_DECK_SIZE,
  MAX_ITEM_SLOTS,
  MAX_RELICS,
  MAX_SQUAD_JOKERS,
  MAX_WILD_CARDS,
  advanceToNextStage,
  applyRewardChoice,
  chooseRouteOption,
  createChallengeRun,
  currentStageKey,
  generateShop,
  generateStageRewards,
  grantRelicToRun,
  registerBlankJoker,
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
  shopUpgradeJoker,
  type ChallengeMetaProgress,
  type ChallengeRunState,
  type StartingBlessing,
} from '@deveek/poker-engine/challenge'
import {
  loadChallengeMeta,
  loadSavedChallengeRun,
  openChallengeStage,
  recordRunProgress,
  recordRunStart,
  saveChallengeMeta,
  saveChallengeRun,
  type ChallengeStageSession,
  type ChallengeTableOps,
} from './challenge'
import { debug, type ClientSnapshot } from './network'

export interface ChallengeDebugApi {
  getRun: () => ChallengeRunState | undefined
  setGold: (gold: number) => void
  setLives: (lives: number) => void
  addRelic: (id: ChallengeRelicId) => void
  removeRelic: (id: ChallengeRelicId) => void
  addRandomRelic: () => void
  addJoker: (id: ChallengeJokerId, level?: 1 | 2) => void
  injectTestBlankJoker: () => void
  addItem: (id: ChallengeItemId) => void
  fillItems: () => void
  addWilds: (count?: number) => void
  setPersonalDraws: (card?: Card, copies?: number, rngState?: number) => void
  banRank: (rank: string) => void
  banSuit: (suit: string) => void
  jumpStage: (act: 1 | 2 | 3, stage: 1 | 2 | 3, phase?: ChallengeRunState['phase']) => void
  openShop: () => void
  grantTableChips: (delta: number) => void
  gildHoleCards: () => void
  getEffectLog: () => EffectLogEntry[]
  injectTestEffectLog: (count?: number) => void
  startEffectDemo: (seed?: number) => void
  stepEffectDemo: (item?: ChallengeItemId, target?: number | string) => void
  unlockAllAscensions: () => void
}

export function useChallenge(profile: Profile, notify: (msg: string) => void) {
  const [meta, setMeta] = useState<ChallengeMetaProgress>(() => loadChallengeMeta(profile.name))
  const [savedRun, setSavedRun] = useState<ChallengeRunState | undefined>(() =>
    loadSavedChallengeRun(profile.name),
  )
  const [run, setRun] = useState<ChallengeRunState>()
  const [view, setView] = useState<ClientSnapshot>()
  const sessionRef = useRef<ChallengeStageSession | undefined>(undefined)
  const runRef = useRef<ChallengeRunState | undefined>(undefined)
  const stageSessionKeyRef = useRef(0)

  useEffect(() => {
    setMeta(loadChallengeMeta(profile.name))
    setSavedRun(loadSavedChallengeRun(profile.name))
  }, [profile.name])

  const closeStageSession = useCallback(() => {
    sessionRef.current?.close()
    sessionRef.current = undefined
    setView(undefined)
  }, [])

  useEffect(() => () => closeStageSession(), [closeStageSession])

  const commitRun = useCallback(
    (next: ChallengeRunState | undefined) => {
      runRef.current = next
      const cloned = next
        ? {
            ...next,
            deck: next.deck.slice(),
            gildedCards: next.gildedCards.slice(),
            cardTags: Object.fromEntries(
              Object.entries(next.cardTags).map(([k, v]) => [k, v.slice()]),
            ) as Record<Card, ChallengeCardTag[]>,
            bannedRanks: next.bannedRanks.slice(),
            bannedSuits: next.bannedSuits.slice(),
            poisonQueue: next.poisonQueue.slice(),
            squad: next.squad.map((j) => ({ ...j })),
            relics: next.relics.slice(),
            items: next.items.slice(),
            shop: next.shop
              ? {
                  ...next.shop,
                  jokers: next.shop.jokers.map((e) => ({ ...e })),
                  relics: next.shop.relics.map((e) => ({ ...e })),
                  items: next.shop.items.map((e) => ({ ...e })),
                }
              : undefined,
          }
        : undefined
      setRun(cloned)
      saveChallengeRun(profile.name, next)
      setSavedRun(cloned && cloned.phase !== 'victory' && cloned.phase !== 'defeat' ? cloned : undefined)
    },
    [profile.name],
  )

  const publishSnapshot = useCallback((snapshot: Snapshot) => {
    const now = performance.now()
    const localDeadline = now + Math.max(0, snapshot.deadline - snapshot.now)
    const sessionKey = stageSessionKeyRef.current
    setView((previous) => {
      const sameRoom = previous?.sessionKey === sessionKey
      let localEmoteStarts: Record<number, number> | undefined
      let localChatStarts: Record<number, number> | undefined
      for (const p of snapshot.players) {
        const prevPlayer = sameRoom ? previous.players.find((q) => q.id === p.id) : undefined
        if (p.emote) {
          const prevStart =
            prevPlayer?.emote?.startedAt === p.emote.startedAt
              ? previous?.localEmoteStarts?.[p.id]
              : undefined
          ;(localEmoteStarts ??= {})[p.id] = prevStart ?? now - (snapshot.now - p.emote.startedAt)
        }
        if (p.chat) {
          const prevStart =
            prevPlayer?.chat?.id === p.chat.id ? previous?.localChatStarts?.[p.id] : undefined
          ;(localChatStarts ??= {})[p.id] = prevStart ?? now - (snapshot.now - p.chat.startedAt)
        }
      }
      let localThrowStarts: Record<number, number> | undefined
      let localLastThrowAt = sameRoom ? previous?.localLastThrowAt : undefined
      const selfId = snapshot.players.find((p) => p.seat === snapshot.me)?.id
      for (const ev of snapshot.itemThrows ?? []) {
        const prevStart = sameRoom ? previous?.localThrowStarts?.[ev.id] : undefined
        const startAt = prevStart ?? now - (snapshot.now - ev.startedAt)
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
        const prevPeek =
          sameRoom && previous.hand === snapshot.hand
            ? previous.boardPeeks?.find((q) => q.slot === pk.slot)
            : undefined
        const prevStart =
          prevPeek?.startedAt === pk.startedAt
            ? previous?.localBoardPeekStarts?.[pk.slot]
            : undefined
        ;(localBoardPeekStarts ??= {})[pk.slot] =
          prevStart ?? now - Math.max(0, snapshot.now - pk.startedAt)
      }
      return {
        ...snapshot,
        sessionKey,
        boardPeeks: activeBoardPeeks.length ? activeBoardPeeks : undefined,
        localDeadline,
        localThrowStarts,
        localLastThrowAt,
        localEmoteStarts,
        localChatStarts,
        localBoardPeekStarts,
      }
    })
  }, [])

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

  const launchStageTable = useCallback(
    (targetRun: ChallengeRunState) => {
      closeStageSession()
      targetRun.phase = 'table'
      runRef.current = targetRun
      setRun({ ...targetRun })
      stageSessionKeyRef.current++
      sessionRef.current = openChallengeStage(
        targetRun,
        profile,
        publishSnapshot,
        notify,
        (outcome) => {
          const updatedMeta = recordRunProgress(profile.name, targetRun, outcome === 'run_won')
          setMeta(updatedMeta)
          saveChallengeRun(profile.name, targetRun)
          setSavedRun(
            targetRun.phase !== 'victory' && targetRun.phase !== 'defeat' ? { ...targetRun } : undefined,
          )
        },
      )
    },
    [closeStageSession, notify, profile, publishSnapshot],
  )

  const startNewRun = useCallback(
    (ascension: number, joker: ChallengeJokerId, blessing: StartingBlessing['id'], seed: number) => {
      closeStageSession()
      const fresh = createChallengeRun(joker, blessing, ascension, seed)
      setMeta(recordRunStart(profile.name))
      commitRun(fresh)
    },
    [closeStageSession, commitRun, profile.name],
  )

  const resumeSavedRun = useCallback(() => {
    const saved = loadSavedChallengeRun(profile.name)
    if (!saved) {
      notify('未找到可恢复的挑战存档')
      return
    }
    closeStageSession()
    commitRun(saved)
  }, [closeStageSession, commitRun, notify, profile.name])

  const abandonSavedRun = useCallback(() => {
    saveChallengeRun(profile.name, undefined)
    setSavedRun(undefined)
    notify('已清除旧挑战存档')
  }, [notify, profile.name])

  const leaveToHome = useCallback(() => {
    closeStageSession()
    const current = runRef.current
    if (current && current.phase === 'table') {
      current.phase = 'map'
      saveChallengeRun(profile.name, current)
      setSavedRun({ ...current })
    }
    runRef.current = undefined
    setRun(undefined)
  }, [closeStageSession, profile.name])

  const enterStage = useCallback(() => {
    const current = runRef.current
    if (!current) return
    notify('')
    launchStageTable(current)
  }, [launchStageTable, notify])

  const chooseRoute = useCallback(
    (idx: number) => {
      const current = runRef.current
      if (!current) return
      if (chooseRouteOption(current, idx)) commitRun(current)
    },
    [commitRun],
  )

  const resolveEvent = useCallback(
    (choiceId: string) => {
      const current = runRef.current
      if (!current) return
      const msg = resolveMysteryEvent(current, choiceId)
      if (msg) notify(msg)
      commitRun(current)
    },
    [commitRun, notify],
  )

  const pickReward = useCallback(
    (idx: number) => {
      const current = runRef.current
      if (!current) return
      const msg = applyRewardChoice(current, idx)
      if (msg) notify(msg)
      commitRun(current)
    },
    [commitRun, notify],
  )

  const runShopAction = useCallback(
    (fn: (r: ChallengeRunState) => string | undefined, successMsg?: string) => {
      const current = runRef.current
      if (!current) return
      const err = fn(current)
      if (err) {
        notify(err)
        return
      }
      if (successMsg) notify(successMsg)
      commitRun(current)
    },
    [commitRun, notify],
  )

  const nextStageFromShop = useCallback(() => {
    const current = runRef.current
    if (!current) return
    advanceToNextStage(current)
    commitRun(current)
  }, [commitRun])

  const send = useCallback((cmd: Command) => {
    sessionRef.current?.send(cmd)
  }, [])

  const ops = useMemo<ChallengeTableOps>(
    () => ({
      useSquadSkill: (jokerId, target) => sessionRef.current?.useSquadSkill(jokerId, target),
      resolvePendingSkill: (choice) => sessionRef.current?.resolvePendingSkill(choice),
      useItem: (slot, target) => sessionRef.current?.useItem(slot, target),
      setInspectPaused: (paused) => sessionRef.current?.setInspectPaused(paused),
      proceedAfterStage: () => {
        const current = runRef.current
        closeStageSession()
        if (current) commitRun(current)
      },
      retryStage: () => {
        const current = runRef.current
        if (!current) return
        launchStageTable(current)
      },
      abandonRun: () => {
        closeStageSession()
        saveChallengeRun(profile.name, undefined)
        setSavedRun(undefined)
        runRef.current = undefined
        setRun(undefined)
      },
    }),
    [closeStageSession, commitRun, launchStageTable, profile.name],
  )

  const debugApi = useMemo<ChallengeDebugApi | undefined>(
    () =>
      !debug
        ? undefined
        : {
      getRun: () => runRef.current,
      startEffectDemo(seed = 65432) {
        if (!import.meta.env.DEV) return
        const demo = createChallengeRun('ch_pyro', 'deep_pockets', 1, seed)
        demo.squad[0].level = 2
        demo.items = ['swap_hole', 'board_swap_item', 'burn_board', 'paint_suit', 'freeze_street']
        launchStageTable(demo)
      },
      stepEffectDemo(item, target) {
        if (!import.meta.env.DEV) return
        const session = sessionRef.current
        const cur = runRef.current
        if (!session || !cur) return
        const { table, human } = session.controller
        if (table.current !== human) return
        if (!item) {
          table.move(human.seat, { type: table.choices().call ? 'call' : 'check' })
          session.debugRefresh()
          return
        }
        const slot = cur.items.indexOf(item)
        if (slot >= 0) session.useItem(slot, target)
      },
      setGold: (gold: number) => {
        const cur = runRef.current
        if (!cur) return
        cur.gold = Math.max(0, Math.floor(gold))
        commitRun(cur)
      },
      setLives: (lives: number) => {
        const cur = runRef.current
        if (!cur) return
        cur.lives = Math.max(1, Math.min(cur.maxLives, Math.floor(lives)))
        commitRun(cur)
      },
      addRelic: (id: ChallengeRelicId) => {
        const cur = runRef.current
        if (!cur || cur.relics.includes(id) || cur.relics.length >= MAX_RELICS) return
        grantRelicToRun(cur, id)
        commitRun(cur)
      },
      removeRelic: (id: ChallengeRelicId) => {
        const cur = runRef.current
        if (!cur) return
        cur.relics = cur.relics.filter((r) => r !== id)
        commitRun(cur)
      },
      addRandomRelic: () => {
        const cur = runRef.current
        if (!cur || cur.relics.length >= MAX_RELICS) {
          notify(`DEBUG · 秘技栏已满 (${MAX_RELICS}/${MAX_RELICS})`)
          return
        }
        const pool = (Object.keys(CHALLENGE_RELICS) as ChallengeRelicId[]).filter(
          (id) => !cur.relics.includes(id),
        )
        if (!pool.length) return
        const id = pool[Math.floor(Math.random() * pool.length)]
        grantRelicToRun(cur, id)
        notify(`DEBUG · 添加秘技「${CHALLENGE_RELICS[id].name}」`)
        commitRun(cur)
      },
      addJoker: (id: ChallengeJokerId, level: 1 | 2 = 1) => {
        const cur = runRef.current
        if (!cur) return
        const existing = cur.squad.find((j) => j.id === id)
        if (existing) {
          existing.level = level
        } else if (cur.squad.length < MAX_SQUAD_JOKERS) {
          cur.squad = [...cur.squad, { id, level, wait: 0 }]
        }
        commitRun(cur)
        sessionRef.current?.debugRefresh()
      },
      injectTestBlankJoker: () => {
        const cur = runRef.current
        if (!cur) return
        const id = 'blank_proto_ace' as const
        registerBlankJoker({
          id,
          name: '原型试验卡',
          verb: '独享',
          archetype: '扩牌',
          rarity: 'rare',
          complexity: 'simple',
          kind: 'passive',
          sigil: '★',
          accent: '#38bdf8',
          text: '每手翻牌发 1 张仅你可见并计力的独享暗公牌。',
          goldText: '每手翻牌发 2 张仅你可见并计力的独享暗公牌。',
          price: 100,
          tags: ['expand_board'],
          params: { exclusiveBoardCount: [1, 2] },
        })
        if (!cur.squad.some((j) => j.id === id)) {
          if (cur.squad.length >= MAX_SQUAD_JOKERS) cur.squad.pop()
          cur.squad = [...cur.squad, { id, level: 1, wait: 0 }]
        }
        notify('DEBUG · 已注入自定义白板小丑「原型试验卡」')
        commitRun(cur)
      },
      addItem: (id: ChallengeItemId) => {
        const cur = runRef.current
        if (!cur || cur.items.length >= MAX_ITEM_SLOTS) return
        cur.items = [...cur.items, id]
        commitRun(cur)
        sessionRef.current?.debugRefresh()
      },
      fillItems: () => {
        const cur = runRef.current
        if (!cur) return
        const all = Object.keys(CHALLENGE_ITEMS) as ChallengeItemId[]
        while (cur.items.length < MAX_ITEM_SLOTS) {
          cur.items = [...cur.items, all[cur.items.length % all.length]]
        }
        commitRun(cur)
      },
      addWilds: (count = 2) => {
        const cur = runRef.current
        if (!cur) return
        let added = 0
        while (added < count && cur.deck.length < MAX_DECK_SIZE && cur.deck.filter((c) => c === WILD_CARD).length < MAX_WILD_CARDS) {
          cur.deck = [...cur.deck, WILD_CARD]
          added++
        }
        notify(`DEBUG · 塞入 ${added} 张万能鬼牌 W*`)
        commitRun(cur)
      },
      setPersonalDraws: (card = 'As', copies = 3, rngState = 42) => {
        const cur = runRef.current
        if (!cur || cur.phase === 'table' || !cur.deck.includes(card) || card === WILD_CARD || !Number.isFinite(copies)) return
        const count = Math.max(0, Math.min(Math.floor(copies), MAX_DECK_SIZE - cur.deck.length))
        cur.deck = [...cur.deck, ...Array<Card>(count).fill(card)]
        cur.rngState = (rngState >>> 0) || 1
        commitRun(cur)
      },
      banRank: (rank: string) => {
        const cur = runRef.current
        if (!cur || cur.bannedRanks.includes(rank)) return
        cur.bannedRanks = [...cur.bannedRanks, rank]
        notify(`DEBUG · 已禁抽点数 ${rank}`)
        commitRun(cur)
      },
      banSuit: (suit: string) => {
        const cur = runRef.current
        if (!cur || cur.bannedSuits.includes(suit)) return
        cur.bannedSuits = [...cur.bannedSuits, suit]
        notify(`DEBUG · 已禁抽花色 ${suit}`)
        commitRun(cur)
      },
      jumpStage: (act, stage, phase = 'map') => {
        let cur = runRef.current
        if (!cur) {
          cur = createChallengeRun('ch_third_hand', 'gold_vault', 1)
        }
        closeStageSession()
        cur.act = act
        cur.stage = stage
        cur.selectedStage = cur.actStages[currentStageKey(cur)]
        cur.phase = phase
        if (phase === 'shop' && !cur.shop) cur.shop = generateShop(cur)
        if (phase === 'reward' && !cur.rewardOptions) {
          cur.rewardOptions = generateStageRewards(cur, cur.selectedStage)
        }
        commitRun(cur)
      },
      openShop: () => {
        const cur = runRef.current
        if (!cur) return
        closeStageSession()
        cur.shop = generateShop(cur)
        cur.phase = 'shop'
        commitRun(cur)
      },
      grantTableChips: (delta: number) => {
        sessionRef.current?.debugGrantChips(delta)
      },
      getEffectLog: () => sessionRef.current?.controller.getEffectLog() ?? [],
      injectTestEffectLog: (count?: number) => {
        if (!sessionRef.current) {
          notify('DEBUG · 请先进入肉鸽牌桌后再注入测试日志')
          return
        }
        sessionRef.current.debugInjectEffectLog(count)
        notify('DEBUG · 已向当前牌桌注入测试触发日志')
      },
      gildHoleCards: () => {
        const cur = runRef.current
        if (!cur) return
        const hole = sessionRef.current?.controller.human.cards ?? []
        const targets = hole.length
          ? hole
          : cur.deck.filter((c) => !cur.gildedCards.includes(c)).slice(-2)
        let added = 0
        for (const c of targets) {
          if (cur.deck.includes(c) && !cur.gildedCards.includes(c)) {
            cur.gildedCards = [...cur.gildedCards, c]
            added++
          }
        }
        commitRun(cur)
        sessionRef.current?.debugRefresh()
        notify(added ? `DEBUG · 已镀金 ${added} 张牌` : 'DEBUG · 目标牌已全部镀金')
      },
      unlockAllAscensions: () => {
        const next: ChallengeMetaProgress = {
          ...loadChallengeMeta(profile.name),
          maxUnlockedAscension: MAX_ASCENSION,
        }
        saveChallengeMeta(profile.name, next)
        setMeta(next)
        notify('DEBUG · 已解锁全部 1–5 阶位')
      },
    },
    [closeStageSession, commitRun, launchStageTable, notify, profile.name],
  )

  useEffect(() => {
    if (!debug || !debugApi) return
    const w = window as unknown as { __challengeDebug?: ChallengeDebugApi }
    w.__challengeDebug = debugApi
    return () => {
      if (w.__challengeDebug === debugApi) delete w.__challengeDebug
    }
  }, [debugApi])

  return {
    meta,
    savedRun,
    run,
    view,
    send,
    ops,
    debugApi,
    startNewRun,
    resumeSavedRun,
    abandonSavedRun,
    leaveToHome,
    enterStage,
    chooseRoute,
    resolveEvent,
    pickReward,
    nextStageFromShop,
    buyJoker: (idx: number) => runShopAction((r) => shopBuyJoker(r, idx), '招募小丑成功！'),
    upgradeJoker: (idx: number) => runShopAction((r) => shopUpgradeJoker(r, idx), '小丑鎏金觉醒成功！'),
    dismissJoker: (idx: number) => runShopAction((r) => shopDismissJoker(r, idx), '已解雇并返还黑金币'),
    buyRelic: (idx: number) => runShopAction((r) => shopBuyRelic(r, idx), '获得新秘技护符！'),
    sellRelic: (idx: number) => runShopAction((r) => shopSellRelic(r, idx), '已出售旧秘技并返还黑金'),
    buyItem: (idx: number) => runShopAction((r) => shopBuyItem(r, idx), '已装入老千道具袋！'),
    rerollShop: () => runShopAction((r) => shopReroll(r), '已刷新黑市货架'),
    banRank: (rank: string) => runShopAction((r) => shopBanRank(r, rank), `已设置单向禁抽点数 ${rank === 'T' ? '10' : rank}`),
    banSuit: (suit: string) => runShopAction((r) => shopBanSuit(r, suit), '已设置单向禁抽花色'),
    printCard: (card: Card) => runShopAction((r) => shopPrintCard(r, card), '印牌成功，副本仅你能抽到！'),
    addWild: () => runShopAction((r) => shopAddWild(r), '已塞入 1 张仅你能抽到的万能鬼牌 W★！'),
    tagCard: (card: Card, tag: ChallengeCardTag) =>
      runShopAction((r) => shopTagCard(r, card, tag), tag === 'dual_suit' ? '已贴上「双花色」附魔！' : '已贴上「浮动 ±1」附魔！'),
    trimCard: (card: Card) => runShopAction((r) => shopTrimCard(r, card), '已从牌库剔除卡牌'),
    purgeSuit: (suit: string) => runShopAction((r) => shopPurgeSuit(r, suit), '已提纯花色，剔除 3 张杂色牌'),
    gildCard: (card: Card) => runShopAction((r) => shopGildCard(r, card), '镀金成功！'),
    buyLife: () => runShopAction((r) => shopBuyLife(r), '火漆命重铸成功！'),
  }
}
