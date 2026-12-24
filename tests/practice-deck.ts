import type { Page } from '@playwright/test'
import { RANKS, SUITS } from '@deveek/protocol'

export async function setPracticeDeck(page: Page, prefix: string[]) {
  if (new Set(prefix).size !== prefix.length) throw new Error('Duplicate card in practice deck')
  const deck = [...SUITS].flatMap((s) => [...RANKS].map((r) => r + s))
  const order = [...prefix, ...deck.filter((card) => !prefix.includes(card))]
  const shuffle = []
  for (let n = deck.length - 1; n > 0; n--) {
    const i = deck.indexOf(order[n])
    shuffle.push(i)
    ;[deck[n], deck[i]] = [deck[i], deck[n]]
  }
  await page.addInitScript((shuffle) => {
    const random = crypto.getRandomValues.bind(crypto)
    crypto.getRandomValues = (values) => {
      // Replay the solver's seed and action draw to get a call/check line to the river.
      if (values instanceof Uint32Array && values.length === 2) {
        values.set([100, 2 ** 30])
        return values
      }
      if (!(values instanceof Uint8Array) || values.length !== 72) return random(values)
      values.set(shuffle)
      return values
    }
    Math.random = () => 0.999
  }, shuffle)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
}
