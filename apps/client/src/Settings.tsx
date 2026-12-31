import { useState, type CSSProperties } from 'react'
import {
  AudioLines,
  Check,
  Layers,
  Monitor,
  Move,
  Music2,
  Server,
  Settings as Gear,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { Modal, Tool } from './common'
import { cardBack, cardBacks, cardBackSrc, type CardBackId } from './card-backs'
import { endpoint, lanDebug, native, parseEndpoint } from './network'
import { musicPack, musicPacks, type MusicPack } from './music-tracks'
import { previewEffects } from './sound'
import './settings.css'

export interface Preferences {
  sound: boolean
  volume?: number
  effectsVolume?: number
  musicVolume?: number
  music?: boolean
  musicPack?: MusicPack
  cardBack?: CardBackId
  crt: boolean
  motion: boolean
}
export type PreferenceProps = { prefs: Preferences; change: (prefs: Preferences) => void }

export function SettingsTools({ prefs, change, open }: PreferenceProps & { open?: () => void }) {
  return (
    <>
      <Tool
        title={prefs.sound ? '静音' : '开启声音'}
        icon={prefs.sound ? Volume2 : VolumeX}
        action={() => change({ ...prefs, sound: !prefs.sound })}
      />
      {open && <Tool title="游戏设置" icon={Gear} action={open} />}
    </>
  )
}

const VOLUME_CHANNELS = [
  { key: 'volume', label: '总音量', icon: Volume2, tone: 'master' },
  { key: 'effectsVolume', label: '音效音量', icon: AudioLines, tone: 'sfx' },
  { key: 'musicVolume', label: '音乐音量', icon: Music2, tone: 'music' },
] as const

const AUDIO_SWITCHES = [
  { key: 'sound', label: '游戏声音', icon: AudioLines, tone: 'master' },
  { key: 'music', label: '背景音乐', icon: Music2, tone: 'music' },
] as const

const DISPLAY_SWITCHES = [
  { key: 'crt', label: 'CRT 扫描线', icon: Monitor, tone: 'display' },
  { key: 'motion', label: '动态效果', icon: Move, tone: 'motion' },
] as const

export function Settings({
  prefs,
  change,
  close,
  showServer,
}: PreferenceProps & {
  close: () => void
  showServer?: boolean
}) {
  const soundOn = prefs.sound
  const musicOn = prefs.music ?? true
  const audioStatus = !soundOn
    ? { label: '已静音', state: 'muted' }
    : !musicOn
      ? { label: '仅音效', state: 'partial' }
      : { label: '声音开启', state: 'live' }

  const renderSwitch = (item: (typeof AUDIO_SWITCHES)[number] | (typeof DISPLAY_SWITCHES)[number]) => {
    const Icon = item.icon
    const checked = prefs[item.key] ?? true
    return (
      <label
        key={item.key}
        className="setting settings-toggle-row"
        data-tone={item.tone}
        data-checked={checked || undefined}
      >
        <Icon aria-hidden="true" />
        <span className="setting-label">{item.label}</span>
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          onChange={() => change({ ...prefs, [item.key]: !checked })}
        />
      </label>
    )
  }

  const activeCardBack = cardBack(prefs.cardBack)

  return (
    <Modal title="游戏设置" icon={Gear} close={close} className={'settings' + (showServer ? ' has-server' : '')}>
      <div className="settings-grid">
        <section className="settings-deck settings-audio" aria-label="音量与配乐">
          <div className="settings-deck-head">
            <span className="settings-deck-title">音量与配乐</span>
            <span className="settings-status" data-state={audioStatus.state}>
              <i aria-hidden="true" />
              {audioStatus.label}
            </span>
          </div>

          <div className="volumes">
            {VOLUME_CHANNELS.map(({ key, label, icon: Icon, tone }) => {
              const level = key === 'volume' && !soundOn ? 0 : prefs[key] ?? 100
              const muted =
                !soundOn ||
                (key === 'musicVolume' && !musicOn) ||
                level === 0
              const ActiveIcon = key === 'volume' && !soundOn ? VolumeX : Icon
              return (
                <label
                  key={key}
                  className="volume-setting"
                  data-tone={tone}
                  data-muted={muted || undefined}
                >
                  <ActiveIcon aria-hidden="true" />
                  <span className="volume-name">{label}</span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={level}
                    aria-valuetext={`${level}%`}
                    style={{ '--pct': `${level}%` } as CSSProperties}
                    onChange={(e) => {
                      const value = e.currentTarget.valueAsNumber
                      if (key === 'volume') change({ ...prefs, sound: value > 0, volume: value || prefs.volume })
                      else change({ ...prefs, [key]: value })
                      if (key === 'effectsVolume') queueMicrotask(previewEffects)
                    }}
                  />
                  <span className="volume-value" aria-hidden="true">
                    {level}%
                  </span>
                </label>
              )
            })}
          </div>

          <div className="settings-divider" aria-hidden="true" />

          <label className="setting settings-pack" data-muted={(!soundOn || !musicOn) || undefined}>
            <Music2 aria-hidden="true" />
            <span className="setting-label">配乐版本</span>
            <select
              value={musicPack(prefs.musicPack)}
              onChange={(e) => change({ ...prefs, musicPack: musicPack(e.target.value) })}
            >
              {musicPacks.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </section>

        <section className="settings-deck settings-toggles" aria-label="开关与显示">
          <div className="settings-deck-head">
            <span className="settings-deck-title">开关与显示</span>
          </div>
          <div className="settings-switches">
            {AUDIO_SWITCHES.map(renderSwitch)}
            <div className="settings-divider" aria-hidden="true" />
            {DISPLAY_SWITCHES.map(renderSwitch)}
          </div>
        </section>
      </div>

      <section className="settings-deck settings-card-backs" aria-label="卡牌背面">
        <div className="card-back-row">
          <span className="subhead" id="card-back-heading">
            <Layers aria-hidden="true" />
            卡牌背面
          </span>
          <div className="card-back-options" role="radiogroup" aria-labelledby="card-back-heading">
            {cardBacks.map(({ id, name }) => {
              const selected = activeCardBack === id
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-sound="tick"
                  className="card-back-choice"
                  onClick={() => change({ ...prefs, cardBack: id })}
                >
                  <img
                    className="card-back-thumb"
                    width={73}
                    height={93}
                    draggable={false}
                    src={cardBackSrc(id)}
                    alt=""
                  />
                  <span className="card-back-name">{name}</span>
                  {selected && <Check className="card-back-check" aria-hidden="true" />}
                </button>
              )
            })}
          </div>
        </div>
      </section>

      {showServer && (
        <section className="settings-deck settings-server" aria-label="服务器设置">
          <ServerForm close={close} />
        </section>
      )}
    </Modal>
  )
}

export function ServerForm({ close }: { close: () => void }) {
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
            localStorage.setItem('poker-server', parseEndpoint(url))
          } else localStorage.removeItem('poker-server')
          if (previous !== endpoint()) location.reload()
          else close()
        } catch {
          setError(
            lanDebug
              ? '请输入 HTTPS 或本地局域网地址'
              : native
                ? '请输入 HTTPS 服务器地址'
                : '请输入有效的 HTTP 或 HTTPS 地址',
          )
        }
      }}
    >
      <label className="subhead" htmlFor="server">
        <Server aria-hidden="true" />
        服务器
      </label>
      <div className="endpoint-input-row">
        <input
          autoComplete="off"
          type="url"
          id="server"
          value={url}
          placeholder={lanDebug ? 'http://192.168.1.8:8080' : native ? 'https://…' : '默认地址'}
          onChange={(e) => {
            setUrl(e.target.value)
            if (error) setError('')
          }}
        />
        <button className="block green" aria-label="保存地址">
          <Check aria-hidden="true" />
        </button>
      </div>
      {error && (
        <span className="warning" role="alert">
          {error}
        </span>
      )}
    </form>
  )
}
