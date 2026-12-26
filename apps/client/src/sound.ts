import { Howl, Howler } from 'howler'
import type { PokerAction } from '@deveek/protocol'

type HandSound = `hand-${number}`
type Sound = PokerAction['kind'] | keyof typeof volume
const volume = {
  button: 0.48,
  toggle: 0.52,
  tick: 0.44,
  flip: 0.32,
  joker: 0.34,
  deal: 0.3,
  win: 0.3,
  victory: 0.24,
  defeat: 0.22,
  toss: 0.36,
  splat: 0.32,
  pop: 0.32,
  boom: 0.28,
  allin: 0.1875,
  chip: 0.22,
  check: 0.1725,
  fold: 0.17625,
  call: 0.18,
  bet: 0.1875,
  raise: 0.18375,
  turn: 0.32,
  quench: 0.38,
  'emote-bluff': 0.72,
  'emote-catch': 0.74,
  'emote-spotlight': 0.56,
  'emote-allin': 0.54,
  'emote-rich': 0.78,
  'emote-cry': 0.78,
  'emote-sweat': 0.78,
  'emote-gg': 0.76,
  'emote-sleep': 0.76,
  'emote-laugh': 0.8,
  'emote-bonk': 0.42,
  'emote-magic': 0.78,
  'emote-panic': 0.8,
  'emote-love': 0.72,
  'emote-party': 0.8,
  chat: 0.72,
  'reveal-lift': 0.13875,
  'reveal-squeeze': 0.135,
  'reveal-snap': 0.165,
  'reveal-slam': 0.17625,
  'reveal-charge': 0.15375,
  'reveal-boss': 0.18375,
  'reveal-fan': 0.15,
  'reveal-magic': 0.1575,
  'reveal-whir': 0.1425,
  'reveal-phantom': 0.14625,
  'reveal-parry': 0.16875,
  'reveal-slash': 0.16125,
  'reveal-focus': 0.135,
  'reveal-flash': 0.17625,
  'reveal-coil': 0.13875,
  'reveal-boing': 0.15375,
  'reveal-jackpot': 0.16875,
}
export const SOUND_VOLUME: Readonly<Record<keyof typeof volume, number>> = volume
type SampleEntry = { cue: Howl; base: number; scales: Map<number, number> }
const samples = new Map<Sound | HandSound, SampleEntry>()
let effectsGain = 0
const handVolume = [0.26, 0.2, 0.19, 0.22, 0.17, 0.32, 0.27, 0.25, 0.28, 0.31]
export const HAND_SOUND_VOLUME: readonly number[] = handVolume
let allInId: number | undefined
let allInPending = false
let allInSeq = 0
let activeHandCue: Howl | undefined
let queuedHandCue: (() => void) | undefined

function gainFor(base: number, scale = 1) {
  return Math.min(1, Math.max(0, base * effectsGain * scale))
}

function finishAllIn(id: number | null | undefined) {
  if (id != null && id !== allInId) return
  allInId = undefined
  allInPending = false
  const queued = queuedHandCue
  queuedHandCue = undefined
  queued?.()
}

export function audio(on: boolean, level = 100, effects = 100) {
  Howler.volume(level / 100)
  Howler.mute(!on)
  const gain = on ? effects / 100 : 0
  if (gain === effectsGain) return
  effectsGain = gain
  if (!gain) {
    allInSeq++
    allInId = undefined
    allInPending = false
    queuedHandCue = undefined
  }
  for (const { cue, base, scales } of samples.values()) {
    if (!gain) {
      scales.clear()
      cue.stop()
      cue.volume(0)
      continue
    }
    cue.volume(gainFor(base))
    for (const [id, scale] of scales) {
      if (cue.playing(id)) cue.volume(gainFor(base, scale), id)
      else scales.delete(id)
    }
  }
}
function sample(name: Sound | HandSound, base: number) {
  const existing = samples.get(name)
  if (existing) return existing
  const scales = new Map<number, number>()
  const clearScale = (id: number) => { scales.delete(id) }
  const cue = new Howl({
    src: ['/sounds/' + name + '.wav'],
    volume: gainFor(base),
    onload() {
      cue.volume(gainFor(base))
    },
    onend(id) {
      clearScale(id)
      if (name === 'allin') finishAllIn(id)
    },
    onstop: clearScale,
    ...(name === 'allin' && {
      onloaderror: finishAllIn,
      onplayerror: finishAllIn,
    }),
  })
  const entry: SampleEntry = { cue, base, scales }
  samples.set(name, entry)
  return entry
}
export function warmButtonSound() {
  if (!effectsGain || document.hidden) return
  sample('button', volume.button)
}
export function play(name: Sound, rate = 1, gainScale = 1) {
  if (!effectsGain || document.hidden) return
  const { cue, scales } = sample(name, volume[name])
  if (name === 'allin') {
    const seq = ++allInSeq
    activeHandCue?.stop()
    if (allInId !== undefined) cue.stop(allInId)
    allInId = undefined
    const startAllIn = () => {
      if (seq !== allInSeq) return
      allInPending = false
      if (!effectsGain || document.hidden) {
        finishAllIn(null)
        return
      }
      const id = cue.play()
      if (id != null) {
        allInId = id
        if (gainScale !== 1) scales.set(id, gainScale)
        else scales.delete(id)
        cue.volume(gainFor(volume.allin, gainScale), id)
      } else {
        finishAllIn(null)
      }
    }
    if (cue.state() === 'loaded') startAllIn()
    else {
      allInPending = true
      cue.once('load', startAllIn)
    }
  } else {
    const start = () => {
      if (!effectsGain || document.hidden) return
      const id = cue.play()
      if (id != null) {
        if (rate !== 1) cue.rate(rate, id)
        if (gainScale !== 1) scales.set(id, gainScale)
        else scales.delete(id)
        cue.volume(gainFor(volume[name], gainScale), id)
      }
    }
    if (cue.state() === 'loaded') start()
    else cue.once('load', start)
  }
}
export function playHandCue(rank: number) {
  if (!effectsGain || document.hidden) return
  const safeRank = Math.max(0, Math.min(handVolume.length - 1, rank))
  const cue = () => {
    if (!effectsGain || document.hidden) return
    activeHandCue?.stop()
    const { cue: sound } = sample(`hand-${safeRank}`, handVolume[safeRank])
    activeHandCue = sound
    const start = () => {
      if (!effectsGain || document.hidden || activeHandCue !== sound) return
      const id = sound.play()
      if (id != null) sound.volume(gainFor(handVolume[safeRank]), id)
    }
    if (sound.state() === 'loaded') start()
    else sound.once('load', start)
  }
  if (allInId === undefined && !allInPending) {
    cue()
    return
  }
  queuedHandCue = cue
  return () => {
    if (queuedHandCue === cue) queuedHandCue = undefined
  }
}

let lastTick = -Infinity
export function previewEffects(position = 0.5) {
  const now = performance.now()
  if (now - lastTick < 75) return
  lastTick = now
  play('tick', 0.85 + position * 0.3)
}

export function listenForControls() {
  function click(event: MouseEvent) {
    if (!(event.target instanceof Element)) return
    const button = event.target.closest<HTMLButtonElement>('button:enabled:not([aria-disabled="true"])')
    if (!button) return
    if ('pokerMove' in button.dataset) {
      if (button.dataset.pokerMove === 'online') play('button', 1.06, 0.65)
      return
    }
    if (button.dataset.sound === 'none') return
    if (button.dataset.sound === 'joker') play('joker')
    else if (button.dataset.sound === 'tick') play('tick', 0.85)
    else if (button.dataset.sound === 'flip') play('flip')
    else if (button.hasAttribute('aria-pressed')) play('toggle')
    else play('button', 0.97 + Math.random() * 0.06)
  }
  function change(event: Event) {
    const target = event.target
    if (target instanceof HTMLInputElement && target.type === 'checkbox') play('toggle', target.checked ? 1 : 0.8)
    if (target instanceof HTMLSelectElement) play('toggle')
  }
  document.addEventListener('click', click, true)
  document.addEventListener('change', change, true)
  return () => {
    document.removeEventListener('click', click, true)
    document.removeEventListener('change', change, true)
  }
}
