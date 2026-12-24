import { Howl, Howler } from 'howler'
import type { PokerAction } from '@deveek/protocol'

type HandSound = `hand-${number}`
type Sound = PokerAction['kind'] | keyof typeof volume
const volume = {
  button: 0.43,
  toggle: 0.4,
  tick: 0.32,
  flip: 0.57,
  joker: 0.46,
  deal: 0.66,
  win: 0.59,
  toss: 0.45,
  splat: 0.55,
  pop: 0.54,
  boom: 0.46,
  allin: 1,
  chip: 0.52,
  check: 0.62,
  fold: 0.66,
  call: 0.73,
  bet: 0.72,
  raise: 0.63,
  turn: 0.54,
  quench: 0.61,
}
const samples = new Map<Sound | HandSound, { cue: Howl; base: number }>()
let effectsGain = 0
const handVolume = [0.15, 0.19, 0.22, 0.27, 0.29, 0.42, 0.51, 0.53, 0.63, 0.67]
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
export function play(name: Sound, rate = 1) {
  if (!effectsGain || document.hidden) return
  const cue = sample(name, volume[name])
  if (name === 'allin') {
    activeHandCue?.stop()
    if (allInId !== undefined) cue.stop(allInId)
    allInId = cue.play() ?? undefined
  } else {
    const id = cue.play()
    if (id != null && rate !== 1) cue.rate(rate, id)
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
    const button = event.target.closest<HTMLButtonElement>('button:enabled:not([aria-disabled="true"], [data-poker-move])')
    if (!button) return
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
