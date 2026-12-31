import { useEffect, useRef, useState, type ReactNode } from 'react'
import { X, type LucideIcon, Check, Hourglass } from 'lucide-react'
import {
  JOKERS,
  SUIT_GLYPH,
  isWildCard,
  rankLabel,
  type Card,
  type ChallengeCardTag,
  type JokerId,
} from '@deveek/protocol'
import { HandHit, type MadeHand } from './hand-effects'
import { CardBack, CardPrint } from './PlayingCard'
import { COUNTDOWN_WARNING_MS } from './countdown'
import { tipEvents, type TooltipData } from './Tooltip'

export function Avatar({ id }: { id: JokerId }) {
  return (
    <img className="avatar" width={71} height={95} draggable={false} src={'/art/' + id + '.png'} alt="" />
  )
}
export { Suit } from './PlayingCard'
export function Face({
  card,
  overlay,
  best = false,
  handRank,
  hit,
  gilded = false,
  tags,
  tip,
}: {
  card?: Card
  overlay?: ReactNode
  best?: boolean
  handRank?: number
  hit?: MadeHand
  gilded?: boolean
  tags?: readonly ChallengeCardTag[]
  tip?: () => TooltipData | undefined
}) {
  if (!card) return <CardBack />
  const wild = isWildCard(card)
  const rank = rankLabel(card),
    s = wild ? 'wild' : card[1]
  const index = hit?.cards.indexOf(card) ?? -1
  const made = index >= 0 ? hit : undefined
  const hasDual = Boolean(tags?.includes('dual_suit'))
  const hasFloat = Boolean(tags?.includes('float_rank'))
  const tagText = hasDual && hasFloat ? '双±' : hasDual ? '双花' : hasFloat ? '±1' : ''
  return (
    <div
      className={
        'card face ' +
        s +
        (best ? ' best-card' : '') +
        (gilded ? ' is-gilded-card' : '') +
        (wild ? ' is-wild-card' : '') +
        (tagText ? ' is-tagged-card' : '')
      }
      data-hand-rank={handRank}
      data-hit-rank={made?.rank}
      data-stage={made?.resetting?.includes(card) ? 'plain' : made?.phase}
      data-gilded={gilded ? 'true' : undefined}
      data-wild={wild ? 'true' : undefined}
      role="img"
      aria-label={
        (wild ? '鬼牌★' : rank + SUIT_GLYPH[card[1]]) +
        (gilded ? '（镀金）' : '') +
        (tagText ? `（${tagText}）` : '')
      }
      aria-description={best ? '属于获胜牌型' : handRank !== undefined ? '属于你的最佳五张牌' : undefined}
      {...(tip ? tipEvents(tip) : {})}
    >
      {made && made.phase !== 'static' && (
        <HandHit key={`${made.rank}-${made.owner ?? 'live'}-${index}`} rank={made.rank} index={index} />
      )}
      <CardPrint rank={rank} suit={wild ? '*' : card[1]} />
      {overlay}
      {gilded && (
        <span className="card-gild-mark" aria-hidden="true">
          ★
        </span>
      )}
      {tagText && (
        <span className="card-tag-mark" aria-hidden="true">
          {tagText}
        </span>
      )}
    </div>
  )
}
export function Timer({
  deadline,
  className = 'timer',
}: {
  deadline: number
  className?: string
}) {
  const [seconds, setSeconds] = useState(() => Math.max(0, Math.ceil((deadline - performance.now()) / 1000)))
  useEffect(() => {
    const step = () => {
      const left = Math.max(0, Math.ceil((deadline - performance.now()) / 1000))
      setSeconds(left)
      if (!left) clearInterval(handle)
    }
    const handle = setInterval(step, 200)
    step()
    return () => clearInterval(handle)
  }, [deadline])
  return (
    <span className={className + (seconds <= COUNTDOWN_WARNING_MS / 1000 ? ' urgent' : '')} role="timer">
      <Hourglass aria-hidden="true" />
      {seconds} 秒
    </span>
  )
}
export function Tool({
  title,
  label,
  caption,
  icon: Icon,
  action,
  extra = '',
  disabled = false,
  pending = false,
  slow = false,
  pressed,
}: {
  title: string
  label?: string
  caption?: string
  icon: LucideIcon
  action: () => void
  extra?: string
  disabled?: boolean
  pending?: boolean
  slow?: boolean
  pressed?: boolean
}) {
  return (
    <button
      type="button"
      className={(caption ? 'block slate ' : 'tool block ') + extra}
      aria-label={label ?? title}
      aria-pressed={pressed}
      title={title}
      disabled={disabled}
      data-pending={pending || undefined}
      data-slow={slow || undefined}
      onClick={action}
    >
      <Icon />
      {caption}
    </button>
  )
}
export function ToolPanel({ title, close, className, children }: {
  title: string
  close: () => void
  className: string
  children: ReactNode
}) {
  useEffect(() => {
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented &&
        !document.querySelector('dialog:modal, .emote-popover, .table-more:popover-open')) close()
    }
    document.addEventListener('keydown', dismiss)
    return () => document.removeEventListener('keydown', dismiss)
  }, [close])
  return (
    <dialog open className={'tool-panel ' + className} aria-label={title}>
      <div className="panel">
        <div className="modal-title">
          <h2>{title}</h2>
          <Tool title="关闭" icon={X} action={close} extra="red" />
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Modal({
  title,
  icon: Icon,
  close,
  children,
  small = false,
  className,
}: {
  title: string
  icon?: LucideIcon
  close?: () => void
  children: ReactNode
  small?: boolean
  className?: string
}) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = box.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={box}
      className={[small && 'small', className].filter(Boolean).join(' ')}
      aria-label={title}
      onClick={(e) => {
        if (e.target === box.current) close?.()
      }}
      onCancel={(e) => {
        e.preventDefault()
        close?.()
      }}
    >
      <div className="panel">
        <div className="modal-title">
          <h2>{Icon && <Icon aria-hidden="true" />}{title}</h2>
          {close && <Tool title="关闭" icon={X} action={close} extra="red" />}
        </div>
        {children}
      </div>
    </dialog>
  )
}
const portraits = [...JOKERS.filter((j) => j.id !== 'lulu'), ...JOKERS.filter((j) => j.id === 'lulu')]
export function Picker({ value, change }: { value: JokerId; change: (id: JokerId) => void }) {
  const [revealed, reveal] = useState(value === 'lulu')
  return (
    <div className="picker">
      {portraits.map((j) => {
        const hidden = j.id === 'lulu' && !revealed
        return (
          <button type="button" key={j.id} aria-pressed={j.id === value}
            data-sound={hidden ? 'joker' : 'tick'}
            aria-label={hidden ? '揭晓神秘小丑' : j.name}
            onClick={() => hidden ? reveal(true) : change(j.id)}>
            {j.id === 'lulu' ? (
              <span className="mystery" data-revealed={revealed} aria-hidden="true">
                <Avatar id={j.id} />
                <span className="mystery-back">?</span>
              </span>
            ) : <Avatar id={j.id} />}
            <span key={String(hidden)}>{hidden ? '???' : j.name}</span>
            {j.id === value && <Check />}
          </button>
        )
      })}
    </div>
  )
}
export const fmt = (amount: number) => amount.toLocaleString('en-US')
export const delta = (n: number) => (n > 0 ? '+' : '') + fmt(n)
