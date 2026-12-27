import { useEffect, useLayoutEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import {
  BookOpen,
  ClipboardList,
  History as LogIcon,
  LogOut,
  Armchair,
  Coffee,
  Flag,
  Signal,
  ScrollText,
  TriangleAlert,
  WifiOff,
} from 'lucide-react'
import type { Profile, Session } from '@deveek/protocol'
import './fonts.css'
import './theme.css'
import './table.css'
import { Changelog, FloatingChips, Home, HomeDialog, type HomePage } from './Home'
import { Code, Lobby } from './Seats'
import { RebuyDialog } from './Rebuy'
import { Table } from './Table'
import { ThrowEffect } from './ThrowItems'
import { ChatHistoryDialog, ChatHistoryTool, EmoteTool } from './Emotes'
import { Felt, type FeltTheme } from './Felt'
import { Settings, SettingsTools, Leave, Rules, Diagnostics, type Preferences } from './Extras'
import { handRankOf } from './hand-effects'
import { History, Leaderboard } from './History'
import { Tool, Suit } from './common'
import { AccountGate, cachedAvatar, saveAvatar } from './Login'
import { debug, emptyPending, endpoint, usePoker } from './network'
import { useChallenge } from './useChallenge'
import {
  ChallengeEntryDialog,
  ChallengeEventScreen,
  ChallengeMapScreen,
  ChallengeRewardScreen,
  ChallengeShopScreen,
  ChallengeSummaryScreen,
} from './ChallengeViews'
import { useWebUpdates, versionLabel } from './updates'
import { audio, listenForControls, warmButtonSound } from './sound'
import { useBackgroundMusic } from './music'
import { installMobileInputBridge } from './mobile-input'
import { musicPack, type TableMusic } from './music-tracks'
import { CardBackContext, cardBack, preloadCardBacks } from './card-backs'
import { TooltipViewport } from './Tooltip'

function useSaved<T>(key: string, initial: T): [T, (value: T) => void] {
  const [v, set] = useState<T>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? 'null') ?? initial
    } catch {
      return initial
    }
  })
  useEffect(() => localStorage.setItem(key, JSON.stringify(v)), [key, v])
  return [v, set]
}
type Page = HomePage | 'challenge' | 'settings' | 'history' | 'chat' | 'leaderboard' | 'rules' | 'leave' | 'rebuy' | 'away' | 'changelog'
type RoomScene = { playing: boolean; rank: FeltTheme }
const invite = new URLSearchParams(location.search).get('room') || ''
function Root() {
  const [prefs, change] = useSaved<Preferences>('poker-prefs', {
    motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
    crt: true,
    sound: true,
    music: true,
  })
  useLayoutEffect(() => {
    audio(prefs.sound, prefs.volume, prefs.effectsVolume)
  }, [prefs.sound, prefs.volume, prefs.effectsVolume])
  useEffect(listenForControls, [])
  useEffect(installMobileInputBridge, [])
  useEffect(preloadCardBacks, [])
  const [handMusic, setHandMusic] = useState<TableMusic>()
  const [room, setRoom] = useState<RoomScene>()
  const [canReload, setCanReload] = useState(false)
  const updates = useWebUpdates(canReload)
  useBackgroundMusic(prefs.sound && (prefs.music ?? true), musicPack(prefs.musicPack),
    handMusic, prefs.musicVolume, !!room)
  return (
    <CardBackContext.Provider value={cardBack(prefs.cardBack)}>
      <div className={[
        'app', prefs.crt && 'crt', !prefs.motion && 'still', room && 'inside', room?.playing && 'at-table',
      ].filter(Boolean).join(' ')}>
        <Felt motion={prefs.motion} quiet={!!room} rank={room?.rank ?? -1} />
        {!room && <FloatingChips />}
        <AccountGate prefs={prefs} change={change}>{(session, logout) => (
          <App
            session={session}
            logout={logout}
            setHandMusic={setHandMusic}
            setRoom={setRoom}
            setCanReload={setCanReload}
            updates={updates}
            prefs={prefs}
            change={change}
          />
        )}</AccountGate>
        <TooltipViewport />
      </div>
    </CardBackContext.Provider>
  )
}
function App({ session, logout, setHandMusic, setRoom, setCanReload, updates, prefs, change }: {
  session: Session
  logout: () => void
  setHandMusic: (music?: TableMusic) => void
  setRoom: (room?: RoomScene) => void
  setCanReload: (idle: boolean) => void
  updates: ReturnType<typeof useWebUpdates>
  prefs: Preferences
  change: (prefs: Preferences) => void
}) {
  const [joker, setJoker] = useState(() => cachedAvatar(session.name))
  const profile = { name: session.name, joker }
  const save = (p: Profile) => {
    setJoker(p.joker)
    void saveAvatar(session, p.joker).catch(() => notify('头像已保存在本机，下次登录时同步'))
  }
  const [page, open] = useState<Page | undefined>(/^\d{6}$/.test(invite) ? 'join' : undefined)
  const [notice, notify] = useState('')
  const [feltRank, setFeltRank] = useState<FeltTheme>(-1)
  const [afterSettings, remember]=useState<HomePage>()
  const [readChatId, setReadChatId] = useState(0)
  const [effectLogOpen, setEffectLogOpen] = useState(false)
  const [summaryDismissed, dismissSummary] = useState(false)
  const net = usePoker(notify, session, logout, profile)
  const ch = useChallenge(profile, notify)
  const isChallengeTable = Boolean(ch.view)
  const inChallengeHub = Boolean(ch.run && !ch.view)
  const v = ch.view ?? net.view
  const isSuperTable = !isChallengeTable && v?.rules.mode === 'skills'
  const activeSend = isChallengeTable ? ch.send : net.send
  const activePending = isChallengeTable ? emptyPending : net.pending
  const self = v?.players.find((p) => p.seat === v.me)
  const close = () => open(undefined)
  const toolOpen = page === 'history' || page === 'chat' || page === 'rules'
  const showEffects = effectLogOpen && !toolOpen
  const toggleTool = (tool: 'history' | 'chat' | 'rules') => open(page === tool ? undefined : tool)
  const openRebuy = () => open('rebuy')
  const playing = v && v.phase !== 'waiting' && v.phase !== 'draft'
  const finalHand = !!v?.settleAfterHand
  const summary = finalHand && v?.phase === 'result'
  const settleLabel = summary ? '查看结算' : finalHand ? '取消结算' : '结算'
  useEffect(() => {
    if (!summary) dismissSummary(false)
  }, [summary, v?.code, v?.sessionKey])
  const latestChatId = v?.chat.at(-1)?.id ?? 0
  const unreadChat = v && page !== 'chat'
    ? v.chat.filter((m) => m.id > readChatId && m.playerId !== self?.id).length
    : 0
  const reconnect = net.status === 'reconnecting'
  const idle = !v && !inChallengeHub && !page && (net.status === 'ready' || net.status === 'offline')
  const updateFailed = updates?.status === 'failed' || updates?.status === 'repairFailed'
  useEffect(() => {
    setCanReload(idle)
    return () => setCanReload(false)
  }, [idle, setCanReload])
  useEffect(() => {
    if (v?.code) warmButtonSound()
  }, [Boolean(v?.code)])
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => notify(''), 3400)
      return () => clearTimeout(t)
    }
  }, [notice])
  useEffect(() => {
    if (v) close()
    setReadChatId(v?.chat.at(-1)?.id ?? 0)
  }, [v?.code, v?.sessionKey])
  useLayoutEffect(() => {
    setEffectLogOpen(isChallengeTable || isSuperTable)
  }, [isChallengeTable, isSuperTable, v?.code, v?.sessionKey])
  useEffect(() => {
    if (page === 'chat' && latestChatId > readChatId) setReadChatId(latestChatId)
  }, [page, latestChatId, readChatId])
  const inRoom = Boolean(v || inChallengeHub)
  useLayoutEffect(() => {
    if (inRoom) setRoom({ playing: !!playing, rank: playing ? feltRank : -1 })
    return () => setRoom(undefined)
  }, [inRoom, playing, feltRank, setRoom])
  useEffect(() => {
    if (v?.actor === v?.me && v) {
      open((p) => (p === 'rebuy' ? undefined : p))
    }
  }, [v?.actor, v?.turn])
  return (
    <>
      {v ? (
        <>
          {v.phase === 'waiting' || v.phase === 'draft' ? (
            <Lobby
              key={'lobby-' + (v.code || (isChallengeTable ? 'challenge-' : 'practice-') + v.sessionKey)}
              v={v}
              send={activeSend}
              pending={activePending}
              motion={prefs.motion}
              openRebuy={openRebuy}
            />
          ) : (
            <Table
              key={'table-' + (v.code || (isChallengeTable ? 'challenge-' : 'practice-') + v.sessionKey)}
              v={v}
              send={activeSend}
              pending={activePending}
              motion={prefs.motion}
              openRebuy={openRebuy}
              leavePractice={isChallengeTable ? ch.leaveToHome : net.leave}
              restartPractice={isChallengeTable ? undefined : net.restartPractice}
              coach={isChallengeTable ? undefined : net.coach}
              challengeOps={isChallengeTable ? ch.ops : undefined}
              challengeDeck={isChallengeTable ? ch.run?.deck : undefined}
              effectLogOpen={showEffects}
              onCloseEffectLog={() => setEffectLogOpen(false)}
              summaryDismissed={summaryDismissed}
              onCloseSummary={() => dismissSummary(true)}
              onMusicChange={setHandMusic}
              onRankChange={setFeltRank}
            />
          )}
          {v.itemThrows?.map((event) => {
            const start = v.localThrowStarts?.[event.id]
            return start !== undefined ? (
              <ThrowEffect key={event.id} event={event} start={start} motion={prefs.motion} />
            ) : null
          })}
          <div className="room-tools">
            <Tool title="离开房间" icon={LogOut} action={() => open('leave')} />
            {!isChallengeTable && (
              <Tool title={self?.away ? '回到座位' : '暂时离开座位'}
                icon={self?.away ? Armchair : Coffee} extra={self?.away ? 'green' : ''}
                disabled={activePending.has('sitOut') || Boolean(v.practiceOutcome)}
                pending={activePending.has('sitOut')}
                slow={activePending.slow('sitOut')}
                action={() => {
                  if (!self?.away && self?.status === 'playing' && v.phase !== 'result') open('away')
                  else activeSend({ op: 'sitOut', away: !self?.away })
                }} />
            )}
            {playing && !isChallengeTable && (v.host === v.me || finalHand) && (
              <button type="button"
                className={'block settlement-tool ' + (finalHand ? 'orange' : 'slate')}
                aria-label={v.host !== v.me && !summary ? '本手后结算' : settleLabel}
                title={summary ? '查看结算' : finalHand ? (v.host === v.me ? '取消结算' : '本手后结算') : '本手结束后结算'}
                disabled={!summary && (v.host !== v.me || activePending.has('room'))}
                data-pending={activePending.is('room', 'settleAfterHand') || undefined}
                onClick={() => {
                  if (summary) dismissSummary(false)
                  else activeSend({ op: 'settleAfterHand', hand: v.hand, enabled: !finalHand })
                }}>
                <Flag aria-hidden="true" />
                <span>{v.host !== v.me && !summary ? '本手后结算' : settleLabel}</span>
              </button>
            )}
            {playing && <Code code={v.code} challenge={isChallengeTable} superMode={isSuperTable} />}
          </div>
          {v.code && (
            <RebuyDialog key={'rebuy-' + v.code} v={v} send={activeSend} pending={activePending} notify={notify}
              visible={page === 'rebuy'} close={close} />
          )}
        </>
      ) : ch.run ? (
        ch.run.phase === 'map' ? (
          <ChallengeMapScreen
            run={ch.run}
            onChooseRoute={ch.chooseRoute}
            onEnterStage={ch.enterStage}
            onLeave={ch.leaveToHome}
          />
        ) : ch.run.phase === 'reward' ? (
          <ChallengeRewardScreen
            run={ch.run}
            onPickReward={ch.pickReward}
            onLeave={ch.leaveToHome}
          />
        ) : ch.run.phase === 'shop' ? (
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
        ) : ch.run.phase === 'event' ? (
          <ChallengeEventScreen
            run={ch.run}
            onChoose={ch.resolveEvent}
            onLeave={ch.leaveToHome}
          />
        ) : (
          <ChallengeSummaryScreen
            run={ch.run}
            meta={ch.meta}
            onPlayAgain={() => {
              ch.leaveToHome()
              open('challenge')
            }}
            onLeave={ch.leaveToHome}
          />
        )
      ) : (
        <Home
          net={net}
          open={destination=>{
            if(destination==='join'&&!endpoint()){
              remember(destination)
              open('settings')
            }else open(destination)
          }}
          profile={profile}
          motion={prefs.motion}
        />
      )}
      <nav className="tools">
        {playing && (
          <Tool
            label="触发日志"
            title={showEffects ? '收起技能与道具触发日志' : '展开技能与道具触发日志'}
            icon={ClipboardList}
            extra={showEffects ? 'purple' : ''}
            pressed={showEffects}
            action={() => {
              if (toolOpen) close()
              setEffectLogOpen(!showEffects)
            }}
          />
        )}
        {v && !v.draft && <EmoteTool v={v} send={activeSend} />}
        {v && <ChatHistoryTool unread={unreadChat} pressed={page === 'chat'} open={() => toggleTool('chat')} />}
        {v && <Tool title="牌局记录" icon={LogIcon} pressed={page === 'history'} action={() => toggleTool('history')} />}
        <Tool title="牌型速查" icon={BookOpen} pressed={page === 'rules'} action={() => toggleTool('rules')} />
        <SettingsTools prefs={prefs} change={change} open={() => open('settings')} />
      </nav>
      {!v && !inChallengeHub && (
        <footer>
          <span className={net.status === 'ready' ? 'online' : 'offline'}>
            {net.status === 'ready' ? (
              <>
                <Signal />
                已连接
              </>
            ) : net.status === 'offline' ? (
              <>
                <WifiOff />
                未连接
              </>
            ) : (
              '连接中…'
            )}
          </span>
          <div className="suits">
            {[...'shcd'].map((s) => (
              <Suit key={s} s={s} />
            ))}
          </div>
          <button
            className="version"
            title={updateFailed ? '更新失败，点此重试' : '更新日志'}
            aria-label={versionLabel + ' 更新日志' + (updateFailed ? ' 更新失败' : '')}
            aria-haspopup="dialog"
            onClick={() => open('changelog')}
          >
            {updateFailed ? <TriangleAlert size={18} color="var(--gold)" /> : <ScrollText size={16} />}
            {versionLabel}
          </button>
        </footer>
      )}
      {!v && (page === 'join' || page === 'create' || page === 'profile') && (
        <HomeDialog
          profile={profile}
          page={page}
          close={close}
          save={save}
          net={net}
          initialCode={invite}
          openServerSettings={() => {
            remember('create')
            open('settings')
          }}
        />
      )}
      {!v && !inChallengeHub && page === 'challenge' && (
        <ChallengeEntryDialog
          meta={ch.meta}
          savedRun={ch.savedRun}
          close={close}
          onStartNew={(asc, jokerId, blessing, seed) => {
            ch.startNewRun(asc, jokerId, blessing, seed)
            close()
          }}
          onResume={() => {
            ch.resumeSavedRun()
            close()
          }}
          onAbandonSaved={ch.abandonSavedRun}
        />
      )}
      {!v && !inChallengeHub && page === 'changelog' && <Changelog close={close} updates={updates} />}
      {page === 'settings' && <Settings close={()=>{
        open(endpoint()?afterSettings:undefined)
        remember(undefined)
      }} prefs={prefs} change={change} showServer={!v && !inChallengeHub} />}
      {page === 'history' && v && <History close={close} v={v} />}
      {page === 'chat' && v && <ChatHistoryDialog close={close} v={v} send={activeSend} />}
      {page === 'leaderboard' && !v && !inChallengeHub && <Leaderboard close={close} name={profile.name} />}
      {page === 'rules' && (
        <Rules
          close={close}
          motion={prefs.motion}
          currentRank={
            playing && self && self.status !== 'folded' && self.status !== 'waiting'
              ? handRankOf(self, v.ownBestCards)
              : -1
          }
        />
      )}
      {(page === 'leave' || page === 'away') && v && (
        <Leave
          away={page === 'away'}
          practice={!v.code}
          challenge={isChallengeTable}
          close={close}
          leave={() => {
            if (page === 'away') activeSend({ op: 'sitOut', away: true })
            else if (isChallengeTable) ch.leaveToHome()
            else net.leave()
            close()
          }}
        />
      )}
      {reconnect && (
        <div className="connecting">
          正在恢复座位…
          <button className="block" onClick={net.leave}>
            返回大厅
          </button>
        </div>
      )}
      {notice &&
        createPortal(
          <div className={'toast' + (playing && !page ? ' at-table' : '')} role="alert">
            {notice}
          </div>,
          document.querySelector('dialog:modal') ?? document.body,
        )}
      {debug && <Diagnostics net={net} challengeDebug={ch.debugApi} />}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<Root />)
