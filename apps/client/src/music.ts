import { useEffect, useLayoutEffect, useRef } from 'react'
import { Howl, Howler } from 'howler'
import type { TableMusic, TableTheme } from './music-tracks'

type TrackName = TableTheme | TableMusic
const allInTheme = 'all-in-music'

function createTrack(name: TrackName, level: number) {
  const ranked = name.startsWith('rank-music-')
  return {
    sound: new Howl({ src: [`/sounds/${name}.${ranked ? 'mp3' : 'wav'}`], loop: true, preload: false, volume: 0 }),
    level,
    restart: ranked || name === allInTheme,
    id: undefined as number | undefined,
    fadeTimer: undefined as number | undefined,
  }
}

type Track = ReturnType<typeof createTrack>

function fade(track: Track, id: number, target: number, duration: number) {
  const from = track.sound.volume(id)
  if (typeof from === 'number' && from !== target) track.sound.fade(from, target, duration, id)
  else track.sound.volume(target, id)
}

function pause(track: Track, leaving = false) {
  clearTimeout(track.fadeTimer)
  track.fadeTimer = undefined
  if (track.id === undefined) return
  if (leaving && track.restart) {
    track.sound.stop(track.id)
    track.id = undefined
    return
  }
  if (track.sound.playing(track.id)) track.sound.pause(track.id)
  track.sound.volume(0, track.id)
}

function bringIn(track: Track, duration: number, gain: number) {
  const playing = track.id !== undefined && track.sound.playing(track.id)
  if (playing && track.fadeTimer === undefined) return
  clearTimeout(track.fadeTimer)
  track.fadeTimer = undefined
  const id = playing ? track.id : track.sound.play(track.id)
  if (id == null) return
  track.id = id
  fade(track, id, track.level * gain, duration)
}

function fadeOut(track: Track, duration: number) {
  const id = track.id
  if (id === undefined || track.fadeTimer !== undefined) return
  if (!track.sound.playing(id)) {
    if (track.restart) pause(track, true)
    return
  }
  fade(track, id, 0, duration)
  track.fadeTimer = window.setTimeout(() => pause(track, true), duration)
}

export function useBackgroundMusic(enabled: boolean, theme: TableTheme, override?: TableMusic, volume = 100) {
  const music = useRef(new Map<TrackName, Track>())
  const gain = useRef(volume / 100)

  useEffect(() => {
    gain.current = volume / 100
    for (const track of music.current.values()) {
      if (track.id === undefined || !track.sound.playing(track.id)) continue
      if (track.fadeTimer === undefined) track.sound.volume(track.level * gain.current, track.id)
      else if (!volume) pause(track, true)
    }
  }, [volume])

  useEffect(() => {
    const tracks = music.current

    return () => {
      for (const track of tracks.values()) {
        clearTimeout(track.fadeTimer)
        track.sound.unload()
      }
      tracks.clear()
    }
  }, [])

  useLayoutEffect(() => {
    const tracks = music.current
    if (!enabled) {
      for (const track of tracks.values()) pause(track)
      return
    }
    const get = (name: TrackName) => {
      let track = tracks.get(name)
      if (!track) {
        const rank = name.startsWith('rank-music-') ? Number(name.slice('rank-music-'.length)) : -1
        const level = name === allInTheme ? 0.29 : rank < 0 ? 0.26 : 0.26 + rank * 0.004
        track = createTrack(name, level)
        tracks.set(name, track)
      }
      return track
    }
    const name = override ?? theme
    const active = get(name)
    const context = Howler.ctx
    const transition = override ? 18 : 160
    const sync = () => {
      if (document.hidden) {
        for (const track of tracks.values()) pause(track)
        return
      }
      if (active.sound.state() === 'unloaded') active.sound.load()
      if (active.sound.state() !== 'loaded') return
      // Decode after the primary track, even while waiting for the first gesture.
      const preload = (track: Track) => {
        if (track.sound.state() === 'unloaded') track.sound.load()
      }
      preload(get(allInTheme))
      preload(get(theme))
      for (let rank = 1; rank <= 9; rank++) preload(get(`rank-music-${rank}`))
      if (context && context.state !== 'running') return
      bringIn(active, transition, gain.current)
      for (const [key, track] of tracks) {
        if (key !== name) fadeOut(track, transition)
      }
    }
    function resume() {
      if (!document.hidden && context?.state === 'suspended') void context.resume().catch(() => {})
    }
    function unlock(event: Event) {
      if (event.isTrusted) resume()
    }
    const gestures = ['pointerdown', 'touchend', 'keydown', 'click']
    for (const gesture of gestures) document.addEventListener(gesture, unlock, true)
    context?.addEventListener('statechange', sync)
    active.sound.on('load', sync)
    document.addEventListener('visibilitychange', sync)
    document.addEventListener('visibilitychange', resume)
    resume()
    sync()
    return () => {
      for (const gesture of gestures) document.removeEventListener(gesture, unlock, true)
      context?.removeEventListener('statechange', sync)
      active.sound.off('load', sync)
      document.removeEventListener('visibilitychange', sync)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [enabled, override, theme])
}
