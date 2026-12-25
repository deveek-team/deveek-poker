import { Howl, Howler } from 'howler'
import type { PokerAction } from '@deveek/protocol'

type HandSound = `hand-${number}`
type Sound = PokerAction['kind'] | keyof typeof volume
const volume = {
  button: 0.56,
  toggle: 0.52,
  tick: 0.44,
  flip: 0.84,
  joker: 0.74,
  deal: 0.86,
  win: 0.92,
  toss: 0.74,
  splat: 0.82,
  pop: 0.8,
  boom: 0.78,
  allin: 1,
  chip: 0.94,
  check: 0.92,
  fold: 0.94,
  call: 0.96,
  bet: 1,
  raise: 0.98,
  turn: 0.84,
  quench: 0.84,
  'emote-bluff': 0.78,
  'emote-catch': 0.8,
  'emote-spotlight': 0.8,
  'emote-allin': 0.8,
  'emote-rich': 0.78,
  'emote-cry': 0.78,
  'emote-sweat': 0.78,
  'emote-gg': 0.8,
  'emote-sleep': 0.76,
  'emote-laugh': 0.8,
  'emote-bonk': 0.82,
  'emote-magic': 0.78,
  'emote-panic': 0.8,
  'emote-love': 0.76,
  'emote-party': 0.8,
  chat: 0.72,
  'reveal-lift': 0.74,
  'reveal-squeeze': 0.72,
  'reveal-snap': 0.88,
  'reveal-slam': 0.94,
  'reveal-charge': 0.82,
  'reveal-boss': 0.98,
  'reveal-fan': 0.8,
  'reveal-magic': 0.84,
  'reveal-whir': 0.76,
  'reveal-phantom': 0.78,
  'reveal-parry': 0.9,
  'reveal-slash': 0.86,
  'reveal-focus': 0.72,
  'reveal-flash': 0.94,
  'reveal-coil': 0.74,
  'reveal-boing': 0.82,
  'reveal-jackpot': 0.9,
}
const samples = new Map<Sound | HandSound, { cue: Howl; base: number }>()
let effectsGain = 0
const handVolume = [0.36, 0.5, 0.56, 0.62, 0.68, 0.74, 0.8, 0.84, 0.9, 0.94]
let allInId: number | undefined
let activeHandCue: Howl | undefined
let queuedHandCue: (() => void) | undefined

function finishAllIn(id: number | null) {
  if (id !== null && id !== allInId) return
  allInId = undefined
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
    allInId = undefined
    queuedHandCue = undefined
  }
  for (const { cue, base } of samples.values()) {
    if (!gain) cue.stop()
    cue.volume(base * gain)
  }
}
function sample(name: Sound | HandSound, base: number) {
  const existing = samples.get(name)
  if (existing) return existing.cue
  const cue = new Howl({
    src: ['/sounds/' + name + '.wav'],
    volume: base * effectsGain,
    ...(name === 'allin' && {
      onend: finishAllIn,
      onloaderror: finishAllIn,
      onplayerror: finishAllIn,
    }),
  })
  samples.set(name, { cue, base })
  return cue
}
export function warmButtonSound() {
  if (!effectsGain || document.hidden) return
  sample('button', volume.button)
}
export function play(name: Sound, rate = 1, gainScale = 1) {
  if (!effectsGain || document.hidden) return
  const cue = sample(name, volume[name])
  if (name === 'allin') {
    activeHandCue?.stop()
    if (allInId !== undefined) cue.stop(allInId)
    allInId = cue.play() ?? undefined
  } else {
    const id = cue.play()
    if (id != null) {
      if (rate !== 1) cue.rate(rate, id)
      if (gainScale !== 1) cue.volume(volume[name] * effectsGain * gainScale, id)
    }
  }
}
export function playHandCue(rank: number) {
  if (!effectsGain || document.hidden) return
  const cue = () => {
    if (document.hidden) return
    activeHandCue?.stop()
    activeHandCue = sample(`hand-${rank}`, handVolume[rank])
    activeHandCue.play()
  }
  if (allInId === undefined) {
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
