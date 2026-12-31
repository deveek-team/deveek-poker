import { Settings as Gear, Volume2, VolumeX } from 'lucide-react'
import { Tool } from './common'
import type { CardBackId } from './card-backs'
import type { MusicPack } from './music-tracks'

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
