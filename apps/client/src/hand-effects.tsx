import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import { HAND_NAMES, RANKS, type Card, type PlayerView } from '@deveek/protocol'
import { playHandCue } from './sound'
import './hand-effects.css'

// Indexed by poker rank (0..9 standard + 10..13 Challenge Super Hands), independently of artwork catalog numbers.
export const handEffects = [
  null, '02-foil', '02-foil', '03-rainbow', '06-glitch',
  '04-starry', '10-pearl', '05-fire', '07-orbit', '08-gold',
  '08-gold', '08-gold', '08-gold', '08-gold',
] as const

type Combination = { rank: number; cards: Card[] }
export type MadeHand = Combination & {
  owner?: number
  phase: 'static' | 'loop'
  resetting?: Card[]
}

const preloadedEffects = new Set<string>()
export function preloadHandEffects() {
  for (const effect of handEffects) {
    if (!effect || preloadedEffects.has(effect)) continue
    preloadedEffects.add(effect)
    const image = new Image()
    image.decoding = 'async'
    image.src = '/art/effects/' + effect + '.png'
    void image.decode?.().catch(() => {})
  }
}

export function handRankOf(player: PlayerView | undefined, best: Card[] | undefined) {
  if (!player?.rank || !best?.length) return -1
  const rank = HAND_NAMES.indexOf(player.rank)
  if (best.length === 5 || best.length === 4 || (best.length === 2 && rank === 1)) return rank
  return -1
}

export function madeCards(rank: number, best: Card[]) {
  if (rank < 0 || rank >= HAND_NAMES.length) return []
  const count = (card: Card) => best.filter((other) => other[0] === card[0]).length
  const straight = rank === 4 || rank === 8 || rank === 9
  const wheel = straight && best.some((card) => card[0] === '2')
  const value = (card: Card) => wheel && card[0] === 'A' ? -1 : RANKS.indexOf(card[0])
  const sorted = [...best].sort((a, b) => straight
    ? value(a) - value(b)
    : count(b) - count(a) || value(b) - value(a))
  if (rank === 0) return sorted.slice(0, 1)
  if ([1, 2, 3, 7].includes(rank)) return sorted.filter((card) => count(card) > 1 || card[0] === 'W')
  return sorted
}

export function useMadeHand({ hand, player, best, inspecting, showdown, motion }: {
  hand: number
  player: PlayerView | undefined
  best: Card[] | undefined
  inspecting: boolean
  showdown: boolean
  motion: boolean
}): MadeHand | undefined {
  const playerId = player?.id
  const rank = handRankOf(player, best)
  const current = { rank, cards: rank >= 0 && best ? madeCards(rank, best) : [] }
  const observed = useRef({ hand, playerId, ...current })
  const [resetting, setResetting] = useState<Card[]>()
  const cancelCue = useRef<() => void>(undefined)
  useLayoutEffect(() => () => cancelCue.current?.(), [])
  useLayoutEffect(() => {
    const last = observed.current
    observed.current = { hand, playerId, ...current }
    const same = hand === last.hand && playerId === last.playerId
    const changed = !same || rank !== last.rank
    if (changed || inspecting || showdown || !motion) setResetting(undefined)
    if (changed || inspecting) cancelCue.current?.()
    if (inspecting || document.hidden) return
    if (!changed) return
    if (rank > 0 && (!same || rank > last.rank)) cancelCue.current = playHandCue(rank)
    if (motion && !showdown && same && rank > last.rank && last.cards.length) setResetting(last.cards)
  }, [hand, playerId, rank, best, inspecting, showdown, motion])
  useLayoutEffect(() => {
    if (!resetting) return
    // Reused cards show their plain face for one frame while the new loops start together.
    const frame = requestAnimationFrame(() => flushSync(() => setResetting(undefined)))
    return () => cancelAnimationFrame(frame)
  }, [resetting])
  if (!handEffects[rank]) return
  return { ...current, owner: playerId, phase: motion ? 'loop' : 'static', resetting }
}

export function HandHit({ rank, index }: { rank: number; index: number }) {
  const effect = handEffects[rank]
  if (!effect) return null
  const stagger = rank === 4 || rank === 8 ? index * 45 : rank === 6 && index >= 3 ? 120 : 0
  const offset = rank === 7 ? index * 250 : stagger ? 1200 - stagger : 0
  return (
    <span
      className="hand-hit"
      aria-hidden="true"
      data-effect={effect}
      data-phase="loop"
      style={{
        '--sheet': 'url(/art/effects/' + effect + '.png)',
        '--offset': -offset + 'ms',
      } as CSSProperties}
    />
  )
}
