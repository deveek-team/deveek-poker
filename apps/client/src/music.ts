import { useEffect, useLayoutEffect, useRef } from 'react'
import { Howl, Howler } from 'howler'
import { musicTrackSrc, tableTheme, type MusicPack, type TableMusic } from './music-tracks'

type TrackName = typeof tableTheme | TableMusic
type TrackKey = typeof tableTheme | `${MusicPack}:${TableMusic}`
const allInTheme = 'all-in-music'
export const TABLE_MUSIC_LEVEL = 0.15
const tablePreloadOrder: readonly TableMusic[] = [
  allInTheme,
  'rank-music-1',
  'rank-music-2',
  'rank-music-3',
  'rank-music-4',
  'rank-music-5',
  'rank-music-6',
  'rank-music-7',
  'rank-music-8',
  'rank-music-9',
]

function trackKey(name: TrackName, pack: MusicPack): TrackKey {
  return name === tableTheme ? tableTheme : `${pack}:${name}`
}

function createTrack(name: TrackName, pack: MusicPack, level: number) {
  return {
    sound: new Howl({ src: [musicTrackSrc(name, pack)], loop: true, preload: false, volume: 0 }),
    level,
    restart: name !== tableTheme,
    id: undefined as number | undefined,
    fadeTimer: undefined as number | undefined,
    disposeOnPause: false,
  }
}

type Track = ReturnType<typeof createTrack>
const activeTrackSets = new Set<Map<TrackKey, Track>>()

export function fadeOutMusic(duration = 180) {
  for (const tracks of activeTrackSets) {
    for (const track of tracks.values()) {
      if (track.id === undefined || !track.sound.playing(track.id)) continue
      clearTimeout(track.fadeTimer)
      track.fadeTimer = undefined
      fade(track, track.id, 0, duration)
    }
  }
}

function fade(track: Track, id: number, target: number, duration: number) {
  const from = track.sound.volume(id)
  if (typeof from === 'number' && from !== target) track.sound.fade(from, target, duration, id)
  else track.sound.volume(target, id)
}

function unloadTrack(tracks: Map<TrackKey, Track>, key: TrackKey, track: Track) {
  clearTimeout(track.fadeTimer)
  track.fadeTimer = undefined
  track.id = undefined
  track.sound.unload()
  tracks.delete(key)
}

function pause(track: Track, leaving = false, onDone?: () => void) {
  clearTimeout(track.fadeTimer)
  track.fadeTimer = undefined
  if (track.id === undefined) {
    onDone?.()
    return
  }
  if (leaving && track.restart) {
    track.sound.stop(track.id)
    track.id = undefined
    onDone?.()
    return
  }
  if (track.sound.playing(track.id)) track.sound.pause(track.id)
  track.sound.volume(0, track.id)
  onDone?.()
}

function bringIn(track: Track, duration: number, gain: number) {
  track.disposeOnPause = false
  const playing = track.id !== undefined && track.sound.playing(track.id)
  if (playing && track.fadeTimer === undefined) return
  clearTimeout(track.fadeTimer)
  track.fadeTimer = undefined
  const id = playing ? track.id : track.sound.play(track.id)
  if (id == null) return
  track.id = id
  fade(track, id, track.level * gain, duration)
}

function fadeOut(tracks: Map<TrackKey, Track>, key: TrackKey, track: Track, duration: number) {
  const id = track.id
  if (id === undefined || track.fadeTimer !== undefined) return
  if (!track.sound.playing(id)) {
    if (track.restart) {
      pause(track, true)
      if (track.disposeOnPause) unloadTrack(tracks, key, track)
    }
    return
  }
  fade(track, id, 0, duration)
  track.fadeTimer = window.setTimeout(() => {
    pause(track, true)
    if (track.disposeOnPause) unloadTrack(tracks, key, track)
  }, duration)
}

export function useBackgroundMusic(
  enabled: boolean,
  pack: MusicPack,
  override?: TableMusic,
  volume = 100,
  preloadPack = false,
) {
  const music = useRef(new Map<TrackKey, Track>())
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
    activeTrackSets.add(tracks)

    return () => {
      activeTrackSets.delete(tracks)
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
      for (const [key, track] of [...tracks]) {
        pause(track)
        if (!preloadPack && key !== tableTheme) unloadTrack(tracks, key, track)
      }
      return
    }
    const get = (name: TrackName) => {
      const key = trackKey(name, pack)
      let track = tracks.get(key)
      if (!track) {
        const rank = name.startsWith('rank-music-') ? Number(name.slice('rank-music-'.length)) : -1
        const level = name === allInTheme
          ? (pack === 'v2' ? 0.13 : 0.17)
          : rank < 0
            ? TABLE_MUSIC_LEVEL
            : pack === 'v2'
              ? 0.105 + rank * 0.002
              : 0.14 + rank * 0.0025
        track = createTrack(name, pack, level)
        tracks.set(key, track)
      }
      return track
    }
    const name: TrackName = override ?? tableTheme
    const activeKey = trackKey(name, pack)
    const active = get(name)
    const context = Howler.ctx
    const transition = override ? 18 : 160
    const keepPrefix = `${pack}:`

    // Mark tracks from inactive packs (or table tracks after leaving a room) for cleanup.
    for (const [key, track] of [...tracks]) {
      if (key === tableTheme || key === activeKey) {
        track.disposeOnPause = false
        continue
      }
      const stale = !preloadPack || !key.startsWith(keepPrefix)
      if (!stale) {
        track.disposeOnPause = false
        continue
      }
      const playing = track.id !== undefined && track.sound.playing(track.id)
      if (playing) track.disposeOnPause = true
      else unloadTrack(tracks, key, track)
    }

    let cancelled = false
    let preloadTimer: number | undefined
    const queue = preloadPack ? tablePreloadOrder.map((trackName) => get(trackName)) : []
    let cursor = 0
    let loading = false
    const pumpPreload = () => {
      if (!preloadPack || cancelled || document.hidden || loading) return
      while (cursor < queue.length) {
        const track = queue[cursor++]
        const state = track.sound.state()
        if (state === 'loaded') continue
        loading = true
        const done = () => {
          loading = false
          if (cancelled) return
          clearTimeout(preloadTimer)
          preloadTimer = window.setTimeout(pumpPreload, 30)
        }
        track.sound.once('load', done)
        track.sound.once('loaderror', done)
        if (state === 'unloaded') track.sound.load()
        return
      }
    }

    const sync = () => {
      if (document.hidden) {
        clearTimeout(preloadTimer)
        for (const track of tracks.values()) pause(track)
        return
      }
      // Wait until WebAudio is unlocked before fetching the 1.5MB theme track so first paint
      // and webfont downloads are never starved by unplayable audio on cold load.
      if (context && context.state !== 'running') return
      if (active.sound.state() === 'unloaded') active.sound.load()
      if (active.sound.state() !== 'loaded') return
      // Only decode table/hand tracks once the player enters a room, keeping Login/Home lean.
      if (preloadPack) {
        const theme = get(tableTheme)
        if (theme.sound.state() === 'unloaded') theme.sound.load()
        pumpPreload()
      }
      bringIn(active, transition, gain.current)
      for (const [key, track] of [...tracks]) {
        if (key !== activeKey) fadeOut(tracks, key, track, transition)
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
      cancelled = true
      clearTimeout(preloadTimer)
      for (const gesture of gestures) document.removeEventListener(gesture, unlock, true)
      context?.removeEventListener('statechange', sync)
      active.sound.off('load', sync)
      document.removeEventListener('visibilitychange', sync)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [enabled, override, pack, preloadPack])
}
