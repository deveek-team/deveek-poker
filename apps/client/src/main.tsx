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
  WifiOff,
} from 'lucide-react'
import type { Profile, Session } from '@deveek/protocol'
import './fonts.css'
import './theme.css'
import './table.css'
import { Changelog, Home, HomeDialog, PracticeDialog, type HomePage } from './Home'
import { Code, Lobby } from './Seats'
import { RebuyDialog } from './Rebuy'
import { Table } from './Table'
import { ThrowEffect } from './ThrowItems'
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
type Page = HomePage | 'practice' | 'settings' | 'history' | 'leaderboard' | 'rules' | 'leave' | 'rebuy' | 'away' | 'changelog'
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
  const [inRoom, setInRoom] = useState(false)
  const [canReload, setCanReload] = useState(false)
  useWebUpdates(canReload)
  useBackgroundMusic(prefs.sound && (prefs.music ?? true), musicPack(prefs.musicPack),
    handMusic, prefs.musicVolume, inRoom)
  return (
    <AccountGate prefs={prefs} change={change}>{(session, logout) => (
      <App
        session={session}
        logout={logout}
        setHandMusic={setHandMusic}
        setInRoom={setInRoom}
        setCanReload={setCanReload}
        prefs={prefs}
        change={change}
      />
    )}</AccountGate>
  )
}
function App({ session, logout, setHandMusic, setInRoom, setCanReload, prefs, change }: {
  session: Session
  logout: () => void
  setHandMusic: (music?: TableMusic) => void
  setInRoom: (active: boolean) => void
  setCanReload: (idle: boolean) => void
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
  const net = usePoker(notify, session, logout)
  const v = net.view
  const self = v?.players.find((p) => p.seat === v.me)
  const close = () => open(undefined)
  const openRebuy = () => open('rebuy')
  const playing = v && v.phase !== 'waiting' && v.phase !== 'draft'
  const reconnect = net.status === 'reconnecting'
  const idle = !v && !page && (net.status === 'ready' || net.status === 'offline')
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
  }, [v?.code])
  useEffect(() => {
    setInRoom(Boolean(v))
    return () => setInRoom(false)
  }, [Boolean(v), setInRoom])
  useEffect(() => {
    if (v?.actor === v?.me && v) open((p) => (p === 'history' || p === 'rules' || p === 'rebuy' ? undefined : p))
  }, [v?.actor, v?.turn])
  const game = (
    <div
      className={[
        'app', prefs.crt && 'crt', !prefs.motion && 'still', v && 'inside', playing && 'at-table',
      ].filter(Boolean).join(' ')}
    >
      <Felt motion={prefs.motion} quiet={!!v} rank={playing ? feltRank : -1} />
      {v ? (
        <>
          {v.phase === 'waiting' || v.phase === 'draft' ? (
            <Lobby v={v} send={net.send} pending={net.pending} motion={prefs.motion} openRebuy={openRebuy} />
          ) : (
            <Table v={v} send={net.send} pending={net.pending} motion={prefs.motion} openRebuy={openRebuy}
              leavePractice={net.leave} coach={net.coach} onMusicChange={setHandMusic} onRankChange={setFeltRank} />
          )}
          {v.itemThrow && v.localThrowStart !== undefined && (
            <ThrowEffect event={v.itemThrow} start={v.localThrowStart} motion={prefs.motion} />
          )}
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
            title="更新日志"
            aria-label={versionLabel + ' 更新日志'}
            aria-haspopup="dialog"
            onClick={() => open('changelog')}
          >
            <ScrollText size={16} />
            {versionLabel}
          </button>
        </footer>
      )}
      {!v && (page === 'join' || page === 'create' || page === 'profile') && (
        <HomeDialog profile={profile} page={page} close={close} save={save} net={net} initialCode={invite} />
      )}
      {!v && page === 'practice' && <PracticeDialog close={close} profile={profile} net={net} />}
      {!v && page === 'changelog' && <Changelog close={close} />}
      {page === 'settings' && <Settings close={()=>{
        open(endpoint()?afterSettings:undefined)
        remember(undefined)
      }} prefs={prefs} change={change} showServer={!v} />}
      {page === 'history' && v && <History close={close} v={v} />}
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
    </div>
  )
  return game
}
createRoot(document.getElementById('root')!).render(<Root />)
