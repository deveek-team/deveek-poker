import { expect, test } from 'vitest'
import { chipPieces, splitChips } from './chips'

test('buy-ins reserve small denominations to post blinds', () => {
  expect(chipPieces(0)).toEqual([])
  expect(chipPieces(10).map(c => c.value)).toEqual([5, 5])
  expect(chipPieces(20).map(c => c.value)).toEqual([5, 5, 5, 5])
  expect(splitChips(2000).map(c => [c.value, c.count])).toEqual([
    [500, 3], [100, 4], [25, 3], [5, 5],
  ])
  expect(chipPieces(1980)).toHaveLength(11)
})

test('every amount through a full eight-seat buy-in, odd splits and large rebuys balance exactly', () => {
  function check(amount: number) {
    const groups = splitChips(amount)
    const total = groups.reduce((sum, chip) => sum + chip.value * chip.count, 0)
    if (total !== amount) throw new Error(`Expected ${amount}, got ${total}`)
  }
  for (let i = 0; i <= 80_000; i++) check(i)
  for (const amount of [100_001, 999_999, 1_234_567_891, Number.MAX_SAFE_INTEGER]) {
    check(amount)
    expect(chipPieces(amount).length).toBeLessThan(120)
  }
})
