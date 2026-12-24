import { writeFileSync, mkdirSync } from 'node:fs'
const rate = 22050
const dir = 'apps/client/public/sounds'
mkdirSync(dir, { recursive: true })
function wav(name, len, sample, gain = 1) {
  const n = Math.floor(len * rate)
  const data = Buffer.alloc(44 + 2 * n)
  data.write('RIFF')
  data.writeUInt32LE(data.length - 8, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(1, 22)
  data.writeUInt32LE(rate, 24)
  data.writeUInt32LE(rate * 2, 28)
  data.writeUInt16LE(2, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(n * 2, 40)
  // Round off sharp transients and broadband hiss before exporting each cue.
  let low = 0, body = 0, smooth = 0
  for (let i = 0; i < n; i++) {
    const t = i / rate
    low += 0.32 * (sample(t) - low)
    body += 0.32 * (low - body)
    smooth += 0.32 * (body - smooth)
    const s = smooth * Math.min(1, 160 * t, 125 * (len - t))
    const pcm = 9000 * gain * Math.max(-2, Math.min(2, s))
    data.writeInt16LE(Math.round(limitPeak(pcm)), 44 + i * 2)
  }
  writeFileSync(dir + '/' + name + '.wav', data)
}
const osc = (freq, t) => Math.sin(2 * Math.PI * freq * t)
function melody(name, notes, step, decay, gain = 1) {
  wav(name, notes.length * step + 0.24, (t) =>
    notes.reduce((sum, note, i) => {
      const u = t - step * i
      return u < 0
        ? sum
        : sum +
            (osc(note, u) + 0.1 * osc(note * 2, u)) *
              Math.exp(-u * decay) *
              Math.min(1, u * 125)
    }, 0), gain,
  )
}
melody('turn', [392, 392, 523.25], 0.115, 20, 3.0)
let seed = 1

function noise() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 2147483648 - 1
}
// A short pitch bend and a dry attack give the controls a common tactile sound.
function knock(t, f, decay) {
  if (t < 0) return 0
  const phase = f * t + f * 0.004 * (1 - Math.exp(-t * 130))
  const body = osc(1, phase) + 0.26 * osc(2.06, phase) + 0.13 * osc(3, phase)
  return (body + 0.48 * noise() * Math.exp(-t * 210)) * Math.min(1, t * 900) * Math.exp(-t * decay)
}
function clink(t, f) {
  if (t < 0) return 0
  const tone = osc(f, t) + 0.23 * osc(f * 1.63, t) + 0.09 * osc(f * 2.72, t)
  return (tone + 0.35 * noise() * Math.exp(-t * 190)) * Math.exp(-t * 56) * Math.min(1, t * 260)
}
function softTap(t, f, decay) {
  if (t < 0) return 0
  const phase = f * t + 0.48 * (1 - Math.exp(-t * 100))
  return (osc(1, phase) + 0.14 * osc(2, phase)) * Math.min(1, t * 230) * Math.exp(-t * decay)
}
wav('button', 0.127, t => softTap(t, 195, 38) + 0.38 * softTap(t - 0.026, 286, 48), 2.0)
wav('toggle', 0.14, t => 0.8 * softTap(t, 233, 48) + 0.58 * softTap(t - 0.042, 349, 44), 2.0)
wav('tick', 0.072, t => softTap(t, 290, 68), 2.0)
wav('check', 0.21, t => knock(t, 196, 48) + 0.78 * knock(t - 0.09, 222, 45), 3.5)
wav('chip', 0.235, t => 0.71 * clink(t, 510) + 0.87 * clink(t - 0.032, 385)
  + 0.59 * clink(t - 0.083, 650) + 0.4 * clink(t - 0.126, 460), 3.8)

// Filtered friction, followed by the snap of the edge hitting the felt.
let smooth = 0
function rustle(t, duration) {
  if (t < 0 || t >= duration) return 0
  smooth += 0.52 * (noise() - smooth)
  return smooth * Math.sin(Math.PI * t / duration) * (0.84 + 0.16 * osc(67, t))
}
function card(t) {
  return rustle(t, 0.085) + 0.45 * knock(t - 0.054, 315, 65) + 0.52 * knock(t - 0.062, 157, 48)
}
wav('deal', 0.28, t => card(t) + 0.82 * card(t - 0.067) + 0.7 * card(t - 0.131), 3.4)
wav('flip', 0.175, t => 0.4 * knock(t, 562, 65) + card(t), 3.6)
function chime(t, f) {
  if (t < 0) return 0
  const edge = osc(f * 2.01, t) * Math.exp(-t * 24)
  return (osc(f, t) + 0.17 * edge) * Math.min(1, t * 120) * Math.exp(-t * 11)
}
wav('joker', 0.46, t => 0.52 * softTap(t, 196, 34) + 0.55 * chime(t - 0.048, 261.63)
  + 0.49 * chime(t - 0.104, 329.63) + 0.44 * chime(t - 0.149, 392), 3.0)
const coins = [0, 0.028, 0.072, 0.092, 0.128, 0.196, 0.22, 0.262, 0.327, 0.38, 0.462]
wav('win', 0.84, t => {
  const cascade = coins.reduce((sum, at, i) => sum + clink(t - at, 410 + (i * 137 % 295)), 0)
  const flourish = chime(t - 0.054, 196) + chime(t - 0.128, 329.63) + chime(t - 0.196, 440)
    + chime(t - 0.32, 523.25) + 0.6 * chime(t - 0.32, 392) + 0.5 * chime(t - 0.36, 659.25)
  return 0.42 * cascade + 0.58 * flourish + 0.74 * knock(t - 0.312, 130.81, 14)
}, 2.7)
wav('toss', 0.25, t => rustle(t, 0.24) + 0.32 * osc(320 + 620 * t, t) * Math.sin(Math.PI * t / 0.25), 3.0)
wav('pop', 0.245, t => knock(t, 360, 34) + 0.52 * chime(t - 0.05, 493.88), 3.0)
wav('splat', 0.235, t => knock(t, 114, 31) + 0.96 * rustle(t, 0.13)
  + 0.42 * knock(t - 0.041, 435, 45) + 0.3 * knock(t - 0.117, 640, 63), 2.8)
wav('boom', 0.54, t => knock(t, 83, 9) + 0.71 * knock(t - 0.04, 127, 13)
  + noise() * Math.exp(-t * 12) + rustle(t, 0.38) * 0.48, 2.5)

// Preserve the original noise sequence for the table effects.
seed = 1
for (let i = 0; i < Math.floor(0.185 * rate); i++) noise()
wav('call', 0.28, (t) => {
  const tap = (u, f) => u < 0 ? 0 :
    (0.7 * osc(f, u) + 0.27 * osc(f * 1.71, u) + 0.16 * osc(f * 3.43, u)) *
      Math.min(1, u * 600) * Math.exp(-u * 48)
  return tap(t, 470) + tap(t - 0.084, 348) * 0.73
}, 4.8)
wav('bet', 0.28, (t) => {
  const body = osc(146 - t * 105, t) * Math.exp(-t * 28)
  const strike = (osc(510, t) + 0.24 * osc(1530, t)) * Math.exp(-t * 19)
  return body * 0.8 + strike * 0.53 + noise() * Math.exp(-t * 82) * 0.24
}, 3.4)
wav('raise', 0.43, (t) => {
  const up = 196 * 2 ** Math.min(1.25, Math.floor(t / 0.082) * 0.42)
  const tone = 0.64 * osc(up, t) + 0.21 * osc(up * 1.5, t) + 0.16 * osc(up * 3, t)
  const gate = Math.min(1, (t % 0.082) * 500, (0.082 - t % 0.082) * 195)
  return tone * gate * Math.exp(-Math.max(0, t - 0.21) * 13) * (0.88 + 0.12 * osc(29, t))
}, 4.0)
wav('fold', 0.32, (t) => {
  const paper = (noise() - noise() * 0.65) * (1 - Math.abs(osc(10, t))) * Math.exp(-t * 13)
  const drop = osc(248 - 250 * t, t) * Math.exp(-t * 9)
  return paper * 0.58 + drop * 0.47
}, 4.8)
// Leave 10% headroom for the mix and softly tame peaks across all cues.
function limitPeak(pcm) {
  const knee = 0.62 * 32768
  const range = 0.9 * 32768 - knee
  const excess = Math.abs(pcm) - knee
  if (excess <= 0) return pcm
  return Math.sign(pcm) * (knee + range * Math.tanh(excess / range))
}
wav('allin', 1.08, (t) => {
  const thump = (osc(76 - 24 * t, t) + 0.34 * osc(155 - 26 * t, t)) * Math.exp(-t * 5.8)
  const flare = (osc(110 + 190 * t, t) + 0.45 * osc(166 + 285 * t, t)) *
    Math.min(1, t * 15) * Math.exp(-t * 3.9)
  const sparks = t < 0.86 ? noise() * (0.28 + 0.24 * osc(54, t)) * Math.exp(-t * 4.5) : 0
  const u = Math.max(0, t - 0.19)
  const impact = (osc(60 - 12 * u, u) + 0.30 * osc(132, u)) * Math.exp(-u * 6.5)
  return thump * 1.43 + flare * 0.62 + sparks + impact * 0.86
}, 2.35)
wav('quench', 0.69, (t) => {
  const pour = noise() * Math.min(1, t * 17) * Math.exp(-Math.max(0, t - 0.12) * 6.2)
  const splash = (osc(165 - 100 * t, t) + 0.35 * osc(311 - 240 * t, t)) * Math.exp(-t * 13)
  const steam = t < 0.16 ? 0 : noise() * (0.3 + 0.14 * osc(54, t)) * Math.exp(-(t - 0.16) * 5)
  return pour * 0.58 + splash * 0.52 + steam
}, 3.8)

const timbre = {
  bell: (f, t) => osc(f, t) + 0.27 * osc(f * 2.71, t) * Math.exp(-t * 8),
  pulse: (f, t) => osc(f, t) + 0.24 * osc(f * 3, t) + 0.07 * osc(f * 5, t),
  glass: (f, t) => osc(f, t) + 0.22 * osc(f * 2.02, t) + 0.19 * osc(f * 3.92, t) * Math.exp(-t * 5),
  brass: (f, t) => osc(f, t) + 0.32 * osc(f * 2, t) + 0.17 * osc(f * 3, t) + 0.09 * osc(f * 4, t),
}

// A single high-card ping, followed by the other ranks in HAND_NAMES order.
wav('hand-0', 0.21, (t) => osc(329.63, t) * Math.exp(-t * 32), 2.8)
const handCues = [
  { wave: 'bell', chords: [[76], [81]], step: 0.073, tail: 0.22, decay: 20, bass: 0 },
  { wave: 'bell', chords: [[69], [76], [72], [81]], step: 0.066, tail: 0.25, decay: 17, bass: 0 },
  { wave: 'pulse', chords: [[57], [64], [69, 76]], step: 0.096, tail: 0.31, decay: 15, bass: 0.07 },
  { wave: 'pulse', chords: [[60], [62], [64], [67], [72]], step: 0.081, tail: 0.32, decay: 13, bass: 0.11 },
  { wave: 'glass', chords: [[77], [81], [84], [81], [77, 84]], step: 0.092, tail: 0.36, decay: 11, bass: 0.16 },
  { wave: 'bell', chords: [[60, 67], [64], [69, 72], [60, 65, 69, 77]], step: 0.13, tail: 0.39, decay: 9, bass: 0.23 },
  { wave: 'brass', chords: [[48], [48, 60], [55, 67], [48, 60, 72]], step: 0.145, tail: 0.42, decay: 8, bass: 0.29 },
  { wave: 'glass', chords: [[60, 72], [67], [76], [79], [72, 76, 84]], step: 0.12, tail: 0.48, decay: 7, bass: 0.35 },
  { wave: 'brass', chords: [[48, 60], [67], [72], [76], [79], [60, 67, 76, 84]], step: 0.13, tail: 0.51, decay: 6, bass: 0.42 },
]
handCues.forEach(({ wave, chords, step, tail, decay, bass }, index) => {
  // Shorten the envelopes and note spacing without shifting the pitch.
  const speed = 2.4
  step /= speed
  tail /= speed
  decay *= speed
  const duration = (chords.length - 1) * step + tail
  const phrase = chords.map((chord) => chord.map((note) => 220 * 2 ** ((note - 69) / 12)))
  let peak = 0
  const samples = Float32Array.from({ length: Math.floor(duration * rate) }, (_, i) => {
    const t = i / rate
    const chordTones = phrase.reduce((total, chord, beat) => {
      const u = t - beat * step
      if (u < 0) return total
      const envelope = Math.min(1, u * 135) * Math.exp(-u * decay)
      const tone = chord.reduce((sum, f) => sum + timbre[wave](f, u), 0) / Math.sqrt(chord.length)
      return total + tone * envelope
    }, 0)
    const bassImpact = osc(104, t) * Math.min(1, t * 140) * Math.exp(-t * 7 * speed)
    const value = chordTones + bassImpact * bass
    peak = Math.max(peak, Math.abs(value))
    return value
  })
  wav(`hand-${index + 1}`, duration, (t) => samples[Math.round(t * rate)] / peak, 2.8)
})
