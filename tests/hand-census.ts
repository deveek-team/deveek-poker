import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { pack, category, strength } from './oracle'
import { solve, label } from '../packages/poker-engine/src/cards'
import { HAND_NAMES } from '@deveek/protocol'
const totals = Array<number>(10).fill(0)
const started = Date.now()
for (let i = 0; i < 48; i++) {
  for (let j = i + 1; j < 49; j++)
    for (let k = j + 1; k < 50; k++)
      for (let l = k + 1; l < 51; l++)
        for (let m = l + 1; m < 52; m++) {
          const cards = [pack[i], pack[j], pack[k], pack[l], pack[m]]
          const rank = category(strength(cards))
          const name = label(solve(cards))
          assert.equal(name, HAND_NAMES[rank], cards.join(' '))
          totals[rank]++
        }
}
assert.deepEqual(totals, [1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 36, 4])
const stats = {
  hands: totals.reduce((s, v) => s + v, 0),
  byCategory: Object.fromEntries(HAND_NAMES.map((name, i) => [name, totals[i]])),
  elapsedMs: Date.now() - started,
}
mkdirSync('release/verification', { recursive: true })
writeFileSync('release/verification/hand-census.json', JSON.stringify(stats, null, 2))
console.log(stats)
