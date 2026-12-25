import { useLayoutEffect, useRef, type RefObject } from 'react'
import { gsap } from 'gsap'
import { delta } from './common'
import { chipPieces } from './chips'
import { play } from './sound'
import type { ClientSnapshot } from './network'

export const CHIP_FLIGHT_SECONDS = 0.62
export const CHIP_STAGGER_MAX = 0.055
export const CHIP_STAGGER_SPAN = 0.28

let lastChipTransferSound = -Infinity
export function playChipTransferSound() {
  const now = performance.now()
  if (now - lastChipTransferSound < 90) return
  lastChipTransferSound = now
  play('chip')
}

export function clearChipEffects(root: HTMLElement) {
  root.querySelectorAll('.flying-chip, .chip-delta').forEach((element) => {
    gsap.killTweensOf(element)
    element.remove()
  })
}

export function chipAnchorRect(el: HTMLElement) {
  return (el.querySelector('.chip-stack:not([data-amount="0"])') ?? el).getBoundingClientRect()
}

export function flyChips(
  root: HTMLElement,
  from: HTMLElement | DOMRect,
  to: HTMLElement | DOMRect,
  kind: 'wager' | 'refund' | 'award' | 'gift',
  amount: number,
  delay = 0,
  originRect?: DOMRect,
  sound = true,
) {
  const pieces = chipPieces(amount)
  if (!pieces.length) return delay
  const origin = originRect ?? root.getBoundingClientRect()
  const start = from instanceof DOMRect ? from : chipAnchorRect(from)
  const end = to instanceof DOMRect ? to : chipAnchorRect(to)
  const x = start.left + start.width / 2 - origin.left
  const y = start.top + start.height / 2 - origin.top
  const targetX = end.left + end.width / 2 - origin.left
  const targetY = end.top + end.height / 2 - origin.top
  const flight = CHIP_FLIGHT_SECONDS
  const stagger = Math.min(CHIP_STAGGER_MAX, CHIP_STAGGER_SPAN / Math.max(1, pieces.length - 1))
  const lift = Math.min(45, Math.hypot(targetX - x, targetY - y) * 0.14, Math.max(0, (start.top + end.top) / 2 - 16))
  const fragment = document.createDocumentFragment()
  const chips: HTMLImageElement[] = []
  pieces.forEach(({ src, value }) => {
    const chip = new Image()
    chip.alt = ''
    chip.src = src
    chip.dataset.value = String(value)
    chip.dataset.transfer = kind
    chip.className = 'flying-chip'
    chip.style.visibility = 'hidden'
    fragment.appendChild(chip)
    chips.push(chip)
  })
  root.appendChild(fragment)
  chips.forEach((chip, i) => {
    const lane = [0, -1, 1][i % 3]
    gsap.to(chip, {
      duration: flight,
      ease: 'sine.inOut',
      delay: delay + i * stagger,
      onStart() {
        chip.style.visibility = 'visible'
        if (sound && i === 0) playChipTransferSound()
      },
      onUpdate() {
        const t = this.ratio
        const arc = 4 * t * (1 - t)
        const left = x + (targetX - x) * t + lane * 16 * arc
        const top = y + (targetY - y) * t - (lift - lane * 9) * arc
        chip.style.transform = `translate3d(${left}px,${top}px,0) translate(-50%,-50%) rotate(${lane * 14 * arc}deg) scale(${0.65 + arc * 0.5})`
      },
      onComplete: () => chip.remove(),
    })
  })
  return delay + flight + (pieces.length - 1) * stagger
}

export interface ChipDeltaItem {
  balance: HTMLElement
  amount: number
  delay?: number
}

// Batch DOM writes and layout reads so multi-player payouts trigger only one reflow.
export function showChipDeltas(root: HTMLElement, items: ChipDeltaItem[], motion: boolean) {
  const entries: { label: HTMLSpanElement; balance: HTMLElement; delay: number }[] = []
  const fragment = document.createDocumentFragment()
  for (const { balance, amount, delay = 0 } of items) {
    if (!amount) continue
    const player = balance.closest<HTMLElement>('[data-player-id]')!.dataset.playerId!
    const previous = root.querySelector(`.chip-delta[data-player-id="${player}"]`)
    if (previous) {
      gsap.killTweensOf(previous)
      previous.remove()
    }
    const label = document.createElement('span')
    label.className = 'chip-delta ' + (amount > 0 ? 'up' : 'down')
    label.dataset.playerId = player
    label.textContent = delta(amount).replace(/^-/, '−')
    label.setAttribute('aria-hidden', 'true')
    label.style.opacity = '0'
    fragment.appendChild(label)
    entries.push({ label, balance, delay })
  }
  if (!entries.length) return
  root.appendChild(fragment)

  // Single read phase after appending all labels.
  const origin = root.getBoundingClientRect()
  const viewportWidth = document.documentElement.clientWidth
  const measurements = entries.map(({ label, balance, delay }) => ({
    label,
    delay,
    anchor: balance.getBoundingClientRect(),
    width: label.offsetWidth,
    height: label.offsetHeight,
    holeCards: balance.closest('.hero-seat')?.querySelector('.inhand')?.getBoundingClientRect(),
  }))

  // Single write phase to position and animate all labels.
  for (const { label, delay, anchor, width, height, holeCards } of measurements) {
    const right = anchor.right + 6
    const maxLeft = viewportWidth - width - 6
    const below = holeCards && right + width > holeCards.left
    const left = Math.min(maxLeft, Math.max(6, below ? anchor.right - width : right <= maxLeft ? right : anchor.left - width - 6))
    const top = below ? anchor.bottom + 4 : anchor.top + (anchor.height - height) / 2
    label.style.left = `${left - origin.left}px`
    label.style.top = `${top - origin.top}px`
    gsap.set(label, { opacity: 1, delay })
    gsap.to(label, {
      opacity: 0,
      y: motion ? (below ? -6 : -13) : 0,
      duration: motion ? 1 : 0,
      delay: delay + 1.5,
      ease: 'power2.in',
      onComplete: () => label.remove(),
    })
  }
}

export function showChipDelta(
  root: HTMLElement, balance: HTMLElement, amount: number, motion: boolean, delay = 0,
) {
  showChipDeltas(root, [{ balance, amount, delay }], motion)
}

export function chipBalance(root: HTMLElement, id: number) {
  return root.querySelector<HTMLElement>(`[data-player-id="${id}"] .chip-balance`)
}

export function useGiftEffects(root: RefObject<HTMLElement | null>, v: ClientSnapshot, motion: boolean) {
  const seen = useRef(0)
  useLayoutEffect(() => {
    const stage = root.current!
    return () => clearChipEffects(stage)
  }, [root, v.code, v.hand, motion])
  useLayoutEffect(() => {
    const stage = root.current!
    const deltas: ChipDeltaItem[] = []
    let origin: DOMRect | undefined
    for (const gift of v.chipGifts ?? []) {
      if (gift.id <= seen.current) continue
      seen.current = gift.id
      const from = chipBalance(stage, gift.from)
      const to = chipBalance(stage, gift.to)
      if (!from || !to) continue
      if (motion) {
        origin ??= stage.getBoundingClientRect()
        const arrival = flyChips(stage, from, to, 'gift', gift.amount, 0, origin)
        deltas.push({ balance: from, amount: -gift.amount }, { balance: to, amount: gift.amount, delay: arrival })
      } else {
        playChipTransferSound()
        deltas.push({ balance: from, amount: -gift.amount }, { balance: to, amount: gift.amount, delay: 0 })
      }
    }
    if (deltas.length) showChipDeltas(stage, deltas, motion)
  }, [root, v.chipGifts, motion])
}
