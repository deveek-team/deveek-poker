// Hybrid real-instrument (MIDI -> FluidSynth SoundFont) + 44.1 kHz studio DSP engine
// for Lulu Poker's escalating hand-rank and All-In BGM library.
//
// MIDI scores render two full cycles and slice Cycle #2 so reverb, sustain, and cymbal
// tails wrap cleanly back into Beat 1 for seamless looping.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const STUDIO_RATE = 44100
const TWO_PI = 2 * Math.PI
const PPQ = 480
const ROOT_DIR = fileURLToPath(new URL('../', import.meta.url))

export const midiFreq = (note) => 440 * 2 ** ((note - 69) / 12)

export function resolveFfmpeg() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH
  if (existsSync('/opt/homebrew/bin/ffmpeg')) return '/opt/homebrew/bin/ffmpeg'
  return 'ffmpeg'
}

export function resolveFluidSynth() {
  if (process.env.FLUIDSYNTH_PATH) return process.env.FLUIDSYNTH_PATH
  if (existsSync('/opt/homebrew/bin/fluidsynth')) return '/opt/homebrew/bin/fluidsynth'
  return 'fluidsynth'
}

export function resolveSoundFont() {
  const candidates = [
    process.env.SOUNDFONT_PATH,
    join(ROOT_DIR, '.local/soundfonts/MuseScore_General.sf3'),
    join(ROOT_DIR, '.local/previews/bgm-audition/soundfonts/MuseScore_General.sf3'),
    '/opt/homebrew/share/soundfonts/MuseScore_General.sf3',
    '/opt/homebrew/share/soundfonts/default.sf2',
    '/usr/share/sounds/sf2/MuseScore_General.sf3',
    '/usr/share/sounds/sf2/FluidR3_GM.sf2',
  ].filter(Boolean)
  for (const path of candidates) {
    if (existsSync(path)) return path
  }
  throw new Error(
    [
      'SoundFont not found for MIDI BGM rendering.',
      'Download MuseScore_General.sf3 (MIT) to .local/soundfonts/MuseScore_General.sf3, e.g.:',
      '  mkdir -p .local/soundfonts && curl -L -o .local/soundfonts/MuseScore_General.sf3 https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General.sf3',
      'Or set SOUNDFONT_PATH=/path/to/soundfont.sf3',
    ].join('\n'),
  )
}

// Standard General MIDI Program Numbers (0-indexed)
export const GM = {
  PIANO: 0, BRIGHT_PIANO: 1, HONKY_TONK: 3, EP1: 4, EP2: 5, HARPSICHORD: 6, CLAVINET: 7,
  CELESTA: 8, GLOCK: 9, VIBRAPHONE: 11, MARIMBA: 12, XYLOPHONE: 13, TUBULAR_BELLS: 14,
  DRAWBAR_ORGAN: 16, ROCK_ORGAN: 18, CHURCH_ORGAN: 19, ACCORDION: 21, TANGO_ACCORDION: 23,
  NYLON_GUITAR: 24, STEEL_GUITAR: 25, JAZZ_GUITAR: 26, CLEAN_GUITAR: 27, MUTED_GUITAR: 28,
  OVERDRIVE_GUITAR: 29, DISTORTION_GUITAR: 30,
  ACOUSTIC_BASS: 32, FINGER_BASS: 33, PICK_BASS: 34, FRETLESS_BASS: 35, SLAP_BASS1: 36, SLAP_BASS2: 37,
  SYNTH_BASS1: 38, SYNTH_BASS2: 39,
  VIOLIN: 40, VIOLA: 41, CELLO: 42, CONTRABASS: 43, TREMOLO_STRINGS: 44, PIZZICATO: 45, HARP: 46, TIMPANI: 47,
  STRINGS1: 48, STRINGS2: 49, SYNTH_STRINGS1: 50, CHOIR_AAHS: 52, VOICE_OOHS: 53, ORCHESTRA_HIT: 55,
  TRUMPET: 56, TROMBONE: 57, TUBA: 58, MUTED_TRUMPET: 59, FRENCH_HORN: 60, BRASS_SECTION: 61,
  SYNTH_BRASS1: 62, SYNTH_BRASS2: 63,
  SOPRANO_SAX: 64, ALTO_SAX: 65, TENOR_SAX: 66, BARI_SAX: 67, OBOE: 68, BASSOON: 70, CLARINET: 71,
  PICCOLO: 72, FLUTE: 73, PAN_FLUTE: 75, SHAKUHACHI: 77, WHISTLE: 78, OCARINA: 79,
  SQUARE_LEAD: 80, SAW_LEAD: 81, CALLIOPE: 82, CHARANG: 84, FIFTHS_LEAD: 86,
  NEW_AGE_PAD: 88, WARM_PAD: 89, POLYSYNTH: 90, CHOIR_PAD: 91, BOWED_PAD: 92, METALLIC_PAD: 93,
  SITAR: 104, BANJO: 105, SHAMISEN: 106, KOTO: 107, KALIMBA: 108, BAGPIPE: 109, FIDDLE: 110, SHANAI: 111,
  TINKLE_BELL: 112, AGOGO: 113, STEEL_DRUMS: 114, WOODBLOCK: 115, TAIKO: 116, MELODIC_TOM: 117, SYNTH_DRUM: 118, REV_CYMBAL: 119,
}

// GM Drum Kit Program Numbers (on MIDI channel 9)
export const DRUM_KIT = {
  STANDARD: 0, ROOM: 8, POWER: 16, ELECTRONIC: 24, TR808: 25, JAZZ: 32, BRUSH: 40, ORCHESTRA: 48,
}

// Standard GM Drum Notes (channel 9)
export const DRUM = {
  KICK2: 35, KICK: 36, RIM: 37, SNARE: 38, CLAP: 39, SNARE2: 40,
  LOW_TOM2: 41, HAT_C: 42, LOW_TOM: 43, HAT_P: 44, MID_TOM2: 45, HAT_O: 46,
  MID_TOM: 47, HI_TOM2: 48, CRASH1: 49, HI_TOM: 50, RIDE1: 51, CHINA: 52, RIDE_BELL: 53,
  TAMBOURINE: 54, SPLASH: 55, COWBELL: 56, CRASH2: 57, RIDE2: 59,
  BONGO_HI: 60, BONGO_LO: 61, CONGA_MUTE: 62, CONGA_HI: 63, CONGA_LO: 64,
  TIMBALE_HI: 65, TIMBALE_LO: 66, AGOGO_HI: 67, AGOGO_LO: 68, CABASA: 69, MARACAS: 70,
  GUIRO_S: 73, CLAVES: 75, WOOD_HI: 76, WOOD_LO: 77, TRIANGLE_M: 80, TRIANGLE_O: 81, SHAKER: 82,
}

function makeRng(initial = 1337) {
  let s = initial >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

function polyBlep(t, dt) {
  if (t < dt) {
    const x = t / dt
    return x + x - x * x - 1
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt
    return x * x + x + x + 1
  }
  return 0
}

function blepSaw(phase, dt) {
  const p = phase - Math.floor(phase)
  return 2 * p - 1 - polyBlep(p, dt)
}

function blepPulse(phase, dt, width = 0.5) {
  const p = phase - Math.floor(phase)
  const w = Math.min(0.92, Math.max(0.08, width))
  let v = p < w ? 1 : -1
  v += polyBlep(p, dt)
  const pw = p - w < 0 ? p - w + 1 : p - w
  v -= polyBlep(pw, dt)
  return v
}

function createSVF(sr = STUDIO_RATE) {
  let ic1eq = 0
  let ic2eq = 0
  return function step(input, cutoff, q = 0.707) {
    const fc = Math.max(25, Math.min(sr * 0.44, cutoff))
    const g = Math.tan((Math.PI * fc) / sr)
    const k = 1 / Math.max(0.5, q)
    const a1 = 1 / (1 + g * (g + k))
    const a2 = g * a1
    const a3 = g * a2
    const v3 = input - ic2eq
    const v1 = a1 * ic1eq + a2 * v3
    const v2 = ic2eq + a2 * ic1eq + a3 * v3
    ic1eq = 2 * v1 - ic1eq
    ic2eq = 2 * v2 - ic2eq
    return { lp: v2, bp: v1, hp: input - k * v1 - v2 }
  }
}

function encodeWavStereo(left, right, sr) {
  const frames = left.length
  const wav = Buffer.alloc(44 + frames * 4)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(2, 22)
  wav.writeUInt32LE(sr, 24)
  wav.writeUInt32LE(sr * 4, 28)
  wav.writeUInt16LE(4, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(frames * 4, 40)
  for (let i = 0; i < frames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]))
    const r = Math.max(-1, Math.min(1, right[i]))
    wav.writeInt16LE(Math.round(32767 * l), 44 + i * 4)
    wav.writeInt16LE(Math.round(32767 * r), 46 + i * 4)
  }
  return wav
}

export function createStudioMix(bars, bpm, beatsPerBar = 4, seedValue = 1337) {
  const sr = STUDIO_RATE
  const beat = 60 / bpm
  const totalBeats = bars * beatsPerBar
  const frames = Math.round(totalBeats * beat * sr)
  const rng = makeRng(seedValue)

  const dryL = new Float64Array(frames)
  const dryR = new Float64Array(frames)
  const pumpL = new Float64Array(frames)
  const pumpR = new Float64Array(frames)
  const delayL = new Float64Array(frames)
  const delayR = new Float64Array(frames)
  const verbL = new Float64Array(frames)
  const verbR = new Float64Array(frames)
  const duck = new Float64Array(frames)
  duck.fill(1)

  const wrap = (idx) => {
    const m = idx % frames
    return m < 0 ? m + frames : m
  }

  function addDuck(atBeat, depth = 0.5, releaseSec = 0.095) {
    const start = Math.round(atBeat * beat * sr)
    const attackSamples = Math.max(1, Math.round(0.003 * sr))
    const totalSamples = Math.round((0.003 + releaseSec * 4.2) * sr)
    for (let i = 0; i < totalSamples; i++) {
      const factor = i < attackSamples
        ? 1 - depth * (i / attackSamples)
        : 1 - depth * Math.exp(-(i - attackSamples) / (releaseSec * sr))
      const idx = wrap(start + i)
      if (factor < duck[idx]) duck[idx] = factor
    }
  }

  function writeMono(atBeat, durationSec, level, pan, fn, opts = {}) {
    const { pump = false, delay = 0, verb = 0 } = opts
    const start = Math.round(atBeat * beat * sr)
    const len = Math.max(1, Math.round(durationSec * sr))
    const p = Math.max(-1, Math.min(1, pan))
    const lg = level * Math.sqrt((1 - p) * 0.5)
    const rg = level * Math.sqrt((1 + p) * 0.5)
    const bL = pump ? pumpL : dryL
    const bR = pump ? pumpR : dryR
    const fadeOut = Math.min(len, Math.max(12, Math.round(0.009 * sr)))
    for (let i = 0; i < len; i++) {
      const t = i / sr
      let v = fn(t, i, len)
      if (i >= len - fadeOut) v *= (len - i) / fadeOut
      const idx = wrap(start + i)
      const vl = v * lg
      const vr = v * rg
      bL[idx] += vl
      bR[idx] += vr
      if (delay > 0) { delayL[idx] += vl * delay; delayR[idx] += vr * delay }
      if (verb > 0) { verbL[idx] += vl * verb; verbR[idx] += vr * verb }
    }
  }

  function writeStereo(atBeat, durationSec, level, fn, opts = {}) {
    const { pump = false, delay = 0, verb = 0 } = opts
    const start = Math.round(atBeat * beat * sr)
    const len = Math.max(1, Math.round(durationSec * sr))
    const bL = pump ? pumpL : dryL
    const bR = pump ? pumpR : dryR
    const fadeOut = Math.min(len, Math.max(12, Math.round(0.009 * sr)))
    for (let i = 0; i < len; i++) {
      const t = i / sr
      const [lRaw, rRaw] = fn(t, i, len)
      const tail = i >= len - fadeOut ? (len - i) / fadeOut : 1
      const vl = lRaw * level * tail
      const vr = rRaw * level * tail
      const idx = wrap(start + i)
      bL[idx] += vl
      bR[idx] += vr
      if (delay > 0) { delayL[idx] += vl * delay; delayR[idx] += vr * delay }
      if (verb > 0) { verbL[idx] += vl * verb; verbR[idx] += vr * verb }
    }
  }

  // ==================== DRUMS & FX ====================

  function kick(atBeat, level = 0.9, opts = {}) {
    const {
      startHz = 175, endHz = 47, pitchDecay = 0.024, ampDecay = 0.145,
      click = 0.42, drive = 1.5, duckDepth = 0.56, duckRelease = Math.min(0.11, beat * 0.28),
    } = opts
    if (duckDepth > 0) addDuck(atBeat, duckDepth, duckRelease)
    const dur = Math.max(0.16, ampDecay * 2.5)
    let phase = 0
    const clickFilt = createSVF(sr)
    writeMono(atBeat, dur, level, 0, (t) => {
      const f = endHz + (startHz - endHz) * Math.exp(-t / pitchDecay)
      phase += f / sr
      const body = Math.sin(TWO_PI * phase)
      const punch = 0.24 * Math.sin(TWO_PI * 2 * phase) * Math.exp(-t / 0.025)
      const trans = click * clickFilt(rng() * 2 - 1, 2800, 0.9).bp * Math.exp(-t / 0.005)
      const env = Math.min(1, t / 0.0012) * Math.exp(-t / ampDecay)
      return Math.tanh((body + punch + trans) * drive) * env
    })
  }

  function snare(atBeat, level = 0.72, opts = {}) {
    const {
      toneHz = 205, decay = 0.13, snap = 1.05, clap = false,
      pan = -0.04, drive = 1.4, verb = 0.22,
    } = opts
    const dur = Math.max(0.15, decay * 2.5)
    const bp = createSVF(sr)
    const hp = createSVF(sr)
    let phase = 0
    writeMono(atBeat, dur, level, pan, (t) => {
      const f = toneHz * 0.72 + toneHz * 0.48 * Math.exp(-t / 0.018)
      phase += f / sr
      const body = Math.sin(TWO_PI * phase) * Math.exp(-t / 0.052)
      const n = rng() * 2 - 1
      const wire = bp(n, 2600, 0.85).bp + 0.5 * hp(n, 5800, 0.75).hp
      let clapEnv = 0
      if (clap) {
        for (const offset of [0, 0.008, 0.017]) {
          const u = t - offset
          if (u >= 0) clapEnv += Math.exp(-u / 0.016) * 0.42
        }
      }
      const noiseEnv = Math.exp(-t / decay) * snap + clapEnv * 0.5
      return Math.tanh((body * 0.78 + wire * noiseEnv * 0.82) * drive) * Math.min(1, t / 0.001)
    }, { verb })
  }

  function rim(atBeat, level = 0.45, opts = {}) {
    const { pan = -0.18, verb = 0.14 } = opts
    const bp = createSVF(sr)
    writeMono(atBeat, 0.075, level, pan, (t) => {
      const wood = Math.sin(TWO_PI * 780 * t) + 0.55 * Math.sin(TWO_PI * 1640 * t)
      const click = bp(rng() * 2 - 1, 2400, 1.5).bp * Math.exp(-t / 0.008)
      return (wood * Math.exp(-t / 0.016) + click * 0.6) * Math.min(1, t / 0.001)
    }, { verb })
  }

  function hat(atBeat, level = 0.22, opts = {}) {
    const { open = false, pan = 0.25, decay = open ? 0.2 : 0.038, bright = 7600, verb = 0.05 } = opts
    const dur = Math.max(0.045, decay * 3.0)
    const hp = createSVF(sr)
    const lp = createSVF(sr)
    const ratios = [1, 1.342, 1.2312, 1.6532, 1.9523, 2.1523]
    const base = 350
    writeMono(atBeat, dur, level, pan, (t) => {
      let metal = 0
      for (let k = 0; k < ratios.length; k++) metal += Math.sin(TWO_PI * base * ratios[k] * t) > 0 ? 1 : -1
      metal /= ratios.length
      const sig = lp(hp(metal * 0.48 + (rng() * 2 - 1) * 0.72, bright, 0.8).hp, 12500, 0.7).lp
      return sig * Math.min(1, t / 0.0012) * Math.exp(-t / decay)
    }, { verb })
  }

  function ride(atBeat, level = 0.2, opts = {}) {
    const { pan = -0.34, decay = 0.28, accent = false } = opts
    const dur = decay * 2.6
    const bp = createSVF(sr)
    const lp = createSVF(sr)
    const ratios = [1, 1.47, 1.83, 2.39, 2.91, 3.68]
    const base = accent ? 540 : 470
    writeMono(atBeat, dur, level, pan, (t) => {
      let metal = 0
      for (let k = 0; k < ratios.length; k++) metal += Math.sin(TWO_PI * base * ratios[k] * t)
      metal /= ratios.length
      const sig = lp(bp(metal * 0.65 + (rng() * 2 - 1) * 0.4, 6800, 1.2).bp, 11800, 0.7).lp
      return sig * Math.min(1, t / 0.002) * Math.exp(-t / decay)
    }, { verb: 0.14 })
  }

  function crash(atBeat, level = 0.3, opts = {}) {
    const { decay = 0.9, pan = 0.1 } = opts
    const dur = decay * 2.5
    const hpL = createSVF(sr), hpR = createSVF(sr)
    const lpL = createSVF(sr), lpR = createSVF(sr)
    const ratios = [1, 1.31, 1.73, 2.19, 2.87]
    writeStereo(atBeat, dur, level, (t) => {
      let metal = 0
      for (let k = 0; k < ratios.length; k++) metal += Math.sin(TWO_PI * 410 * ratios[k] * t)
      metal /= ratios.length
      const env = Math.min(1, t / 0.006) * Math.exp(-t / decay)
      const cut = 3400 + 2000 * Math.exp(-t / 0.22)
      const l = lpL(hpL((rng() * 2 - 1) * 0.78 + metal * 0.32, cut, 0.7).hp, 11200, 0.7).lp * env
      const r = lpR(hpR((rng() * 2 - 1) * 0.78 - metal * 0.32, cut * 1.05, 0.7).hp, 11200, 0.7).lp * env
      return [l * (1 - pan * 0.2), r * (1 + pan * 0.2)]
    }, { verb: 0.24 })
  }

  function subDrop(atBeat, level = 0.55, opts = {}) {
    const { startHz = 95, endHz = 36, decay = 0.7 } = opts
    let phase = 0
    writeMono(atBeat, decay * 2.2, level, 0, (t) => {
      const f = endHz + (startHz - endHz) * Math.exp(-t / 0.26)
      phase += f / sr
      return Math.sin(TWO_PI * phase) * Math.min(1, t / 0.008) * Math.exp(-t / decay)
    })
  }

  function riser(atBeat, lengthBeats, level = 0.24, opts = {}) {
    const { startHz = 350, endHz = 7800, q = 2.1, pitchBoost = false } = opts
    const dur = lengthBeats * beat
    const bpL = createSVF(sr), bpR = createSVF(sr)
    const sFilt = createSVF(sr)
    let phase = 0
    writeStereo(atBeat, dur, level, (t) => {
      const u = Math.min(1, t / dur)
      const curve = u * u
      const cut = startHz * (endHz / startHz) ** curve
      const env = curve * Math.min(1, (dur - t) / 0.018)
      let siren = 0
      if (pitchBoost) {
        const sf = 185 * 2 ** (curve * 1.9)
        phase += sf / sr
        siren = sFilt(blepSaw(phase, sf / sr), 2800, 1.1).lp * 0.3
      }
      const l = bpL(rng() * 2 - 1, cut, q).bp + siren
      const r = bpR(rng() * 2 - 1, cut * 1.03, q).bp - siren * 0.75
      return [l * env, r * env]
    }, { verb: 0.22 })
  }

  function anvil(atBeat, level = 0.34, opts = {}) {
    const { pitchHz = 560, decay = 0.17, pan = 0 } = opts
    const dur = decay * 2.8
    const lp = createSVF(sr)
    const ratios = [1, 1.58, 2.31, 3.47]
    writeMono(atBeat, dur, level, pan, (t) => {
      let sum = 0
      for (let k = 0; k < ratios.length; k++) {
        sum += Math.sin(TWO_PI * pitchHz * ratios[k] * t) * Math.exp(-t * (8 + k * 6.5))
      }
      const clang = lp(Math.tanh((sum * 0.6 + (rng() * 2 - 1) * 0.35 * Math.exp(-t / 0.01)) * 1.6), 7200, 0.8).lp
      return clang * Math.min(1, t / 0.001) * Math.exp(-t / decay)
    }, { delay: 0.22, verb: 0.28 })
  }

  // ==================== SYNTH BASS, CHORDS & LEADS ====================

  function acidBass(atBeat, note, lengthBeats, level = 0.56, opts = {}) {
    const {
      cutoff = 2100, baseCut = 180, res = 2.4, envDecay = 0.085,
      drive = 1.55, sub = 0.58, pump = true, slideFrom = null,
    } = opts
    const fTarget = midiFreq(note)
    const fStart = slideFrom != null ? midiFreq(slideFrom) : fTarget
    const dur = lengthBeats * beat
    const svf = createSVF(sr)
    let phase = 0, subPhase = 0
    writeMono(atBeat, dur, level, 0, (t) => {
      const f = fTarget + (fStart - fTarget) * Math.exp(-t / 0.03)
      const dt = f / sr
      phase += dt; subPhase += dt
      const cut = baseCut + (cutoff - baseCut) * Math.exp(-t / envDecay)
      const filtered = svf(blepSaw(phase, dt), cut, res).lp
      const subTone = Math.sin(TWO_PI * subPhase) * sub
      const env = Math.min(1, t / 0.003, (dur - t) / 0.015)
      return Math.tanh((filtered * 1.2 + subTone) * drive) * env
    }, { pump })
  }

  function reeseBass(atBeat, note, lengthBeats, level = 0.56, opts = {}) {
    const {
      cutoff = 1450, lfoRate = 2.8, res = 2.0, detune = 0.007,
      drive = 1.8, pump = true, slideFrom = null,
    } = opts
    const fTarget = midiFreq(note)
    const fStart = slideFrom != null ? midiFreq(slideFrom) : fTarget
    const dur = lengthBeats * beat
    const svfL = createSVF(sr), svfR = createSVF(sr)
    let p1 = rng(), p2 = rng(), p3 = rng(), pSub = 0
    writeStereo(atBeat, dur, level, (t) => {
      const f = fTarget + (fStart - fTarget) * Math.exp(-t / 0.05)
      const d1 = (f * (1 - detune)) / sr, d2 = f / sr, d3 = (f * (1 + detune)) / sr
      p1 += d1; p2 += d2; p3 += d3; pSub += d2
      const s1 = blepSaw(p1, d1), s2 = blepSaw(p2, d2), s3 = blepSaw(p3, d3)
      const lfo = 0.52 + 0.48 * Math.sin(TWO_PI * lfoRate * t)
      const cut = 210 + cutoff * lfo
      const env = Math.min(1, t / 0.008, (dur - t) / 0.022)
      const sub = Math.sin(TWO_PI * pSub) * 0.65
      const l = Math.tanh((svfL((s1 + s2 * 0.7) * 0.65, cut, res).lp + sub) * drive) * env
      const r = Math.tanh((svfR((s3 + s2 * 0.7) * 0.65, cut * 1.04, res).lp + sub) * drive) * env
      return [l, r]
    }, { pump })
  }

  function superSaw(atBeat, notes, lengthBeats, level = 0.24, opts = {}) {
    const {
      cutoff = 3200, endCutoff = cutoff, hpHz = 230, res = 0.9, detune = 0.006,
      attack = 0.014, release = 0.04, pump = true, delay = 0.12, verb = 0.24, drive = 1.15,
    } = opts
    const dur = lengthBeats * beat
    const svfL = createSVF(sr), svfR = createSVF(sr)
    const hpL = createSVF(sr), hpR = createSVF(sr)
    const voices = []
    for (const note of notes) {
      const f = midiFreq(note)
      for (const s of [-1, -0.5, 0, 0.5, 1]) {
        voices.push({
          dt: (f * (1 + s * detune)) / sr,
          phase: rng(),
          panL: Math.sqrt((1 - s * 0.8) * 0.5),
          panR: Math.sqrt((1 + s * 0.8) * 0.5),
        })
      }
    }
    const norm = 1 / Math.sqrt(voices.length)
    writeStereo(atBeat, dur, level, (t) => {
      let sumL = 0, sumR = 0
      for (let k = 0; k < voices.length; k++) {
        const v = voices[k]
        v.phase += v.dt
        const s = blepSaw(v.phase, v.dt)
        sumL += s * v.panL; sumR += s * v.panR
      }
      const prog = Math.min(1, t / Math.max(0.01, dur))
      const cut = cutoff + (endCutoff - cutoff) * prog
      const env = Math.min(1, t / attack, (dur - t) / release)
      const fl = hpL(svfL(sumL * norm, cut, res).lp, hpHz, 0.7).hp
      const fr = hpR(svfR(sumR * norm, cut, res).lp, hpHz, 0.7).hp
      return [Math.tanh(fl * drive) * env, Math.tanh(fr * drive) * env]
    }, { pump, delay, verb })
  }

  function leadSynth(atBeat, note, lengthBeats, level = 0.3, opts = {}) {
    const {
      cutoff = 3800, res = 1.35, detune = 0.0042, vibRate = 5.4, vibDepth = 0.0045,
      drive = 1.55, pan = 0, delay = 0.26, verb = 0.18, slideFrom = null,
      wave = 'saw', width = 0.32, octSub = 0,
    } = opts
    const fTarget = midiFreq(note)
    const fStart = slideFrom != null ? midiFreq(slideFrom) : fTarget
    const dur = lengthBeats * beat
    const svf = createSVF(sr)
    const postLp = createSVF(sr)
    const hp = createSVF(sr)
    let p1 = rng(), p2 = rng(), pSub = 0
    writeMono(atBeat, dur, level, pan, (t) => {
      const vib = Math.min(1, t / 0.13) * vibDepth * Math.sin(TWO_PI * vibRate * t)
      const f = (fTarget + (fStart - fTarget) * Math.exp(-t / 0.024)) * (1 + vib)
      const d1 = (f * (1 - detune)) / sr, d2 = (f * (1 + detune)) / sr
      p1 += d1; p2 += d2; pSub += (f * 0.5) / sr
      const o1 = wave === 'pulse' ? blepPulse(p1, d1, width) : blepSaw(p1, d1)
      const o2 = wave === 'pulse' ? blepPulse(p2, d2, 1 - width) : blepSaw(p2, d2)
      const raw = (o1 + o2) * 0.55 + (octSub ? blepSaw(pSub, (f * 0.5) / sr) * octSub : 0)
      const cut = cutoff * (0.62 + 0.38 * Math.exp(-t / 0.1))
      const shaped = hp(svf(raw, cut, res).lp, 240, 0.7).hp
      const env = Math.min(1, t / 0.0045, (dur - t) / 0.018)
      return postLp(Math.tanh(shaped * drive), 5800, 0.7).lp * env
    }, { delay, verb })
  }

  function brassStab(atBeat, notes, lengthBeats, level = 0.28, opts = {}) {
    const {
      cutoff = 3200, drive = 1.65, attack = 0.022, pump = true, delay = 0.14, verb = 0.26,
    } = opts
    const dur = lengthBeats * beat
    const svfL = createSVF(sr), svfR = createSVF(sr)
    const postL = createSVF(sr), postR = createSVF(sr)
    const hpL = createSVF(sr), hpR = createSVF(sr)
    const voices = []
    for (const note of notes) {
      const f = midiFreq(note)
      for (const s of [-1, 0, 1]) {
        voices.push({
          dt: (f * (1 + s * 0.005)) / sr,
          phase: rng(),
          panL: Math.sqrt((1 - s * 0.65) * 0.5),
          panR: Math.sqrt((1 + s * 0.65) * 0.5),
        })
      }
    }
    const norm = 1 / Math.sqrt(voices.length)
    writeStereo(atBeat, dur, level, (t) => {
      const bite = 1 + 0.014 * Math.exp(-t / 0.018)
      let sumL = 0, sumR = 0
      for (let k = 0; k < voices.length; k++) {
        const v = voices[k]
        const dt = v.dt * bite
        v.phase += dt
        const horn = blepSaw(v.phase, dt) + 0.32 * blepPulse(v.phase, dt, 0.44)
        sumL += horn * v.panL; sumR += horn * v.panR
      }
      const bloom = Math.min(1, t / Math.max(0.015, attack * 2.2))
      const cut = 520 + cutoff * (0.35 + 0.65 * bloom)
      const env = Math.min(1, t / attack, (dur - t) / 0.03)
      const l = postL(Math.tanh(hpL(svfL(sumL * norm, cut, 1.25).lp, 185, 0.7).hp * drive), 4800, 0.7).lp * env
      const r = postR(Math.tanh(hpR(svfR(sumR * norm, cut, 1.25).lp, 185, 0.7).hp * drive), 4800, 0.7).lp * env
      return [l, r]
    }, { pump, delay, verb })
  }

  function sequence(stepBeats, atBeat, pattern, trigger) {
    for (let i = 0; i < pattern.length; i++) {
      const note = pattern[i]
      if (note <= 0) continue
      let end = i + 1
      while (pattern[end] === -1) end++
      const prev = i > 0 && pattern[i - 1] > 0 ? pattern[i - 1] : null
      trigger(atBeat + i * stepBeats, note, (end - i) * stepBeats, i, prev)
    }
  }

  function render(opts = {}) {
    const {
      targetRmsDb = -13.0, delaySubdivision = 0.75, delayFeedback = 0.38,
      delayWet = 0.38, verbWet = 0.24, saturation = 1.1, masterLpfHz = 12800,
    } = opts

    const outL = new Float64Array(frames)
    const outR = new Float64Array(frames)

    const tap1 = Math.round(delaySubdivision * beat * sr)
    const tap2 = Math.round(delaySubdivision * 2 * beat * sr)
    const tap3 = Math.round(delaySubdivision * 3 * beat * sr)
    const d1 = delayWet, d2 = delayWet * delayFeedback, d3 = delayWet * delayFeedback * delayFeedback

    const verbTaps = [
      [0.029, 0.21, 0.06], [0.043, 0.05, 0.2], [0.067, 0.16, 0.09],
      [0.097, 0.08, 0.15], [0.139, 0.11, 0.07], [0.193, 0.06, 0.1],
      [0.263, 0.07, 0.05], [0.337, 0.04, 0.06],
    ].map(([sec, gl, gr]) => [Math.round(sec * sr), gl * verbWet, gr * verbWet])

    const delFiltL = createSVF(sr), delFiltR = createSVF(sr)
    const dcL = createSVF(sr), dcR = createSVF(sr)
    const airL = createSVF(sr), airR = createSVF(sr)

    const mixSampleAt = (i) => {
      const sc = duck[i]
      let l = dryL[i] + pumpL[i] * sc
      let r = dryR[i] + pumpR[i] * sc
      const dl = delayR[wrap(i - tap1)] * d1 + delayL[wrap(i - tap2)] * d2 + delayR[wrap(i - tap3)] * d3
      const dr = delayL[wrap(i - tap1)] * d1 + delayR[wrap(i - tap2)] * d2 + delayL[wrap(i - tap3)] * d3
      l += delFiltL(dl, 3800, 0.7).lp
      r += delFiltR(dr, 3800, 0.7).lp
      for (let k = 0; k < verbTaps.length; k++) {
        const [off, gl, gr] = verbTaps[k]
        const idx = wrap(i - off)
        l += verbL[idx] * gl + verbR[idx] * (gr * 0.45)
        r += verbR[idx] * gr + verbL[idx] * (gl * 0.45)
      }
      return [l, r]
    }

    const warmup = Math.min(frames, Math.round(0.15 * sr))
    for (let i = frames - warmup; i < frames; i++) {
      const [l, r] = mixSampleAt(i)
      airL(dcL(l, 28, 0.707).hp, masterLpfHz, 0.707)
      airR(dcR(r, 28, 0.707).hp, masterLpfHz, 0.707)
    }

    let sumSq = 0
    for (let i = 0; i < frames; i++) {
      const [l, r] = mixSampleAt(i)
      const fl = airL(dcL(l, 28, 0.707).hp, masterLpfHz, 0.707).lp
      const fr = airR(dcR(r, 28, 0.707).hp, masterLpfHz, 0.707).lp
      outL[i] = fl
      outR[i] = fr
      sumSq += fl * fl + fr * fr
    }

    const rawRms = Math.sqrt(sumSq / (2 * frames)) || 1e-6
    const targetRms = 10 ** (targetRmsDb / 20)
    const ceiling = 0.92
    const softClip = (x, g) => ceiling * Math.tanh((x * g * saturation) / ceiling)

    let lo = (targetRms / rawRms) * 0.5
    let hi = (targetRms / rawRms) * 3.5
    for (let iter = 0; iter < 14; iter++) {
      const mid = (lo + hi) * 0.5
      let sq = 0, count = 0
      for (let i = 0; i < frames; i += 7) {
        const l = softClip(outL[i], mid)
        const r = softClip(outR[i], mid)
        sq += l * l + r * r
        count += 2
      }
      if (Math.sqrt(sq / count) < targetRms) lo = mid
      else hi = mid
    }
    const finalGain = (lo + hi) * 0.5
    for (let i = 0; i < frames; i++) {
      outL[i] = softClip(outL[i], finalGain)
      outR[i] = softClip(outR[i], finalGain)
    }
    return encodeWavStereo(outL, outR, sr)
  }

  return {
    beat, frames, rng, addDuck,
    kick, snare, rim, hat, ride, crash, subDrop, riser, anvil,
    acidBass, reeseBass, superSaw, leadSynth, brassStab,
    sequence, render,
  }
}

// ==================== MIDI + FLUIDSYNTH SCORE ENGINE ====================

function writeVLQ(n) {
  const bytes = [n & 0x7f]
  let v = n >>> 7
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80)
    v >>>= 7
  }
  return bytes
}

function buildMidiBuffer(bpm, totalBeats, events, repeatCycles = 2) {
  const allEvents = []
  const tempoUs = Math.round(60_000_000 / bpm)
  allEvents.push({
    tick: 0, priority: 0,
    bytes: [0xff, 0x51, 0x03, (tempoUs >> 16) & 0xff, (tempoUs >> 8) & 0xff, tempoUs & 0xff],
  })
  const cycleTicks = Math.round(totalBeats * PPQ)
  for (const ev of events) {
    if (ev.setup) {
      allEvents.push({ tick: 0, priority: 1, bytes: ev.bytes })
      continue
    }
    for (let c = 0; c < repeatCycles; c++) {
      const tick = Math.max(0, Math.round(ev.beat * PPQ) + c * cycleTicks)
      allEvents.push({ tick, priority: ev.priority ?? 5, bytes: ev.bytes })
    }
  }
  const endTick = cycleTicks * repeatCycles + PPQ * 2
  allEvents.push({ tick: endTick, priority: 99, bytes: [0xff, 0x2f, 0x00] })
  allEvents.sort((a, b) => a.tick - b.tick || a.priority - b.priority)

  const trackData = []
  let prevTick = 0
  for (const ev of allEvents) {
    const delta = Math.max(0, ev.tick - prevTick)
    prevTick = ev.tick
    trackData.push(...writeVLQ(delta), ...ev.bytes)
  }

  const header = Buffer.alloc(14)
  header.write('MThd', 0)
  header.writeUInt32BE(6, 4)
  header.writeUInt16BE(0, 8)
  header.writeUInt16BE(1, 10)
  header.writeUInt16BE(PPQ, 12)

  const trackHead = Buffer.alloc(8)
  trackHead.write('MTrk', 0)
  trackHead.writeUInt32BE(trackData.length, 4)

  return Buffer.concat([header, trackHead, Buffer.from(trackData)])
}

export function createMidiScore(bars, bpm, beatsPerBar = 4, seedValue = 777) {
  const totalBeats = bars * beatsPerBar
  const beatSec = 60 / bpm
  const frames = Math.round(totalBeats * beatSec * STUDIO_RATE)
  const events = []
  const rng = makeRng(seedValue)

  let dspOverlay = null
  function overlay() {
    if (!dspOverlay) dspOverlay = createStudioMix(bars, bpm, beatsPerBar, seedValue + 999)
    return dspOverlay
  }

  function channel(ch, program, opts = {}) {
    const { volume = 100, pan = 64, reverb = 38, chorus = 12, bank = 0 } = opts
    const c = ch & 0x0f
    if (ch !== 9 && bank > 0) {
      events.push({ setup: true, bytes: [0xb0 | c, 0, bank] })
      events.push({ setup: true, bytes: [0xb0 | c, 32, 0] })
    }
    events.push({ setup: true, bytes: [0xc0 | c, program & 0x7f] })
    events.push({ setup: true, bytes: [0xb0 | c, 7, Math.max(0, Math.min(127, Math.round(volume)))] })
    events.push({ setup: true, bytes: [0xb0 | c, 10, Math.max(0, Math.min(127, Math.round(pan)))] })
    events.push({ setup: true, bytes: [0xb0 | c, 91, Math.max(0, Math.min(127, Math.round(reverb)))] })
    events.push({ setup: true, bytes: [0xb0 | c, 93, Math.max(0, Math.min(127, Math.round(chorus)))] })
    return c
  }

  function note(ch, atBeat, pitch, durBeats, velocity = 95, humanize = 0) {
    const c = ch & 0x0f
    const p = Math.max(0, Math.min(127, Math.round(pitch)))
    const vJitter = humanize ? Math.round((rng() - 0.5) * 2 * humanize) : 0
    const vel = Math.max(1, Math.min(127, Math.round(velocity + vJitter)))
    const tJitter = humanize ? (rng() - 0.5) * 0.008 : 0
    const start = Math.max(0, atBeat + tJitter)
    const end = start + Math.max(0.04, durBeats)
    events.push({ beat: start, priority: 4, bytes: [0x90 | c, p, vel] })
    events.push({ beat: end, priority: 2, bytes: [0x80 | c, p, 0] })
  }

  function chord(ch, atBeat, pitches, durBeats, velocity = 85, strum = 0, humanize = 4) {
    pitches.forEach((p, idx) => {
      note(ch, atBeat + idx * strum, p, Math.max(0.06, durBeats - idx * strum * 0.4), velocity, humanize)
    })
  }

  function drum(atBeat, drumNote, velocity = 100, humanize = 4) {
    note(9, atBeat, drumNote, 0.22, velocity, humanize)
  }

  function seq(ch, stepBeats, atBeat, pattern, vel = 95, gate = 0.9, humanize = 4) {
    for (let i = 0; i < pattern.length; i++) {
      const p = pattern[i]
      if (p <= 0) continue
      let end = i + 1
      while (pattern[end] === -1) end++
      note(ch, atBeat + i * stepBeats, p, (end - i) * stepBeats * gate, vel, humanize)
    }
  }

  function render(opts = {}) {
    const {
      targetRmsDb = -13.0, sfGain = 0.34, reverbRoom = 0.55, reverbDamp = 0.35,
      reverbLevel = 0.45, overlayMix = 1.0, saturation = 1.08, warmth = 0,
      lowBoost = 0, highCutHz = 15500,
    } = opts

    const fluidsynth = resolveFluidSynth()
    const soundfont = resolveSoundFont()
    const workDir = mkdtempSync(join(tmpdir(), 'lulu-music-'))
    let rawWav
    try {
      const midPath = join(workDir, 'score.mid')
      const wavPath = join(workDir, 'render.wav')
      writeFileSync(midPath, buildMidiBuffer(bpm, totalBeats, events, 2))
      execFileSync(fluidsynth, [
        '-ni', '-q',
        '-F', wavPath,
        '-r', String(STUDIO_RATE),
        '-g', String(sfGain),
        '-o', `synth.reverb.room-size=${reverbRoom}`,
        '-o', `synth.reverb.damp=${reverbDamp}`,
        '-o', `synth.reverb.level=${reverbLevel}`,
        '-o', 'synth.chorus.level=0.35',
        soundfont,
        midPath,
      ])
      rawWav = readFileSync(wavPath)
    } finally {
      rmSync(workDir, { recursive: true, force: true })
    }

    let dataOffset = 12
    while (dataOffset + 8 < rawWav.length) {
      const id = rawWav.toString('ascii', dataOffset, dataOffset + 4)
      const size = rawWav.readUInt32LE(dataOffset + 4)
      if (id === 'data') { dataOffset += 8; break }
      dataOffset += 8 + size + (size & 1)
    }

    const totalAvailFrames = Math.floor((rawWav.length - dataOffset) / 4)
    const startFrame = Math.min(frames, Math.max(0, totalAvailFrames - frames))
    const outL = new Float64Array(frames)
    const outR = new Float64Array(frames)
    for (let i = 0; i < frames; i++) {
      const pos = dataOffset + (startFrame + i) * 4
      if (pos + 3 < rawWav.length) {
        outL[i] = rawWav.readInt16LE(pos) / 32768
        outR[i] = rawWav.readInt16LE(pos + 2) / 32768
      }
    }

    if (dspOverlay) {
      const ovWav = dspOverlay.render({ targetRmsDb: targetRmsDb - 2.0, saturation: 1.12 })
      for (let i = 0; i < frames; i++) {
        const pos = 44 + i * 4
        if (pos + 3 < ovWav.length) {
          outL[i] += (ovWav.readInt16LE(pos) / 32768) * overlayMix
          outR[i] += (ovWav.readInt16LE(pos + 2) / 32768) * overlayMix
        }
      }
    }

    const dcL = createSVF(STUDIO_RATE), dcR = createSVF(STUDIO_RATE)
    const loL = createSVF(STUDIO_RATE), loR = createSVF(STUDIO_RATE)
    const hiL = createSVF(STUDIO_RATE), hiR = createSVF(STUDIO_RATE)
    const warm = Math.min(frames, Math.round(0.1 * STUDIO_RATE))
    for (let i = frames - warm; i < frames; i++) {
      const l = dcL(outL[i], 26, 0.707).hp
      const r = dcR(outR[i], 26, 0.707).hp
      loL(l, 125, 0.7); loR(r, 125, 0.7)
      hiL(l, highCutHz, 0.707); hiR(r, highCutHz, 0.707)
    }

    let sumSq = 0
    for (let i = 0; i < frames; i++) {
      let l = dcL(outL[i], 26, 0.707).hp
      let r = dcR(outR[i], 26, 0.707).hp
      if (lowBoost > 0) {
        l += loL(l, 125, 0.7).lp * lowBoost
        r += loR(r, 125, 0.7).lp * lowBoost
      }
      if (warmth > 0) {
        l = Math.tanh(l * (1 + warmth)) / Math.tanh(1 + warmth)
        r = Math.tanh(r * (1 + warmth)) / Math.tanh(1 + warmth)
      }
      l = hiL(l, highCutHz, 0.707).lp
      r = hiR(r, highCutHz, 0.707).lp
      outL[i] = l
      outR[i] = r
      sumSq += l * l + r * r
    }

    const xf = Math.min(180, Math.floor(frames / 20))
    for (let i = 0; i < xf; i++) {
      const a = i / xf
      const tailIdx = frames - xf + i
      const dl = (outL[0] - outL[frames - 1]) * (1 - a) * 0.5
      const dr = (outR[0] - outR[frames - 1]) * (1 - a) * 0.5
      outL[i] -= dl
      outR[i] -= dr
      outL[tailIdx] += (outL[0] - outL[frames - 1]) * a * 0.5
      outR[tailIdx] += (outR[0] - outR[frames - 1]) * a * 0.5
    }

    const rawRms = Math.sqrt(sumSq / (2 * frames)) || 1e-6
    const targetRms = 10 ** (targetRmsDb / 20)
    const ceiling = 0.92
    const limit = (x, g) => ceiling * Math.tanh((x * g * saturation) / ceiling)
    let lo = (targetRms / rawRms) * 0.4
    let hi = (targetRms / rawRms) * 4.0
    for (let iter = 0; iter < 15; iter++) {
      const mid = (lo + hi) * 0.5
      let sq = 0, count = 0
      for (let i = 0; i < frames; i += 7) {
        const l = limit(outL[i], mid), r = limit(outR[i], mid)
        sq += l * l + r * r
        count += 2
      }
      if (Math.sqrt(sq / count) < targetRms) lo = mid
      else hi = mid
    }
    const g = (lo + hi) * 0.5

    const wav = Buffer.alloc(44 + frames * 4)
    wav.write('RIFF', 0)
    wav.writeUInt32LE(wav.length - 8, 4)
    wav.write('WAVEfmt ', 8)
    wav.writeUInt32LE(16, 16)
    wav.writeUInt16LE(1, 20)
    wav.writeUInt16LE(2, 22)
    wav.writeUInt32LE(STUDIO_RATE, 24)
    wav.writeUInt32LE(STUDIO_RATE * 4, 28)
    wav.writeUInt16LE(4, 32)
    wav.writeUInt16LE(16, 34)
    wav.write('data', 36)
    wav.writeUInt32LE(frames * 4, 40)
    for (let i = 0; i < frames; i++) {
      wav.writeInt16LE(Math.round(32767 * limit(outL[i], g)), 44 + i * 4)
      wav.writeInt16LE(Math.round(32767 * limit(outR[i], g)), 46 + i * 4)
    }
    return wav
  }

  return {
    bars, bpm, beatsPerBar, totalBeats, beatSec, frames, rng,
    channel, note, chord, drum, seq, overlay, render,
  }
}
