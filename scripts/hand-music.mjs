// Each entry is a self-contained loop. Times and note lengths are in beats.
export function handMusic({ createMix, rhythmSection, sine, frequency, random }) {
  function band(bars, bpm, meter = 4) {
    const mix = createMix(bars, bpm, meter)
    const { beat, voice } = mix
    const rhythm = rhythmSection(mix)
    function mallet(at, note, length, level, pan = 0) {
      const f = frequency(note)
      voice(at, beat * length, level, pan, t => {
        const p = f * t
        const wood = sine(p) + (0.36 * sine(3.98 * p) + 0.14 * sine(6.1 * p)) * Math.exp(-22 * t)
        return wood * Math.min(1, t * 360) * Math.exp(-5 * t)
      }, 0.38)
    }
    function strings(at, note, length, level, pan = 0) {
      const f = frequency(note)
      const duration = beat * length
      voice(at, duration, level, pan, t => {
        const p = f * t + 0.07 * sine(4.8 * t + pan)
        const bow = sine(p) + 0.56 * sine(p * 1.005) + 0.36 * sine(p * 1.993) + 0.18 * sine(3 * p)
        return bow * Math.min(1, t * 8, (duration - t) * 8) * (0.86 + 0.14 * sine(2.8 * t))
      }, 0.49)
    }
    function pulse(at, note, length, level, pan = 0) {
      const f = frequency(note)
      const duration = beat * length
      voice(at, duration, level, pan, t => {
        const p = f * t
        const chip = sine(p) + sine(3 * p) / 3 + sine(5 * p) / 5 + sine(7 * p) / 7
        return chip * Math.min(1, t * 320, (duration - t) * 42) * Math.exp(-2 * t)
      }, 0.27)
    }
    function tom(at, pitch, level) {
      voice(at, 0.52, level, -0.25, t => {
        const p = pitch * t - 1.1 * Math.exp(-31 * t)
        const strike = (random() - 0.5) * Math.exp(-81 * t)
        return (sine(p) + 0.36 * sine(p * 1.51) + strike) * Math.exp(-8 * t) * Math.min(1, t * 500)
      }, 0.24)
    }
    // Positive numbers strike a note, zero rests, negative numbers tie it.
    function line(play, at, notes, step, level, pan = 0) {
      notes.forEach((note, i) => {
        if (note <= 0) return
        let end = i + 1
        while (notes[end] === -1) end++
        play(at + i * step, note, (end - i - 0.08) * step, level, pan)
      })
    }
    function chord(play, at, pitches, length, level) {
      pitches.forEach((pitch, i) => play(at, pitch, length, level, (i - (pitches.length - 1) / 2) * 0.42))
    }
    return { ...rhythm, voice, beat, mallet, strings, pulse, tom, line, chord, render: mix.render }
  }

  // Pair: a swung F-major conversation between wooden bars and soft reeds.
  function pair() {
    const { mallet, swell, growl, drums, chord, render } = band(8, 96)
    const chorus = [
      [41, [57, 60, 64], [72, 69, 67, 69]], [38, [53, 57, 60], [65, 69, 72, 76]],
      [43, [58, 62, 65], [74, 70, 69, 67]], [36, [52, 58, 62], [64, 67, 70, 72]],
      [33, [55, 60, 64], [76, 72, 69, 67]], [38, [54, 60, 64], [66, 69, 72, 74]],
      [43, [58, 62, 65], [77, 74, 70, 67]], [36, [52, 58, 62], [70, 69, 67, 64]],
    ]
    chorus.forEach(([root, harmony, melody], bar) => {
      const at = bar * 4
      drums(at, [0, 2.6], [1, 3], 4, 0.42)
      growl(at, root, 1.35, 0.2)
      growl(at + 2, root + 7, 0.84, 0.16)
      chord(swell, at + 0.59, harmony, 0.7, 0.074)
      chord(swell, at + 2.6, harmony, 0.42, 0.064)
      const hits = bar % 2 ? [0.58, 1, 2, 2.6] : [0, 0.59, 1.58, 2]
      melody.forEach((note, i) => mallet(at + hits[i], note, 0.96, 0.205, i % 2 ? 0.22 : -0.22))
    })
    return render(1.65)
  }

  // Two pair: clipped funk stabs, answered by a lower lead.
  function twoPair() {
    const { synth, swell, growl, drums, chord, line, render } = band(8, 108)
    const riff = [
      [40, [56, 62, 67], [64, 67, 0, 69, 0, 71, 67, 0]],
      [33, [55, 61, 66], [0, 64, 61, 0, 57, -1, 0, 59]],
      [40, [56, 62, 67], [64, 67, 0, 71, 74, 0, 71, 67]],
      [35, [57, 63, 66], [66, -1, 0, 63, 0, 59, 62, 63]],
      [36, [52, 58, 62], [67, 70, 0, 72, 0, 74, 72, 0]],
      [33, [55, 61, 66], [0, 69, 66, 0, 64, -1, 61, 0]],
      [40, [56, 62, 67], [64, 67, 69, 71, 0, 74, 0, 76]],
      [35, [57, 63, 66], [75, -1, 71, 69, 66, 0, 63, 0]],
    ]
    riff.forEach(([root, brass, melody], bar) => {
      const at = bar * 4
      drums(at, [0, 1.75, 2.5], [1, 3], 4, 0.64)
      line(growl, at, [root, 0, root + 12, root, 0, root + 7, root + 10, 0], 0.5, 0.24)
      for (const hit of [0, 0.75, 2.25, 3.5]) chord(swell, at + hit, brass, 0.33, 0.103)
      line(synth, at, melody, 0.5, 0.124, -0.16)
    })
    return render(1.29)
  }

  // Straight: five-note runs over an ascending F# minor bass.
  function straight() {
    const { pulse, growl, line, drums, strings, render } = band(8, 118)
    const scale = [54, 56, 57, 59, 61, 62, 64, 66, 68, 69, 71, 73, 74, 76, 78]
    const steps = [0, 1, 2, 3, 5, 6, 3, 4]
    steps.forEach((s, i) => {
      const at = i * 4
      const root = scale[s] - 24
      const run = scale.slice(s + 3, s + 8)
      if (i >= 4) run.reverse()
      line(pulse, at, [...run, -1, 0, scale[s + 4]], 0.5, 0.193, -0.2)
      line(pulse, at + 0.75, run.map(n => n - 12), 0.5, 0.107, 0.5)
      strings(at, scale[s + 2], 3.75, 0.083, 0.3)
      drums(at, [0, 1, 2, 3], [1, 3, 3.75], 4, 0.99)
      for (let j = 0; j < 4; j++) growl(at + j + 0.48, j === 3 ? root + 12 : root, 0.47, 0.31)
    })
    return render(1.34)
  }

  // Flush: a five-note glass motif over syncopated sub bass and a broken beat.
  function flush() {
    const { voice, beat, growl, synth, drums, tom, line, chord, swell, render } = band(8, 116)
    function glass(at, note, length, level, pan) {
      const f = frequency(note)
      voice(at, (length + 0.46) * beat, level, pan, t => {
        const p = f * t
        const shimmer = 0.38 * sine(2.007 * p) + 0.2 * sine(4.03 * p)
        const bell = sine(p) + 0.45 * sine(0.996 * p) + shimmer * Math.exp(-10 * t)
        return Math.min(1, t * 230) * bell * Math.exp(-4.4 * t)
      }, 0.48)
    }
    const bars = [
      [33, [55,60,64], [76,72,71,69,79,-1,0,76]],
      [29, [53,57,64], [72,-1,69,0,65,69,72,-1]],
      [36, [55,60,64], [79,76,74,72,83,-1,0,79]],
      [31, [55,59,62], [74,-1,71,0,67,69,71,74]],
      [33, [55,60,64], [81,76,72,71,79,-1,76,72]],
      [29, [53,57,64], [77,-1,76,72,69,0,72,76]],
      [38, [53,57,60], [77,74,72,69,81,-1,77,74]],
      [40, [56,59,62], [76,-1,71,68,64,0,68,71]],
    ]
    bars.forEach(([root, harmony, melody], i) => {
      const at = i * 4
      drums(at, i % 2 ? [0, 1.75, 2.5] : [0, 0.75, 2, 2.75], [1, 2.25, 3], 4, 1.04)
      line(growl, at, [root, -1, 0, root + 12, root, root + 7, 0, root], 0.5, 0.32)
      for (const hit of [0.75, 2.5]) chord(swell, at + hit, harmony, 1.16, 0.124)
      line(glass, at, melody, 0.5, 0.21, -0.12)
      line(synth, at + 0.25, melody.map(n => n > 0 ? n - 12 : n), 0.5, i < 4 ? 0.085 : 0.145, 0.23)
      if (i % 2) tom(at + 3.75, 94, 0.28)
    })
    return render(1.29)
  }

  // Full house: two drum ensembles trade a group of three for a group of two.
  function fullHouse() {
    const { swell, synth, growl, tom, drums, chord, line, render } = band(8, 120, 5)
    const march = [
      [38, 53, 57, 74, 69], [34, 53, 58, 77, 74], [31, 55, 58, 70, 67], [33, 52, 61, 73, 76],
      [38, 53, 57, 81, 77], [36, 52, 55, 79, 76], [34, 53, 58, 77, 74], [33, 55, 61, 76, 73],
    ]
    march.forEach(([r, a, b, call, reply], i) => {
      const at = i * 5
      drums(at, [0, 1, 2, 3.5], [2.5, 4], 5, 1.04)
      for (const hit of [0, 1, 2]) {
        tom(at + hit, 136 - hit * 23, 0.37)
        growl(at + hit, r, 0.75, 0.28)
        chord(swell, at + hit, [r + 12, a, b], 0.73, 0.15)
      }
      line(synth, at, [call, -1, call, 0, call, 0, reply, -1, reply, -1], 0.5, 0.16)
      for (const hit of [3, 4]) {
        growl(at + hit, r + 7, 0.81, 0.31)
        chord(swell, at + hit, [a, b, reply], 0.92, 0.134)
      }
      if (i % 2) tom(at + 4.66, 82, 0.31)
    })
    return render(1.18)
  }

  // Quads: four muted power chords, a hard stop and a half-time response.
  function quads() {
    const { synth, growl, drums, tom, swell, render } = band(8, 108)
    const roots = [30, 30, 31, 28, 30, 33, 31, 37]
    const answers = [[42, 45], [49, 48], [47, 43], [40, 37], [54, 52], [52, 49], [47, 43], [41, 37]]
    roots.forEach((r, i) => {
      const at = 4 * i
      drums(at, [0, 0.5, 1, 1.5, 2.75, 3.5], [2, 3.75], 4, 1.16)
      for (const offset of [0, 0.5, 1, 1.5]) {
        growl(at + offset, r, 0.34, 0.41)
        growl(at + offset, r + 12, 0.32, 0.21)
        synth(at + offset, r + 19, 0.31, 0.18, -0.55)
        synth(at + offset + 0.012, r + 24, 0.31, 0.17, 0.55)
      }
      tom(at + 2, 77, 0.37)
      answers[i].forEach((note, j) => {
        const when = at + 2.75 + 0.75 * j
        growl(when, note - 12, 0.48, 0.36)
        swell(when, note, 0.52, 0.18, -0.4)
        synth(when, note + 12, 0.48, 0.203, 0.3)
      })
    })
    return render(1.33)
  }

  // Straight flush: two chasing arcade voices, 7/8 grouped 2 + 2 + 3.
  function straightFlush() {
    const { pulse, growl, drums, strings, synth, chord, line, render } = band(10, 125, 3.5)
    const race = [
      [35, [59, 62, 66, 69, 71]], [31, [55, 59, 62, 66, 67]],
      [38, [57, 62, 66, 69, 74]], [33, [57, 61, 64, 67, 69]],
      [40, [55, 59, 64, 67, 71]], [42, [54, 58, 61, 64, 70]],
      [31, [55, 59, 62, 66, 71]], [33, [57, 61, 64, 69, 73]],
      [35, [59, 62, 66, 71, 74]], [42, [58, 61, 64, 70, 73]],
    ]
    race.forEach(([r, notes], i) => {
      const at = 3.5 * i
      const [a,b,c,d,e] = notes
      const figure = i % 2 ? [e,d,c,b,a,b,c,d,e,-1,c,b,a,0] : [a,b,c,d,e,-1,d,c,b,c,d,e,-1,0]
      line(pulse, at, figure, 0.25, 0.21, -0.34)
      line(pulse, at + 0.5, figure.map(n => n > 0 ? n - 12 : n), 0.25, 0.15, 0.42)
      chord(strings, at, [a, c, d], 3.55, 0.104)
      drums(at, [0, 1, 2, 2.75], [0.75, 1.75, 3], 3.5, 1.12)
      line(growl, at, [r, r + 12, r, r + 7, r, r + 12, r + 7], 0.5, 0.314)
      synth(at + 2, e + 12, 1.25, 0.106)
    })
    return render(1.23)
  }

  // Royal flush: a broad brass fanfare against triplet strings and timpani.
  function royal() {
    const { swell, growl, drums, strings, synth, tom, chord, line, render } = band(8, 112)
    const anthem = [
      [34, [53,58,62], [77,-1,-1,74,77,-1,82,-1]],
      [29, [53,57,60], [81,-1,-1,77,72,-1,69,-1]],
      [31, [55,58,62], [74,-1,77,79,82,-1,79,-1]],
      [39, [55,58,63], [75,-1,-1,-1,70,-1,74,75]],
      [34, [53,58,62], [77,-1,-1,82,86,-1,82,-1]],
      [36, [55,60,63], [84,-1,79,75,72,-1,75,79]],
      [39, [55,58,63], [82,-1,-1,79,75,-1,70,-1]],
      [41, [53,57,63], [72,-1,75,77,81,-1,-1,0]],
    ]
    anthem.forEach(([r, harmony, melody], i) => {
      const at = i * 4
      drums(at, [0, 1.5, 2, 3.5], [1, 3], 4, 1.12)
      chord(swell, at, harmony, 3.84, 0.15)
      line(synth, at, melody, 0.5, 0.195, 0.17)
      line(strings, at, melody.map(n => n > 0 ? n - 12 : n), 0.5, 0.161, -0.24)
      for (let j = 0; j < 4; j++) {
        growl(at + j, j === 3 ? r + 7 : r, 0.86, 0.34)
        line(strings, at + j, harmony, 1 / 3, 0.137, j % 2 ? 0.54 : -0.54)
      }
      for (const offset of [0, 2, 3 + 2 / 3]) tom(at + offset, offset === 0 ? 80 : 115, 0.35)
    })
    return render(1.36)
  }

  // Trips: a broken beat with a three-strike E minor hook.
  function trips() {
    const { synth, growl, drums, tom, line, render } = band(8, 120)
    const roots = [28, 28, 36, 35, 28, 31, 33, 35]
    const calls = [
      [76, 76, 76, 0, 71, -1, 67, 0], [64, 0, 67, 71, 74, 71, 0, 67],
      [72, 72, 72, 0, 67, -1, 64, 0], [66, 0, 63, 66, 69, -1, 71, 75],
      [76, 76, 76, 0, 79, -1, 74, 0], [71, 0, 67, 71, 74, 76, 0, 79],
      [81, 81, 81, 0, 76, -1, 72, 0], [75, -1, 71, 69, 66, 0, 63, 0],
    ]
    roots.forEach((r, bar) => {
      const at = bar * 4
      drums(at, bar % 2 ? [0, 1.75, 2, 2.75] : [0, 0.5, 1, 2.5], [1, 2.25, 3], 4, 1.02)
      line(growl, at, [r, r, r, 0, r + 12, r + 7, r, 0], 0.5, 0.31)
      line(synth, at, calls[bar], 0.5, 0.171)
      if (bar % 2) [154, 110, 82].forEach((f, i) => tom(at + 3.25 + i / 4, f, 0.23))
    })
    return render(1.29)
  }

  return [pair, twoPair, trips, straight, flush, fullHouse, quads, straightFlush, royal]
}
