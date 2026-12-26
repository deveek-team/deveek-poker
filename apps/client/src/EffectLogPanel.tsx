import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { ArrowDown, ClipboardList, RotateCcw, X } from 'lucide-react'
import type { EffectLogEntry, EffectLogPhase, EffectLogSource } from '@deveek/protocol'
import './effect-log.css'

const SIZE_STORAGE_KEY = 'poker-effect-log-size'
const STICK_THRESHOLD_PX = 24
const MAX_PANEL_WIDTH = 720

const SOURCE_LABEL: Record<EffectLogSource, string> = {
  skill: '小丑',
  item: '道具',
  relic: '秘技',
  boss: 'BOSS',
  mutator: '词条',
  gilded: '镀金',
  rule: '规则',
  summary: '汇总',
}

const PHASE_LABEL: Record<EffectLogPhase, string> = {
  stage: '开局',
  preflop: '翻前',
  flop: '翻牌',
  turn: '转牌',
  river: '河牌',
  showdown: '结算',
}

type HandRelation = 'current' | 'prev' | 'older' | 'stage'
type ResizeEdge = 'w' | 's' | 'sw'

interface HandGroup {
  hand: number
  relation: HandRelation
  items: EffectLogEntry[]
}

interface PanelSize {
  width: number
  height: number
}

interface ResizeDragState {
  pointerId: number
  edge: ResizeEdge
  startX: number
  startY: number
  startW: number
  startH: number
  minW: number
  maxW: number
  minH: number
  maxH: number
  moved: boolean
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function loadSavedSize(): PanelSize | null {
  try {
    const raw = localStorage.getItem(SIZE_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PanelSize>
    if (
      typeof parsed.width === 'number' &&
      typeof parsed.height === 'number' &&
      Number.isFinite(parsed.width) &&
      Number.isFinite(parsed.height) &&
      parsed.width >= 160 &&
      parsed.height >= 100
    ) {
      return { width: Math.round(parsed.width), height: Math.round(parsed.height) }
    }
  } catch {
    // Ignore storage read errors in restricted environments
  }
  return null
}

function saveSize(size: PanelSize | null) {
  try {
    if (size) localStorage.setItem(SIZE_STORAGE_KEY, JSON.stringify(size))
    else localStorage.removeItem(SIZE_STORAGE_KEY)
  } catch {
    // Ignore storage write errors in restricted environments
  }
}

function computeResizeBounds(panel: HTMLElement) {
  const rect = panel.getBoundingClientRect()
  const minW = window.innerWidth <= 640 ? 180 : 200
  const minH = window.innerHeight <= 440 ? 120 : 136
  const maxW = Math.max(minW, Math.min(MAX_PANEL_WIDTH, Math.floor(rect.right - 12)))
  const maxH = Math.max(minH, Math.floor(window.innerHeight - rect.top - 12))
  return { rect, minW, maxW, minH, maxH }
}

export function EffectLogPanel({
  entries,
  currentHand,
  settling,
  challenge,
  onClose,
}: {
  entries: readonly EffectLogEntry[]
  currentHand: number
  settling: boolean
  challenge: boolean
  onClose: () => void
}) {
  // During all-in runout reveal animation, defer current-hand showdown entries until cards finish flipping.
  const visible = useMemo(
    () =>
      settling
        ? entries.filter((e) => !(e.hand === currentHand && e.phase === 'showdown'))
        : entries,
    [entries, currentHand, settling],
  )

  // Strictly chronological ascending order (stage setup -> earlier hands -> previous hand -> current hand at bottom).
  const groups = useMemo<HandGroup[]>(() => {
    const byHand = new Map<number, EffectLogEntry[]>()
    for (const e of visible) {
      const list = byHand.get(e.hand)
      if (list) list.push(e)
      else byHand.set(e.hand, [e])
    }
    const hands = new Set<number>(byHand.keys())
    if (currentHand > 0) hands.add(currentHand)

    const orderedHands = [...hands].sort((a, b) => a - b)

    return orderedHands.map((hand) => {
      const relation: HandRelation =
        hand === 0
          ? 'stage'
          : hand === currentHand
            ? 'current'
            : hand === currentHand - 1
              ? 'prev'
              : 'older'
      return {
        hand,
        relation,
        items: byHand.get(hand) ?? [],
      }
    })
  }, [visible, currentHand])

  const panelRef = useRef<HTMLElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const streamRef = useRef<HTMLDivElement>(null)
  const stickToBottomRef = useRef(true)
  const resizingRef = useRef(false)
  const prevGeomRef = useRef({ scrollHeight: 0, clientHeight: 0 })
  const dragRef = useRef<ResizeDragState | null>(null)
  const latestSizeRef = useRef<PanelSize | null>(null)

  const [customSize, setCustomSize] = useState<PanelSize | null>(() => loadSavedSize())
  const [resizing, setResizing] = useState(false)
  const [atBottom, setAtBottom] = useState(true)
  const [unseenCount, setUnseenCount] = useState(0)

  const latestEntryId = visible.at(-1)?.id ?? 0
  const prevLastIdRef = useRef<number>(latestEntryId)

  const pinToBottom = useCallback(() => {
    const el = bodyRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
    prevGeomRef.current = { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }
  }, [])

  const jumpToBottom = useCallback(() => {
    pinToBottom()
    stickToBottomRef.current = true
    setAtBottom(true)
    setUnseenCount(0)
  }, [pinToBottom])

  // Snap to the bottom before first paint whenever the panel opens.
  useLayoutEffect(() => {
    pinToBottom()
  }, [pinToBottom])

  // Keep pinned to the bottom whenever content height or viewport/panel dimensions change.
  useEffect(() => {
    const bodyEl = bodyRef.current
    const streamEl = streamRef.current
    if (!bodyEl || !streamEl) return
    const sync = () => {
      if (stickToBottomRef.current) {
        pinToBottom()
        return
      }
      prevGeomRef.current = { scrollHeight: bodyEl.scrollHeight, clientHeight: bodyEl.clientHeight }
      if (bodyEl.scrollHeight - bodyEl.clientHeight <= 2) {
        stickToBottomRef.current = true
        setAtBottom(true)
        setUnseenCount(0)
      }
    }
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sync) : null
    ro?.observe(bodyEl)
    ro?.observe(streamEl)
    window.addEventListener('resize', sync)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', sync)
    }
  }, [pinToBottom])

  // Auto-scroll on new entries or hand advances when following the bottom; otherwise count unseen entries.
  const visibleCount = visible.length
  useLayoutEffect(() => {
    const prevId = prevLastIdRef.current
    if (latestEntryId < prevId || visibleCount === 0) {
      prevLastIdRef.current = latestEntryId
      jumpToBottom()
      return
    }
    if (latestEntryId > prevId) {
      const added = visible.filter((e) => e.id > prevId).length
      prevLastIdRef.current = latestEntryId
      if (stickToBottomRef.current) {
        pinToBottom()
      } else {
        const el = bodyRef.current
        if (el) prevGeomRef.current = { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }
        if (added > 0) setUnseenCount((n) => n + added)
      }
      return
    }
    if (stickToBottomRef.current) {
      pinToBottom()
    }
  }, [latestEntryId, visibleCount, currentHand, visible, jumpToBottom, pinToBottom])

  const handleScroll = useCallback(() => {
    if (resizingRef.current) return
    const el = bodyRef.current
    if (!el) return
    // Ignore geometry-induced scroll events caused by viewport/panel/content resizing while pinned.
    const prev = prevGeomRef.current
    if (el.clientHeight !== prev.clientHeight || el.scrollHeight !== prev.scrollHeight) {
      prevGeomRef.current = { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }
      if (stickToBottomRef.current) {
        el.scrollTop = el.scrollHeight
        return
      }
    }
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight
    const near = dist <= STICK_THRESHOLD_PX
    stickToBottomRef.current = near
    setAtBottom(near)
    if (near) setUnseenCount(0)
  }, [])

  const resetSize = useCallback(() => {
    latestSizeRef.current = null
    setCustomSize(null)
    saveSize(null)
    requestAnimationFrame(() => {
      if (stickToBottomRef.current) pinToBottom()
    })
  }, [pinToBottom])

  const startResize = useCallback(
    (edge: ResizeEdge) => (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      const panel = panelRef.current
      if (!panel) return
      e.preventDefault()
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      const { rect, minW, maxW, minH, maxH } = computeResizeBounds(panel)
      dragRef.current = {
        pointerId: e.pointerId,
        edge,
        startX: e.clientX,
        startY: e.clientY,
        startW: rect.width,
        startH: rect.height,
        minW,
        maxW,
        minH,
        maxH,
        moved: false,
      }
      resizingRef.current = true
      setResizing(true)
    },
    [],
  )

  const moveResize = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || e.pointerId !== drag.pointerId) return
    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY
    if (!drag.moved && Math.abs(dx) < 2 && Math.abs(dy) < 2) return
    drag.moved = true

    // Panel is anchored top-right: dragging left (-dx) widens, dragging down (+dy) heightens.
    const nextW =
      drag.edge === 's'
        ? Math.round(drag.startW)
        : clamp(Math.round(drag.startW - dx), drag.minW, drag.maxW)
    const nextH =
      drag.edge === 'w'
        ? Math.round(drag.startH)
        : clamp(Math.round(drag.startH + dy), drag.minH, drag.maxH)
    const next: PanelSize = { width: nextW, height: nextH }
    latestSizeRef.current = next
    setCustomSize(next)
  }, [])

  const endResize = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || e.pointerId !== drag.pointerId) return
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // Ignore if capture was already released
    }
    const moved = drag.moved
    dragRef.current = null
    resizingRef.current = false
    setResizing(false)
    if (moved && latestSizeRef.current) {
      saveSize(latestSizeRef.current)
    }
    if (stickToBottomRef.current) pinToBottom()
  }, [pinToBottom])

  const onResizeKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Home' || e.key === '0') {
        e.preventDefault()
        resetSize()
        return
      }
      const step = e.shiftKey ? 48 : 24
      let dw = 0
      let dh = 0
      if (e.key === 'ArrowLeft') dw = step
      else if (e.key === 'ArrowRight') dw = -step
      else if (e.key === 'ArrowDown') dh = step
      else if (e.key === 'ArrowUp') dh = -step
      else return
      e.preventDefault()
      const panel = panelRef.current
      if (!panel) return
      const { rect, minW, maxW, minH, maxH } = computeResizeBounds(panel)
      const next: PanelSize = {
        width: clamp(Math.round(rect.width + dw), minW, maxW),
        height: clamp(Math.round(rect.height + dh), minH, maxH),
      }
      resizingRef.current = true
      latestSizeRef.current = next
      setCustomSize(next)
      saveSize(next)
      requestAnimationFrame(() => {
        resizingRef.current = false
        if (stickToBottomRef.current) pinToBottom()
      })
    },
    [resetSize, pinToBottom],
  )

  useLayoutEffect(() => {
    if (stickToBottomRef.current) pinToBottom()
  }, [customSize, pinToBottom])

  const panelStyle = customSize
    ? { width: `${customSize.width}px`, height: `${customSize.height}px` }
    : undefined

  return (
    <aside
      ref={panelRef}
      className={
        'ef-log-panel' +
        (challenge ? ' is-challenge' : '') +
        (resizing ? ' is-resizing' : '') +
        (customSize ? ' is-resized' : '')
      }
      style={panelStyle}
      role="region"
      aria-label="技能与道具触发日志"
      data-current-hand={currentHand}
      data-resized={customSize ? 'true' : 'false'}
    >
      <header className="ef-log-head">
        <div className="ef-log-head-title">
          <ClipboardList size={15} aria-hidden="true" />
          <strong>触发日志</strong>
          {currentHand > 0 && <span className="ef-log-hand-now">第 {currentHand} 手</span>}
          <span className="ef-log-count" aria-label={`共 ${visible.length} 条记录`}>
            {visible.length}
          </span>
        </div>
        <div className="ef-log-head-actions">
          {customSize && (
            <button
              type="button"
              className="ef-log-icon-btn ef-log-reset"
              aria-label="恢复触发日志默认大小"
              title="恢复默认大小"
              onClick={resetSize}
            >
              <RotateCcw size={13} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className="ef-log-icon-btn ef-log-close"
            aria-label="收起触发日志"
            title="收起触发日志"
            onClick={onClose}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="ef-log-body-wrap">
        <div
          ref={bodyRef}
          className="ef-log-body"
          role="log"
          aria-live="polite"
          aria-relevant="additions text"
          aria-label="特殊效果触发记录"
          onScroll={handleScroll}
        >
          <div ref={streamRef} className="ef-log-stream">
            {groups.length === 0 ? (
              <div className="ef-log-empty">暂无特殊效果触发记录</div>
            ) : (
              groups.map((group) => {
                const handTitle = group.hand === 0 ? '本关开局' : `第 ${group.hand} 手`
                const badgeText =
                  group.relation === 'current'
                    ? '本手'
                    : group.relation === 'prev'
                      ? '上一手'
                      : group.relation === 'stage'
                        ? '开局'
                        : '更早'
                return (
                  <section
                    key={group.hand}
                    className={`ef-log-group is-${group.relation}`}
                    data-log-hand={group.hand}
                    data-hand-relation={group.relation}
                    aria-label={`${handTitle}（${badgeText}）`}
                  >
                    <div className="ef-log-hand-sep">
                      <span className={`ef-log-hand-tag is-${group.relation}`}>{badgeText}</span>
                      <strong>{handTitle}</strong>
                      {group.items.length > 0 && (
                        <span className="ef-log-group-count">· {group.items.length} 条</span>
                      )}
                    </div>

                    {group.items.length === 0 ? (
                      <div className="ef-log-hand-empty">本手暂未触发特殊效果</div>
                    ) : (
                      <ol className="ef-log-list">
                        {group.items.map((item) => {
                          const isLatest =
                            group.relation === 'current' && item.id === latestEntryId
                          return (
                            <li
                              key={item.id}
                              className={
                                'ef-log-entry' +
                                (item.tone ? ` is-${item.tone}` : '') +
                                (isLatest ? ' is-latest' : '')
                              }
                              data-log-id={item.id}
                              data-log-source={item.source}
                              data-log-phase={item.phase}
                              data-private={item.private ? 'true' : undefined}
                            >
                              <div className="ef-log-entry-top">
                                <span
                                  className={
                                    'ef-log-tone-dot' + (item.tone ? ` is-${item.tone}` : '')
                                  }
                                  aria-hidden="true"
                                />
                                <span className={`ef-log-src is-${item.source}`}>
                                  {SOURCE_LABEL[item.source]}
                                </span>
                                <span className="ef-log-title">{item.title}</span>
                                {item.actor && <span className="ef-log-actor">· {item.actor}</span>}
                                {item.private && <span className="ef-log-priv">仅自己可见</span>}
                                {item.delta && (
                                  <span
                                    className={
                                      'ef-log-delta' + (item.tone ? ` is-${item.tone}` : '')
                                    }
                                  >
                                    {item.delta}
                                  </span>
                                )}
                              </div>
                              <div className="ef-log-detail">
                                <span className="ef-log-phase">{PHASE_LABEL[item.phase]}</span>
                                <span>{item.detail}</span>
                              </div>
                            </li>
                          )
                        })}
                      </ol>
                    )}
                  </section>
                )
              })
            )}
          </div>
        </div>

        {!atBottom && (
          <button
            type="button"
            className={'ef-log-jump' + (unseenCount > 0 ? ' has-new' : '')}
            onClick={jumpToBottom}
            aria-label={unseenCount > 0 ? `查看底部的 ${unseenCount} 条新日志` : '回到底部查看最新日志'}
          >
            <ArrowDown size={13} aria-hidden="true" />
            <span>{unseenCount > 0 ? `${unseenCount} 条新日志` : '回到底部'}</span>
          </button>
        )}
      </div>

      {/* Resize handles along the free edges (left, bottom, and bottom-left corner) */}
      <div
        className="ef-log-resize ef-log-resize-w"
        aria-hidden="true"
        onPointerDown={startResize('w')}
        onPointerMove={moveResize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
        onDoubleClick={resetSize}
      />
      <div
        className="ef-log-resize ef-log-resize-s"
        aria-hidden="true"
        onPointerDown={startResize('s')}
        onPointerMove={moveResize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
        onDoubleClick={resetSize}
      />
      <div
        className="ef-log-resize ef-log-resize-sw"
        role="separator"
        tabIndex={0}
        aria-label="拖动调节触发日志窗口大小"
        title="拖动调节窗口大小（双击恢复默认）"
        onPointerDown={startResize('sw')}
        onPointerMove={moveResize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
        onDoubleClick={resetSize}
        onKeyDown={onResizeKeyDown}
      >
        <svg
          className="ef-log-grip"
          viewBox="0 0 10 10"
          width={10}
          height={10}
          shapeRendering="crispEdges"
          aria-hidden="true"
        >
          <rect x="1" y="2" width="1" height="1" />
          <rect x="2" y="3" width="1" height="1" />
          <rect x="3" y="4" width="1" height="1" />
          <rect x="4" y="5" width="1" height="1" />
          <rect x="5" y="6" width="1" height="1" />
          <rect x="6" y="7" width="1" height="1" />
          <rect x="7" y="8" width="1" height="1" />

          <rect x="1" y="5" width="1" height="1" />
          <rect x="2" y="6" width="1" height="1" />
          <rect x="3" y="7" width="1" height="1" />
          <rect x="4" y="8" width="1" height="1" />

          <rect x="1" y="8" width="1" height="1" />
        </svg>
      </div>
    </aside>
  )
}
