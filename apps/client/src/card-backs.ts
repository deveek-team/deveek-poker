import { createContext, useContext } from 'react'

export const cardBacks = [
  { id: 'silk', name: '绯红丝绸' },
  { id: 'wave', name: '靛蓝拱浪' },
  { id: 'nebula', name: '暗夜星云' },
] as const

export type CardBackId = (typeof cardBacks)[number]['id']

export function cardBack(saved?: string): CardBackId {
  return cardBacks.find(({ id }) => id === saved)?.id ?? cardBacks[0].id
}

export function cardBackSrc(id: CardBackId) {
  return `/art/card-back-${id}.png`
}

export const CardBackContext = createContext<CardBackId>(cardBacks[0].id)

export function useCardBack() {
  return useContext(CardBackContext)
}

const preloaded = new Set<CardBackId>()
export function preloadCardBacks() {
  if (typeof Image === 'undefined') return
  for (const { id } of cardBacks) {
    if (preloaded.has(id)) continue
    preloaded.add(id)
    const image = new Image()
    image.decoding = 'async'
    image.src = cardBackSrc(id)
    void image.decode?.().catch(() => {})
  }
}
