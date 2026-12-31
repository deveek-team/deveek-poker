import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { THROW_COOLDOWN_MS, THROW_ITEMS, type ItemThrow, type ThrowItem } from '@deveek/protocol'
import type { ClientSnapshot } from './network'
import type { Send } from './Seats'
import { animateThrow, flight } from './throw-effects'
import { play } from './sound'
import { chipIcons } from './chips'
import './throw-items.css'

const names = {
  chip: '筹码', bomb: '炸弹', poop: '狗屎', flower: '鲜花',
  snow: '雪球', egg: '鸡蛋', tomato: '番茄', heart: '爱心',
}
const icon = (item: ThrowItem) => item === 'chip' ? chipIcons.red : `/art/throw-${item}.png`

function useThrowCooldown(lastThrowAt: number | undefined) {
  const [cooling, setCooling] = useState(
    () => lastThrowAt !== undefined && performance.now() < lastThrowAt + THROW_COOLDOWN_MS,
  )
  useEffect(() => {
    if (lastThrowAt === undefined) {
      setCooling(false)
      return
    }
    const left = lastThrowAt + THROW_COOLDOWN_MS - performance.now()
    if (left <= 0) {
      setCooling(false)
      return
    }
    setCooling(true)
    const timer = window.setTimeout(() => setCooling(false), Math.ceil(left) + 8)
    return () => clearTimeout(timer)
  }, [lastThrowAt])
  return cooling
}

export function ThrowMenu({ v, to, send, close }: {
  v: ClientSnapshot; to: number; send: Send; close: () => void
}) {
  const cooling = useThrowCooldown(v.localLastThrowAt)
  return (
    <div className="throw-menu" role="group" aria-label="丢道具">
      <div role="status">{cooling ? '稍候…' : '丢道具'}</div>
      <div className="throw-strip">
        {THROW_ITEMS.map(item => (
          <button
            className="block"
            type="button"
            key={item}
            disabled={cooling}
            onClick={() => {
              close()
              send({ op: 'throwItem', to, item })
            }}
          >
            <img src={icon(item)} draggable={false} alt="" />
            {names[item]}
          </button>
        ))}
      </div>
    </div>
  )
}

export function ThrowEffect({ event, start, motion }: { event: ItemThrow; start: number; motion: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const { id, from, to, item } = event
  const heard = useRef<number>(undefined)
  useLayoutEffect(() => {
    const elapsed = performance.now() - start
    if (elapsed > flight || heard.current === id) return
    const impact = () => {
      heard.current = id
      if (item === 'chip') play('chip')
      else if (item === 'bomb') play('boom')
      else if (item === 'heart' || item === 'flower') play('pop')
      else play('splat')
    }
    if (!motion) return impact()
    if (elapsed < 100) play('toss')
    const timer = setTimeout(impact, flight - elapsed)
    return () => clearTimeout(timer)
  }, [id, start, item, motion])
  useLayoutEffect(() => {
    const sprite = new Image()
    sprite.src = icon(item)
    return animateThrow(canvas.current!, sprite, id, from, to, item, start, motion)
  }, [id, from, to, item, start, motion])
  return <canvas className="throw-effect" data-item={item} data-throw-id={id} ref={canvas} aria-hidden="true" />
}
