import { useState } from 'react'
import { Activity, AudioLines, Check, LogOut, Monitor, Move, Music2, Server, Settings as Gear, Volume2, VolumeX, WifiOff } from 'lucide-react'
import { EMPTY_ROOM_MINUTES, HAND_NAMES } from '@deveek/protocol'
import { Modal, Suit, Tool } from './common'
import { endpoint, lanDebug,native, parseEndpoint,type Network } from './network'
import { tableTheme, tableThemes, type TableTheme } from './music-tracks'
import { previewEffects } from './sound'

export interface Preferences {
  sound: boolean
  volume?: number
  effectsVolume?: number
  musicVolume?: number
  music?: boolean
  theme?: TableTheme
  crt: boolean
  motion: boolean
}
export type PreferenceProps = { prefs: Preferences, change: (prefs: Preferences) => void }

export function SettingsTools({ prefs, change, open }: PreferenceProps & { open: () => void }) {
  return <>
    <Tool title={prefs.sound ? '静音' : '开启声音'} icon={prefs.sound ? Volume2 : VolumeX}
      action={() => change({ ...prefs, sound: !prefs.sound })} />
    <Tool title="游戏设置" icon={Gear} action={open} />
  </>
}

export function Settings({
  prefs,
  change,
  close,
  showServer,
}: PreferenceProps & {
  close: () => void
  showServer?: boolean
}) {
  return (
    <Modal title="游戏设置" close={close} className="settings">
      <div className="volumes">
        {([
          ['volume', '总音量', Volume2],
          ['effectsVolume', '音效音量', AudioLines],
          ['musicVolume', '音乐音量', Music2],
        ] as const).map(([key, label, Icon]) => {
          const level = key === 'volume' && !prefs.sound ? 0 : prefs[key] ?? 100
          return (
            <label key={key} className="volume-setting">
              <Icon />
              {label}
              <input
                type="range"
                min="0"
                max="100"
                value={level}
                aria-valuetext={`${level}%`}
                onChange={(e) => {
                  const value = e.currentTarget.valueAsNumber
                  if (key === 'volume') change({ ...prefs, sound: value > 0, volume: value || prefs.volume })
                  else change({ ...prefs, [key]: value })
                  if (key === 'effectsVolume') queueMicrotask(previewEffects)
                }}
              />
              <span aria-hidden="true">{level}%</span>
            </label>
          )
        })}
      </div>
      <div className="settings-switches">
      {(
        [
          ['sound', '游戏声音', AudioLines],
          ['music', '背景音乐', Music2],
          ['crt', 'CRT 扫描线', Monitor],
          ['motion', '动态效果', Move],
        ] as const
      ).map(([key, label, Icon]) => {
        const checked = prefs[key] ?? true
        return (
          <label key={key} className="setting">
            <Icon />
            {label}
            <input
              type="checkbox"
              role="switch"
              checked={checked}
              onChange={() => change({ ...prefs, [key]: !checked })}
            />
          </label>
        )
      })}
      </div>
      <label className="setting">
        <Music2 />
        常规曲目
        <select
          value={tableTheme(prefs.theme)}
          onChange={(e) => change({ ...prefs, theme: tableTheme(e.target.value) })}
        >
          {tableThemes.map(({ track, name }) => <option key={track} value={track}>{name}</option>)}
        </select>
      </label>
      {showServer && <ServerForm close={close} />}
    </Modal>
  )
}

export function ServerForm({close}: {close: () => void}) {
  const [url, setUrl] = useState(endpoint())
  const [error, setError] = useState('')
  return (
  <form
    className="endpoint"
    onSubmit={(e) => {
      e.preventDefault()
      const previous = endpoint()
      try {
        if (url.trim()) {
          localStorage.setItem('poker-server',parseEndpoint(url))
        } else localStorage.removeItem('poker-server')
        if (previous !== endpoint()) location.reload()
        else close()
      } catch {
        setError(lanDebug?'请输入 HTTPS 或本地局域网地址':native?'请输入 HTTPS 服务器地址':'请输入有效的 HTTP 或 HTTPS 地址')
      }
    }}
  >
    <label className="subhead" htmlFor="server">
      <Server />
      服务器
    </label>
    <div>
      <input
        autoComplete="off"
        type="url"
        id="server"
        value={url}
        placeholder={lanDebug?'http://192.168.1.8:8080':native ? 'https://…' : '默认地址'}
        onChange={(e) => setUrl(e.target.value)}
      />
      <button className="block green" aria-label="保存地址">
        <Check />
      </button>
    </div>
    {error && <span className="warning">{error}</span>}
  </form>
  )
}

export function Rules({ close }: { close: () => void }) {
  const rows = [
    'As Ks Qs Js Ts',
    '9h 8h 7h 6h 5h',
    'Kc Kh Ks Kd 7s',
    'Td Ts Th 6s 6d',
    'Ac Jc 8c 5c 3c',
    '9s 8h 7c 6s 5d',
    '5d 5c 5s 3d 2s',
    'Ah As Qc Qh 2d',
    'Jh Jd 8c 6h 4s',
    'Ad Kc 9s 5h 3s',
  ]
  return (
    <Modal title="牌型速查" close={close}>
      <div className="ranks">
        {rows.map((row, i) => (
          <div key={row}>
            <b>{HAND_NAMES[9 - i]}</b>
            {row.split(' ').map((c) => (
              <span key={c} className={c[1]}>
                {c[0] === 'T' ? '10' : c[0]}
                <Suit s={c[1]} />
              </span>
            ))}
          </div>
        ))}
      </div>
      <p>从两张底牌和五张公共牌中选出最强的五张。牌力相同则平分底池，花色不分大小。</p>
      <p>行动超时自动过牌，无法过牌时自动弃牌。筹码仅供本房间娱乐。</p>
    </Modal>
  )
}
export function Leave({ close, leave, away, practice }: {
  close: () => void; leave: () => void; away: boolean; practice: boolean
}) {
  return (
    <Modal title={away ? '暂时离开座位？' : '离开房间？'} close={close} small>
      <p>{away ? '本手将自动弃牌。保留座位和剩余筹码，回座后从下一手开始。'
        : practice ? '离开后本次练习将结束。'
        : '离开会释放座位。有空位时可带原筹码重返房间。空房保留 ' + EMPTY_ROOM_MINUTES + ' 分钟。'}</p>
      <div className="pair">
        <button className="block" onClick={close}>
          留下
        </button>
        <button className="block red" onClick={leave}>
          {!away && <LogOut />}
          {away ? '确认暂离' : '离开'}
        </button>
      </div>
    </Modal>
  )
}

export function Diagnostics({ net }: { net: Network }) {
  const { view: v, send, drop } = net
  return (
    <details className="debug">
      <summary>
        <Activity /> DEBUG
      </summary>
      <pre>
        {JSON.stringify(
          {
            status: net.status,
            room: v?.code,
            seat: v?.me,
            turn: v?.turn,
            phase: v?.phase,
            actor: v?.actor,
            choices: v?.choices,
          },
          null,
          2,
        )}
      </pre>
      {v && (
        <>
          <button onClick={() => send({ op: 'sync' })}>同步快照</button>
          {v.code&&<button onClick={drop}>
            <WifiOff />
            模拟断线
          </button>}
        </>
      )}
    </details>
  )
}
