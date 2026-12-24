import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { THROW_ITEMS, type ItemThrow, type ThrowItem } from '@deveek/protocol'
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

export function ThrowMenu({ v, to, send, close }: {
  v: ClientSnapshot; to: number; send: Send; close: () => void
}) {
  const strip = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(0)
  function scroll(direction: number) {
    const el = strip.current!
    el.scrollBy({ left: direction * el.clientWidth, behavior: el.closest('.still') ? 'instant' : 'smooth' })
  }
  return (
    <div className="throw-menu" role="group" aria-label="丢道具">
      <div className="throw-heading">
        <span role="status">{v.itemThrow ? '道具动画中…' : '丢道具'}</span>
        <button aria-label="上一组道具" title="上一组道具" disabled={page === 0} onClick={() => scroll(-1)}><ChevronLeft /></button>
        <span>{page + 1} / 2</span>
        <button aria-label="下一组道具" title="下一组道具" disabled={page === 1} onClick={() => scroll(1)}><ChevronRight /></button>
      </div>
      <div className="throw-strip" ref={strip} onScroll={({ currentTarget: el }) => setPage(Math.round(el.scrollLeft / el.clientWidth))}>
        {THROW_ITEMS.map(item => (
        <button className="block" type="button" key={item} disabled={!!v.itemThrow}
          title={item === 'chip' ? '丢筹码（不扣筹码）' : '丢' + names[item]}
          onClick={() => {
            close()
            send({ op: 'throwItem', to, item })
          }}>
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
  const { from, to, item } = event
  const heard = useRef<number>(undefined)
  useLayoutEffect(() => {
    const elapsed = performance.now() - start
    if (elapsed > flight || heard.current === start) return
    const impact = () => {
      heard.current = start
      if (item === 'chip') play('chip')
      else if (item === 'bomb') play('boom')
      else if (item === 'heart' || item === 'flower') play('pop')
      else play('splat')
    }
    if (!motion) return impact()
    if (elapsed < 100) play('toss')
    const timer = setTimeout(impact, flight - elapsed)
    return () => clearTimeout(timer)
  }, [start, item, motion])
  useLayoutEffect(() => {
    const sprite = new Image()
    sprite.src = icon(item)
    return animateThrow(canvas.current!, sprite, from, to, item, start, motion)
  }, [from, to, item, start, motion])
  return <canvas className="throw-effect" data-item={item} ref={canvas} aria-hidden="true" />
}
