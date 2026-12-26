import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { HAND_SOUND_VOLUME, SOUND_VOLUME } from './sound'

function wavLoudness(filePath: string) {
  const buf = readFileSync(filePath)
  const dataOff = buf.indexOf('data') + 8
  const samples = (buf.length - dataOff) / 2
  let sumSq = 0
  let peak = 0
  for (let i = 0; i < samples; i++) {
    const s = buf.readInt16LE(dataOff + i * 2) / 32768
    sumSq += s * s
    const a = Math.abs(s)
    if (a > peak) peak = a
  }
  return { rms: Math.sqrt(sumSq / samples), peak }
}

describe('unified SFX volume table', () => {
  const soundsDir = resolve(import.meta.dirname, '../public/sounds')
  const wavNames = readdirSync(soundsDir)
    .filter((f) => f.endsWith('.wav'))
    .map((f) => f.replace(/\.wav$/, ''))
    .sort()

  const managed = new Map<string, number>([
    ...Object.entries(SOUND_VOLUME),
    ...HAND_SOUND_VOLUME.map((v, i) => [`hand-${i}`, v] as const),
  ])

  it('registers every WAV cue under the unified sound.ts volume controller', () => {
    const unmanaged = wavNames.filter((name) => !managed.has(name))
    const missingFiles = [...managed.keys()].filter((name) => !wavNames.includes(name))
    expect(unmanaged).toEqual([])
    expect(missingFiles).toEqual([])
  })

  it('keeps every WAV cue within a harmonious RMS and peak envelope at 100% volume', () => {
    for (const name of wavNames) {
      const gain = managed.get(name)!
      expect(gain).toBeGreaterThan(0)
      expect(gain).toBeLessThanOrEqual(1)
      const { rms, peak } = wavLoudness(resolve(soundsDir, `${name}.wav`))
      const effRmsDb = 20 * Math.log10(rms * gain)
      const effPeakDb = 20 * Math.log10(peak * gain)
      expect(effRmsDb, `${name} effective RMS (${effRmsDb.toFixed(1)} dB)`).toBeLessThanOrEqual(-24)
      expect(effPeakDb, `${name} effective peak (${effPeakDb.toFixed(1)} dB)`).toBeLessThanOrEqual(-11.4)
    }
  })
})
