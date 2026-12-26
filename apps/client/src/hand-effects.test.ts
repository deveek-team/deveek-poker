import { expect, it } from 'vitest'
import { HAND_NAMES } from '@deveek/protocol'
import { handEffects, handRankOf, madeCards } from './hand-effects'

it('leaves high card plain, shares foil only between one pair and two pair among standard hands, and maps super hands to gold', () => {
  expect(handEffects).toHaveLength(HAND_NAMES.length)
  expect(handEffects[0]).toBeNull()
  expect(handEffects[1]).toBe('02-foil')
  expect(handEffects[2]).toBe(handEffects[1])
  expect(new Set(handEffects.slice(0, 10).filter(Boolean)).size).toBe(8)
  expect(handEffects.slice(10)).toEqual(['08-gold', '08-gold', '08-gold', '08-gold'])
})

it('recognizes a preflop pocket pair immediately', () => {
  const pocket = ['As', 'Ah']
  expect(handRankOf({ rank: '一对' } as never, pocket)).toBe(1)
  expect(madeCards(1, pocket)).toEqual(['As', 'Ah'])
  expect(handRankOf({ rank: '高牌' } as never, ['As', 'Kd'])).toBe(-1)
})

it.each([
  [0, '5d Kh 3s 7h Ac', 'Ac'],
  [0, '9d Th 3s 7h 4c', 'Th'],
  [1, 'Kh 8s 2d Ad 8c', '8s 8c'],
  [2, '5d Kh 3s Kc 5h', 'Kh Kc 5d 5h'],
  [3, '7s 2d As 7c 7h', '7s 7c 7h'],
  [4, '5d 4c As 2d 3c', 'As 2d 3c 4c 5d'],
  [4, 'Ac Kh Ts Jc Qs', 'Ts Jc Qs Kh Ac'],
  [5, '3h 7h 9h Kh Ah', 'Ah Kh 9h 7h 3h'],
  [6, 'Kh 3d Ks 3h 3s', '3d 3h 3s Kh Ks'],
  [7, '8s 8d Ad 8c 8h', '8s 8d 8c 8h'],
  [8, '9s 8s 7s 6s 5s', '5s 6s 7s 8s 9s'],
  [9, 'As Ks Qs Js Ts', 'Ts Js Qs Ks As'],
] as const)('selects and orders rank %i from %s', (rank, input, expected) => {
  const cards = input.split(' ')
  expect(madeCards(rank, cards)).toEqual(expected.split(' '))
  expect(cards.join(' ')).toBe(input)
})
