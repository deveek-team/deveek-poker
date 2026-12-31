import { useLayoutEffect, useRef } from 'react'
import { COUNTDOWN_WARNING_MS } from './countdown'

export function TurnFuse({ deadline, duration, motion, paused = false }: {
  deadline: number
  duration?: number
  motion: boolean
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

  useLayoutEffect(() => {
    const root = rootRef.current
    const fill = fillRef.current
    const tip = tipRef.current
    if (!root || !fill || !tip) return

    // Both tracks run on the document timeline. Account for any pre-action
    // reveal delay and seek straight to the deadline on resume/reconnect.
    const remaining = deadline - performance.now()
    const tracks = motion && !paused && remaining > 0 && typeof fill.animate === 'function'
      ? [fill, tip].map(node => node.animate([
          { transform: 'translate3d(0%,0,0)' },
          { transform: 'translate3d(-100%,0,0)' },
        ], { duration: total, delay: remaining - total, fill: 'both' }))
      : []
    let timer = 0

    let lastNow = -1
    let lastSeconds = -1
    let lastUrgent: boolean | undefined
    let lastEmpty: boolean | undefined

    const update = () => {
      const left = Math.max(0, deadline - performance.now())
      const pct = Math.min(100, (left / total) * 100)
      if (!tracks.length) {
        const transform = `translate3d(${pct - 100}%,0,0)`
        fill.style.transform = transform
        tip.style.transform = transform
      }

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

      // JS only maintains the accessible values, warning and final hide.
      if (!paused && left > 0) timer = window.setTimeout(update, Math.min(250, left - (secs - 1) * 1000))
    }

    update()
    return () => {
      clearTimeout(timer)
      for (const track of tracks) track.cancel()
    }
  }, [deadline, duration, total, motion, paused])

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
