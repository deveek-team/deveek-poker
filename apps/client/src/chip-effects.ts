import { useLayoutEffect, useRef, type RefObject } from 'react'
import { gsap } from 'gsap'
import { delta } from './common'
import { chipPieces } from './chips'
import { play } from './sound'
import type { ClientSnapshot } from './network'

export function clearChipEffects(root: HTMLElement) {
  root.querySelectorAll('.flying-chip, .chip-delta').forEach((element) => {
    gsap.killTweensOf(element)
    element.remove()
  })
}

export function flyChips(
  root: HTMLElement,
  from: HTMLElement,
  to: HTMLElement,
  kind: 'wager' | 'refund' | 'award' | 'gift',
  amount: number,
  delay = 0,
) {
  const pieces = chipPieces(amount)
  if (!pieces.length) return delay
  const origin = root.getBoundingClientRect()
  const anchor = (el: HTMLElement) =>
    (el.querySelector('.chip-stack:not([data-amount="0"])') ?? el).getBoundingClientRect()
  const start = anchor(from)
  const end = anchor(to)
  const x = start.left + start.width / 2 - origin.left
  const y = start.top + start.height / 2 - origin.top
  const targetX = end.left + end.width / 2 - origin.left
  const targetY = end.top + end.height / 2 - origin.top
  const flight = { wager: 0.625, refund: 0.675, award: 0.825, gift: 0.39 }[kind]
  const stagger = Math.min(0.06, 0.28 / Math.max(1, pieces.length - 1)) * (kind === 'gift' ? 1 : 1.25)
  const lift = Math.min(45, Math.hypot(targetX - x, targetY - y) * 0.14, (start.top + end.top) / 2 - 16)
  pieces.forEach(({ src, value }, i) => {
    const chip = new Image()
    chip.alt = ''
    chip.src = src
    chip.dataset.value = String(value)
    chip.dataset.transfer = kind
    chip.className = 'flying-chip'
    chip.style.visibility = 'hidden'
    root.appendChild(chip)
    const lane = [0, -1, 1][i % 3]
    gsap.to(chip, {
      duration: flight,
      ease: 'sine.inOut',
      delay: delay + i * stagger,
      onStart() { chip.style.visibility = 'visible' },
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

export function showChipDelta(
  root: HTMLElement, balance: HTMLElement, amount: number, motion: boolean, delay = 0,
) {
  if (!amount) return
  // A new change replaces the label already rising from this balance.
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
  root.appendChild(label)
  const origin = root.getBoundingClientRect()
  const anchor = balance.getBoundingClientRect()
  const width = label.offsetWidth
  const height = label.offsetHeight
  const right = anchor.right + 6
  const maxLeft = document.documentElement.clientWidth - width - 6
  const holeCards = balance.closest('.hero-seat')?.querySelector('.inhand')?.getBoundingClientRect()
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
    for (const gift of v.chipGifts ?? []) {
      if (gift.id <= seen.current) continue
      seen.current = gift.id
      const from = chipBalance(stage, gift.from)
      const to = chipBalance(stage, gift.to)
      if (!from || !to) continue
      play('chip')
      const arrival = motion ? flyChips(stage, from, to, 'gift', gift.amount) : 0
      showChipDelta(stage, from, -gift.amount, motion)
      showChipDelta(stage, to, gift.amount, motion, arrival)
    }
  }, [root, v.chipGifts, motion])
}
