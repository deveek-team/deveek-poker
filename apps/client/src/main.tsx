import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import {
  BookOpen,
  RefreshCw,
  ScrollText,
  Signal,
  TriangleAlert,
  WifiOff,
} from 'lucide-react'
import type { JokerId, Profile, Session } from '@deveek/protocol'
import './fonts.css'
import './theme.css'
import { FloatingChips, Home, HomeDialog, type HomePage } from './Home'
import { Felt, type FeltTheme } from './Felt'
import { SettingsTools, type Preferences } from './SettingsTools'
import { handRankOf } from './hand-effects'
import { Tool, Suit } from './common'
import { AccountGate, cachedAvatar, saveAvatar } from './Login'
import { debug, emptyPending, endpoint, usePoker } from './network'
import { consumeUpdateTransition, useWebUpdates, versionLabel } from './updates'
import { audio, listenForControls, warmButtonSound } from './sound'
import { useBackgroundMusic } from './music'
import { installMobileInputBridge } from './mobile-input'
import { musicPack, type TableMusic } from './music-tracks'
import { CardBackContext, cardBack, preloadCardBacks } from './card-backs'
import { TooltipViewport } from './Tooltip'
import type { ChallengeBridge } from './ChallengeHost'

const LazyRoomView = lazy(() => import('./RoomView'))
const LazyChallengeHost = lazy(() => import('./ChallengeHost'))
const LazyChangelog = lazy(() => import('./ChangelogDialog'))
const LazySettings = lazy(() => import('./Settings').then((m) => ({ default: m.Settings })))
const LazyRules = lazy(() => import('./Rules').then((m) => ({ default: m.Rules })))
const LazyLeaderboard = lazy(() => import('./History').then((m) => ({ default: m.Leaderboard })))
const LazyDiagnostics = lazy(() => import('./Extras').then((m) => ({ default: m.Diagnostics })))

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
const previewLeaderboard = import.meta.env.DEV && new URLSearchParams(location.search).get('leaderboard') === 'demo'
const compactHeight = matchMedia('(max-height: 560px)')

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
  const [enteringFromUpdate, setEnteringFromUpdate] = useState(() => consumeUpdateTransition())
  const updates = useWebUpdates(canReload, prefs.motion)
  useEffect(() => {
    if (!enteringFromUpdate) return
    if (!prefs.motion) {
      setEnteringFromUpdate(false)
      return
    }
    const timer = window.setTimeout(() => setEnteringFromUpdate(false), 300)
    return () => clearTimeout(timer)
  }, [enteringFromUpdate, prefs.motion])
  useBackgroundMusic(prefs.sound && (prefs.music ?? true), musicPack(prefs.musicPack),
    handMusic, prefs.musicVolume, !!room)
  const applyingUpdate = updates?.status === 'applying'
  return (
    <CardBackContext.Provider value={cardBack(prefs.cardBack)}>
      <div className={[
        'app', prefs.crt && 'crt', !prefs.motion && 'still', room && 'inside', room?.playing && 'at-table',
      ].filter(Boolean).join(' ')}>
        <Felt motion={prefs.motion} quiet={!!room} rank={room?.rank ?? -1} />
        {!room && <FloatingChips />}
        <AccountGate prefs={prefs} change={change}>{(session, logout, syncedJoker) => (
          <App
            session={session}
            logout={logout}
            syncedJoker={syncedJoker}
            setHandMusic={setHandMusic}
            setRoom={setRoom}
            setCanReload={setCanReload}
            updates={updates}
            prefs={prefs}
            change={change}
          />
        )}</AccountGate>
        <TooltipViewport />
        {applyingUpdate ? (
          <div className="update-curtain is-entering" role="status" aria-live="polite">
            <span className="update-curtain-badge">
              <RefreshCw size={18} className="spin" aria-hidden="true" />
              {updates?.applyingKind === 'repair' ? '正在重新加载…' : '正在更新新版本…'}
            </span>
          </div>
        ) : enteringFromUpdate ? (
          <div className="update-curtain is-leaving" aria-hidden="true" />
        ) : null}
      </div>
    </CardBackContext.Provider>
  )
}

function App({ session, logout, syncedJoker, setHandMusic, setRoom, setCanReload, updates, prefs, change }: {
  session: Session
  logout: () => void
  syncedJoker?: JokerId
  setHandMusic: (music?: TableMusic) => void
  setRoom: (room?: RoomScene) => void
  setCanReload: (idle: boolean) => void
  updates: ReturnType<typeof useWebUpdates>
  prefs: Preferences
  change: (prefs: Preferences) => void
}) {
  const [joker, setJoker] = useState(() => cachedAvatar(session.name))
  useEffect(() => {
    if (syncedJoker) setJoker(syncedJoker)
  }, [syncedJoker])
  const profile: Profile = { name: session.name, joker }
  const save = (p: Profile) => {
    setJoker(p.joker)
    void saveAvatar(session, p.joker).catch(() => notify('头像已保存在本机，下次登录时同步'))
  }
  const [page, open] = useState<Page | undefined>(/^\d{6}$/.test(invite) ? 'join' : previewLeaderboard ? 'leaderboard' : undefined)
  const [notice, notify] = useState('')
  const [feltRank, setFeltRank] = useState<FeltTheme>(-1)
  const [afterSettings, remember] = useState<HomePage>()
  const [challengeMounted, setChallengeMounted] = useState(() => debug)
  const [challenge, setChallenge] = useState<ChallengeBridge>()
  const net = usePoker(notify, session, logout, profile)
  const isChallengeTable = Boolean(challenge?.view)
  const inChallengeHub = Boolean(challenge?.inHub)
  const v = challenge?.view ?? net.view
  const isSuperTable = !isChallengeTable && v?.rules.mode === 'skills'
  const activeSend = isChallengeTable && challenge ? challenge.send : net.send
  const activePending = isChallengeTable ? emptyPending : net.pending
  const self = v?.players.find((p) => p.seat === v.me)
  const close = () => open(undefined)
  const playing = Boolean(v && v.phase !== 'waiting' && v.phase !== 'draft')
  const [compact, setCompact] = useState(compactHeight.matches)

  useLayoutEffect(() => {
    const sync = () => setCompact(compactHeight.matches)
    compactHeight.addEventListener('change', sync)
    return () => compactHeight.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    if (page === 'challenge' && !challengeMounted) setChallengeMounted(true)
  }, [page, challengeMounted])

  // Warm the room/table chunk quietly once the user reaches Home so joining or starting feels instant.
  useEffect(() => {
    if (v || inChallengeHub) return
    const prefetch = () => { void import('./RoomView') }
    let idleId: number | undefined
    const timer = globalThis.setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(prefetch, { timeout: 1500 })
      } else {
        prefetch()
      }
    }, 800)
    return () => {
      clearTimeout(timer)
      if (idleId !== undefined && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId)
      }
    }
  }, [v, inChallengeHub])

  const reconnect = net.status === 'reconnecting'
  const idle = !v && !inChallengeHub && !page && (net.status === 'ready' || net.status === 'offline')
  const updateFailed = updates?.status === 'failed' || updates?.status === 'repairFailed'
  const updateReady = updates?.status === 'ready' || updates?.status === 'repaired'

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
  }, [v?.code, v?.sessionKey])

  const inRoom = Boolean(v || inChallengeHub)
  useLayoutEffect(() => {
    if (inRoom) setRoom({ playing, rank: playing ? feltRank : -1 })
    return () => setRoom(undefined)
  }, [inRoom, playing, feltRank, setRoom])

  useEffect(() => {
    if (v?.actor === v?.me && v) {
      open((p) => (p === 'rebuy' ? undefined : p))
    }
  }, [v?.actor, v?.turn])

  const toggleRules = () => open(page === 'rules' ? undefined : 'rules')

  return (
    <>
      {v ? (
        <Suspense fallback={null}>
          <LazyRoomView
            v={v}
            isChallengeTable={isChallengeTable}
            isSuperTable={isSuperTable}
            activeSend={activeSend}
            activePending={activePending}
            prefs={prefs}
            change={change}
            page={page}
            open={open}
            close={close}
            notify={notify}
            leavePractice={isChallengeTable && challenge ? challenge.leaveToHome : net.leave}
            restartPractice={isChallengeTable ? undefined : net.restartPractice}
            coach={isChallengeTable ? undefined : net.coach}
            challengeOps={isChallengeTable ? challenge?.ops : undefined}
            challengeDeck={isChallengeTable ? challenge?.deck : undefined}
            setHandMusic={setHandMusic}
            setFeltRank={setFeltRank}
            compact={compact}
          />
        </Suspense>
      ) : !inChallengeHub ? (
        <Home
          net={net}
          open={(destination) => {
            if (destination === 'join' && !endpoint()) {
              remember(destination)
              open('settings')
            } else {
              if (destination === 'challenge') setChallengeMounted(true)
              open(destination)
            }
          }}
          profile={profile}
          motion={prefs.motion}
        />
      ) : null}
      {challengeMounted && (
        <Suspense fallback={null}>
          <LazyChallengeHost
            profile={profile}
            notify={notify}
            entryOpen={!v && !inChallengeHub && page === 'challenge'}
            closeEntry={close}
            openEntry={() => open('challenge')}
            onBridge={setChallenge}
          />
        </Suspense>
      )}
      {!v && (
        <nav className="tools">
          <Tool title="牌型速查" icon={BookOpen} pressed={page === 'rules'} action={toggleRules} />
          <SettingsTools prefs={prefs} change={change} open={() => open('settings')} />
        </nav>
      )}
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
          <div className="footer-right">
            {updateReady && updates && page !== 'changelog' && (
              <button
                type="button"
                className="block green update-pill"
                onClick={updates.apply}
                aria-label={updates.status === 'repaired' ? '缓存已修复，重新加载' : '新版本已就绪，点击更新'}
              >
                <RefreshCw size={14} aria-hidden="true" />
                {updates.status === 'repaired' ? '重新加载' : '更新新版'}
              </button>
            )}
            <button
              className="version"
              title={updateFailed ? '更新失败，点此重试' : updateReady ? '新版本已就绪，点此查看更新日志' : '更新日志'}
              aria-label={versionLabel + ' 更新日志' + (updateFailed ? ' 更新失败' : updateReady ? ' 有新版本' : '')}
              aria-haspopup="dialog"
              onClick={() => open('changelog')}
            >
              {updateFailed ? <TriangleAlert size={18} color="var(--gold)" /> : <ScrollText size={16} />}
              {versionLabel}
            </button>
          </div>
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
      {!v && !inChallengeHub && page === 'changelog' && (
        <Suspense fallback={null}>
          <LazyChangelog close={close} updates={updates} />
        </Suspense>
      )}
      {page === 'settings' && (
        <Suspense fallback={null}>
          <LazySettings close={() => {
            open(endpoint() ? afterSettings : undefined)
            remember(undefined)
          }} prefs={prefs} change={change} showServer={!v && !inChallengeHub} />
        </Suspense>
      )}
      {page === 'leaderboard' && !v && !inChallengeHub && (
        <Suspense fallback={null}>
          <LazyLeaderboard close={close} name={profile.name} />
        </Suspense>
      )}
      {page === 'rules' && (
        <Suspense fallback={null}>
          <LazyRules
            close={close}
            motion={prefs.motion}
            currentRank={
              playing && self && self.status !== 'folded' && self.status !== 'waiting'
                ? handRankOf(self, v!.ownBestCards)
                : -1
            }
          />
        </Suspense>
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
      {debug && (
        <Suspense fallback={null}>
          <LazyDiagnostics net={net} challengeDebug={challenge?.debugApi} />
        </Suspense>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<Root />)
