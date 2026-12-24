import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdirSync, writeFileSync } from 'node:fs'

import { handMusic } from './hand-music.mjs'

const sampleRate = 22050
const sine = (cycles) => Math.sin(2 * Math.PI * cycles)
const frequency = (note) => 440 * 2 ** ((note - 69) / 12)
let seed = 294713
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}

function createMix(bars, bpm, beatsPerBar = 4) {
  const beat = 60 / bpm
  const frames = Math.round(bars * beatsPerBar * beat * sampleRate)
  const left = new Float64Array(frames)
  const right = new Float64Array(frames)
  const echo = new Float64Array(frames)

  // Wrap voices and echoes into the next repetition, including the pickup into bar one.
  function voice(at, duration, level, pan, sample, send = 0) {
    const start = Math.round(at * beat * sampleRate)
    const leftGain = level * Math.sqrt((1 - pan) / 2)
    const rightGain = level * Math.sqrt((1 + pan) / 2)
    const length = Math.round(duration * sampleRate)
    for (let i = 0; i < length; i++) {
      const index = (start + i + frames) % frames
      const t = i / sampleRate
      const tail = Math.min(1, (duration - t) * 24)
      const value = sample(t) * tail
      left[index] += value * leftGain
      right[index] += value * rightGain
      echo[index] += value * level * send
    }
  }

  function render(gain) {
    const delays = [
      [0.145, 0.14, 0.04], [0.225, 0.07, 0.17], [0.375, 0.28, 0.04],
      [0.60, 0.07, 0.22], [0.825, 0.12, 0.06], [1.05, 0.045, 0.095],
    ].map(([seconds, l, r]) => [Math.round(seconds * sampleRate), l, r])
    const wav = Buffer.alloc(44 + frames * 4)
    wav.write('RIFF', 0)
    wav.writeUInt32LE(wav.length - 8, 4)
    wav.write('WAVEfmt ', 8)
    wav.writeUInt32LE(16, 16)
    wav.writeUInt16LE(1, 20)
    wav.writeUInt16LE(2, 22)
    wav.writeUInt32LE(sampleRate, 24)
    wav.writeUInt32LE(sampleRate * 4, 28)
    wav.writeUInt16LE(4, 32)
    wav.writeUInt16LE(16, 34)
    wav.write('data', 36)
    wav.writeUInt32LE(frames * 4, 40)
    for (let i = 0; i < frames; i++) {
      let l = left[i]
      let r = right[i]
      for (const [delay, leftMix, rightMix] of delays) {
        const value = echo[(i + frames - delay) % frames]
        l += value * leftMix
        r += value * rightMix
      }
      wav.writeInt16LE(Math.round(32767 * Math.tanh(l * gain)), 44 + i * 4)
      wav.writeInt16LE(Math.round(32767 * Math.tanh(r * gain)), 46 + i * 4)
    }
    return wav
  }

  return { beat, voice, render }
}

// Midnight Table: G minor, 5/4. The bass divides the bar into 3 + 2.
const verse = [
  [31, [53, 58, 62, 69]], // Gm9
  [36, [52, 58, 62, 69]], // C13
  [39, [55, 58, 62, 65]], // Ebmaj9
  [38, [54, 57, 60, 65]], // D7#9
  [31, [53, 58, 60, 65]], // Gm11
  [34, [53, 57, 60, 62]], // Bbmaj9
  [33, [55, 60, 63, 67]], // Am7b5
  [38, [54, 60, 63, 69]], // D7b9
]
const bridge = [
  [39, [55, 58, 62, 65]], [41, [53, 57, 62, 67]],
  [38, [53, 57, 60, 64]], [31, [53, 58, 62, 69]],
  [36, [52, 58, 62, 67]], [36, [51, 58, 62, 67]],
  [34, [53, 57, 60, 65]], [38, [55, 57, 60, 64]],
]
const score = [...verse, ...verse, ...bridge, ...verse]

// Beat, MIDI pitch, held beats. Leave space for the delay to answer.
const hook = [
  [[0.56, 74, 0.64], [1.56, 69, 0.33], [2, 70, 1.18], [3.56, 65, 0.7]],
  [[0.05, 64, 1.55], [2.57, 67, 0.4], [3.08, 69, 0.82]],
  [[1.55, 70, 0.44], [2.07, 74, 0.83], [3.56, 72, 0.4], [4, 70, 0.55]],
  [[0.04, 69, 1.3], [2.57, 66, 0.68]],
]
const answer = [
  [[0.57, 74, 0.7], [1.56, 69, 0.3], [2, 70, 1.13], [3.57, 77, 0.5]],
  [[0.03, 74, 0.81], [1.07, 72, 0.36], [1.57, 69, 1.58]],
  [[0.56, 67, 0.4], [1.05, 72, 1.06], [2.56, 75, 0.53], [3.55, 74, 0.7]],
  [[0.06, 72, 0.87], [1.57, 69, 0.36], [2.05, 66, 1.28]],
]
const melody = [
  ...hook, [], [[2.56, 65, 0.42], [3.04, 62, 0.9]], [], [[3.55, 63, 0.4], [4.04, 66, 0.73]],
  ...answer, [], [], [[1.56, 63, 0.39], [2, 67, 1.53]], [[0, 66, 2]],
  [[0.58, 67, 1.4], [2.57, 70, 0.52], [3.56, 74, 1.12]],
  [[0.05, 72, 2.19]], [[1.55, 69, 0.58], [2.56, 65, 0.41], [3.05, 64, 0.88]],
  [[0, 62, 1.64]], [], [[1.57, 67, 0.84], [3, 63, 1.33]], [[0.07, 62, 1.9]], [],
  ...hook, ...answer.slice(0, 2), [[0.58, 67, 1.33], [3.04, 63, 0.87]], [[0, 62, 1.7]],
]

function rhythmSection({ voice, beat }) {
  function synth(at, note, length, level, pan = 0) {
    const f = frequency(note)
    const duration = beat * length
    voice(at, duration, level, pan, t => {
      const p = f * t + 0.17 * Math.exp(-65 * t) + 0.035 * sine(5 * t)
      const attack = Math.exp(-13 * t)
      const edge = 0.44 * sine(2 * p) + 0.26 * sine(3 * p) + attack * 0.21 * sine(5 * p)
      const tone = Math.tanh(1.3 * (sine(p) + edge)) + 0.39 * sine(1.006 * p)
      return tone * Math.min(1, t * 280, (duration - t) * 42) * (0.72 + 0.28 * attack)
    }, 0.18)
  }

  function growl(at, note, length, level) {
    const f = frequency(note)
    const duration = beat * length
    voice(at, duration, level, 0, t => {
      const p = f * t - 0.09 * Math.exp(-60 * t)
      const grit = sine(p * 2) + 0.38 * sine(p * 3) + Math.exp(-14 * t) * 0.5 * sine(p * 5)
      const tone = Math.tanh(1.7 * sine(p) + 0.89 * grit)
      return tone * Math.min(1, t * 270, (duration - t) * 58) * Math.exp(-3.8 * t)
    })
  }

  function drums(at, kicks, snares, beats, drive) {
    for (const offset of kicks) {
      voice(at + offset, 0.25, (offset % 1 ? 0.31 : 0.43) * drive, 0, t => {
        const p = 52 * t + 2.62 * (1 - Math.exp(-52 * t))
        const click = (random() - 0.5) * Math.exp(-140 * t)
        return Math.tanh(1.46 * sine(p) + 0.42 * sine(p * 2) + click) *
          Math.min(1, t * 650) * Math.exp(-15 * t)
      })
    }
    for (const offset of snares) {
      let low = 0
      voice(at + offset, 0.23, (offset % 1 ? 0.19 : 0.34) * drive, -0.08, t => {
        const noise = random() * 2 - 1
        low += (noise - low) * 0.19
        const skin = sine(185 * t - 0.76 * Math.exp(-45 * t)) + 0.36 * sine(327 * t)
        return ((noise - low) * Math.exp(-19 * t) + 0.73 * skin * Math.exp(-31 * t)) * Math.min(1, t * 570)
      }, 0.14)
    }
    for (let i = 0; i < beats * 2; i++) {
      let low = 0
      const open = i === beats * 2 - 1
      voice(at + i / 2, open ? 0.24 : 0.1, (i % 2 ? 0.109 : 0.056) * drive, i % 2 ? 0.43 : -0.32, t => {
        const noise = random() * 2 - 1
        low += (noise - low) * 0.42
        return (noise - low) * Math.min(1, t * 490) * Math.exp(-t * (open ? 14 : 42))
      })
    }
  }
  // A detuned brass swell opens into its upper harmonics over the held note.
  function swell(at, note, length, level, pan) {
    const f = frequency(note)
    const duration = beat * length
    voice(at, duration, level, pan, t => {
      const p = f * t + 0.045 * sine(t * 4)
      const rise = Math.min(1, t / (duration * 0.7))
      const colour = sine(2 * p) + 0.58 * sine(3 * p) + 0.33 * sine(4 * p)
      const body = sine(p) + 0.48 * sine(p * 0.995) + (0.13 + rise * 0.4) * colour
      return Math.tanh(body) * (0.6 + 0.4 * rise) * Math.min(1, t * 36, (duration - t) * 12)
    }, 0.26)
  }
  return { synth, growl, drums, swell }
}

function midnight() {
  seed = 294713
  const table = createMix(score.length, 100, 5)
  const { beat, voice } = table
  const barLength = 5 * beat

  function keys(at, notes, length, level) {
    for (const [i, note] of notes.entries()) {
      const f = frequency(note)
      const phase = random()
      const duration = length * beat + 0.23
      const pan = (note - 61) * 0.047
      voice(at + i * 0.012, duration, level * (0.86 + random() * 0.23), pan, t => {
        const p = f * t + 0.08 * sine(t * 0.67 + phase)
        const tine = sine(p + 0.16 * Math.exp(-6 * t) * sine(p * 2.001))
        const body = tine + 0.24 * sine(2.003 * p) + 0.13 * sine(3.997 * p) * Math.exp(-9 * t)
        const env = Math.min(1, t * 170, (duration - t) / 0.23) * Math.exp(-1.42 * t)
        return body * env * (0.88 + 0.12 * sine(3.4 * t + at * beat * 3.4))
      }, 0.34)
    }
  }

  function pad(at, notes, level) {
    // Two slow, independently drifting layers behind the keys.
    for (const side of [-1, 1]) {
      for (const note of notes) {
        const f = frequency(note) * (1 + side * 0.0027)
        const phase = random()
        voice(at - 0.23, barLength + 0.55, level, side * 0.85, t => {
          const p = t * f + phase + 0.23 * sine(0.34 * t + phase)
          const env = Math.min(1, t / 0.81, (barLength + 0.55 - t) / 0.6)
          const color = 0.5 + 0.4 * sine(0.24 * t + phase)
          return env * (sine(p) + color * (0.42 * sine(2 * p) + 0.2 * sine(3 * p)))
        }, 0.18)
      }
    }
  }

  function lead(at, note, beats, level) {
    const f = frequency(note)
    const duration = beats * beat + 0.13
    const phase = random()
    voice(at, duration, level, 0.12, t => {
      const bend = 0.0012 * f * Math.exp(-28 * t)
      const p = f * t + bend + 0.052 * sine(t * 4.86 + phase) * Math.min(1, t * 3)
      const reed = sine(p) + 0.26 * sine(2 * p) + 0.16 * sine(3 * p) + 0.075 * sine(5 * p)
      const breath = Math.min(1, t / 0.032, (duration - t) / 0.16)
      return breath * (reed + 0.31 * sine(p * 0.996)) * (0.47 + 0.53 * Math.exp(-4 * t))
    }, 0.78)
  }

  function bass(at, note, beats, level) {
    const f = frequency(note)
    const length = beats * beat
    voice(at, length, level, 0, t => {
      const p = f * t - 0.06 * Math.exp(-34 * t)
      const pluck = 0.23 * sine(p * 3) + 0.13 * sine(p * 4) + 0.08 * sine(p * 7)
      const body = sine(p) + 0.42 * sine(p * 2) + pluck * Math.exp(-4 * t)
      return Math.tanh(body * 1.28) * Math.min(1, t * 120, (length - t) * 14) * Math.exp(-1.72 * t)
    })
  }

  function kick(at, level) {
    voice(at, 0.4, level, 0, t => {
      const p = 49 * t + 2.08 * (1 - Math.exp(-45 * t))
      return (sine(p) + 0.22 * sine(p * 2)) * Math.min(1, t * 480) * Math.exp(-13 * t)
    })
  }

  function brush(at, level, hat = false, open = false) {
    let low = 0
    let high = 0
    voice(at, open ? 0.48 : 0.28, level, hat ? 0.39 : -0.18, t => {
      high += (random() * 2 - 1 - high) * (hat ? 0.81 : 0.54)
      low += (high - low) * (hat ? 0.55 : 0.09)
      const wire = (high - low) * Math.exp(-t * (open ? 8 : hat ? 35 : 16))
      const rim = 0.43 * sine(t * 189 - 0.26 * Math.exp(-50 * t)) + 0.25 * sine(t * 347)
      return (wire + (hat ? 0 : rim * Math.exp(-t * 32))) * Math.min(1, t * 400)
    }, hat ? 0.09 : 0.28)
  }

  for (const [bar, [root, notes]] of score.entries()) {
    const at = bar * 5
    const quiet = bar >= 16 && bar < 20
    const turnaround = bar % 8 === 7
    const next = score[(bar + 1) % score.length][0]
    const fifth = root + (root === 33 ? 6 : 7)
    pad(at, notes, quiet ? 0.026 : 0.017)
    keys(at + 0.025, notes, quiet ? 3.6 : 2.15, 0.086)
    if (!quiet && bar % 2 === 0) keys(at + 2.55, notes.slice(1), 0.34, 0.044)
    if (!turnaround) keys(at + (bar % 2 ? 3.56 : 3.06), notes, 1.18, 0.057)
    for (const [offset, note, length] of melody[bar]) {
      lead(at + offset, note, length, (length < 0.5 ? 0.078 : 0.096) * (quiet ? 0.85 : 1))
    }
    bass(at + 0.022, root, quiet ? 2.7 : 1.47, 0.24)
    if (!quiet) bass(at + 1.57, fifth, 0.61, 0.145)
    if (bar % 4 === 2) bass(at + 2.56, root + 12, 0.32, 0.12)
    bass(at + 3.02, bar % 2 ? fifth : root + 12, 0.91, 0.19)
    if (!quiet && bar % 4 !== 0) {
      const target = next === 31 ? next + 12 : next
      bass(at + (turnaround ? 4.03 : 4.55), target + (target > root ? -1 : 1), turnaround ? 0.86 : 0.39, 0.15)
    }

    kick(at, quiet ? 0.14 : 0.28)
    if (quiet) {
      brush(at + 3.04, 0.078, true, true)
      continue
    }
    kick(at + 3, 0.22)
    if (bar % 2) kick(at + 1.55, 0.15)
    brush(at + 2.035, 0.19)
    if (!turnaround) brush(at + 4.045, 0.14)
    if (bar % 4 === 1) brush(at + 3.79, 0.05)
    for (let i = 0; i < (turnaround ? 7 : 10); i++) {
      const offset = Math.floor(i / 2) + (i % 2 ? 0.55 : 0) + random() * 0.022
      brush(at + offset, (i % 2 ? 0.093 : 0.059) * (0.8 + random() * 0.4), true, i === 5 && bar % 2 === 1)
    }
  }
  return table.render(1.28)
}

const dir = new URL('../apps/client/public/sounds/', import.meta.url)
mkdirSync(dir, { recursive: true })
writeFileSync(new URL('table-music.wav', dir), midnight())

function allIn() {
  // Preserve the original noise sequence independently of the table theme.
  seed = 1998346187
  const showdown = createMix(8, 160)
  const tension = [
    [38, [50, 57, 63, 65]],
    [38, [50, 57, 60, 64]],
    [34, [50, 53, 57, 60]],
    [33, [49, 55, 58, 65]],
    [38, [50, 57, 63, 67]],
    [36, [50, 55, 58, 63]],
    [34, [50, 53, 57, 64]],
    [33, [49, 55, 58, 64]],
  ]
  for (const [bar, [root, notes]] of tension.entries()) {
    const at = bar * 4
    for (const [hit, offset] of [0, 0.50, 0.75, 1.25, 1.50, 2, 2.50, 2.75, 3.25, 3.50, 3.75].entries()) {
      const f = frequency(hit === 10 ? root + 7 : root)
      const downbeat = hit === 0 || hit === 5
      showdown.voice(at + offset, downbeat ? 0.23 : 0.15, downbeat ? 0.32 : 0.21, 0, (t) => {
        const pluck = Math.exp(-t * 15) * sine(f * 2 * t) * 0.18
        const growl = Math.tanh(1.4 * sine(f * t + pluck) + 0.53 * sine(f * 2 * t) + 0.19 * sine(f * 3 * t))
        return growl * Math.min(1, t * 210) * Math.exp(-t * 10)
      })
    }
    notes.forEach((note, i) => {
      const f = frequency(note)
      showdown.voice(at - 0.12, 1.67, 0.087, (i - 1.5) * 0.32, (t) => {
        const swell = Math.min(t / 0.23, (1.67 - t) / 0.32, 1)
        const tone = sine(f * t) + 0.40 * sine(f * 1.005 * t) + 0.21 * sine(f * 2 * t)
        return tone * swell * (0.64 + 0.36 * sine(t / showdown.beat * 2 + i * 0.15))
      }, 0.22)
    })
    for (const [i, offset] of [0.03, 0.52, 0.77, 1.04, 1.27, 1.77, 2.03, 2.52, 2.77, 3.04, 3.27, 3.77].entries()) {
      const f = frequency(notes[(i + (bar % 2)) % notes.length] + (bar >= 4 && i % 4 === 2 ? 24 : 12))
      showdown.voice(at + offset, 0.23, i % 3 ? 0.078 : 0.14, i % 2 ? 0.49 : -0.44, (t) => {
        const metal = sine(f * t + 0.22 * sine(f * 2.74 * t)) + 0.39 * sine(f * 2.74 * t) * Math.exp(-t * 19)
        return metal * Math.min(1, t * 300) * Math.exp(-t * 17)
      }, 0.43)
    }
    for (const [offset, level] of [[0.012, 0.36], [0.76, 0.25], [1.51, 0.23], [2.012, 0.33], [2.76, 0.25]]) {
      showdown.voice(at + offset, 0.21, level, 0, (t) => {
        const pitch = 48 * t + 2.05 * (1 - Math.exp(-t * 40))
        const strike = 0.22 * (random() * 2 - 1) * Math.exp(-t * 160)
        return (sine(pitch) + 0.18 * sine(pitch * 2) + strike) * Math.min(1, t * 370) * Math.exp(-t * 19)
      })
    }
    const snare = bar % 4 === 3 ? [1.011, 3.011, 3.50, 3.75, 3.875] : [1.011, 3.011]
    for (const [hit, offset] of snare.entries()) {
      let low = 0
      showdown.voice(at + offset, hit < 2 ? 0.17 : 0.095, hit < 2 ? 0.27 : 0.15, hit % 2 ? 0.16 : -0.14, (t) => {
        const noise = random() * 2 - 1
        low += (noise - low) * 0.2
        const crack = (noise - low) * Math.exp(-t * 23)
        const body = sine(170 * t + 0.65 * (1 - Math.exp(-t * 48))) * Math.exp(-t * 38)
        return (crack + 0.38 * body) * Math.min(1, t * 510)
      }, 0.27)
    }
    for (let i = 0; i < 16; i++) {
      let low = 0
      showdown.voice(at + i * 0.25 + 0.028, 0.075, i % 4 === 2 ? 0.102 : 0.039, i % 2 ? 0.29 : -0.18, (t) => {
        const noise = random() * 2 - 1
        low += (noise - low) * 0.28
        return (noise - low) * Math.min(1, t * 330) * Math.exp(-t * 41)
      }, 0.14)
    }
  }
  return showdown.render(1.74)
}
writeFileSync(new URL('all-in-music.wav', dir), allIn())

seed = 992177205

// Soft brushed drums, electric piano and a round bass for the slower table theme.
const moonlight = createMix(8, 80)
const moonChords = [
  [35, [50, 54, 57, 61]], [40, [55, 59, 62, 66]], [45, [55, 59, 61, 66]], [38, [54, 57, 61, 64]],
  [43, [54, 57, 59, 66]], [40, [55, 59, 62, 66]], [42, [57, 60, 64, 67]], [42, [56, 58, 61, 64]],
]
const moonLead = [73, 71, 69, 76, 78, 74, 72, 70]
for (const [bar, [root, notes]] of moonChords.entries()) {
  const at = bar * 4
  for (const [hit, offset] of [0.04, 1.72, 3.1].entries()) {
    notes.forEach((note, i) => {
      const f = frequency(note)
      moonlight.voice(at + offset + i * 0.018, hit === 0 ? 1.55 : 0.88, (hit === 0 ? 0.095 : 0.052), (i - 1.5) * 0.26, (t) => {
        const tine = sine(f * t + 0.21 * Math.exp(-t * 13) * sine(f * 2 * t))
        return (tine + 0.13 * sine(f * 2.003 * t)) * Math.min(1, t * 85) * Math.exp(-t * 2.6)
      }, 0.33)
    })
  }
  for (const [offset, note] of [[0, root], [2.13, root + 7], [3.51, root + 12]]) {
    const f = frequency(note)
    moonlight.voice(at + offset, 0.65, 0.21, 0, (t) =>
      (sine(f * t) + 0.21 * sine(f * 2 * t)) * Math.min(1, t * 90) * Math.exp(-t * 4.5))
  }
  const arpeggio = [[0.99, moonLead[bar]], [2.62, moonLead[bar] - (bar % 2 ? 3 : 5)]]
  for (const [offset, note] of arpeggio) {
    const f = frequency(note)
    moonlight.voice(at + offset, 1.24, 0.14, bar % 2 ? 0.25 : -0.22, (t) =>
      (sine(f * t) + 0.22 * sine(f * 2.78 * t) * Math.exp(-t * 10)) *
      Math.min(1, t * 68) * Math.exp(-t * 4.7), 0.57)
  }
  for (const offset of [0.63, 1.05, 1.63, 2.63, 3.05, 3.63]) {
    let low = 0
    moonlight.voice(at + offset, 0.21, 0.064, offset > 2 ? -0.26 : 0.31, (t) => {
      const noise = random() * 2 - 1
      low += (noise - low) * 0.19
      return (noise - low) * Math.min(1, t * 72) * Math.exp(-t * 16)
    }, 0.16)
  }
}
writeFileSync(new URL('moonlight-music.wav', dir), moonlight.render(1.84))

// A syncopated synth-funk alternative with short stabs and a bouncing bassline.
const neon = createMix(8, 128)
const neonChords = [
  [40, [55, 59, 62, 66]], [40, [55, 59, 61, 66]], [45, [55, 59, 61, 64]], [43, [53, 57, 59, 64]],
  [40, [55, 59, 62, 67]], [48, [55, 59, 62, 64]], [45, [55, 59, 61, 66]], [47, [57, 60, 63, 66]],
]
const neonLead = [76, 71, 81, 79, 83, 79, 76, 75]
for (const [bar, [root, notes]] of neonChords.entries()) {
  const at = bar * 4
  for (const [offset, degree] of [[0, 0], [0.77, 12], [1.52, 7], [2.04, 0], [2.77, 10], [3.53, 12]]) {
    const f = frequency(root + degree)
    neon.voice(at + offset, 0.29, 0.28, 0, (t) => {
      const pluck = 0.33 * sine(f * 2 * t) + 0.13 * sine(f * 3 * t)
      return (sine(f * t) + pluck) * Math.min(1, t * 155) * Math.exp(-t * 8)
    })
  }
  for (const offset of [0.54, 1.29, 2.57, 3.29]) {
    notes.forEach((note, i) => {
      const f = frequency(note)
      neon.voice(at + offset, 0.25, 0.077, (i - 1.5) * 0.32, (t) =>
        (sine(f * t) + 0.32 * sine(f * 3.005 * t) * Math.exp(-t * 12)) *
        Math.min(1, t * 165) * Math.exp(-t * 10), 0.23)
    })
  }
  for (const [offset, note] of [[0.24, neonLead[bar]], [1.76, neonLead[bar] + 2], [3.58, neonLead[bar] - 5]]) {
    const f = frequency(note)
    neon.voice(at + offset, 0.44, 0.153, offset < 2 ? 0.22 : -0.28, (t) =>
      (sine(f * t + 0.11 * sine(8 * t)) + 0.24 * sine(f * 2 * t)) *
      Math.min(1, t * 120) * Math.exp(-t * 7.7), 0.51)
  }
  for (const offset of [0.012, 2.015, 2.84]) {
    neon.voice(at + offset, 0.21, 0.20, 0, (t) =>
      sine(53 * t + 1.62 * (1 - Math.exp(-t * 39))) * Math.min(1, t * 340) * Math.exp(-t * 17))
  }
  for (const offset of [0.54, 1.02, 1.54, 2.54, 3.02, 3.54]) {
    const backbeat = offset % 1 < 0.1
    neon.voice(at + offset, 0.15, backbeat ? 0.16 : 0.063, backbeat ? -0.14 : 0.31, (t) =>
      (random() * 2 - 1) * Math.min(1, t * 300) * Math.exp(-t * (backbeat ? 22 : 41)), 0.22)
  }
}
writeFileSync(new URL('neon-music.wav', dir), neon.render(1.74))

const songs = handMusic({ createMix, rhythmSection, sine, frequency, random })
for (const [index, song] of songs.entries()) {
  const rank = index + 1
  seed = 45173 + rank
  const output = fileURLToPath(new URL(`rank-music-${rank}.mp3`, dir))
  execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', [
    '-v', 'error', '-y', '-i', 'pipe:0', '-c:a', 'libmp3lame', '-b:a', '96k', output,
  ], { input: song() })
}
