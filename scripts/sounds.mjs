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
// Keep the legacy RNG offset for downstream cues before writing the 44.1 kHz chip cue below.
for (let i = 0; i < Math.floor(0.235 * rate); i++) {
  const t = i / rate
  clink(t, 510); clink(t - 0.032, 385); clink(t - 0.083, 650); clink(t - 0.126, 460)
}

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

// Preserve the original noise sequence for quench and downstream cues.
seed = 1
for (let i = 0; i < Math.floor(0.185 * rate); i++) noise()
for (let i = 0; i < Math.floor(0.28 * rate); i++) noise()
for (let i = 0; i < Math.floor(0.32 * rate); i++) { noise(); noise() }
// Leave 10% headroom for the mix and softly tame peaks across all cues.
function limitPeak(pcm) {
  const knee = 0.62 * 32768
  const range = 0.9 * 32768 - knee
  const excess = Math.abs(pcm) - knee
  if (excess <= 0) return pcm
  return Math.sign(pcm) * (knee + range * Math.tanh(excess / range))
}
for (let i = 0; i < Math.floor(0.86 * rate); i++) noise()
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

// Playful retro-pixel chicken emote cues (placed last so existing cues keep identical noise).
function cluck(t, f0, f1, decay) {
  if (t < 0) return 0
  const env = Math.min(1, t * 240) * Math.exp(-t * decay)
  const sweep = f0 + (f1 - f0) * (1 - Math.exp(-t * 36))
  const phase = f0 * t + ((f1 - f0) / 36) * (t * 36 - (1 - Math.exp(-t * 36)))
  return (0.72 * osc(1, phase) + 0.28 * osc(2.02, phase) + 0.1 * osc(sweep * 3, t) * Math.exp(-t * 42)) * env
}
wav('emote-bluff', 0.34, (t) =>
  0.55 * softTap(t, 330, 38)
  + 0.62 * softTap(t - 0.085, 349.23, 38)
  + 0.72 * cluck(t - 0.17, 460, 620, 26), 2.5)
wav('emote-catch', 0.4, (t) =>
  0.65 * knock(t, 280, 34)
  + 0.42 * softTap(t - 0.03, 460, 42)
  + 0.62 * cluck(t - 0.08, 560, 900, 22)
  + 0.58 * cluck(t - 0.19, 660, 1020, 20), 2.5)
wav('emote-spotlight', 0.46, (t) =>
  0.7 * knock(t, 145, 22)
  + 0.48 * chime(t - 0.04, 659.25)
  + 0.46 * chime(t - 0.17, 493.88)
  + 0.5 * cluck(t - 0.25, 580, 860, 24), 2.4)
wav('emote-allin', 0.44, (t) =>
  0.6 * knock(t, 220, 26)
  + 0.46 * chime(t - 0.02, 523.25)
  + 0.5 * chime(t - 0.09, 659.25)
  + 0.55 * chime(t - 0.16, 783.99)
  + 0.55 * cluck(t - 0.2, 540, 880, 20), 2.3)
wav('emote-rich', 0.46, (t) =>
  0.52 * chime(t, 783.99)
  + 0.52 * chime(t - 0.07, 987.77)
  + 0.56 * chime(t - 0.14, 1174.66)
  + 0.6 * chime(t - 0.22, 1567.98), 2.2)
wav('emote-cry', 0.44, (t) =>
  0.55 * cluck(t, 640, 420, 18)
  + 0.55 * cluck(t - 0.12, 500, 310, 17)
  + 0.48 * softTap(t - 0.26, 360, 34), 2.4)
wav('emote-sweat', 0.36, (t) =>
  0.52 * softTap(t, 520, 44)
  + 0.56 * softTap(t - 0.09, 440, 42)
  + 0.62 * cluck(t - 0.18, 420, 340, 26), 2.4)
wav('emote-gg', 0.4, (t) =>
  0.58 * knock(t, 360, 48)
  + 0.58 * knock(t - 0.095, 395, 48)
  + 0.55 * chime(t - 0.17, 880)
  + 0.55 * chime(t - 0.24, 1174.66), 2.3)
wav('emote-sleep', 0.48, (t) =>
  0.48 * cluck(t, 390, 290, 14)
  + 0.44 * cluck(t - 0.17, 320, 240, 13)
  + 0.58 * softTap(t - 0.35, 680, 56), 2.3)
wav('chat', 0.18, (t) =>
  0.62 * softTap(t, 392, 46)
  + 0.54 * softTap(t - 0.048, 523.25, 42), 2.1)
wav('emote-laugh', 0.44, (t) =>
  0.55 * cluck(t, 520, 740, 30)
  + 0.58 * cluck(t - 0.095, 580, 820, 30)
  + 0.62 * cluck(t - 0.19, 640, 900, 26)
  + 0.5 * chime(t - 0.28, 1046.5), 2.3)
wav('emote-bonk', 0.4, (t) =>
  0.82 * knock(t, 195, 22)
  + 0.52 * softTap(t - 0.02, 130, 24)
  + 0.48 * cluck(t - 0.11, 780, 320, 18), 2.5)
wav('emote-magic', 0.46, (t) =>
  0.46 * chime(t, 659.25)
  + 0.48 * chime(t - 0.06, 783.99)
  + 0.52 * chime(t - 0.12, 987.77)
  + 0.56 * chime(t - 0.18, 1318.51)
  + 0.5 * chime(t - 0.25, 1567.98), 2.1)
wav('emote-panic', 0.42, (t) =>
  0.64 * cluck(t, 620, 1080, 26)
  + 0.66 * cluck(t - 0.11, 700, 1180, 24)
  + 0.48 * knock(t - 0.24, 340, 38), 2.3)
wav('emote-love', 0.4, (t) =>
  0.54 * chime(t, 587.33)
  + 0.62 * chime(t - 0.1, 880)
  + 0.45 * softTap(t - 0.2, 698.46, 32), 2.2)
wav('emote-party', 0.46, (t) =>
  0.54 * knock(t, 280, 36)
  + 0.52 * cluck(t - 0.04, 440, 740, 18)
  + 0.54 * chime(t - 0.16, 1046.5)
  + 0.58 * chime(t - 0.24, 1318.51), 2.2)

// High-definition 44.1 kHz studio DSP cues for chip transfer and table actions.
// Each cue uses smooth dual-pole low-pass filtering (<= 4.4 kHz) to avoid harsh highs
// while keeping clear rhythmic, harmonic, and timbral separation across all actions.
const HD_RATE = 44100
const TAU = Math.PI * 2

function rng(seed = 1) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 2147483648 - 1
  }
}

function makeBuf(lenSec) {
  return new Float32Array(Math.floor(lenSec * HD_RATE))
}

function biquad(buf, type, fc, Q = 0.707) {
  const out = new Float32Array(buf.length)
  const w0 = TAU * Math.min(fc, HD_RATE * 0.45) / HD_RATE
  const c = Math.cos(w0), s = Math.sin(w0)
  const alpha = s / (2 * Q)
  let b0, b1, b2, a0, a1, a2
  if (type === 'lp') {
    b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2
    a0 = 1 + alpha; a1 = -2 * c; a2 = 1 - alpha
  } else if (type === 'hp') {
    b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2
    a0 = 1 + alpha; a1 = -2 * c; a2 = 1 - alpha
  } else {
    b0 = alpha; b1 = 0; b2 = -alpha
    a0 = 1 + alpha; a1 = -2 * c; a2 = 1 - alpha
  }
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let i = 0; i < buf.length; i++) {
    const x0 = buf[i]
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    out[i] = y0
    x2 = x1; x1 = x0; y2 = y1; y1 = y0
  }
  return out
}

function addRoom(buf, mix = 0.14) {
  const taps = [
    { ms: 9.2, g: 0.56 },
    { ms: 17.5, g: 0.34 },
    { ms: 28.0, g: 0.20 },
  ]
  const wet = new Float32Array(buf.length)
  for (const tap of taps) {
    const d = Math.round((tap.ms / 1000) * HD_RATE)
    for (let i = d; i < buf.length; i++) wet[i] += buf[i - d] * tap.g
  }
  const damped = biquad(wet, 'lp', 2000, 0.7)
  const out = new Float32Array(buf.length)
  for (let i = 0; i < buf.length; i++) out[i] = buf[i] + damped[i] * mix
  return out
}

function writeWav44(name, buf, { targetPeak = 0.85, lpHz = 3800, drive = 1.1 } = {}) {
  let x = biquad(buf, 'hp', 28, 0.707)
  if (lpHz) {
    x = biquad(x, 'lp', lpHz, 0.707)
    x = biquad(x, 'lp', lpHz * 1.16, 0.707)
  }
  const fadeIn = Math.min(Math.floor(0.002 * HD_RATE), x.length)
  const fadeOut = Math.min(Math.floor(0.016 * HD_RATE), x.length)
  for (let i = 0; i < fadeIn; i++) x[i] *= i / fadeIn
  for (let i = 0; i < fadeOut; i++) x[x.length - 1 - i] *= i / fadeOut
  let peak = 1e-6
  for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]))
  const scale = (targetPeak * drive) / peak
  const knee = 0.72
  const ceil = Math.min(0.92, targetPeak + 0.04)
  const range = Math.max(0.05, ceil - knee)

  const n = x.length
  const data = Buffer.alloc(44 + 2 * n)
  data.write('RIFF')
  data.writeUInt32LE(data.length - 8, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(1, 22)
  data.writeUInt32LE(HD_RATE, 24)
  data.writeUInt32LE(HD_RATE * 2, 28)
  data.writeUInt16LE(2, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) {
    const v = x[i] * scale
    const a = Math.abs(v)
    const limited = a <= knee ? v : Math.sign(v) * (knee + range * Math.tanh((a - knee) / range))
    const pcm = Math.max(-32767, Math.min(32767, Math.round(limited * 32767)))
    data.writeInt16LE(pcm, 44 + i * 2)
  }
  writeFileSync(dir + '/' + name + '.wav', data)
}

function addWarmChipHit(buf, startSec, pitch, amp, rand, { warm = 0.6, bright = 0.45, felt = 0.14 } = {}) {
  const start = Math.floor(startSec * HD_RATE)
  const len = Math.floor(0.042 * HD_RATE)
  const tmp = new Float32Array(len)
  for (let i = 0; i < len; i++) {
    const t = i / HD_RATE
    const atk = Math.sin(Math.min(1, t / 0.0011) * Math.PI * 0.5)
    const exc = rand() * atk * Math.exp(-t * 400) + (t > 0.0036 ? rand() * Math.exp(-(t - 0.0036) * 560) * 0.36 : 0)
    tmp[i] = exc
  }
  const lowBody = biquad(tmp, 'bp', 1060 * pitch, 2.3)
  const midClick = biquad(tmp, 'bp', 2020 * pitch, 2.7)
  const topCrisp = biquad(tmp, 'bp', 3050 * pitch, 2.0)
  const p1 = rand() * TAU, p2 = rand() * TAU
  for (let i = 0; i < len && start + i < buf.length; i++) {
    const t = i / HD_RATE
    const atk = Math.sin(Math.min(1, t / 0.0014) * Math.PI * 0.5)
    const body = (
      Math.sin(TAU * 880 * pitch * t + p1) * Math.exp(-t * 175) * (0.58 + warm * 0.28) +
      Math.sin(TAU * 1620 * pitch * t + p2) * Math.exp(-t * 230) * (0.52 + bright * 0.22) +
      Math.sin(TAU * 2520 * pitch * t) * Math.exp(-t * 320) * (0.26 * bright)
    )
    const feltThump = felt > 0 ? Math.sin(TAU * (225 + 90 * Math.exp(-t * 160)) * t) * Math.exp(-t * 135) * felt : 0
    buf[start + i] += (
      lowBody[i] * (1.18 + warm * 0.52) +
      midClick[i] * (1.15 + bright * 0.45) +
      topCrisp[i] * (0.34 * bright) +
      body * 0.68 +
      feltThump
    ) * atk * amp
  }
}

function addPunch(buf, startSec, fStart, fEnd, amp, decay = 15) {
  const s0 = Math.floor(startSec * HD_RATE)
  let ph = 0
  for (let i = 0; s0 + i < buf.length; i++) {
    const t = i / HD_RATE
    if (t > 0.35) break
    const f = fEnd + (fStart - fEnd) * Math.exp(-t * 42)
    ph += TAU * f / HD_RATE
    const env = Math.min(1, t * 1400) * Math.exp(-t * decay)
    buf[s0 + i] += Math.tanh(Math.sin(ph) * 1.55) * env * amp
  }
}

function addSnap(buf, startSec, fc, amp, rand, decay = 120) {
  const s0 = Math.floor(startSec * HD_RATE)
  const len = Math.floor(0.055 * HD_RATE)
  const n = new Float32Array(len)
  for (let i = 0; i < len; i++) n[i] = rand() * Math.exp(-(i / HD_RATE) * decay)
  const f = biquad(n, 'bp', fc, 1.5)
  for (let i = 0; i < len && s0 + i < buf.length; i++) buf[s0 + i] += f[i] * amp
}

function addBraaam(buf, startSec, freqs, amp, decay, {
  grit = 2.4, cutoffStart = 2100, cutoffEnd = 900, attack = 0.008, hold = 0.04, maxDur = 0.9, detuneSpread = 0.009, pitchDrop = 0.0,
} = {}) {
  const s0 = Math.floor(startSec * HD_RATE)
  const len = Math.min(buf.length - s0, Math.floor(maxDur * HD_RATE))
  if (len <= 0) return
  const raw = new Float32Array(len)
  for (const [f0, w] of freqs) {
    for (const dt of [1 - detuneSpread, 1, 1 + detuneSpread]) {
      let ph = 0
      for (let i = 0; i < len; i++) {
        const t = i / HD_RATE
        const f = f0 * dt * (1 - pitchDrop * Math.min(1, t / 0.35))
        ph += TAU * f / HD_RATE
        const s =
          Math.sin(ph) +
          0.66 * Math.sin(ph * 2) +
          0.44 * Math.sin(ph * 3) +
          0.28 * Math.sin(ph * 4) +
          0.16 * Math.sin(ph * 5) +
          0.09 * Math.sin(ph * 6)
        raw[i] += s * w * 0.34
      }
    }
  }
  let lp = 0, bp = 0
  for (let i = 0; i < len; i++) {
    const t = i / HD_RATE
    const env = Math.min(1, t / attack) * (t < hold ? 1 : Math.exp(-(t - hold) * decay))
    const sat = Math.tanh(raw[i] * grit) * env
    const fc = cutoffEnd + (cutoffStart - cutoffEnd) * Math.exp(-t * 5.5)
    const f = 2 * Math.sin(Math.PI * Math.min(fc, HD_RATE * 0.4) / HD_RATE)
    const hp = sat - lp - 0.85 * bp
    bp += f * hp
    lp += f * bp
    buf[s0 + i] += lp * amp
  }
}

// Chip transfer (C1): 5 dry warm clay poker chip clacks over a subtle felt brush.
{
  const rand = rng(701)
  const buf = makeBuf(0.38)
  const brush = makeBuf(0.38)
  for (let i = 0; i < brush.length; i++) {
    const t = i / HD_RATE
    brush[i] = t < 0.14 ? rand() * Math.sin(Math.PI * t / 0.14) * 0.12 : 0
  }
  const fBrush = biquad(brush, 'bp', 980, 1.1)
  for (let i = 0; i < buf.length; i++) buf[i] += fBrush[i]
  const hits = [
    [0.004, 0.94, 0.88], [0.044, 1.02, 1.00], [0.086, 0.98, 0.94],
    [0.154, 1.06, 1.06], [0.206, 1.00, 0.86],
  ]
  for (const [at, p, a] of hits) addWarmChipHit(buf, at, p, a, rand, { warm: 0.6, bright: 0.58, felt: 0.12 })
  writeWav44('chip', addRoom(buf, 0.11), { targetPeak: 0.84, lpHz: 4400, drive: 1.55 })
}

// Call (L3): calm midnight jazz acoustic double-pluck (D4 -> G4).
{
  const rand = rng(3003)
  const buf = makeBuf(0.32)
  const plucks = [
    [0.000, 293.66, 0.88, 19],
    [0.074, 392.00, 1.00, 13.5],
  ]
  for (const [at, f, amp, dec] of plucks) {
    const s0 = Math.floor(at * HD_RATE)
    for (let i = 0; s0 + i < buf.length; i++) {
      const t = i / HD_RATE
      const atk = Math.min(1, t * 900)
      const s =
        Math.sin(TAU * f * t) * 0.78 +
        Math.sin(TAU * f * 2 * t) * 0.36 * Math.exp(-t * 16) +
        Math.sin(TAU * f * 3 * t) * 0.16 * Math.exp(-t * 32) +
        Math.sin(TAU * f * 4 * t) * 0.08 * Math.exp(-t * 50)
      const nail = rand() * Math.exp(-t * 420) * 0.14
      buf[s0 + i] += (s + nail) * atk * Math.exp(-t * dec) * amp
    }
  }
  writeWav44('call', addRoom(buf, 0.16), { targetPeak: 0.80, lpHz: 3800, drive: 1.12 })
}

// Bet (B1 boosted): heavy crimson table stamp with warm C3+G3 low anchor.
{
  const rand = rng(4001)
  const buf = makeBuf(0.37)
  addPunch(buf, 0.000, 185, 50, 1.05, 13.5)
  addSnap(buf, 0.000, 860, 0.95, rand, 95)
  const s0 = Math.floor(0.005 * HD_RATE)
  for (let i = 0; s0 + i < buf.length; i++) {
    const t = i / HD_RATE
    const env = Math.min(1, t * 550) * Math.exp(-t * 12.5)
    const ch =
      Math.sin(TAU * 130.81 * t) * 0.68 +
      Math.sin(TAU * 196.00 * t) * 0.50 +
      Math.sin(TAU * 261.63 * t) * 0.28 * Math.exp(-t * 15)
    buf[s0 + i] += Math.tanh(ch * 1.25) * env * 0.74
  }
  addWarmChipHit(buf, 0.010, 0.82, 0.36, rand, { warm: 0.9, bright: 0.25, felt: 0.22 })
  writeWav44('bet', addRoom(buf, 0.14), { targetPeak: 0.89, lpHz: 3600, drive: 1.38 })
}

// Raise (R3): relentless semitone three-hit dark brass & sub hammer (D -> Eb -> E).
{
  const rand = rng(1003)
  const buf = makeBuf(0.48)
  addPunch(buf, 0.000, 185, 52, 0.78, 22)
  addSnap(buf, 0.000, 1250, 0.85, rand, 180)
  addBraaam(buf, 0.000, [[146.83, 0.7], [220.0, 0.55]], 0.82, 22, { grit: 2.3, cutoffStart: 1650, cutoffEnd: 900, maxDur: 0.068 })
  addPunch(buf, 0.068, 205, 50, 0.92, 20)
  addSnap(buf, 0.068, 1500, 1.1, rand, 160)
  addBraaam(buf, 0.068, [[155.56, 0.72], [233.08, 0.58]], 0.92, 20, { grit: 2.5, cutoffStart: 1950, cutoffEnd: 1000, maxDur: 0.070 })
  addPunch(buf, 0.138, 250, 42, 1.12, 11)
  addSnap(buf, 0.138, 1750, 1.5, rand, 120)
  addBraaam(buf, 0.138, [
    [82.41, 0.56], [123.47, 0.48], [164.81, 0.74],
    [174.61, 0.36], [246.94, 0.62], [329.63, 0.48],
  ], 1.1, 6.0, { grit: 2.8, cutoffStart: 2350, cutoffEnd: 860, attack: 0.005, hold: 0.05 })
  writeWav44('raise', addRoom(buf, 0.17), { targetPeak: 0.89, lpHz: 3750, drive: 1.3 })
}

// Fold (F1): smooth linen card swoosh across felt followed by a cool downward ash fade.
{
  const rand = rng(5001)
  const buf = makeBuf(0.36)
  let lp = 0, bp = 0
  for (let i = 0; i < buf.length; i++) {
    const t = i / HD_RATE
    const env = t < 0.18 ? Math.sin(Math.PI * t / 0.18) * Math.exp(-t * 4.8) : 0
    const fc = 680 + 2250 * Math.exp(-t * 14)
    const f = 2 * Math.sin(Math.PI * Math.min(fc, HD_RATE * 0.4) / HD_RATE)
    const x = rand() * env
    const hp = x - lp - 0.68 * bp
    bp += f * hp; lp += f * bp
    buf[i] += bp * 1.05
  }
  for (let i = 0; i < Math.floor(0.04 * HD_RATE); i++) {
    const t = i / HD_RATE
    buf[i] += Math.sin(TAU * (520 - 180 * t * 18) * t) * Math.exp(-t * 125) * 0.22
  }
  let ph = 0
  for (let i = Math.floor(0.055 * HD_RATE); i < buf.length; i++) {
    const t = i / HD_RATE - 0.055
    ph += TAU * (178 + 130 * Math.exp(-t * 8.5)) / HD_RATE
    const env = Math.min(1, t * 42) * Math.exp(-t * 9.5)
    buf[i] += (Math.sin(ph) + 0.09 * Math.sin(3 * ph)) * env * 0.65
  }
  writeWav44('fold', addRoom(buf, 0.13), { targetPeak: 0.76, lpHz: 3800, drive: 1.15 })
}

// All In (A1): ignition pull -> 31 Hz seismic sub collapse, roaring dark flame, apocalyptic BRAAAM, and embers.
{
  const rand = rng(2001)
  const buf = makeBuf(1.18)
  let lpS = 0, bpS = 0
  for (let i = 0; i < Math.floor(0.050 * HD_RATE); i++) {
    const u = (i / HD_RATE) / 0.050
    const fc = 300 + 2200 * u * u
    const f = 2 * Math.sin(Math.PI * Math.min(fc, HD_RATE * 0.4) / HD_RATE)
    const x = rand() * (0.2 + 0.8 * u * u)
    const hp = x - lpS - 0.55 * bpS
    bpS += f * hp; lpS += f * bpS
    buf[i] += bpS * 0.55
  }
  const boom = 0.048
  let phSub = 0
  for (let i = Math.floor(boom * HD_RATE); i < buf.length; i++) {
    const t = (i / HD_RATE) - boom
    phSub += TAU * (31 + 124 * Math.exp(-t * 16)) / HD_RATE
    buf[i] += Math.tanh(Math.sin(phSub) * 1.65) * Math.min(1, t * 500) * Math.exp(-t * 2.9) * 0.92
  }
  addPunch(buf, boom, 260, 42, 0.95, 11)
  addSnap(buf, boom, 1400, 1.5, rand, 85)
  addPunch(buf, 0.215, 165, 36, 0.68, 8.5)
  let lp = 0, bp = 0
  for (let i = Math.floor(boom * HD_RATE); i < buf.length; i++) {
    const t = (i / HD_RATE) - boom
    const env = Math.min(1, t * 24) * Math.exp(-Math.max(0, t - 0.18) * 2.4)
    const fc = 200 + 1850 * Math.sin(Math.PI * Math.min(1, t / 0.58)) * Math.exp(-t * 1.25)
    const f = 2 * Math.sin(Math.PI * Math.min(fc, HD_RATE * 0.4) / HD_RATE)
    const x = rand() * env
    const hp = x - lp - 0.62 * bp
    bp += f * hp; lp += f * bp
    buf[i] += bp * 0.72
  }
  addBraaam(buf, boom + 0.015, [
    [49.00, 0.45], [65.41, 0.68], [98.00, 0.56], [130.81, 0.72],
    [138.59, 0.40], [196.00, 0.56], [261.63, 0.42], [311.13, 0.30],
  ], 1.08, 2.7, { grit: 2.9, cutoffStart: 2350, cutoffEnd: 620, attack: 0.032, hold: 0.22, maxDur: 1.1, detuneSpread: 0.012, pitchDrop: 0.025 })
  const sparkBuf = makeBuf(1.18)
  for (let k = 0; k < 34; k++) {
    const at = 0.14 + (k / 34) * 0.86 + rand() * 0.015
    const s0 = Math.floor(at * HD_RATE)
    const fSp = 1350 + Math.abs(rand()) * 1900
    const amp = (0.24 + Math.abs(rand()) * 0.34) * Math.exp(-(at - 0.14) * 1.25)
    for (let i = 0; i < Math.floor(0.013 * HD_RATE) && s0 + i < sparkBuf.length; i++) {
      const t = i / HD_RATE
      sparkBuf[s0 + i] += (Math.sin(TAU * fSp * t) * 0.5 + rand() * 0.65) * Math.exp(-t * 320) * amp
    }
  }
  const sp = biquad(biquad(sparkBuf, 'hp', 1000, 0.7), 'lp', 3400, 0.7)
  for (let i = 0; i < buf.length; i++) buf[i] += sp[i] * 0.42
  writeWav44('allin', addRoom(buf, 0.24), { targetPeak: 0.90, lpHz: 4200, drive: 1.38 })
}

// ===== 5-Set In-Place Board Reveal Studio DSP Cues (44.1 kHz, <= 3.8 kHz low-pass) =====
function addRevealChime(buf, startSec, freq, amp, decay = 12) {
  const s0 = Math.floor(startSec * HD_RATE)
  for (let i = 0; s0 + i < buf.length; i++) {
    const t = i / HD_RATE
    if (t > 0.46) break
    const env = Math.min(1, t * 240) * Math.exp(-t * decay)
    const tone = Math.sin(TAU * freq * t) + 0.22 * Math.sin(TAU * freq * 2.01 * t) * Math.exp(-t * 20)
    buf[s0 + i] += tone * env * amp
  }
}

// 1. reveal-lift: airy upward hoist before flip or slam
{
  const rand = rng(6101)
  const buf = makeBuf(0.24)
  let lp = 0, bp = 0
  for (let i = 0; i < buf.length; i++) {
    const t = i / HD_RATE, u = Math.min(1, t / 0.22)
    const env = Math.sin(Math.PI * u)
    const fc = 380 + 1350 * u
    const f = 2 * Math.sin(Math.PI * Math.min(fc, HD_RATE * 0.4) / HD_RATE)
    bp += f * (rand() * env - lp - 0.65 * bp); lp += f * bp
    buf[i] += bp * 0.62 + Math.sin(TAU * (125 + 150 * u * u) * t) * env * 0.34
  }
  writeWav44('reveal-lift', addRoom(buf, 0.12), { targetPeak: 0.72, lpHz: 3200, drive: 1.15 })
}

// 2. reveal-squeeze: slow tactile linen corner-peel friction
{
  const rand = rng(6102)
  const buf = makeBuf(0.84)
  let lp = 0, bp = 0
  for (let i = 0; i < buf.length; i++) {
    const t = i / HD_RATE, u = Math.min(1, t / 0.82)
    const env = Math.sin(Math.PI * u) * (0.72 + 0.28 * Math.sin(TAU * 6.5 * t))
    const fc = 820 + 980 * u
    const f = 2 * Math.sin(Math.PI * Math.min(fc, HD_RATE * 0.4) / HD_RATE)
    bp += f * (rand() * env - lp - 0.75 * bp); lp += f * bp
    buf[i] += bp * 0.65 + Math.sin(TAU * 72 * t) * Math.sin(Math.PI * u) * 0.18
  }
  writeWav44('reveal-squeeze', addRoom(buf, 0.12), { targetPeak: 0.64, lpHz: 2900, drive: 1.1 })
}

// 3. reveal-snap: crisp thumb-release flick pop after river squeeze
{
  const rand = rng(6103)
  const buf = makeBuf(0.24)
  addSnap(buf, 0.000, 1780, 1.05, rand, 115)
  addPunch(buf, 0.004, 380, 130, 0.7, 28)
  addRevealChime(buf, 0.014, 523.25, 0.34, 18)
  writeWav44('reveal-snap', addRoom(buf, 0.14), { targetPeak: 0.82, lpHz: 3800, drive: 1.2 })
}

// 4. reveal-slam: Balatro heavy felt-stamp thud (Flop 1-2-3 & Turn)
{
  const rand = rng(6201)
  const buf = makeBuf(0.36)
  addPunch(buf, 0.000, 208, 48, 1.08, 13)
  addSnap(buf, 0.000, 900, 1.04, rand, 95)
  for (let i = 0; i < buf.length; i++) {
    const t = i / HD_RATE
    const env = Math.min(1, t * 540) * Math.exp(-t * 12)
    const ch = Math.sin(TAU * 130.81 * t) * 0.66 + Math.sin(TAU * 196 * t) * 0.46 + Math.sin(TAU * 261.63 * t) * 0.22 * Math.exp(-t * 15)
    buf[i] += Math.tanh(ch * 1.25) * env * 0.68
  }
  writeWav44('reveal-slam', addRoom(buf, 0.15), { targetPeak: 0.86, lpHz: 3500, drive: 1.3 })
}

// 5. reveal-charge: rising low-pass sub-brass tension swell (Set 2 River)
{
  const rand = rng(6202)
  const buf = makeBuf(0.84)
  let ph = 0, lp = 0, bp = 0
  for (let i = 0; i < buf.length; i++) {
    const t = i / HD_RATE, u = Math.min(1, t / 0.80)
    ph += TAU * (72 + 52 * u * u) / HD_RATE
    const env = Math.min(1, t * 12) * (0.3 + 0.7 * u * u) * (t > 0.78 ? Math.max(0, 1 - (t - 0.78) / 0.06) : 1)
    const vib = 0.84 + 0.16 * Math.sin(TAU * (8 + 14 * u) * t)
    const raw = (Math.sin(ph) + 0.55 * Math.sin(ph * 2) + 0.3 * Math.sin(ph * 3) + 0.18 * rand()) * env * vib
    const fc = 260 + 1480 * u * u
    const f = 2 * Math.sin(Math.PI * Math.min(fc, HD_RATE * 0.4) / HD_RATE)
    bp += f * (raw - lp - 0.75 * bp); lp += f * bp
    buf[i] += lp * 0.85
  }
  writeWav44('reveal-charge', addRoom(buf, 0.16), { targetPeak: 0.74, lpHz: 2800, drive: 1.15 })
}

// 6. reveal-boss: River guillotine boss slam + warm fifth resonance
{
  const rand = rng(6203)
  const buf = makeBuf(0.56)
  addPunch(buf, 0.000, 245, 38, 1.25, 9.5)
  addPunch(buf, 0.022, 145, 42, 0.65, 11)
  addSnap(buf, 0.000, 1120, 1.35, rand, 78)
  for (let i = 0; i < buf.length; i++) {
    const t = i / HD_RATE
    const env = Math.min(1, t * 600) * Math.exp(-t * 7.2)
    const ch =
      Math.sin(TAU * 98 * t) * 0.62 +
      Math.sin(TAU * 146.83 * t) * 0.58 +
      Math.sin(TAU * 196 * t) * 0.46 +
      Math.sin(TAU * 293.66 * t) * 0.30 * Math.exp(-t * 10)
    buf[i] += Math.tanh(ch * 1.45) * env * 0.78
  }
  addRevealChime(buf, 0.032, 587.33, 0.24, 14)
  addRevealChime(buf, 0.068, 783.99, 0.20, 13)
  writeWav44('reveal-boss', addRoom(buf, 0.20), { targetPeak: 0.88, lpHz: 3600, drive: 1.34 })
}

// 7. reveal-fan: warm harp/marimba upward fan arpeggio (Set 3 Flop)
{
  const buf = makeBuf(0.38)
  addRevealChime(buf, 0.000, 523.25, 0.52, 16)
  addRevealChime(buf, 0.055, 659.25, 0.55, 15)
  addRevealChime(buf, 0.110, 783.99, 0.62, 13)
  writeWav44('reveal-fan', addRoom(buf, 0.16), { targetPeak: 0.74, lpHz: 3600, drive: 1.1 })
}

// 8. reveal-magic: crisp finger-snap + bell chime (Set 3 Flop/Turn)
{
  const rand = rng(6301)
  const buf = makeBuf(0.32)
  addSnap(buf, 0.000, 1650, 0.65, rand, 130)
  addRevealChime(buf, 0.010, 659.25, 0.55, 15)
  addRevealChime(buf, 0.050, 987.77, 0.46, 13)
  writeWav44('reveal-magic', addRoom(buf, 0.15), { targetPeak: 0.76, lpHz: 3700, drive: 1.12 })
}

// 9. reveal-whir: fluttering card-edge air spin (Set 3 Turn)
{
  const rand = rng(6302)
  const buf = makeBuf(0.62)
  let lp = 0, bp = 0
  for (let i = 0; i < buf.length; i++) {
    const t = i / HD_RATE, u = Math.min(1, t / 0.6)
    const env = Math.sin(Math.PI * u) * (0.5 + 0.5 * Math.sin(TAU * (15 - 8 * u) * t))
    const fc = 900 + 1200 * (1 - u)
    const f = 2 * Math.sin(Math.PI * Math.min(fc, HD_RATE * 0.4) / HD_RATE)
    bp += f * (rand() * env - lp - 0.65 * bp); lp += f * bp
    buf[i] += bp * 0.8
  }
  writeWav44('reveal-whir', addRoom(buf, 0.13), { targetPeak: 0.66, lpHz: 3400, drive: 1.1 })
}

// 10. reveal-phantom: accelerating illusion spin shimmer (Set 3 River)
{
  const rand = rng(6303)
  const buf = makeBuf(1.0)
  let lp = 0, bp = 0
  for (let i = 0; i < buf.length; i++) {
    const t = i / HD_RATE, u = Math.min(1, t / 0.96)
    const env = Math.min(1, t * 10) * (0.25 + 0.75 * u) * (0.5 + 0.5 * Math.sin(TAU * (7 + 22 * u * u) * t))
    const fc = 700 + 2000 * u * u
    const f = 2 * Math.sin(Math.PI * Math.min(fc, HD_RATE * 0.4) / HD_RATE)
    bp += f * (rand() * env - lp - 0.7 * bp); lp += f * bp
    buf[i] += bp * 0.65 + Math.sin(TAU * (260 + 260 * u * u) * t) * env * 0.22
  }
  writeWav44('reveal-phantom', addRoom(buf, 0.16), { targetPeak: 0.68, lpHz: 3400, drive: 1.12 })
}

// 11. reveal-parry: crisp 1-frame parry snap + crystalline chord (Set 3 River)
{
  const rand = rng(6304)
  const buf = makeBuf(0.48)
  addPunch(buf, 0.000, 260, 88, 0.75, 16)
  addSnap(buf, 0.000, 2100, 0.95, rand, 120)
  addRevealChime(buf, 0.005, 587.33, 0.45, 9.5)
  addRevealChime(buf, 0.015, 880.0, 0.48, 9.0)
  addRevealChime(buf, 0.030, 1174.66, 0.42, 8.5)
  writeWav44('reveal-parry', addRoom(buf, 0.20), { targetPeak: 0.84, lpHz: 3800, drive: 1.18 })
}

// 12. reveal-slash: low-passed katana light-blade sweep (Set 4 Flop/Turn)
{
  const rand = rng(6401)
  const buf = makeBuf(0.28)
  let lp = 0, bp = 0
  for (let i = 0; i < buf.length; i++) {
    const t = i / HD_RATE, u = Math.min(1, t / 0.24)
    const env = Math.sin(Math.PI * u) * Math.exp(-t * 5)
    const fc = 2800 - 1650 * u
    const f = 2 * Math.sin(Math.PI * Math.min(fc, HD_RATE * 0.4) / HD_RATE)
    bp += f * (rand() * env - lp - 0.5 * bp); lp += f * bp
    buf[i] += bp * 0.95 + Math.sin(TAU * (1280 - 420 * u) * t) * env * 0.26
  }
  addSnap(buf, 0.015, 2200, 0.8, rand, 140)
  writeWav44('reveal-slash', addRoom(buf, 0.14), { targetPeak: 0.78, lpHz: 3800, drive: 1.18 })
}

// 13. reveal-focus: high-Q steel sheath focus resonance (Set 4 River)
{
  const buf = makeBuf(0.85)
  for (let i = 0; i < buf.length; i++) {
    const t = i / HD_RATE, u = Math.min(1, t / 0.82)
    const env = Math.sin(Math.PI * u) * (0.35 + 0.65 * u)
    buf[i] += (Math.sin(TAU * (880 + 44 * u) * t) * 0.42 + Math.sin(TAU * 1320 * t) * 0.2) * env
  }
  writeWav44('reveal-focus', addRoom(buf, 0.18), { targetPeak: 0.56, lpHz: 3200, drive: 1.05 })
}

// 14. reveal-flash: iaijutsu flash finisher cut (Set 4 River)
{
  const rand = rng(6402)
  const buf = makeBuf(0.42)
  addPunch(buf, 0.000, 220, 48, 0.95, 13)
  addSnap(buf, 0.000, 2400, 1.15, rand, 110)
  let lp = 0, bp = 0
  for (let i = 0; i < buf.length; i++) {
    const t = i / HD_RATE, u = Math.min(1, t / 0.28)
    const env = Math.exp(-t * 8.5)
    const fc = 3000 - 1900 * u
    const f = 2 * Math.sin(Math.PI * Math.min(fc, HD_RATE * 0.4) / HD_RATE)
    bp += f * (rand() * env - lp - 0.48 * bp); lp += f * bp
    buf[i] += bp * 0.85
  }
  addRevealChime(buf, 0.010, 1046.5, 0.32, 10)
  writeWav44('reveal-flash', addRoom(buf, 0.18), { targetPeak: 0.86, lpHz: 3800, drive: 1.24 })
}

// 15. reveal-coil & reveal-boing & reveal-jackpot (Set 5 Arcade)
{
  const buf = makeBuf(0.28)
  let ph = 0
  for (let i = 0; i < buf.length; i++) {
    const t = i / HD_RATE, u = Math.min(1, t / 0.26)
    ph += TAU * (310 - 165 * u) / HD_RATE
    buf[i] += (Math.sin(ph) + 0.18 * Math.sin(ph * 2)) * Math.sin(Math.PI * u) * 0.7
  }
  writeWav44('reveal-coil', addRoom(buf, 0.10), { targetPeak: 0.66, lpHz: 2800, drive: 1.1 })
}
{
  const buf = makeBuf(0.24)
  let ph = 0
  for (let i = 0; i < buf.length; i++) {
    const t = i / HD_RATE, u = Math.min(1, t / 0.22)
    ph += TAU * (195 + 310 * Math.sin(u * Math.PI * 0.65)) / HD_RATE
    buf[i] += (Math.sin(ph) + 0.2 * Math.sin(ph * 2)) * Math.min(1, t * 400) * Math.exp(-t * 14)
  }
  writeWav44('reveal-boing', addRoom(buf, 0.12), { targetPeak: 0.76, lpHz: 3400, drive: 1.12 })
}
{
  const rand = rng(6501)
  const buf = makeBuf(0.45)
  addPunch(buf, 0.000, 220, 82, 0.72, 16)
  addSnap(buf, 0.000, 1500, 0.65, rand, 130)
  addRevealChime(buf, 0.000, 523.25, 0.48, 12)
  addRevealChime(buf, 0.048, 659.25, 0.52, 11)
  addRevealChime(buf, 0.096, 783.99, 0.58, 9.5)
  addRevealChime(buf, 0.144, 1046.5, 0.52, 8.5)
  writeWav44('reveal-jackpot', addRoom(buf, 0.16), { targetPeak: 0.84, lpHz: 3800, drive: 1.18 })
}

// 16. Practice match victory fanfare (triumphant golden brass + ascending chimes + celebratory chip shower)
{
  const rand = rng(7101)
  const buf = makeBuf(1.52)
  addPunch(buf, 0.000, 195, 62, 0.72, 14)
  addPunch(buf, 0.340, 230, 56, 0.88, 10)
  // Ascending brass fanfare: G4 -> C5 -> E5 -> G5 (with rich C major 9 resolution chord)
  addBraaam(buf, 0.000, [[196.0, 0.52], [392.0, 0.56]], 0.62, 16, { grit: 1.65, cutoffStart: 1850, cutoffEnd: 950, maxDur: 0.12 })
  addBraaam(buf, 0.115, [[261.63, 0.56], [523.25, 0.54]], 0.68, 15, { grit: 1.7, cutoffStart: 2050, cutoffEnd: 1050, maxDur: 0.12 })
  addBraaam(buf, 0.230, [[329.63, 0.58], [659.25, 0.52]], 0.72, 14, { grit: 1.75, cutoffStart: 2250, cutoffEnd: 1150, maxDur: 0.12 })
  addBraaam(buf, 0.340, [
    [130.81, 0.55], [261.63, 0.65], [329.63, 0.54],
    [392.0, 0.62], [493.88, 0.32], [523.25, 0.52],
  ], 0.85, 3.1, { grit: 1.85, cutoffStart: 2450, cutoffEnd: 920, attack: 0.008, hold: 0.26 })
  // Sparkling pixel bell arpeggio & chip cascade
  const bells = [
    [0.010, 523.25, 0.36, 9],
    [0.120, 659.25, 0.40, 9],
    [0.235, 783.99, 0.44, 8],
    [0.345, 1046.5, 0.52, 4.5],
    [0.445, 1318.51, 0.42, 4.2],
    [0.545, 1567.98, 0.38, 3.8],
  ]
  for (const [at, freq, amp, dec] of bells) addRevealChime(buf, at, freq, amp, dec)
  const chipShower = [
    [0.38, 0.96, 0.46], [0.45, 1.06, 0.52], [0.51, 1.00, 0.48],
    [0.58, 1.12, 0.50], [0.67, 1.02, 0.42], [0.76, 1.08, 0.36],
  ]
  for (const [at, p, a] of chipShower) addWarmChipHit(buf, at, p, a, rand, { warm: 0.55, bright: 0.65, felt: 0.08 })
  writeWav44('victory', addRoom(buf, 0.24), { targetPeak: 0.86, lpHz: 3900, drive: 1.16 })
}

// 17. Practice match defeat resolve (dignified low descending velvet minor motif)
{
  const buf = makeBuf(0.92)
  addPunch(buf, 0.000, 155, 58, 0.58, 13)
  addBraaam(buf, 0.000, [[196.0, 0.55], [293.66, 0.44]], 0.56, 9.5, { grit: 1.45, cutoffStart: 1350, cutoffEnd: 680, maxDur: 0.22 })
  addBraaam(buf, 0.200, [[174.61, 0.56], [261.63, 0.44]], 0.54, 9.0, { grit: 1.45, cutoffStart: 1220, cutoffEnd: 620, maxDur: 0.22 })
  addBraaam(buf, 0.400, [
    [130.81, 0.64], [155.56, 0.46], [196.0, 0.50],
  ], 0.66, 4.4, { grit: 1.5, cutoffStart: 1120, cutoffEnd: 520, attack: 0.01, hold: 0.14 })
  addRevealChime(buf, 0.01, 392.0, 0.22, 8)
  addRevealChime(buf, 0.21, 349.23, 0.22, 8)
  addRevealChime(buf, 0.41, 311.13, 0.24, 5.2)
  writeWav44('defeat', addRoom(buf, 0.20), { targetPeak: 0.76, lpHz: 2900, drive: 1.12 })
}
