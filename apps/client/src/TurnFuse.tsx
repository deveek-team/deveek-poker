import { useEffect, useRef } from 'react'
import { COUNTDOWN_WARNING_MS } from './countdown'

export function TurnFuse({ deadline, duration, paused = false }: {
  deadline: number
  duration?: number
  paused?: boolean
}) {
  const initialRef = useRef<number | undefined>(undefined)
  if (initialRef.current === undefined) initialRef.current = Math.max(1, deadline - performance.now())
  const total = duration ?? initialRef.current
  const rootRef = useRef<HTMLSpanElement>(null)
  const fillRef = useRef<HTMLSpanElement>(null)
  const tipRef = useRef<HTMLSpanElement>(null)

  const initialPercent = Math.min(100, (initialRef.current / total) * 100)
  const initialUrgent = Boolean(duration && initialRef.current <= COUNTDOWN_WARNING_MS)

  useEffect(() => {
    const root = rootRef.current
    const fill = fillRef.current
    const tip = tipRef.current
    if (!root || !fill || !tip || paused) return

    let lastNow = -1
    let lastSeconds = -1
    let lastUrgent: boolean | undefined
    let lastEmpty: boolean | undefined

    const update = () => {
      const left = Math.max(0, deadline - performance.now())
      const pct = Math.min(100, (left / total) * 100)
      const shift = `${pct - 100}%`
      fill.style.transform = `translate3d(${shift},0,0)`
      tip.style.transform = `translate3d(${shift},0,0)`

      const empty = pct === 0
      if (empty !== lastEmpty) {
        lastEmpty = empty
        fill.hidden = empty
        tip.hidden = empty
      }

      const urgent = Boolean(duration && left <= COUNTDOWN_WARNING_MS)
      if (urgent !== lastUrgent) {
        lastUrgent = urgent
        root.classList.toggle('urgent', urgent)
      }

      const valueNow = Math.ceil(pct)
      if (valueNow !== lastNow) {
        lastNow = valueNow
        root.setAttribute('aria-valuenow', String(valueNow))
      }

      const secs = Math.ceil(left / 1000)
      if (secs !== lastSeconds) {
        lastSeconds = secs
        root.setAttribute('aria-valuetext', `${secs} 秒`)
      }

      if (left === 0) clearInterval(tick)
    }

    const tick = window.setInterval(update, 64)
    update()
    return () => clearInterval(tick)
  }, [deadline, duration, total, paused])

  const initialShift = `translate3d(${initialPercent - 100}%,0,0)`
  return (
    <span
      ref={rootRef}
      className={'turn-fuse' + (initialUrgent ? ' urgent' : '') + (paused ? ' paused' : '')}
      role="progressbar"
      aria-label="剩余行动时间"
      aria-valuenow={Math.ceil(initialPercent)}
      aria-valuetext={`${Math.ceil(initialRef.current / 1000)} 秒`}
    >
      <span className="fuse-clip" aria-hidden="true">
        <span
          ref={fillRef}
          className="fuse-fill"
          style={{ transform: initialShift }}
          hidden={initialPercent === 0}
        />
      </span>
      <span
        ref={tipRef}
        className="fuse-tip"
        aria-hidden="true"
        style={{ transform: initialShift }}
        hidden={initialPercent === 0}
      >
        <span className="fuse-pixels">
          <i /><i /><i /><i /><i /><i /><i />
        </span>
      </span>
    </span>
  )
}
