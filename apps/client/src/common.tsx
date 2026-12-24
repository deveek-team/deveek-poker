import { Activity, useEffect, useRef, useState, type ReactNode } from 'react'
import { X, type LucideIcon, Check, Hourglass } from 'lucide-react'
import { JOKERS, SUIT_GLYPH, rankLabel, type JokerId, type Card } from '@deveek/protocol'
import { HandHit, type MadeHand } from './hand-effects'
import { CardBack, CardPrint } from './PlayingCard'
import { COUNTDOWN_WARNING_MS } from './countdown'
import { useLandscape } from './orientation'

export function LandscapeOnly({ children, online }: { children: ReactNode; online?: boolean }) {
  const wide = useLandscape()
  return (
    <>
      {!wide && (
        <main className="rotate-screen" role="status">
          <img src="/art/title.png" alt="Lulu Poker" />
          <h2>请横屏使用</h2>
          <p>{online ? '联机牌局仍在继续' : matchMedia('(pointer: coarse)').matches
            ? '请关闭方向锁定，再横放手机' : '旋转设备或加宽窗口'}</p>
        </main>
      )}
      <Activity mode={wide ? 'visible' : 'hidden'}>{children}</Activity>
    </>
  )
}

export function Avatar({ id }: { id: JokerId }) {
  return (
    <img className="avatar" width={71} height={95} draggable={false} src={'/art/' + id + '.png'} alt="" />
  )
}
export { Suit } from './PlayingCard'
export function Face({ card, best = false, handRank, hit }: {
  card?: Card; best?: boolean; handRank?: number; hit?: MadeHand
}) {
  if (!card) return <CardBack />
  const rank = rankLabel(card),
    s = card[1]
  const index = hit?.cards.indexOf(card) ?? -1
  const made = index >= 0 ? hit : undefined
  return (
    <div
      className={'card face ' + s + (best ? ' best-card' : '')}
      data-hand-rank={handRank}
      data-hit-rank={made?.rank}
      data-stage={made?.resetting?.includes(card) ? 'plain' : made?.phase}
      role="img"
      aria-label={rank + SUIT_GLYPH[s]}
      aria-description={best ? '属于获胜牌型' : handRank !== undefined ? '属于你的最佳五张牌' : undefined}
    >
      {made && made.phase !== 'static' && <HandHit key={made.rank} rank={made.rank} index={index} />}
      <CardPrint rank={rank} suit={s} />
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
  icon: Icon,
  action,
  extra = '',
}: {
  title: string
  icon: LucideIcon
  action: () => void
  extra?: string
}) {
  return (
    <button type="button" className={'tool block ' + extra} aria-label={title} title={title} onClick={action}>
      <Icon />
    </button>
  )
}
export function Modal({
  title,
  close,
  children,
  small = false,
  className,
}: {
  title: string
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
          <h2>{title}</h2>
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
