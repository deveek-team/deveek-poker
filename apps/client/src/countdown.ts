import { useEffect, useRef } from 'react'
import { play } from './sound'

export const COUNTDOWN_WARNING_MS = 10_000

export function useCountdownWarning(turn: number, deadline?: number) {
  const warned = useRef<number>(undefined)
  useEffect(() => {
    if (deadline === undefined || warned.current === turn) return
    let timer: number
    const schedule = () => {
      clearTimeout(timer)
      const remaining = deadline - performance.now()
      if (document.hidden || remaining <= 0 || warned.current === turn) return
      timer = window.setTimeout(() => {
        if (document.hidden || performance.now() >= deadline || warned.current === turn) return
        warned.current = turn
        play('turn')
      }, Math.max(0, Math.ceil(remaining - COUNTDOWN_WARNING_MS)))
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [turn, deadline])
}
