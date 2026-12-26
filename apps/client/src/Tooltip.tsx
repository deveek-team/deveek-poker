import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { collectHighlightTerms, type ConceptSpec, type TooltipTone } from './glossary'
import './tooltip.css'

export interface TooltipRow {
  label: string
  text: string
  tone?: TooltipTone
}

export interface TooltipData {
  title?: string
  badge?: string
  subtitle?: string
  body?: string
  tone?: TooltipTone
  rows?: readonly TooltipRow[]
  concepts?: readonly ConceptSpec[]
  footer?: string
}

function hasMainCard(data: TooltipData): boolean {
  return Boolean(
    data.title ||
      data.subtitle ||
      data.body ||
      (data.rows && data.rows.length > 0) ||
      data.footer,
  )
}

function isTooltipEmpty(data: TooltipData): boolean {
  return !hasMainCard(data) && !(data.concepts && data.concepts.length > 0)
}

function conceptKey(concepts?: readonly ConceptSpec[]): string {
  return concepts?.map((c) => c.id).join(',') ?? ''
}

function rowsKey(rows?: readonly TooltipRow[]): string {
  return rows?.map((r) => `${r.label}:${r.text}`).join('|') ?? ''
}

export type TooltipPlacement = 'auto' | 'top' | 'bottom' | 'left' | 'right'

interface ActiveTooltip {
  anchor: HTMLElement
  data: TooltipData
  placement: TooltipPlacement
}

let currentTip: ActiveTooltip | null = null
const listeners = new Set<() => void>()

function emit() {
  for (const fn of listeners) fn()
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

function getSnapshot() {
  return currentTip
}

export function showTooltip(
  anchor: HTMLElement,
  data: TooltipData,
  placement: TooltipPlacement = 'auto',
) {
  if (isTooltipEmpty(data)) {
    hideTooltip(anchor)
    return
  }
  if (
    currentTip &&
    currentTip.anchor === anchor &&
    currentTip.data.title === data.title &&
    currentTip.data.body === data.body &&
    currentTip.data.badge === data.badge &&
    rowsKey(currentTip.data.rows) === rowsKey(data.rows) &&
    conceptKey(currentTip.data.concepts) === conceptKey(data.concepts) &&
    currentTip.placement === placement
  ) {
    return
  }
  currentTip = { anchor, data, placement }
  emit()
}

export function hideTooltip(anchor?: HTMLElement) {
  if (!currentTip) return
  if (anchor && currentTip.anchor !== anchor) return
  currentTip = null
  emit()
}

/**
 * Returns zero-wrapper pointer & keyboard-focus event props to attach an instant
 * floating game tooltip directly onto any interactive or static element.
 *
 * - Mouse / stylus hover shows immediately (0ms delay), silent.
 * - Touch pointerenter is ignored so mobile taps never leave stuck tooltips.
 * - Keyboard `:focus-visible` shows for accessibility; mouse clicks hide cleanly.
 */
export function tipEvents(
  dataOrFn: TooltipData | (() => TooltipData | undefined) | undefined,
  placement: TooltipPlacement = 'auto',
) {
  if (!dataOrFn) return {}
  const resolve = () => (typeof dataOrFn === 'function' ? dataOrFn() : dataOrFn)
  return {
    onPointerEnter: (e: PointerEvent<HTMLElement>) => {
      if (e.pointerType === 'touch') return
      const data = resolve()
      if (data) showTooltip(e.currentTarget, data, placement)
    },
    onPointerLeave: (e: PointerEvent<HTMLElement>) => {
      if (e.pointerType === 'touch') return
      hideTooltip(e.currentTarget)
    },
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      hideTooltip(e.currentTarget)
    },
    onFocus: (e: FocusEvent<HTMLElement>) => {
      try {
        if (!e.currentTarget.matches(':focus-visible')) return
      } catch {
        return
      }
      const data = resolve()
      if (data) showTooltip(e.currentTarget, data, placement)
    },
    onBlur: (e: FocusEvent<HTMLElement>) => {
      hideTooltip(e.currentTarget)
    },
  }
}

function renderHighlighted(text: string, terms: readonly string[]): ReactNode {
  if (!terms.length) return text
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const re = new RegExp(`(${escaped.join('|')})`, 'g')
  const parts = text.split(re)
  if (parts.length === 1) return text
  const termSet = new Set(terms)
  return parts.map((part, i) =>
    termSet.has(part) ? (
      <span className="tip-kw" key={i}>
        {part}
      </span>
    ) : (
      part
    ),
  )
}

interface PlacedBox {
  left: number
  top: number
  side: 'top' | 'bottom' | 'left' | 'right'
  ready: boolean
}

function computePlacement(
  anchorRect: DOMRect,
  tipW: number,
  tipH: number,
  vw: number,
  vh: number,
  preferred: TooltipPlacement,
): PlacedBox {
  const gap = 8
  const pad = 8
  const cx = anchorRect.left + anchorRect.width / 2
  const cy = anchorRect.top + anchorRect.height / 2

  const clampX = (x: number) => Math.max(pad, Math.min(vw - tipW - pad, x))
  const clampY = (y: number) => Math.max(pad, Math.min(vh - tipH - pad, y))

  const candidates: Record<'top' | 'bottom' | 'left' | 'right', { left: number; top: number; space: number; fits: boolean }> = {
    top: {
      left: clampX(cx - tipW / 2),
      top: anchorRect.top - gap - tipH,
      space: anchorRect.top - gap - pad,
      fits: anchorRect.top - gap - tipH >= pad,
    },
    bottom: {
      left: clampX(cx - tipW / 2),
      top: anchorRect.bottom + gap,
      space: vh - anchorRect.bottom - gap - pad,
      fits: anchorRect.bottom + gap + tipH <= vh - pad,
    },
    right: {
      left: anchorRect.right + gap,
      top: clampY(cy - tipH / 2),
      space: vw - anchorRect.right - gap - pad,
      fits: anchorRect.right + gap + tipW <= vw - pad,
    },
    left: {
      left: anchorRect.left - gap - tipW,
      top: clampY(cy - tipH / 2),
      space: anchorRect.left - gap - pad,
      fits: anchorRect.left - gap - tipW >= pad,
    },
  }

  const order: ('top' | 'bottom' | 'right' | 'left')[] =
    preferred === 'top'
      ? ['top', 'bottom', 'right', 'left']
      : preferred === 'bottom'
        ? ['bottom', 'top', 'right', 'left']
        : preferred === 'right'
          ? ['right', 'left', 'top', 'bottom']
          : preferred === 'left'
            ? ['left', 'right', 'top', 'bottom']
            : anchorRect.top > vh * 0.52
              ? ['top', 'right', 'left', 'bottom']
              : ['bottom', 'right', 'left', 'top']

  let chosen = order.find((s) => candidates[s].fits)
  if (!chosen) {
    // Pick whichever side minimizes overlap with anchor while fitting best.
    chosen = order.reduce((best, s) => (candidates[s].space > candidates[best].space ? s : best), order[0])
  }

  const pick = candidates[chosen]
  return {
    left: Math.round(clampX(pick.left)),
    top: Math.round(clampY(pick.top)),
    side: chosen,
    ready: true,
  }
}

export function TooltipViewport() {
  const active = useSyncExternalStore(subscribe, getSnapshot, () => null)
  const popRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<PlacedBox>({ left: -9999, top: -9999, side: 'top', ready: false })

  // Dismiss cleanly on scroll, resize, escape, window blur, or if hovered anchor disconnects.
  useEffect(() => {
    if (!active) return
    const dismiss = () => hideTooltip()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss()
    }
    window.addEventListener('scroll', dismiss, true)
    window.addEventListener('resize', dismiss)
    window.addEventListener('blur', dismiss)
    window.addEventListener('keydown', onKey)

    let rafId = 0
    const watchAnchor = () => {
      if (!active.anchor.isConnected || active.anchor.getClientRects().length === 0) {
        dismiss()
        return
      }
      rafId = requestAnimationFrame(watchAnchor)
    }
    rafId = requestAnimationFrame(watchAnchor)

    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('scroll', dismiss, true)
      window.removeEventListener('resize', dismiss)
      window.removeEventListener('blur', dismiss)
      window.removeEventListener('keydown', onKey)
    }
  }, [active])

  // Determine portal target: inside the anchor's open <dialog> if any (for top-layer safety), else body.
  const dialogHost = active?.anchor.closest<HTMLDialogElement>('dialog[open]') ?? null
  const portalTarget = dialogHost ?? document.body

  // Promote to top layer via native Popover API whenever supported, then measure & clamp coordinates.
  useLayoutEffect(() => {
    const el = popRef.current
    if (!active || !el) return

    if (typeof el.showPopover === 'function') {
      try {
        if (!el.matches(':popover-open')) el.showPopover()
      } catch {
        // Fallback relies on fixed positioning inside dialog/body.
      }
    }

    const anchorRect = active.anchor.getBoundingClientRect()
    const tipRect = el.getBoundingClientRect()
    if (!anchorRect.width && !anchorRect.height) {
      hideTooltip()
      return
    }
    setBox(
      computePlacement(
        anchorRect,
        tipRect.width,
        tipRect.height,
        window.innerWidth,
        window.innerHeight,
        active.placement,
      ),
    )
  }, [active, portalTarget])

  if (!active) return null

  const { data } = active
  const compactHeight = typeof window !== 'undefined' && window.innerHeight <= 440
  const concepts = (data.concepts ?? []).slice(0, compactHeight ? 2 : 3)
  const showMain = hasMainCard(data)
  if (!showMain && concepts.length === 0) return null
  const terms = collectHighlightTerms(concepts)
  const tone = data.tone ?? 'neutral'
  const sideBySide = showMain && concepts.length > 0 && typeof window !== 'undefined' && window.innerWidth >= 560
  const isCompact =
    !data.subtitle &&
    !data.body &&
    !(data.rows && data.rows.length > 0) &&
    !data.footer &&
    concepts.length === 0

  return createPortal(
    <div
      key={dialogHost ? 'dialog-tip' : 'body-tip'}
      ref={popRef}
      popover="manual"
      role="tooltip"
      className={[
        'game-tip-layer',
        sideBySide && 'is-wide',
        box.ready && 'is-ready',
      ]
        .filter(Boolean)
        .join(' ')}
      data-side={box.side}
      style={{ left: `${box.left}px`, top: `${box.top}px` }}
    >
      {showMain && (
        <div className={`game-tip-card is-${tone}${isCompact ? ' is-compact' : ''}`}>
          {(data.title || data.badge) && (
            <div className="game-tip-head">
              {data.title && <strong className="game-tip-title">{data.title}</strong>}
              {data.badge && <span className={`game-tip-badge is-${tone}`}>{data.badge}</span>}
            </div>
          )}
          {data.subtitle && <div className="game-tip-sub">{data.subtitle}</div>}
          {data.body && <p className="game-tip-body">{renderHighlighted(data.body, terms)}</p>}
          {data.rows && data.rows.length > 0 && (
            <div className="game-tip-rows">
              {data.rows.map((row, idx) => (
                <div className={`game-tip-row is-${row.tone ?? 'neutral'}`} key={idx}>
                  <b>{row.label}</b>
                  <span>{renderHighlighted(row.text, terms)}</span>
                </div>
              ))}
            </div>
          )}
          {data.footer && <div className="game-tip-foot">{data.footer}</div>}
        </div>
      )}

      {concepts.length > 0 && (
        <div className="game-tip-concepts" aria-label="相关概念说明">
          {concepts.map((c) => (
            <div className={`game-tip-concept is-${c.tone}`} key={c.id}>
              <div className="game-tip-concept-head">
                <strong>{c.title}</strong>
                <span>{c.badge}</span>
              </div>
              <p>{c.summary}</p>
            </div>
          ))}
        </div>
      )}
    </div>,
    portalTarget,
  )
}
