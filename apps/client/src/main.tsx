import { useEffect, useLayoutEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import {
  BookOpen,
  History as LogIcon,
  LogOut,
  Armchair,
  Coffee,
  Signal,
  ScrollText,
  TriangleAlert,
  WifiOff,
} from 'lucide-react'
import type { Profile, Session } from '@deveek/protocol'
import './fonts.css'
import './theme.css'
import './table.css'
import { Changelog, FloatingChips, Home, HomeDialog, PracticeDialog, type HomePage } from './Home'
import { Code, Lobby } from './Seats'
import { RebuyDialog } from './Rebuy'
import { Table } from './Table'
import { ThrowEffect } from './ThrowItems'
import { ChatHistoryDialog, ChatHistoryTool, EmoteTool } from './Emotes'
import { Felt, type FeltTheme } from './Felt'
import { Settings, SettingsTools, Leave, Rules, Diagnostics, type Preferences } from './Extras'
import { History, Leaderboard } from './History'
import { Tool, Suit } from './common'
import { AccountGate, cachedAvatar, saveAvatar } from './Login'
import { debug, endpoint, usePoker } from './network'
import { useWebUpdates, versionLabel } from './updates'
import { audio, listenForControls, warmButtonSound } from './sound'
import { useBackgroundMusic } from './music'
import { installMobileInputBridge } from './mobile-input'
import { musicPack, type TableMusic } from './music-tracks'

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
type Page = HomePage | 'practice' | 'settings' | 'history' | 'chat' | 'leaderboard' | 'rules' | 'leave' | 'rebuy' | 'away' | 'changelog'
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
  const [handMusic, setHandMusic] = useState<TableMusic>()
  const [room, setRoom] = useState<RoomScene>()
  const [canReload, setCanReload] = useState(false)
  const updates = useWebUpdates(canReload)
  useBackgroundMusic(prefs.sound && (prefs.music ?? true), musicPack(prefs.musicPack),
    handMusic, prefs.musicVolume, !!room)
  return (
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
    </div>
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
  const net = usePoker(notify, session, logout)
  const v = net.view
  const self = v?.players.find((p) => p.seat === v.me)
  const close = () => open(undefined)
  const openRebuy = () => open('rebuy')
  const playing = v && v.phase !== 'waiting' && v.phase !== 'draft'
  const latestChatId = v?.chat.at(-1)?.id ?? 0
  const unreadChat = v && page !== 'chat'
    ? v.chat.filter((m) => m.id > readChatId && m.playerId !== self?.id).length
    : 0
  const reconnect = net.status === 'reconnecting'
  const idle = !v && !page && (net.status === 'ready' || net.status === 'offline')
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
  }, [v?.code])
  useEffect(() => {
    if (page === 'chat' && latestChatId > readChatId) setReadChatId(latestChatId)
  }, [page, latestChatId, readChatId])
  const inRoom = !!v
  useLayoutEffect(() => {
    if (inRoom) setRoom({ playing: !!playing, rank: playing ? feltRank : -1 })
    return () => setRoom(undefined)
  }, [inRoom, playing, feltRank, setRoom])
  useEffect(() => {
    if (v?.actor === v?.me && v) {
      open((p) => (p === 'history' || p === 'chat' || p === 'rules' || p === 'rebuy' ? undefined : p))
    }
  }, [v?.actor, v?.turn])
  return (
    <>
      {v ? (
        <>
          {v.phase === 'waiting' || v.phase === 'draft' ? (
            <Lobby v={v} send={net.send} pending={net.pending} motion={prefs.motion} openRebuy={openRebuy} />
          ) : (
            <Table v={v} send={net.send} pending={net.pending} motion={prefs.motion} openRebuy={openRebuy}
              leavePractice={net.leave} coach={net.coach} onMusicChange={setHandMusic} onRankChange={setFeltRank} />
          )}
          {v.itemThrows?.map((event) => {
            const start = v.localThrowStarts?.[event.id]
            return start !== undefined ? (
              <ThrowEffect key={event.id} event={event} start={start} motion={prefs.motion} />
            ) : null
          })}
          <div className="room-tools">
            <Tool title="离开房间" icon={LogOut} action={() => open('leave')} />
            <Tool title={self?.away ? '回到座位' : '暂时离开座位'}
              icon={self?.away ? Armchair : Coffee} extra={self?.away ? 'green' : ''}
              disabled={net.pending.has('sitOut')}
              pending={net.pending.has('sitOut')}
              slow={net.pending.slow('sitOut')}
              action={() => {
                if (!self?.away && self?.status === 'playing' && v.phase !== 'result') open('away')
                else net.send({ op: 'sitOut', away: !self?.away })
              }} />
            {playing && <Code code={v.code} />}
          </div>
          <RebuyDialog key={v.code} v={v} send={net.send} pending={net.pending} notify={notify}
            visible={page === 'rebuy'} close={close} />
        </>
      ) : (
        <Home
          net={net}
          open={destination=>{
            if((destination==='create'||destination==='join')&&!endpoint()){
              remember(destination)
              open('settings')
            }else open(destination)
          }}
          profile={profile}
          motion={prefs.motion}
        />
      )}
      <nav className="tools">
        {v && !v.draft && <EmoteTool v={v} send={net.send} />}
        {v && <ChatHistoryTool unread={unreadChat} open={() => { setReadChatId(latestChatId); open('chat') }} />}
        {v && <Tool title="牌局记录" icon={LogIcon} action={() => open('history')} />}
        <Tool title="牌型速查" icon={BookOpen} action={() => open('rules')} />
        <SettingsTools prefs={prefs} change={change} open={() => open('settings')} />
      </nav>
      {!v && (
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
        <HomeDialog profile={profile} page={page} close={close} save={save} net={net} initialCode={invite} />
      )}
      {!v && page === 'practice' && <PracticeDialog close={close} profile={profile} net={net} />}
      {!v && page === 'changelog' && <Changelog close={close} updates={updates} />}
      {page === 'settings' && <Settings close={()=>{
        open(endpoint()?afterSettings:undefined)
        remember(undefined)
      }} prefs={prefs} change={change} showServer={!v} />}
      {page === 'history' && v && <History close={close} v={v} />}
      {page === 'chat' && v && <ChatHistoryDialog close={close} v={v} send={net.send} />}
      {page === 'leaderboard' && !v && <Leaderboard close={close} name={profile.name} />}
      {page === 'rules' && <Rules close={close} />}
      {(page === 'leave' || page === 'away') && v && (
        <Leave
          away={page === 'away'}
          practice={!v.code}
          close={close}
          leave={() => {
            if (page === 'away') net.send({ op: 'sitOut', away: true })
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
          page ? (document.querySelector('dialog[open]') ?? document.body) : document.body,
        )}
      {debug && <Diagnostics net={net} />}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<Root />)
