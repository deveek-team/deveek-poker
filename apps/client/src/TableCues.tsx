import { createContext, useContext, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { rankLabel, type Card, type EffectLogEntry, type Snapshot, type TableCue } from '@deveek/protocol'
import { CardBack, CardPrint } from './PlayingCard'
import { cueFrame, newTriggers, type CueFrame, type Trigger } from './table-cues'
import './table-cues.css'

type CueKind = TableCue['kind']
type CueSheet =
  | 'cue-inferno'
  | 'cue-ember'
  | 'cue-slash'
  | 'cue-warp'
  | 'cue-prism'
  | 'cue-frost'
  | 'cue-astral'
  | 'cue-chain'
  | 'cue-goldburst'

const ALL_CUE_ASSETS: readonly string[] = [
  'cue-inferno',
  'cue-ember',
  'cue-slash',
  'cue-warp',
  'cue-prism',
  'cue-frost',
  'cue-astral',
  'cue-chain',
  'cue-goldburst',
  'burned-card',
]

const preloadedCueAssets = new Set<string>()
export function preloadTableCues() {
  for (const asset of ALL_CUE_ASSETS) {
    if (preloadedCueAssets.has(asset)) continue
    preloadedCueAssets.add(asset)
    const image = new Image()
    image.decoding = 'async'
    image.src = `/art/cues/${asset}.png`
    void image.decode?.().catch(() => {})
  }
}

function sheetFor(kind: CueKind, surface: 'card' | 'seat' | 'burn'): CueSheet {
  if (kind === 'burn') return surface === 'seat' ? 'cue-ember' : 'cue-inferno'
  if (kind === 'cut') return 'cue-slash'
  if (kind === 'swap' || kind === 'redraw' || kind === 'draw' || kind === 'stash') return 'cue-warp'
  if (kind === 'paint' || kind === 'wild' || kind === 'copy' || kind === 'stamp') return 'cue-prism'
  if (kind === 'freeze' || kind === 'shield') return 'cue-frost'
  if (kind === 'peek' || kind === 'show') return 'cue-astral'
  if (kind === 'lock' || kind === 'reverse') return 'cue-chain'
  return 'cue-goldburst'
}

function spriteStyle(sheet: CueSheet): CSSProperties {
  return { '--cue-sheet': `url('/art/cues/${sheet}.png')` } as CSSProperties
}

// Handcrafted 12x12 crisp-pixel SVG emblems for CueCaption (no smooth vector icons).
function CueGlyph({
  kind,
  label,
}: {
  kind: CueKind | 'private'
  label?: string
}) {
  const paths: Record<CueKind | 'private', string> = {
    burn: 'M6 1H7V3H8V5H9V6H10V9H9V10H8V11H4V10H3V9H2V6H3V5H4V4H5V2H6ZM5 7V9H7V7H6V6H5Z',
    cut: 'M9 1H11V3H10V4H9V5H8V6H7V7H6V8H5V9H4V10H3V11H1V9H2V8H3V7H4V6H5V5H6V4H7V3H8V2H9Z',
    swap: 'M7 1H8V2H9V3H10V4H9V5H8V6H7V4H2V3H7ZM4 6H5V8H10V9H5V11H4V10H3V9H2V8H3V7H4Z',
    redraw: 'M3 2H9V3H10V5H8V4H4V6H5V7H2V4H3ZM10 5V8H9V10H3V9H2V7H4V8H8V6H7V5Z',
    draw: 'M5 1H7V5H11V7H7V11H5V7H1V5H5Z',
    stash: 'M2 2H10V10H2ZM4 4V8H8V4ZM5 5H7V7H5Z',
    paint: 'M5 1H7V3H8V4H9V5H11V7H9V8H8V9H7V11H5V9H4V8H3V7H1V5H3V4H4V3H5ZM5 5V7H7V5Z',
    wild: 'M5 1H7V4H8V3H10V5H9V6H11V7H9V8H10V10H8V9H7V11H5V9H4V10H2V8H3V7H1V6H3V5H2V3H4V4H5Z',
    copy: 'M1 1H7V4H4V7H1ZM5 5H11V11H5ZM7 7V9H9V7Z',
    stamp: 'M4 1H8V2H9V4H8V6H10V8H11V10H1V8H2V6H4V4H3V2H4Z',
    freeze: 'M5 1H7V3H9V2H10V3H9V5H11V7H9V9H10V10H9V9H7V11H5V9H3V10H2V9H3V7H1V5H3V3H2V2H3V3H5Z',
    shield: 'M2 1H10V6H9V8H8V9H7V10H6V11H5V10H4V9H3V8H2V6ZM4 3V6H5V8H7V6H8V3Z',
    peek: 'M4 3H8V4H10V5H11V7H10V8H8V9H4V8H2V7H1V5H2V4H4ZM5 5V7H7V5Z',
    show: 'M4 3H8V4H10V5H11V7H10V8H8V9H4V8H2V7H1V5H2V4H4ZM5 5V7H7V5Z',
    lock: 'M4 1H8V2H9V5H10V11H2V5H3V2H4ZM5 3V5H7V3ZM5 7V9H7V7Z',
    reverse: 'M3 1H4V2H5V3H6V4H4V10H2V4H0V3H1V2H2V1ZM8 2H10V8H12V9H11V10H10V11H9V10H8V9H7V8H8Z',
    split: 'M5 1H7V4H8V5H9V6H11V8H9V9H8V8H7V7H6V11H4V7H3V8H2V9H1V6H3V5H4V4H5Z',
    rush: 'M1 2H3V3H4V4H5V5H6V7H5V8H4V9H3V10H1V8H2V7H3V5H2V4H1ZM6 2H8V3H9V4H10V5H11V7H10V8H9V9H8V10H6V8H7V7H8V5H7V4H6Z',
    charge: 'M6 1H9V2H8V4H7V5H10V7H8V8H7V9H6V10H5V11H3V9H4V8H5V7H2V5H4V4H5V2H6Z',
    reward: 'M4 1H8V2H10V4H11V8H10V10H8V11H4V10H2V8H1V4H2V2H4ZM5 3V9H7V3Z',
    rule: 'M1 3H3V5H5V2H7V5H9V3H11V10H1ZM3 7V8H9V7Z',
    private: 'M4 1H8V2H9V5H10V11H2V5H3V2H4ZM5 3V5H7V3ZM5 7V9H7V7Z',
  }
  return (
    <svg
      className="cue-glyph"
      viewBox="0 0 12 12"
      shapeRendering="crispEdges"
      fill="currentColor"
      aria-hidden={label ? undefined : true}
      role={label ? 'img' : undefined}
      aria-label={label}
      data-cue={kind === 'private' ? undefined : kind}
    >
      <path fillRule="evenodd" d={paths[kind]} />
    </svg>
  )
}

export const CueContext = createContext<CueFrame | undefined>(undefined)

// Use the visible street, never the server's final board during a runout.
export function useTableCues(v: Snapshot) {
  const last = useRef<Snapshot>(undefined)
  const [frame, setFrame] = useState<CueFrame>()
  useLayoutEffect(() => {
    const prev = last.current
    last.current = v
    if (!prev || prev.me !== v.me || prev.hand !== v.hand) setFrame(undefined)
    // Local stage entry starts on a dealt hand. Online first snapshots may be reconnects.
    if (!prev && !(v.challenge && v.hand === 1 && v.phase === 'preflop')) return
    if (prev && (prev.me !== v.me || prev.hand > v.hand)) return
    const triggers = newTriggers(v, prev?.effectLog?.at(-1)?.id ?? 0)
    if (triggers.length) setFrame(cueFrame(v, prev, triggers))
  }, [v])
  useLayoutEffect(() => {
    if (!frame) return
    const timer = window.setTimeout(() => setFrame(undefined), 1850)
    return () => clearTimeout(timer)
  }, [frame])
  return frame
}

export function SeatCue({ seat }: { seat: number }) {
  const event = useContext(CueContext)?.portraits.get(seat)
  if (!event) return null
  const kind = event.cue.kind
  return (
    <span aria-hidden="true" className="seat-cue" key={event.id} data-cue={kind}>
      <span className="cue-sprite" style={spriteStyle(sheetFor(kind, 'seat'))} />
    </span>
  )
}

export function CueCaption() {
  const frame = useContext(CueContext)
  const event = frame?.triggers.at(-1)
  if (!frame || !event) return null
  const kind = event.cue.kind
  const others = frame.triggers.slice(0, -1)
  const showDelta = Boolean(event.delta && !event.title.includes(event.delta))
  return (
    <div className="cue-caption" key={event.id} data-cue={kind} role="status">
      {others.slice(-2).map(e => (
        <span className="cue-caption-extra" key={e.id} data-cue={e.cue.kind}>
          <CueGlyph kind={e.cue.kind} label={e.title} />
        </span>
      ))}
      <span className="cue-caption-icon">
        <CueGlyph kind={kind} />
      </span>
      <strong>{event.title}</strong>
      {event.private && (
        <span className="cue-caption-lock">
          <CueGlyph kind="private" label="仅自己可见" />
        </span>
      )}
      {showDelta && <span className="cue-delta">{event.delta}</span>}
      {others.length > 2 && <b>+{others.length - 2}</b>}
    </div>
  )
}

// Animate the two copies independently of layout, with a crisp cyan-mint pixel trail ghost.
// A hidden endpoint is always a back.
export function SwapFlight({ motion }: { motion: boolean }) {
  const frame = useContext(CueContext)
  const anchor = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    if (!motion || !frame?.triggers.some(e => e.cue.kind === 'swap')) return
    const ends = anchor.current?.parentElement?.querySelectorAll<HTMLElement>('[data-cue="swap"] > .cue-old')
    if (ends?.length !== 2) return
    const rects = Array.from(ends, el => el.parentElement!.getBoundingClientRect())
    const cleanups: Array<() => void> = []
    Array.from(ends).forEach((el, i) => {
      const start = rects[i]
      const end = rects[1 - i]
      const dx = end.left + end.width / 2 - start.left - start.width / 2
      const dy = end.top + end.height / 2 - start.top - start.height / 2
      const angle = parseFloat(getComputedStyle(el.closest('.face') ?? el).rotate) || 0
      const scale = end.width / start.width
      const arc = Math.min(0.35, (start.width * 0.72) / Math.max(1, Math.hypot(dx, dy)))
      const at = (t: number, bend: number, lift = 1) =>
        `rotate(${-angle}deg) translate(${dx * t - dy * bend}px, ${dy * t + dx * bend}px) rotate(${angle + t * 14}deg) scale(${(1 + (scale - 1) * t) * lift})`

      const flight = el.animate([
        { transform: at(0, 0, 1), opacity: 1, filter: 'drop-shadow(0 0 0 #5affe2)' },
        { transform: at(0.48, arc, 1.08), opacity: 1, filter: 'drop-shadow(0 0 6px #5affe2)', offset: 0.48 },
        { transform: at(0.84, arc * 0.45, 1.03), opacity: 0.94, filter: 'drop-shadow(0 0 8px #b8fff2)', offset: 0.82 },
        { transform: at(1, 0, 1), opacity: 0, filter: 'drop-shadow(0 0 0 #5affe2)' },
      ], { duration: 680, easing: 'cubic-bezier(0.35, 0.05, 0.25, 1)', fill: 'both' })
      cleanups.push(() => flight.cancel())

      // Luminous pixel afterimage ghost trailing slightly behind the swapped card
      const trail = document.createElement('span')
      trail.className = 'cue-swap-trail'
      trail.setAttribute('aria-hidden', 'true')
      el.parentElement?.insertBefore(trail, el)
      const trailAnim = trail.animate([
        { transform: at(0, 0, 0.95), opacity: 0 },
        { transform: at(0.18, arc * 0.52, 0.98), opacity: 0.62, offset: 0.22 },
        { transform: at(0.55, arc * 0.96, 1.02), opacity: 0.52, offset: 0.58 },
        { transform: at(0.95, arc * 0.12, 0.92), opacity: 0 },
      ], { duration: 620, delay: 50, easing: 'cubic-bezier(0.35, 0.05, 0.25, 1)', fill: 'both' })
      cleanups.push(() => {
        trailAnim.cancel()
        trail.remove()
      })
    })
    return () => cleanups.forEach(fn => fn())
  }, [frame, motion])
  return <span ref={anchor} hidden />
}

function OldCard({ card }: { card?: Card }) {
  return card ? (
    <span className={'cue-old ' + card[1]}>
      <CardPrint rank={rankLabel(card)} suit={card[1]} />
    </span>
  ) : <CardBack className="cue-old" />
}

// Anchor to the fan as a whole. No private index or face is needed here.
export function BackCue({ seat }: { seat: number }) {
  const event = useContext(CueContext)?.portraits.get(seat)
  if (!event) return null
  const { kind, target, board } = event.cue
  if (board !== undefined && kind !== 'swap') return null
  if (target !== undefined && target !== seat && kind !== 'swap') return null
  if (!['burn', 'swap', 'redraw', 'paint', 'draw', 'stash'].includes(kind)) return null
  return (
    <span className="back-cue" data-cue={kind} aria-hidden="true" key={event.id}>
      <OldCard />
      <span
        className={kind === 'burn' ? 'cue-fire cue-sprite' : 'cue-sprite'}
        style={spriteStyle(sheetFor(kind, kind === 'burn' ? 'burn' : 'card'))}
      />
    </span>
  )
}

function CardPulse({ event, old }: { event: Trigger; old?: Card }) {
  const kind = event.cue.kind
  return (
    <span aria-hidden="true" className="card-cue" data-cue={kind}>
      {old && <OldCard card={old} />}
      <span className="cue-sprite" style={spriteStyle(sheetFor(kind, 'card'))} />
    </span>
  )
}

export function CardCue({ area, index }: { area: 'board' | 'holes'; index: number }) {
  const frame = useContext(CueContext)
  const event = frame?.[area].get(index)
  if (!frame || !event) return null
  const old = (area === 'board' ? frame.previousBoard : frame.previousHand)[index]
  return <CardPulse event={event} old={old} key={event.id} />
}

export function BurnedSlot({ entry }: { entry: EffectLogEntry }) {
  const frame = useContext(CueContext)
  const event = frame?.triggers.find(e => e.id === entry.id)
  const burning = Boolean(frame && event)
  return (
    <div
      className={burning ? 'board-slot burned-slot is-burning' : 'board-slot burned-slot'}
      data-cue="burn"
      role="img"
      aria-label={entry.delta ?? '已烧毁'}
    >
      <span className="burned-card" aria-hidden="true">
        <img
          className="card-print burned-card-art"
          width={73}
          height={93}
          draggable={false}
          src="/art/cues/burned-card.png"
          alt=""
        />
        <span className="burned-ember-glow" />
      </span>
      {burning && frame && event && (
        <span className="cue-combust" aria-hidden="true" key={entry.id}>
          <OldCard card={frame.previousBoard[event.cue.board!]} />
          <span className="cue-fire cue-sprite" style={spriteStyle('cue-inferno')} />
        </span>
      )}
    </div>
  )
}
