import { useEffect, useState } from 'react'
import { COUNTDOWN_WARNING_MS } from './countdown'

export function TurnFuse({ deadline, duration }: { deadline: number; duration?: number }) {
  const [initial] = useState(() => Math.max(1, deadline - performance.now()))
  const [remaining, setRemaining] = useState(initial)
  useEffect(() => {
    const update = () => {
      const left = Math.max(0, deadline - performance.now())
      setRemaining(left)
      if (left === 0) clearInterval(tick)
    }
    const tick = window.setInterval(update, 64)
    update()
    return () => clearInterval(tick)
  }, [deadline])
  const percent = Math.min(100, remaining / (duration ?? initial) * 100)
  return (
    <span
      className={'turn-fuse' + (duration && remaining <= COUNTDOWN_WARNING_MS ? ' urgent' : '')}
      role="progressbar"
      aria-label="剩余行动时间"
      aria-valuenow={Math.ceil(percent)}
      aria-valuetext={`${Math.ceil(remaining / 1000)} 秒`}
    >
      <span className="fuse-fill" style={{ width: `${percent}%` }} hidden={percent === 0}>
        <span className="fuse-pixels" aria-hidden="true">
          <i /><i /><i /><i /><i /><i /><i />
        </span>
      </span>
    </span>
  )
}
