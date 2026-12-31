import { useLayoutEffect, useRef } from 'react'
import type { Card, Command, Profile } from '@deveek/protocol'
import {
  ChallengeEntryDialog,
  ChallengeEventScreen,
  ChallengeMapScreen,
  ChallengeRewardScreen,
  ChallengeShopScreen,
  ChallengeSummaryScreen,
} from './ChallengeViews'
import type { ChallengeTableOps } from './challenge'
import type { ClientSnapshot } from './network'
import { useChallenge, type ChallengeDebugApi } from './useChallenge'

export interface ChallengeBridge {
  view?: ClientSnapshot
  inHub: boolean
  send: (cmd: Command) => void
  ops: ChallengeTableOps
  deck?: readonly Card[]
  leaveToHome: () => void
  debugApi?: ChallengeDebugApi
}

export default function ChallengeHost({
  profile,
  notify,
  entryOpen,
  closeEntry,
  openEntry,
  onBridge,
}: {
  profile: Profile
  notify: (msg: string) => void
  entryOpen: boolean
  closeEntry: () => void
  openEntry: () => void
  onBridge: (bridge: ChallengeBridge | undefined) => void
}) {
  const ch = useChallenge(profile, notify)
  const inHub = Boolean(ch.run && !ch.view)
  const latestRef = useRef(ch)
  latestRef.current = ch

  const stableActionsRef = useRef<{
    send: (cmd: Command) => void
    ops: ChallengeTableOps
    leaveToHome: () => void
  } | null>(null)
  if (!stableActionsRef.current) {
    stableActionsRef.current = {
      send: (cmd) => latestRef.current.send(cmd),
      leaveToHome: () => latestRef.current.leaveToHome(),
      ops: {
        useSquadSkill: (jokerId, target) => latestRef.current.ops.useSquadSkill(jokerId, target),
        resolvePendingSkill: (choice) => latestRef.current.ops.resolvePendingSkill(choice),
        useItem: (slot, target) => latestRef.current.ops.useItem(slot, target),
        setInspectPaused: (paused) => latestRef.current.ops.setInspectPaused(paused),
        proceedAfterStage: () => latestRef.current.ops.proceedAfterStage(),
        retryStage: () => latestRef.current.ops.retryStage(),
        abandonRun: () => latestRef.current.ops.abandonRun(),
      },
    }
  }

  useLayoutEffect(() => {
    const actions = stableActionsRef.current!
    onBridge({
      view: ch.view,
      inHub,
      send: actions.send,
      ops: actions.ops,
      deck: ch.run?.deck,
      leaveToHome: actions.leaveToHome,
      debugApi: ch.debugApi,
    })
  }, [ch.view, inHub, ch.run?.deck, ch.debugApi, onBridge])

  useLayoutEffect(() => () => onBridge(undefined), [onBridge])

  if (ch.view) return null

  if (ch.run) {
    if (ch.run.phase === 'map') {
      return (
        <ChallengeMapScreen
          run={ch.run}
          onChooseRoute={ch.chooseRoute}
          onEnterStage={ch.enterStage}
          onLeave={ch.leaveToHome}
        />
      )
    }
    if (ch.run.phase === 'reward') {
      return (
        <ChallengeRewardScreen
          run={ch.run}
          onPickReward={ch.pickReward}
          onLeave={ch.leaveToHome}
        />
      )
    }
    if (ch.run.phase === 'shop') {
      return (
        <ChallengeShopScreen
          run={ch.run}
          onBuyJoker={ch.buyJoker}
          onUpgradeJoker={ch.upgradeJoker}
          onDismissJoker={ch.dismissJoker}
          onBuyRelic={ch.buyRelic}
          onSellRelic={ch.sellRelic}
          onBuyItem={ch.buyItem}
          onReroll={ch.rerollShop}
          onBanRank={ch.banRank}
          onBanSuit={ch.banSuit}
          onPrintCard={ch.printCard}
          onAddWild={ch.addWild}
          onTagCard={ch.tagCard}
          onTrimCard={ch.trimCard}
          onPurgeSuit={ch.purgeSuit}
          onGildCard={ch.gildCard}
          onBuyLife={ch.buyLife}
          onNextStage={ch.nextStageFromShop}
          onLeave={ch.leaveToHome}
        />
      )
    }
    if (ch.run.phase === 'event') {
      return (
        <ChallengeEventScreen
          run={ch.run}
          onChoose={ch.resolveEvent}
          onLeave={ch.leaveToHome}
        />
      )
    }
    return (
      <ChallengeSummaryScreen
        run={ch.run}
        meta={ch.meta}
        onPlayAgain={() => {
          ch.leaveToHome()
          openEntry()
        }}
        onLeave={ch.leaveToHome}
      />
    )
  }

  if (entryOpen) {
    return (
      <ChallengeEntryDialog
        meta={ch.meta}
        savedRun={ch.savedRun}
        close={closeEntry}
        onStartNew={(asc, jokerId, blessing, seed) => {
          ch.startNewRun(asc, jokerId, blessing, seed)
          closeEntry()
        }}
        onResume={() => {
          ch.resumeSavedRun()
          closeEntry()
        }}
        onAbandonSaved={ch.abandonSavedRun}
      />
    )
  }

  return null
}
