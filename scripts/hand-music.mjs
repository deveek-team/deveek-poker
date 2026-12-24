// Lulu Poker escalating hand-rank (1..9) & All-In BGM library.
// Each entry is a self-contained loop with explicit metadata so any single tier can be
// edited, swapped, or regenerated independently via `node scripts/music.mjs <id>`.
//
// Intensity progression (RMS dBFS):
//   rank-1 (一对)       -16.4 dB · 112 BPM · Ocean's Heist Groove
//   rank-2 (两对)       -15.4 dB · 128 BPM · 70s Funk Brass
//   rank-3 (三条)       -14.5 dB · 160 BPM · Legacy All-In Showdown (anchor)
//   rank-4 (顺子)       -13.6 dB · 166 BPM · Pulp Surf Rock
//   rank-5 (同花)       -12.9 dB · 174 BPM · Starlight Liquid DnB
//   rank-6 (葫芦)       -12.3 dB · 148 BPM · Dark Cinematic Pulse
//   rank-7 (四条)       -11.7 dB · 156 BPM · Industrial Hardstyle
//   rank-8 (同花顺)     -11.2 dB · 186 BPM · Baroque Violin Storm
//   rank-9 (皇家同花顺) -10.7 dB · 176 BPM · Epic Choir & Orchestra
//   all-in (全下)       -10.0 dB · 174 BPM · Cinematic Braam & War Drums (apex)

import { createMidiScore, createStudioMix, DRUM, DRUM_KIT, GM } from './music-engine.mjs'

// Rank 1 — 一对 (Pair): Ocean's Heist Groove (1C)
function pair() {
  const s = createMidiScore(8, 112, 4, 1113)
  const pizz = s.channel(0, GM.PIZZICATO, { volume: 108, pan: 44, reverb: 42 })
  const marimba = s.channel(1, GM.MARIMBA, { volume: 102, pan: 84, reverb: 38 })
  const bass = s.channel(2, GM.ACOUSTIC_BASS, { volume: 114, pan: 64, reverb: 16 })
  const gtr = s.channel(3, GM.JAZZ_GUITAR, { volume: 96, pan: 72, reverb: 40 })
  const ep = s.channel(4, GM.EP1, { volume: 78, pan: 50, reverb: 44 })
  s.channel(9, DRUM_KIT.JAZZ, { volume: 94, reverb: 24 })

  const bars = [
    { r: 36, c: [60, 63, 67, 70], arp: [60, 67, 63, 70, 67, 63, 72, 67], mel: [72, 0, 75, 0, 79, -1, 75, 74, 72, -1, 0, 0, 67, 0, 70, 0] },
    { r: 34, c: [58, 63, 67, 70], arp: [58, 67, 63, 70, 67, 63, 70, 67], mel: [74, 0, 75, 0, 77, -1, 75, 74, 72, -1, 0, 0, 0, 0, 70, 0] },
    { r: 44, c: [60, 63, 67, 68], arp: [60, 68, 63, 67, 68, 63, 72, 68], mel: [75, 0, 79, 0, 80, -1, 79, 75, 72, -1, 0, 0, 75, 0, 74, 0] },
    { r: 43, c: [59, 62, 65, 67], arp: [59, 67, 62, 65, 67, 62, 71, 67], mel: [74, 0, 71, 0, 74, -1, 77, 74, 71, -1, 0, 0, 67, 0, 71, 0] },
    { r: 41, c: [60, 63, 65, 68], arp: [60, 65, 63, 68, 65, 63, 72, 68], mel: [77, 0, 75, 0, 72, -1, 75, 77, 80, -1, 77, 75, 72, -1, 0, 0] },
    { r: 36, c: [60, 63, 67, 70], arp: [60, 67, 63, 70, 67, 63, 72, 67], mel: [79, 0, 77, 75, 72, -1, 75, 79, 75, -1, 72, 0, 70, -1, 0, 0] },
    { r: 38, c: [60, 62, 65, 68], arp: [62, 68, 65, 72, 68, 65, 74, 68], mel: [77, 0, 74, 0, 72, -1, 74, 77, 80, -1, 77, 74, 72, -1, 0, 0] },
    { r: 43, c: [59, 62, 65, 67], arp: [59, 67, 62, 65, 67, 62, 71, 67], mel: [79, 0, 77, 74, 71, -1, 74, 77, 79, 0, 74, 71, 67, -1, 71, 0] },
  ]
  bars.forEach(({ r, c, arp, mel }, bar) => {
    const at = bar * 4
    for (const k of [0, 1.5, 2, 3.25]) s.drum(at + k, DRUM.KICK, k === 0 || k === 2 ? 102 : 82)
    s.drum(at + 1, DRUM.RIM, 96); s.drum(at + 3, DRUM.SNARE, 90)
    for (let i = 0; i < 16; i++) s.drum(at + i * 0.25, i % 4 === 2 ? DRUM.SHAKER : DRUM.HAT_C, i % 2 === 0 ? 74 : 52)
    for (const bg of [0.75, 2.75, 3.5]) s.drum(at + bg, bg > 2 ? DRUM.BONGO_HI : DRUM.BONGO_LO, 78)
    for (const [off, iv, dur] of [[0, 0, 0.7], [0.75, 0, 0.4], [1.5, 7, 0.45], [2, 0, 0.7], [2.75, 10, 0.4], [3.5, 7, 0.45]]) {
      s.note(bass, at + off, r + iv, dur, 110, 4)
    }
    arp.forEach((n, i) => {
      s.note(pizz, at + i * 0.5, n, 0.36, i % 2 === 0 ? 104 : 84, 4)
      s.note(marimba, at + i * 0.5 + 0.25, n + 12, 0.22, 86, 4)
    })
    s.chord(ep, at, c, 1.8, 76, 0.015)
    s.seq(gtr, 0.25, at, mel, 100, 0.86, 5)
  })
  return s.render({ targetRmsDb: -16.4, reverbRoom: 0.48, reverbLevel: 0.4, lowBoost: 0.22, saturation: 1.05 })
}

// Rank 2 — 两对 (Two Pair): 70s Funk Brass (2A)
function twoPair() {
  const s = createMidiScore(8, 128, 4, 201)
  const bass = s.channel(0, GM.SLAP_BASS1, { volume: 112, pan: 64, reverb: 16 })
  const clav = s.channel(1, GM.CLAVINET, { volume: 90, pan: 42, reverb: 22 })
  const gtr = s.channel(2, GM.MUTED_GUITAR, { volume: 88, pan: 88, reverb: 20 })
  const brass = s.channel(3, GM.BRASS_SECTION, { volume: 102, pan: 60, reverb: 38 })
  const sax = s.channel(4, GM.TENOR_SAX, { volume: 98, pan: 74, reverb: 42 })
  s.channel(9, DRUM_KIT.STANDARD, { volume: 102, reverb: 24 })

  const bars = [
    { r: 40, c: [59, 64, 67, 71], mel: [76, 0, 74, 71, 67, 0, 71, 74, 76, 0, 79, 0, 76, -1, 0, 0] },
    { r: 45, c: [60, 64, 67, 72], mel: [79, 0, 76, 72, 69, 0, 72, 76, 79, 0, 76, 74, 72, -1, 0, 0] },
    { r: 40, c: [59, 64, 67, 71], mel: [76, 0, 79, 83, 81, 0, 79, 76, 74, 0, 71, 74, 76, -1, 0, 0] },
    { r: 47, c: [59, 63, 66, 69], mel: [78, 0, 75, 71, 75, 0, 78, 81, 83, 0, 81, 78, 75, 0, 71, 0] },
    { r: 36, c: [60, 64, 67, 71], mel: [83, 0, 79, 76, 72, 0, 76, 79, 83, 0, 81, 79, 76, -1, 0, 0] },
    { r: 38, c: [62, 66, 69, 72], mel: [81, 0, 78, 74, 72, 0, 74, 78, 81, 0, 78, 74, 72, -1, 0, 0] },
    { r: 40, c: [59, 64, 67, 71], mel: [79, 0, 76, 74, 71, 0, 74, 76, 79, 0, 83, 81, 79, -1, 0, 0] },
    { r: 47, c: [59, 63, 66, 69], mel: [83, 0, 81, 78, 75, 78, 81, 0, 83, 0, 78, 75, 71, 0, 74, 0] },
  ]
  bars.forEach(({ r, c, mel }, bar) => {
    const at = bar * 4
    for (const k of [0, 0.75, 2, 2.5, 3.25]) s.drum(at + k, DRUM.KICK, k === 0 || k === 2 ? 114 : 90)
    s.drum(at + 1, DRUM.SNARE, 108); s.drum(at + 1, DRUM.CLAP, 88)
    s.drum(at + 3, DRUM.SNARE, 112); s.drum(at + 3, DRUM.CLAP, 92)
    for (let i = 0; i < 16; i++) s.drum(at + i * 0.25, i === 6 || i === 14 ? DRUM.HAT_O : DRUM.HAT_C, i % 4 === 2 ? 96 : i % 2 === 0 ? 78 : 56)
    const bPat = [r, 0, 0, r + 12, 0, r + 10, r + 12, 0, r, 0, r + 7, 0, r + 10, 0, r + 12, 0]
    s.seq(bass, 0.25, at, bPat, 108, 0.78, 4)
    for (const hit of [0.25, 0.75, 1.25, 1.75, 2.25, 2.75, 3.25, 3.75]) {
      s.chord(gtr, at + hit, c, 0.16, hit % 1 === 0.75 ? 92 : 68, 0.008, 4)
    }
    for (const hit of [0, 0.75, 1.5, 2.5, 3.25]) s.chord(clav, at + hit, c, 0.24, 86, 0.008, 4)
    for (const hit of [0, 0.75, 2.25, 3.5]) s.chord(brass, at + hit, c, hit === 2.25 ? 0.55 : 0.28, 104, 0, 3)
    s.seq(sax, 0.25, at, mel, 102, 0.85, 5)
  })
  return s.render({ targetRmsDb: -15.4, reverbRoom: 0.42, reverbLevel: 0.34, lowBoost: 0.2, saturation: 1.08 })
}

// Rank 4 — 顺子 (Straight): Pulp Surf Rock (4C)
function straight() {
  const s = createMidiScore(16, 166, 4, 403)
  const gtrLead = s.channel(0, GM.OVERDRIVE_GUITAR, { volume: 110, pan: 58, reverb: 52 })
  const gtrRhy = s.channel(1, GM.CLEAN_GUITAR, { volume: 96, pan: 84, reverb: 48 })
  const organ = s.channel(2, GM.ROCK_ORGAN, { volume: 94, pan: 36, reverb: 40 })
  const bass = s.channel(3, GM.PICK_BASS, { volume: 114, pan: 64, reverb: 14 })
  s.channel(9, DRUM_KIT.POWER, { volume: 112, reverb: 32 })

  const bars = [
    { r: 40, c: [52, 59, 64, 68], trem: [64, 64, 65, 65, 68, 68, 69, 69, 71, 71, 72, 72, 71, 71, 68, 68] },
    { r: 40, c: [52, 59, 64, 68], trem: [69, 69, 68, 68, 65, 65, 64, 64, 68, 68, 71, 71, 76, 76, 71, 68] },
    { r: 41, c: [53, 60, 65, 69], trem: [65, 65, 69, 69, 72, 72, 76, 76, 77, 77, 76, 76, 72, 72, 69, 69] },
    { r: 40, c: [52, 59, 64, 68], trem: [76, 76, 74, 74, 71, 71, 68, 68, 71, 71, 68, 68, 65, 65, 64, 64] },
    { r: 45, c: [57, 60, 64, 69], trem: [69, 69, 72, 72, 76, 76, 77, 77, 76, 76, 74, 74, 72, 72, 69, 69] },
    { r: 43, c: [55, 59, 62, 67], trem: [67, 67, 71, 71, 74, 74, 76, 76, 74, 74, 72, 72, 71, 71, 67, 67] },
    { r: 41, c: [53, 57, 60, 65], trem: [65, 65, 69, 69, 72, 72, 74, 74, 72, 72, 71, 71, 69, 69, 65, 65] },
    { r: 40, c: [52, 59, 64, 68], trem: [68, 68, 71, 71, 76, 76, 77, 77, 76, 76, 74, 74, 71, 71, 68, 68] },
    { r: 40, c: [52, 59, 64, 68], trem: [76, 76, 77, 77, 80, 80, 81, 81, 83, 83, 81, 81, 80, 80, 77, 76] },
    { r: 41, c: [53, 60, 65, 69], trem: [77, 77, 81, 81, 84, 84, 81, 81, 83, 83, 81, 81, 77, 77, 76, 76] },
    { r: 43, c: [55, 59, 62, 67], trem: [79, 79, 83, 83, 86, 86, 83, 83, 84, 84, 83, 83, 79, 79, 77, 77] },
    { r: 41, c: [53, 60, 65, 69], trem: [81, 81, 79, 79, 77, 77, 76, 76, 77, 77, 76, 76, 74, 74, 72, 72] },
    { r: 45, c: [57, 60, 64, 69], trem: [81, 81, 80, 80, 76, 76, 72, 72, 76, 76, 80, 80, 81, 81, 76, 76] },
    { r: 38, c: [50, 57, 62, 65], trem: [77, 77, 76, 76, 74, 74, 69, 69, 74, 74, 76, 76, 77, 77, 74, 74] },
    { r: 41, c: [53, 60, 65, 69], trem: [77, 77, 81, 81, 77, 77, 76, 76, 74, 74, 72, 72, 71, 71, 69, 69] },
    { r: 40, c: [52, 59, 64, 68], trem: [76, 76, 80, 80, 83, 83, 80, 80, 76, 76, 74, 74, 71, 71, 68, 68] },
  ]
  bars.forEach(({ r, c, trem }, bar) => {
    const at = bar * 4
    const secB = bar >= 8
    for (const k of [0, 0.75, 1.5, 2, 2.75, 3.5]) s.drum(at + k, DRUM.KICK, k === 0 || k === 2 ? 116 : 98)
    s.drum(at + 1, DRUM.SNARE, 114); s.drum(at + 3, DRUM.SNARE, 118)
    for (let i = 0; i < 8; i++) s.drum(at + i * 0.5, secB ? DRUM.RIDE1 : DRUM.HAT_O, i % 2 === 0 ? 100 : 84)
    if (bar % 2 === 1) {
      for (let f = 0; f < 4; f++) s.drum(at + 3 + f * 0.25, f < 2 ? DRUM.MID_TOM : DRUM.LOW_TOM, 108)
    }
    if (bar % 4 === 0) s.drum(at, DRUM.CRASH1, 114)
    for (let i = 0; i < 8; i++) s.note(bass, at + i * 0.5, i === 7 ? r + 7 : r, 0.44, 110, 3)
    s.chord(organ, at, c, 3.85, secB ? 96 : 82)
    for (const hit of [0.5, 1.5, 2.5, 3.5]) s.chord(gtrRhy, at + hit, c, 0.3, 94, 0.012)
    trem.forEach((n, i) => s.note(gtrLead, at + i * 0.25, n, 0.23, i % 2 === 0 ? 110 : 94, 4))
  })
  return s.render({ targetRmsDb: -13.6, reverbRoom: 0.54, reverbLevel: 0.48, warmth: 0.15, lowBoost: 0.22, saturation: 1.14 })
}

// Rank 5 — 同花 (Flush): Starlight Liquid DnB (5C)
function flush() {
  const s = createMidiScore(16, 174, 4, 503)
  const piano = s.channel(0, GM.PIANO, { volume: 108, pan: 58, reverb: 56 })
  const strings = s.channel(1, GM.STRINGS1, { volume: 88, pan: 68, reverb: 62 })
  const celesta = s.channel(2, GM.CELESTA, { volume: 96, pan: 82, reverb: 60 })
  const m = s.overlay()

  const bars = [
    { r: 45, c: [60, 64, 69, 72], mel: [81, -1, 0, 79, 76, -1, 72, 76] },
    { r: 41, c: [60, 65, 69, 72], mel: [77, -1, 0, 76, 72, -1, 69, 72] },
    { r: 36, c: [60, 64, 67, 72], mel: [79, -1, 0, 76, 72, -1, 76, 79] },
    { r: 43, c: [59, 62, 67, 71], mel: [79, -1, 74, 71, 74, 79, 83, -1] },
    { r: 45, c: [60, 64, 69, 72], mel: [84, -1, 0, 81, 79, -1, 76, 79] },
    { r: 41, c: [60, 65, 69, 76], mel: [81, -1, 0, 79, 77, -1, 76, 77] },
    { r: 38, c: [62, 65, 69, 74], mel: [86, -1, 84, 81, 77, 0, 81, 84] },
    { r: 40, c: [59, 64, 68, 71], mel: [83, -1, 80, 76, 74, 76, 80, 83] },
    { r: 41, c: [60, 65, 69, 72], mel: [81, 0, 84, 83, 81, 0, 77, 81] },
    { r: 43, c: [59, 62, 67, 71], mel: [83, 0, 86, 84, 83, 0, 79, 83] },
    { r: 45, c: [60, 64, 69, 72], mel: [84, 0, 88, 86, 84, 0, 81, 84] },
    { r: 43, c: [59, 64, 67, 71], mel: [83, -1, 79, 76, 79, 83, 86, 83] },
    { r: 41, c: [60, 65, 69, 72], mel: [84, 81, 77, 76, 77, 81, 84, 86] },
    { r: 38, c: [62, 65, 69, 74], mel: [86, 84, 81, 77, 81, 84, 86, 84] },
    { r: 40, c: [59, 64, 68, 71], mel: [83, 80, 76, 74, 76, 80, 83, 86] },
    { r: 40, c: [59, 64, 68, 71], mel: [88, 0, 86, 83, 80, 83, 86, 83] },
  ]
  bars.forEach(({ r, c, mel }, bar) => {
    const at = bar * 4
    const secB = bar >= 8
    const prevR = bars[(bar + bars.length - 1) % bars.length].r
    s.chord(strings, at, c, 3.9, secB ? 96 : 82)
    for (const pHit of [0, 0.75, 1.5, 2.5, 3.25]) s.chord(piano, at + pHit, c, 0.55, 96, 0.015)
    for (let i = 0; i < 8; i++) {
      if (mel[i] > 0) {
        let end = i + 1; while (mel[end] === -1) end++
        s.note(piano, at + i * 0.5, mel[i], (end - i) * 0.45, 108, 4)
        s.note(celesta, at + i * 0.5, mel[i] + 12, (end - i) * 0.42, 86, 4)
      }
    }
    const kicks = bar % 2 === 0 ? [0, 2.5] : [0, 1.5, 2.5]
    for (const k of kicks) m.kick(at + k, k === 0 ? 0.96 : 0.82, { startHz: 185, endHz: 46, ampDecay: 0.13, click: 0.44, drive: 1.65, duckDepth: 0.58 })
    m.snare(at + 1, 0.86, { toneHz: 225, decay: 0.12, snap: 1.2, clap: true, drive: 1.6, verb: 0.24 })
    m.snare(at + 3, 0.88, { toneHz: 225, decay: 0.13, snap: 1.22, clap: true, drive: 1.65, verb: 0.26 })
    for (const g of [1.75, 2.25, 3.75]) m.snare(at + g, 0.36, { toneHz: 255, decay: 0.06, pan: g > 2 ? 0.16 : -0.16 })
    for (let i = 0; i < 16; i++) m.hat(at + i * 0.25, i === 6 || i === 14 ? 0.24 : i % 2 === 1 ? 0.2 : 0.12, { open: i === 6 || i === 14, pan: i % 2 ? 0.36 : -0.26, bright: 8600 })
    if (secB) for (let i = 0; i < 8; i++) m.ride(at + i * 0.5, 0.2, { pan: -0.35, accent: i % 2 === 0 })
    if (bar % 4 === 0) m.crash(at, 0.34, { decay: 0.95 })
    m.reeseBass(at, r, 3.85, 0.62, { cutoff: secB ? 1900 : 1450, lfoRate: 2.9, res: 2.0, drive: 1.8, slideFrom: prevR })
  })
  m.riser(28, 4, 0.24, { startHz: 440, endHz: 8600 })
  m.riser(60, 4, 0.28, { startHz: 440, endHz: 9600, pitchBoost: true })
  return s.render({ targetRmsDb: -12.9, overlayMix: 1.15, reverbRoom: 0.62, reverbLevel: 0.54, saturation: 1.12 })
}

// Rank 6 — 葫芦 (Full House): Dark Cinematic Pulse (6A)
function fullHouse() {
  const s = createMidiScore(16, 148, 4, 6111)
  const cello = s.channel(0, GM.CELLO, { volume: 118, pan: 52, reverb: 50 })
  const strings = s.channel(1, GM.STRINGS1, { volume: 110, pan: 76, reverb: 56 })
  const horns = s.channel(2, GM.FRENCH_HORN, { volume: 118, pan: 64, reverb: 62 })
  const brass = s.channel(3, GM.BRASS_SECTION, { volume: 112, pan: 46, reverb: 56 })
  const timp = s.channel(4, GM.TIMPANI, { volume: 118, pan: 72, reverb: 50 })
  const taiko = s.channel(5, GM.TAIKO, { volume: 116, pan: 64, reverb: 48 })
  s.channel(9, DRUM_KIT.ORCHESTRA, { volume: 108, reverb: 42 })
  const m = s.overlay()

  const bars = [
    { r: 43, c: [55, 62, 67, 70], ost: [55, 58, 62, 67], horn: [67, -1, -1, 70, 74, -1, -1, 0] },
    { r: 43, c: [55, 62, 67, 72], ost: [55, 58, 62, 67], horn: [72, -1, 70, 67, 70, -1, -1, 0] },
    { r: 39, c: [51, 58, 63, 67], ost: [51, 55, 58, 63], horn: [75, -1, -1, 74, 70, -1, -1, 0] },
    { r: 38, c: [50, 57, 62, 66], ost: [50, 54, 57, 62], horn: [74, -1, 72, 69, 66, -1, 69, 74] },
    { r: 43, c: [55, 62, 67, 70], ost: [55, 58, 62, 67], horn: [79, -1, -1, 77, 74, -1, 70, 0] },
    { r: 36, c: [48, 55, 60, 63], ost: [48, 51, 55, 60], horn: [75, -1, 74, 72, 67, -1, 72, 0] },
    { r: 39, c: [51, 58, 63, 67], ost: [51, 55, 58, 63], horn: [75, -1, 74, 70, 74, -1, 75, 79] },
    { r: 38, c: [50, 57, 62, 66], ost: [50, 54, 57, 62], horn: [78, -1, 74, 72, 74, -1, 78, 81] },
    { r: 39, c: [51, 58, 63, 67], ost: [55, 58, 63, 67], horn: [79, -1, 75, 79, 82, -1, 79, 75] },
    { r: 41, c: [53, 60, 65, 69], ost: [57, 60, 65, 69], horn: [81, -1, 77, 81, 84, -1, 81, 77] },
    { r: 43, c: [55, 62, 67, 70], ost: [58, 62, 67, 70], horn: [82, -1, 79, 82, 86, -1, 82, 79] },
    { r: 43, c: [55, 62, 67, 70], ost: [58, 62, 67, 70], horn: [86, -1, 84, 82, 79, -1, 74, 79] },
    { r: 39, c: [51, 58, 63, 67], ost: [55, 58, 63, 67], horn: [82, -1, 79, 75, 79, -1, 82, 84] },
    { r: 36, c: [48, 55, 60, 63], ost: [51, 55, 60, 63], horn: [84, -1, 82, 79, 75, -1, 79, 82] },
    { r: 38, c: [50, 57, 62, 66], ost: [54, 57, 62, 66], horn: [81, -1, 78, 74, 78, -1, 81, 84] },
    { r: 38, c: [50, 57, 62, 66], ost: [54, 57, 62, 66], horn: [86, -1, 84, 81, 78, -1, 74, 78] },
  ]
  bars.forEach(({ r, c, ost, horn }, bar) => {
    const at = bar * 4
    const secB = bar >= 8
    for (let i = 0; i < 16; i++) {
      const acc = i % 4 === 0 || i === 6 || i === 14
      s.note(cello, at + i * 0.25, ost[i % 4], 0.2, acc ? 116 : 94)
      if (secB || i % 2 === 0) s.note(strings, at + i * 0.25, ost[i % 4] + 12, 0.2, acc ? 110 : 88)
    }
    for (let i = 0; i < 16; i++) m.hat(at + i * 0.25, i % 4 === 0 ? 0.22 : 0.11, { decay: 0.025, pan: i % 2 ? 0.3 : -0.3, bright: 9200 })
    for (const t of [0, 0.75, 1.5, 2, 2.75, 3.5]) {
      s.note(taiko, at + t, t % 2 === 0 ? 44 : 50, 0.42, 118)
      s.note(timp, at + t, r + 12, 0.4, 114)
    }
    m.kick(at, 0.96, { startHz: 165, endHz: 42, ampDecay: 0.17, click: 0.45, drive: 1.85, duckDepth: 0.55 })
    m.kick(at + 1.5, 0.82, { startHz: 160, endHz: 44, ampDecay: 0.14, click: 0.4, drive: 1.75, duckDepth: 0.42 })
    m.kick(at + 2, 0.94, { startHz: 165, endHz: 42, ampDecay: 0.17, click: 0.45, drive: 1.85, duckDepth: 0.55 })
    m.snare(at + 1, 0.78, { toneHz: 185, decay: 0.15, snap: 1.15, clap: true, drive: 1.65, verb: 0.3 })
    m.snare(at + 3, 0.84, { toneHz: 185, decay: 0.16, snap: 1.2, clap: true, drive: 1.7, verb: 0.32 })
    if (bar % 4 === 0) s.drum(at, DRUM.CRASH1, 114)
    if (bar % 4 === 3) for (let f = 0; f < 8; f++) s.drum(at + 3 + f * 0.125, DRUM.SNARE, 92 + f * 4)
    for (let i = 0; i < 8; i++) m.acidBass(at + i * 0.5, r, 0.44, 0.62, { cutoff: secB ? 1650 : 1200, baseCut: 160, res: 1.8, drive: 1.75, sub: 0.7 })
    s.chord(brass, at, c, 1.85, secB ? 114 : 100)
    s.chord(brass, at + 2, c, 1.85, secB ? 114 : 100)
    for (let i = 0; i < horn.length; i++) {
      if (horn[i] <= 0) continue
      let end = i + 1; while (horn[end] === -1) end++
      s.note(horns, at + i * 0.5, horn[i], (end - i) * 0.46, 118, 4)
    }
  })
  m.subDrop(0, 0.68); m.subDrop(32, 0.74)
  m.riser(28, 4, 0.3, { startHz: 380, endHz: 9400, pitchBoost: true })
  m.riser(60, 4, 0.36, { startHz: 380, endHz: 10800, pitchBoost: true })
  return s.render({ targetRmsDb: -12.3, overlayMix: 1.0, reverbRoom: 0.66, reverbLevel: 0.54, lowBoost: 0.25, saturation: 1.15 })
}

// Rank 7 — 四条 (Four of a Kind): Industrial Hardstyle (7C)
function quads() {
  const m = createStudioMix(16, 156, 4, 703)
  const bars = [
    { r: 41, c: [53, 60, 65, 66], mel: [77, -1, 0, 77, 78, -1, 77, 0, 80, -1, 78, 77, 75, -1, 72, 0] },
    { r: 41, c: [53, 60, 65, 68], mel: [77, -1, 0, 80, 82, -1, 80, 0, 78, -1, 77, 75, 72, -1, 0, 0] },
    { r: 42, c: [54, 61, 66, 70], mel: [78, -1, 0, 82, 85, -1, 82, 0, 78, -1, 77, 78, 82, -1, 78, 0] },
    { r: 36, c: [48, 55, 60, 64], mel: [84, -1, 0, 82, 79, -1, 76, 0, 79, 82, 84, 0, 82, 79, 76, 0] },
    { r: 41, c: [53, 60, 65, 68], mel: [84, -1, 0, 85, 84, -1, 80, 0, 82, -1, 84, 85, 84, -1, 80, 0] },
    { r: 37, c: [49, 56, 61, 65], mel: [85, -1, 0, 84, 80, -1, 77, 0, 80, -1, 84, 85, 84, -1, 80, 0] },
    { r: 42, c: [54, 61, 66, 70], mel: [85, -1, 82, 78, 82, -1, 85, 0, 84, -1, 82, 78, 77, -1, 78, 0] },
    { r: 36, c: [48, 55, 60, 64], mel: [84, 0, 84, 82, 79, 0, 79, 76, 79, 82, 84, 0, 82, 79, 76, 0] },
    { r: 37, c: [49, 56, 61, 65], mel: [80, -1, 85, -1, 84, -1, 80, 77, 80, -1, 85, -1, 84, -1, 80, 0] },
    { r: 39, c: [51, 58, 63, 67], mel: [82, -1, 87, -1, 85, -1, 82, 79, 82, -1, 87, -1, 85, -1, 82, 0] },
    { r: 41, c: [53, 60, 65, 68], mel: [84, -1, 85, -1, 84, -1, 80, 77, 84, -1, 85, -1, 84, -1, 80, 0] },
    { r: 42, c: [54, 61, 66, 70], mel: [85, -1, 87, -1, 85, -1, 82, 78, 85, -1, 82, -1, 78, -1, 77, 0] },
    { r: 37, c: [49, 56, 61, 65], mel: [85, -1, 84, 80, 77, -1, 80, 84, 85, -1, 84, 80, 77, -1, 73, 0] },
    { r: 34, c: [46, 53, 58, 61], mel: [82, -1, 80, 77, 73, -1, 77, 80, 82, -1, 85, 82, 80, -1, 77, 0] },
    { r: 42, c: [54, 61, 66, 70], mel: [85, 0, 82, 78, 82, 0, 85, 87, 85, -1, 82, 78, 77, -1, 78, 0] },
    { r: 36, c: [48, 55, 60, 64], mel: [84, 0, 84, 82, 79, 0, 82, 84, 87, -1, 84, 82, 79, 76, 79, 84] },
  ]
  bars.forEach(({ r, c, mel }, bar) => {
    const at = bar * 4
    const secB = bar >= 8
    for (let b = 0; b < 4; b++) {
      m.kick(at + b, 1.0, { startHz: 260, endHz: 46, pitchDecay: 0.025, ampDecay: 0.22, click: 0.72, drive: 2.6, duckDepth: 0.72, duckRelease: 0.095 })
      m.acidBass(at + b + 0.5, r, 0.45, 0.68, { cutoff: 2600, baseCut: 160, res: 2.5, drive: 2.4, sub: 0.72 })
    }
    m.snare(at + 1, 0.9, { toneHz: 200, decay: 0.14, snap: 1.4, clap: true, drive: 2.1, verb: 0.3 })
    m.snare(at + 3, 0.94, { toneHz: 200, decay: 0.15, snap: 1.45, clap: true, drive: 2.15, verb: 0.32 })
    m.anvil(at + 1.5, 0.36, { pitchHz: 560, pan: -0.45 })
    m.anvil(at + 3.5, 0.38, { pitchHz: 660, pan: 0.45 })
    for (let i = 0; i < 8; i++) m.hat(at + i * 0.5 + 0.25, 0.26, { open: true, decay: 0.14, pan: i % 2 ? 0.36 : -0.36, bright: 9200 })
    if (bar % 4 === 0) m.crash(at, 0.44, { decay: 1.0 })
    if (bar % 4 === 3) for (let f = 0; f < 6; f++) m.kick(at + 2.5 + f * 0.25, 0.9, { startHz: 260 + f * 25, endHz: 52 + f * 3, ampDecay: 0.14, drive: 2.6, duckDepth: 0.4 })
    m.superSaw(at, c, 3.9, secB ? 0.34 : 0.26, { cutoff: 4600, endCutoff: 6000, drive: 1.5, verb: 0.32 })
    m.brassStab(at, c, 1.7, 0.34, { cutoff: 3600, drive: 2.1, attack: 0.015 })
    m.brassStab(at + 2, c, 1.7, 0.34, { cutoff: 3800, drive: 2.15, attack: 0.015 })
    m.sequence(0.25, at, mel, (t, n, len) => {
      m.leadSynth(t, n, Math.max(0.22, len * 0.94), secB ? 0.36 : 0.32, { cutoff: 5200, res: 2.0, drive: 2.45, octSub: 0.3, delay: 0.3, verb: 0.28 })
    })
  })
  m.subDrop(0, 0.6); m.subDrop(32, 0.65)
  m.riser(28, 4, 0.34, { startHz: 420, endHz: 10500, pitchBoost: true })
  m.riser(60, 4, 0.4, { startHz: 420, endHz: 11800, pitchBoost: true })
  return m.render({ targetRmsDb: -11.7, delaySubdivision: 0.75, delayWet: 0.4, verbWet: 0.28, saturation: 1.24 })
}

// Rank 8 — 同花顺 (Straight Flush): Baroque Violin Storm (8A)
function straightFlush() {
  const s = createMidiScore(16, 186, 4, 801)
  const soloVln = s.channel(0, GM.VIOLIN, { volume: 118, pan: 64, reverb: 48 })
  const strings = s.channel(1, GM.STRINGS1, { volume: 102, pan: 42, reverb: 52 })
  const harpsi = s.channel(2, GM.HARPSICHORD, { volume: 96, pan: 88, reverb: 36 })
  const gtr = s.channel(3, GM.DISTORTION_GUITAR, { volume: 102, pan: 30, reverb: 28 })
  const bass = s.channel(4, GM.PICK_BASS, { volume: 114, pan: 64, reverb: 14 })
  const timp = s.channel(5, GM.TIMPANI, { volume: 110, pan: 76, reverb: 44 })
  s.channel(9, DRUM_KIT.POWER, { volume: 116, reverb: 32 })

  const bars = [
    { r: 43, c: [58, 62, 67], fig: [79, 78, 79, 74, 79, 78, 79, 70, 79, 82, 86, 82, 79, 74, 70, 74] },
    { r: 36, c: [60, 63, 67], fig: [84, 82, 84, 79, 84, 82, 84, 75, 84, 86, 87, 84, 82, 79, 75, 79] },
    { r: 41, c: [60, 65, 69], fig: [81, 79, 81, 77, 81, 79, 81, 72, 81, 84, 86, 84, 81, 77, 72, 77] },
    { r: 34, c: [58, 62, 65], fig: [82, 81, 82, 77, 82, 81, 82, 74, 82, 84, 86, 82, 81, 77, 74, 77] },
    { r: 39, c: [58, 63, 67], fig: [79, 77, 79, 75, 79, 77, 79, 70, 79, 82, 87, 82, 79, 75, 74, 75] },
    { r: 36, c: [60, 63, 67], fig: [84, 82, 80, 79, 75, 79, 82, 84, 87, 84, 82, 79, 75, 72, 75, 79] },
    { r: 38, c: [57, 62, 66], fig: [78, 81, 84, 86, 84, 81, 78, 74, 78, 81, 84, 86, 84, 81, 78, 81] },
    { r: 38, c: [57, 62, 66], fig: [86, 84, 81, 78, 81, 84, 86, 81, 86, 84, 81, 78, 74, 78, 81, 84] },
    { r: 43, c: [58, 62, 67], fig: [86, 82, 79, 74, 79, 82, 86, 82, 86, 84, 82, 79, 74, 79, 82, 86] },
    { r: 39, c: [58, 63, 67], fig: [87, 82, 79, 75, 79, 82, 87, 82, 87, 86, 82, 79, 75, 79, 82, 87] },
    { r: 36, c: [60, 63, 67], fig: [84, 82, 79, 75, 79, 82, 84, 87, 84, 82, 79, 75, 72, 75, 79, 84] },
    { r: 38, c: [57, 62, 66], fig: [86, 81, 78, 74, 78, 81, 86, 84, 81, 78, 74, 72, 74, 78, 81, 86] },
    { r: 43, c: [58, 62, 67], fig: [79, 81, 82, 84, 86, 84, 82, 81, 79, 82, 86, 82, 79, 74, 79, 82] },
    { r: 36, c: [60, 63, 67], fig: [84, 82, 80, 79, 80, 82, 84, 87, 84, 82, 79, 75, 72, 75, 79, 82] },
    { r: 38, c: [57, 62, 66], fig: [81, 84, 86, 84, 81, 78, 81, 84, 86, 84, 81, 78, 74, 78, 81, 84] },
    { r: 38, c: [57, 62, 66], fig: [86, 84, 81, 78, 81, 84, 86, 81, 86, 84, 81, 78, 74, 78, 81, 78] },
  ]
  bars.forEach(({ r, c, fig }, bar) => {
    const at = bar * 4
    const secB = bar >= 8
    const kicks = [0, 0.25, 0.5, 1, 1.5, 2, 2.25, 2.5, 3, 3.5, ...(secB ? [0.75, 2.75, 3.75] : [])]
    for (const k of kicks) s.drum(at + k, DRUM.KICK, k % 1 === 0 ? 120 : 100)
    s.drum(at + 1, DRUM.SNARE, 118); s.drum(at + 3, DRUM.SNARE, 122)
    for (let i = 0; i < 8; i++) s.drum(at + i * 0.5, i % 2 === 0 ? DRUM.RIDE1 : DRUM.HAT_O, 94)
    s.note(timp, at, r + 12, 0.5, 116); s.note(timp, at + 2, r + 12, 0.5, 112)
    if (bar % 2 === 0) s.drum(at, DRUM.CRASH1, 116)
    if (bar % 4 === 3) for (let f = 0; f < 8; f++) s.drum(at + 3 + f * 0.125, DRUM.SNARE, 98 + f * 3)
    for (let i = 0; i < 8; i++) {
      s.note(bass, at + i * 0.5, r, 0.44, 114)
      if (i % 2 === 0) s.chord(gtr, at + i * 0.5, [r + 12, r + 19, r + 24], 0.85, secB ? 108 : 96)
    }
    s.chord(strings, at, c, 3.85, 96)
    fig.forEach((n, i) => {
      s.note(soloVln, at + i * 0.25, n, 0.23, i % 4 === 0 ? 118 : 102, 4)
      s.note(harpsi, at + i * 0.25, n - 12, 0.22, 92, 3)
    })
  })
  return s.render({ targetRmsDb: -11.2, reverbRoom: 0.54, reverbLevel: 0.44, warmth: 0.15, lowBoost: 0.24, saturation: 1.18 })
}

// Rank 9 — 皇家同花顺 (Royal Flush): Epic Choir & Orchestra (9A)
function royal() {
  const s = createMidiScore(16, 176, 4, 901)
  const choir = s.channel(0, GM.CHOIR_AAHS, { volume: 116, pan: 64, reverb: 72 })
  const horns = s.channel(1, GM.FRENCH_HORN, { volume: 116, pan: 46, reverb: 60 })
  const brass = s.channel(2, GM.BRASS_SECTION, { volume: 116, pan: 82, reverb: 58 })
  const trumpet = s.channel(3, GM.TRUMPET, { volume: 114, pan: 64, reverb: 58 })
  const strings = s.channel(4, GM.STRINGS1, { volume: 108, pan: 40, reverb: 60 })
  const cello = s.channel(5, GM.CELLO, { volume: 112, pan: 86, reverb: 48 })
  const timp = s.channel(6, GM.TIMPANI, { volume: 118, pan: 58, reverb: 52 })
  const taiko = s.channel(7, GM.TAIKO, { volume: 118, pan: 68, reverb: 50 })
  s.channel(9, DRUM_KIT.ORCHESTRA, { volume: 116, reverb: 52 })
  const m = s.overlay()

  const bars = [
    { r: 38, c: [57, 62, 65, 69], mel: [74, -1, 77, 81, 86, -1, 84, 81] },
    { r: 34, c: [58, 62, 65, 70], mel: [82, -1, 81, 77, 74, -1, 77, 81] },
    { r: 36, c: [55, 60, 64, 67], mel: [84, -1, 82, 79, 76, -1, 79, 82] },
    { r: 33, c: [57, 61, 64, 69], mel: [81, -1, 79, 76, 73, -1, 76, 81] },
    { r: 38, c: [57, 62, 65, 69], mel: [86, -1, 84, 81, 77, -1, 81, 86] },
    { r: 43, c: [58, 62, 67, 70], mel: [82, -1, 79, 74, 79, -1, 82, 86] },
    { r: 34, c: [58, 62, 65, 70], mel: [82, 81, 77, 74, 77, 81, 82, 86] },
    { r: 33, c: [57, 61, 64, 69], mel: [85, -1, 81, 79, 76, 79, 81, 85] },
    { r: 34, c: [58, 62, 65, 70], mel: [82, -1, -1, 77, 82, -1, 86, -1] },
    { r: 36, c: [60, 64, 67, 72], mel: [84, -1, -1, 79, 84, -1, 86, -1] },
    { r: 38, c: [62, 66, 69, 74], mel: [86, -1, -1, 81, 78, -1, 81, 86] },
    { r: 45, c: [61, 64, 69, 73], mel: [85, -1, 81, 76, 81, 85, 86, 85] },
    { r: 34, c: [58, 62, 65, 70], mel: [82, 84, 86, 84, 82, 77, 82, 86] },
    { r: 36, c: [60, 64, 67, 72], mel: [84, 86, 84, 82, 79, 76, 79, 84] },
    { r: 38, c: [62, 66, 69, 74], mel: [86, -1, 85, 81, 78, -1, 81, 86] },
    { r: 33, c: [57, 61, 64, 69], mel: [85, -1, 81, 79, 76, -1, 79, 85] },
  ]
  bars.forEach(({ r, c, mel }, bar) => {
    const at = bar * 4
    const secB = bar >= 8
    for (let i = 0; i < 16; i++) {
      const acc = i % 4 === 0
      s.note(cello, at + i * 0.25, i % 4 === 2 ? r + 19 : r + 12, 0.22, acc ? 116 : 96)
      s.note(strings, at + i * 0.25, c[i % c.length] + 12, 0.22, acc ? 114 : 94)
    }
    for (const t of [0, 0.75, 1.5, 2, 2.75, 3.5]) {
      s.note(taiko, at + t, t % 2 === 0 ? 45 : 50, 0.45, 124)
      s.note(timp, at + t, r + 12, 0.45, 118)
    }
    s.drum(at, DRUM.KICK, 122); s.drum(at + 2, DRUM.KICK, 120)
    for (let f = 0; f < 8; f++) s.drum(at + f * 0.5, DRUM.SNARE, f % 2 === 1 ? 112 : 84)
    if (bar % 4 === 3) for (let f = 0; f < 8; f++) s.drum(at + 3 + f * 0.125, DRUM.SNARE, 98 + f * 4)
    if (bar % 2 === 0) s.drum(at, DRUM.CRASH1, 122)
    s.chord(choir, at, c, 3.85, secB ? 118 : 104)
    s.chord(brass, at, c, 1.85, 114); s.chord(brass, at + 2, c, 1.85, 114)
    for (let i = 0; i < mel.length; i++) {
      if (mel[i] <= 0) continue
      let end = i + 1; while (mel[end] === -1) end++
      const dur = (end - i) * 0.46
      s.note(horns, at + i * 0.5, mel[i] - 12, dur, 118, 4)
      s.note(trumpet, at + i * 0.5, mel[i], dur, secB ? 120 : 108, 4)
    }
  })
  m.subDrop(0, 0.65); m.subDrop(32, 0.72)
  m.riser(28, 4, 0.28, { startHz: 420, endHz: 9500 })
  m.riser(60, 4, 0.34, { startHz: 420, endHz: 11000 })
  return s.render({ targetRmsDb: -10.7, overlayMix: 0.75, reverbRoom: 0.76, reverbLevel: 0.64, lowBoost: 0.3, saturation: 1.16 })
}

// All-In — 全下专曲: Cinematic Braam & War Drums (10A)
function allInShowdown() {
  const s = createMidiScore(16, 174, 4, 1001)
  const tuba = s.channel(0, GM.TUBA, { volume: 126, pan: 64, reverb: 62 })
  const bone = s.channel(1, GM.TROMBONE, { volume: 124, pan: 52, reverb: 62 })
  const brass = s.channel(2, GM.BRASS_SECTION, { volume: 122, pan: 76, reverb: 60 })
  const choir = s.channel(3, GM.CHOIR_AAHS, { volume: 120, pan: 64, reverb: 72 })
  const trem = s.channel(4, GM.TREMOLO_STRINGS, { volume: 114, pan: 38, reverb: 60 })
  const taiko = s.channel(5, GM.TAIKO, { volume: 126, pan: 64, reverb: 52 })
  const timp = s.channel(6, GM.TIMPANI, { volume: 124, pan: 84, reverb: 52 })
  s.channel(9, DRUM_KIT.ORCHESTRA, { volume: 122, reverb: 50 })
  const m = s.overlay()

  const bars = [
    { r: 38, c: [50, 57, 63, 65], high: [74, 75, 81, 86] },
    { r: 38, c: [50, 57, 63, 68], high: [74, 80, 81, 86] },
    { r: 39, c: [51, 58, 63, 67], high: [75, 79, 82, 87] },
    { r: 33, c: [45, 52, 58, 61], high: [73, 79, 81, 85] },
    { r: 38, c: [50, 57, 63, 69], high: [74, 81, 86, 87] },
    { r: 34, c: [46, 53, 58, 63], high: [74, 75, 82, 86] },
    { r: 39, c: [51, 57, 63, 68], high: [75, 81, 87, 86] },
    { r: 33, c: [45, 52, 58, 61], high: [76, 81, 85, 88] },
    { r: 38, c: [50, 57, 63, 69], high: [74, 75, 81, 86] },
    { r: 39, c: [51, 58, 63, 68], high: [75, 80, 82, 87] },
    { r: 40, c: [52, 58, 64, 67], high: [76, 79, 82, 86] },
    { r: 41, c: [53, 59, 65, 68], high: [77, 80, 83, 86] },
    { r: 38, c: [50, 57, 63, 69], high: [81, 86, 87, 86] },
    { r: 34, c: [46, 53, 58, 63], high: [77, 82, 86, 87] },
    { r: 39, c: [51, 57, 63, 68], high: [80, 82, 87, 86] },
    { r: 33, c: [45, 52, 58, 61], high: [81, 85, 88, 85] },
  ]
  bars.forEach(({ r, c, high }, bar) => {
    const at = bar * 4
    const secB = bar >= 8
    s.note(tuba, at, r, 1.85, 126); s.note(tuba, at + 2, r, 1.85, 126)
    s.chord(bone, at, [r + 12, r + 19, c[2]], 1.8, 124)
    s.chord(bone, at + 2, [r + 12, r + 19, c[3]], 1.8, 124)
    s.chord(brass, at, c, 1.8, 122); s.chord(brass, at + 2, c, 1.8, 122)
    s.chord(choir, at, c.map(n => n + 12), 3.85, secB ? 124 : 112)
    for (let i = 0; i < 16; i++) s.note(trem, at + i * 0.25, high[i % 4], 0.23, secB ? 118 : 106)
    const warHits = secB
      ? [0, 0.25, 0.5, 0.75, 1.5, 2, 2.25, 2.5, 2.75, 3.25, 3.5, 3.75]
      : [0, 0.5, 0.75, 1.5, 2, 2.5, 2.75, 3.5]
    for (const t of warHits) {
      s.note(taiko, at + t, t % 2 === 0 ? 43 : 49, 0.4, 126)
      s.note(timp, at + t, r + 12, 0.35, 120)
      s.drum(at + t, DRUM.KICK, 124)
    }
    for (let i = 0; i < 16; i++) s.drum(at + i * 0.25, DRUM.SNARE, i % 4 === 0 ? 120 : i % 2 === 0 ? 104 : 88)
    if (bar % 2 === 1) for (let f = 0; f < 8; f++) s.drum(at + 3 + f * 0.125, DRUM.SNARE, 108 + f * 2)
    s.drum(at, bar % 2 === 0 ? DRUM.CRASH1 : DRUM.CRASH2, 124)
    m.kick(at, 1.0, { startHz: 185, endHz: 38, ampDecay: 0.2, click: 0.65, drive: 2.2, duckDepth: 0.45 })
    m.kick(at + 2, 0.96, { startHz: 185, endHz: 38, ampDecay: 0.18, click: 0.6, drive: 2.1, duckDepth: 0.4 })
    m.anvil(at + 1, 0.4, { pitchHz: 560, pan: -0.42 })
    m.anvil(at + 3, 0.42, { pitchHz: 640, pan: 0.42 })
  })
  m.subDrop(0, 0.85); m.subDrop(16, 0.75); m.subDrop(32, 0.9); m.subDrop(48, 0.8)
  m.riser(14, 2, 0.34, { startHz: 420, endHz: 9600, pitchBoost: true })
  m.riser(28, 4, 0.44, { startHz: 380, endHz: 12000, pitchBoost: true })
  m.riser(46, 2, 0.38, { startHz: 460, endHz: 10800, pitchBoost: true })
  m.riser(60, 4, 0.5, { startHz: 380, endHz: 13200, pitchBoost: true })
  return s.render({ targetRmsDb: -10.0, overlayMix: 1.0, reverbRoom: 0.74, reverbLevel: 0.6, warmth: 0.22, lowBoost: 0.35, saturation: 1.24 })
}

export function handMusicCatalog({ legacyTrips }) {
  return [
    { id: 'v2-1', rank: 1, output: 'rank-music-v2-1.mp3', title: "一对 · 十一罗汉潜行 (Ocean's Heist Groove)", bpm: 112, bars: 8, targetRmsDb: -16.4, render: pair },
    { id: 'v2-2', rank: 2, output: 'rank-music-v2-2.mp3', title: '两对 · 70s 铜管放克 (70s Funk Brass)', bpm: 128, bars: 8, targetRmsDb: -15.4, render: twoPair },
    { id: 'v2-3', rank: 3, output: 'rank-music-v2-3.mp3', title: '三条 · 原 All-In 专曲 (Legacy Showdown)', bpm: 160, bars: 8, targetRmsDb: -14.5, render: legacyTrips },
    { id: 'v2-4', rank: 4, output: 'rank-music-v2-4.mp3', title: '顺子 · 冲浪摇滚追击 (Pulp Surf Rock)', bpm: 166, bars: 16, targetRmsDb: -13.6, render: straight },
    { id: 'v2-5', rank: 5, output: 'rank-music-v2-5.mp3', title: '同花 · 星海液态碎拍 (Starlight Liquid DnB)', bpm: 174, bars: 16, targetRmsDb: -12.9, render: flush },
    { id: 'v2-6', rank: 6, output: 'rank-music-v2-6.mp3', title: '葫芦 · 暗夜骑士脉动 (Dark Cinematic Pulse)', bpm: 148, bars: 16, targetRmsDb: -12.3, render: fullHouse },
    { id: 'v2-7', rank: 7, output: 'rank-music-v2-7.mp3', title: '四条 · 地下仓库硬派电音 (Industrial Hardstyle)', bpm: 156, bars: 16, targetRmsDb: -11.7, render: quads },
    { id: 'v2-8', rank: 8, output: 'rank-music-v2-8.mp3', title: '同花顺 · 维瓦尔第风暴交响 (Baroque Violin Storm)', bpm: 186, bars: 16, targetRmsDb: -11.2, render: straightFlush },
    { id: 'v2-9', rank: 9, output: 'rank-music-v2-9.mp3', title: '皇家同花顺 · 好莱坞史诗终章 (Epic Choir & Orchestra)', bpm: 176, bars: 16, targetRmsDb: -10.7, render: royal },
    { id: 'v2-all-in', rank: 10, output: 'all-in-music-v2.wav', title: '全下 · 好莱坞核爆对决 (Cinematic Braam & War Drums)', bpm: 174, bars: 16, targetRmsDb: -10.0, render: allInShowdown },
  ]
}
