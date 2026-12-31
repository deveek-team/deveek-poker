import { describe, expect, it } from 'vitest'
import type { EffectLogEntry } from '@deveek/protocol'
import { boardSlots } from './table-cues'

function burn(id: number, board: number, hand = 2): EffectLogEntry {
  return { id, hand, source: 'item', phase: 'flop', title: '火柴', detail: '', cue: { kind: 'burn', board } }
}

describe('physical board positions', () => {
  it('keeps surviving slots stable even with printed duplicates and consecutive burns', () => {
    const a = burn(1, 1)
    const b = burn(2, 1)
    const c = burn(3, 0)
    const slots = boardSlots({ board: ['As', 'As'], hand: 2, effectLog: [burn(0, 0, 1), a, b, c] })
    expect(slots).toEqual([c, a, b, 0, 1])
  })
  it('keeps the sixth expanded slot and ignores burns of opponent cards', () => {
    const a = burn(1, 4)
    expect(boardSlots({
      board: ['As', 'Ks', 'Qs', 'Js', 'Ts'], hand: 2,
      effectLog: [a, { ...burn(2, 0), cue: { kind: 'burn', target: 1 } }],
    })).toEqual([0, 1, 2, 3, a, 4])
  })
})
