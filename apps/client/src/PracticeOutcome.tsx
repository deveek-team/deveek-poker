import { useEffect, useLayoutEffect, useRef } from 'react'
import { RotateCcw, Trophy, Undo2, X } from 'lucide-react'
import { gsap } from 'gsap'
import { jokerOf, type PlayerView, type Snapshot } from '@deveek/protocol'
import { Avatar, fmt } from './common'
import { chipIcons } from './chips'
import './practice-outcome.css'

function PixelCrown() {
  return (
    <svg
      className="outcome-crown"
      viewBox="0 0 32 22"
      role="img"
      aria-label="冠军皇冠"
      shapeRendering="crispEdges"
    >
      {/* Crisp dark pixel outline */}
      <path
        d="M4 19h24v2H4zM3 7h3v3h2v2h2V8h2V4h2V2h4v2h2v4h2v4h2v-2h2V7h3v12H3z"
        fill="#1e1204"
      />
      {/* Warm gold body */}
      <path
        d="M5 18h22v1H5zM4 9h2v3h3v2h2V9h2V5h2V3h2v2h2v4h2v5h3v-2h2V9h2v9H4z"
        fill="#f7b32b"
      />
      {/* Upper bevel highlights */}
      <rect x="15" y="4" width="2" height="5" fill="#fff3a8" />
      <rect x="13" y="6" width="2" height="4" fill="#ffe169" />
      <rect x="5" y="10" width="1" height="5" fill="#ffe169" />
      <rect x="26" y="10" width="1" height="4" fill="#d48414" />
      {/* Crown band */}
      <rect x="5" y="15" width="22" height="3" fill="#d48414" />
      <rect x="5" y="15" width="22" height="1" fill="#ffe885" />
      {/* Pixel gems */}
      <rect x="14" y="12" width="4" height="3" fill="#ff4c40" />
      <rect x="15" y="12" width="1" height="1" fill="#ffb8b0" />
      <rect x="8" y="15" width="2" height="2" fill="#35bd86" />
      <rect x="22" y="15" width="2" height="2" fill="#52baff" />
    </svg>
  )
}

function DefeatCloud() {
  return (
    <svg
      className="outcome-cloud"
      viewBox="0 0 30 22"
      role="img"
      aria-label="挑战结束"
      shapeRendering="crispEdges"
    >
      <path
        d="M6 5h5V3h8v2h4v2h4v6h-2v2H5v-2H3V7h3z"
        fill="#131929"
      />
      <path
        d="M7 6h4V4h7v2h4v2h3v5H5V8h2z"
        fill="#53688c"
      />
      <rect x="8" y="5" width="7" height="2" fill="#7c96bf" />
      <rect x="9" y="16" width="2" height="3" fill="#78b7ff" className="rain-drop d1" />
      <rect x="15" y="17" width="2" height="4" fill="#a2d0ff" className="rain-drop d2" />
      <rect x="21" y="16" width="2" height="3" fill="#78b7ff" className="rain-drop d3" />
    </svg>
  )
}

const SPARK_COLORS = ['#ffda54', '#fff8d4', '#ff5a52', '#52f0b0', '#6de6ff', '#ff9d3b']
const CONFETTI_COLORS = ['#ffda54', '#ff5a52', '#4ef0b0', '#6de6ff', '#fff7d4', '#ff9800']
const CHIP_SPRITES = [chipIcons.gold, chipIcons.red, chipIcons.blue]

export function PracticeOutcome({
  v,
  self,
  outcome,
  motion,
  onRestart,
  onLeave,
  onClose,
}: {
  v: Snapshot
  self: PlayerView
  outcome: 'win' | 'loss'
  motion: boolean
  onRestart: () => void
  onLeave: () => void
  onClose: () => void
}) {
  const win = outcome === 'win'
  const activeBots = v.players.filter((p) => p.bot)
  const removedBots = v.eliminatedPlayers ?? []
  const bustedNowBots = activeBots.filter((b) => b.chips === 0)
  const eliminatedBots = [
    ...removedBots.map((b) => ({ id: b.id, name: b.name, joker: b.joker })),
    ...bustedNowBots.map((b) => ({ id: b.id, name: b.name, joker: b.joker })),
  ]
  const totalBots = removedBots.length + activeBots.length
  const eliminatedCount = eliminatedBots.length
  const fxRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (document.querySelector('dialog[open]')) return
      e.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  useLayoutEffect(() => {
    if (!motion) return
    const fx = fxRef.current
    const card = cardRef.current
    const ctx = gsap.context(() => {
      if (card) {
        gsap.from(card, {
          scale: win ? 0.8 : 0.9,
          y: win ? 24 : 14,
          opacity: 0,
          duration: win ? 0.52 : 0.36,
          ease: win ? 'back.out(1.55)' : 'power2.out',
          clearProps: 'transform,opacity',
        })
      }
      if (!win || !fx) return

      const spawnBurst = (xPct: number, yPct: number, delay: number) => {
        const group = document.createElement('div')
        group.className = 'victory-burst'
        group.style.left = `${xPct}%`
        group.style.top = `${yPct}%`
        const count = 16
        const sparks: HTMLSpanElement[] = []
        for (let i = 0; i < count; i++) {
          const sp = document.createElement('span')
          sp.className = i % 4 === 0 ? 'victory-spark is-star' : 'victory-spark'
          sp.style.background = SPARK_COLORS[(i + Math.round(xPct)) % SPARK_COLORS.length]
          group.appendChild(sp)
          sparks.push(sp)
        }
        fx.appendChild(group)
        const tl = gsap.timeline({
          delay,
          onComplete: () => group.remove(),
        })
        sparks.forEach((sp, i) => {
          const angle = (Math.PI * 2 * i) / count + ((i % 3) - 1) * 0.08
          const dist = 62 + (i % 4) * 26
          const dx = Math.cos(angle) * dist
          const dy = Math.sin(angle) * dist
          tl.fromTo(
            sp,
            { x: 0, y: 0, scale: 0.4, opacity: 1 },
            {
              x: dx,
              y: dy + 28,
              scale: i % 4 === 0 ? 1.25 : 0.25,
              opacity: 0,
              duration: 0.85 + (i % 3) * 0.14,
              ease: 'power2.out',
            },
            0,
          )
        })
      }

      // Opening triple firework salute
      spawnBurst(20, 26, 0.06)
      spawnBurst(80, 24, 0.28)
      spawnBurst(50, 16, 0.52)

      // Gentle ambient fireworks while the victory card remains open
      const spots: readonly [number, number][] = [
        [15, 34],
        [85, 32],
        [30, 18],
        [72, 20],
      ]
      let cursor = 0
      const periodic = gsap.delayedCall(2.1, function tick() {
        const [x, y] = spots[cursor++ % spots.length]
        spawnBurst(x, y, 0)
        periodic.restart(true)
      })

      // Falling golden confetti, pixel stars & spinning mini poker chips
      const fallers: HTMLElement[] = []
      const count = 26
      for (let i = 0; i < count; i++) {
        const isChip = i % 5 === 0
        let el: HTMLElement
        if (isChip) {
          const img = document.createElement('img')
          img.src = CHIP_SPRITES[Math.floor(i / 5) % CHIP_SPRITES.length]
          img.alt = ''
          img.className = 'victory-faller is-chip'
          el = img
        } else {
          const span = document.createElement('span')
          span.className = i % 3 === 0 ? 'victory-faller is-star' : 'victory-faller is-tile'
          span.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length]
          el = span
        }
        el.style.left = `${(i * 37 + 7) % 94 + 3}%`
        fx.appendChild(el)
        fallers.push(el)

        const fallDuration = 3.2 + (i % 5) * 0.55
        const startDelay = (i % 9) * 0.22
        const sway = (i % 2 === 0 ? 1 : -1) * (18 + (i % 4) * 10)
        gsap.fromTo(
          el,
          { y: -36, x: 0, rotation: 0, opacity: 0 },
          {
            y: '112dvh',
            x: sway,
            rotation: (i % 2 === 0 ? 1 : -1) * (240 + (i % 3) * 120),
            keyframes: [
              { opacity: 1, duration: fallDuration * 0.12 },
              { opacity: 1, duration: fallDuration * 0.72 },
              { opacity: 0, duration: fallDuration * 0.16 },
            ],
            duration: fallDuration,
            delay: startDelay,
            ease: 'none',
            repeat: -1,
          },
        )
      }

      return () => {
        periodic.kill()
        fallers.forEach((el) => el.remove())
      }
    })
    return () => {
      ctx.revert()
      if (fx) fx.innerHTML = ''
    }
  }, [motion, win])

  return (
    <div
      className={'practice-outcome ' + (win ? 'is-victory' : 'is-defeat')}
      role="dialog"
      aria-modal="true"
      aria-labelledby="practice-outcome-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="outcome-backdrop" aria-hidden="true" />
      {win && <div className="outcome-rays" aria-hidden="true" />}
      {win && <div className="victory-fx" ref={fxRef} aria-hidden="true" />}

      <div
        className={'outcome-card ' + (win ? 'is-victory' : 'is-defeat')}
        ref={cardRef}
      >
        {win && <div className="outcome-sheen" aria-hidden="true" />}
        <button
          type="button"
          className="outcome-close"
          aria-label="查看牌桌"
          title="查看牌桌"
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </button>

        <div className="outcome-crest">
          {win ? <PixelCrown /> : <DefeatCloud />}
          <div className="outcome-avatar-frame">
            {win && <div className="outcome-halo" aria-hidden="true" />}
            <Avatar id={self.joker} />
            {win && (
              <div className="outcome-stars" aria-hidden="true">
                <i className="s1" />
                <i className="s2" />
                <i className="s3" />
                <i className="s4" />
              </div>
            )}
          </div>
        </div>

        <div className="outcome-main">
          <span className="outcome-kicker">
            {win && <Trophy aria-hidden="true" />}
            {v.rules.mode === 'skills'
              ? (win ? '超级练习 · 清台大捷' : '超级练习 · 挑战结束')
              : (win ? '单人练习 · 清台大捷' : '单人练习 · 挑战结束')}
          </span>
          <h2 id="practice-outcome-title">
            {win ? '清台胜利！' : '你的筹码已输光'}
          </h2>
          <p className="outcome-sub">
            {win
              ? `你赢光了全部 ${totalBots} 位陪练的筹码`
              : '本模式不可补充筹码，重开一局再战'}
          </p>

          <div className="outcome-stats" role="group" aria-label="对局统计">
            {win && (
              <div className="outcome-stat">
                <span>总筹码</span>
                <strong className="is-chips">
                  <img src={chipIcons.gold} alt="" />
                  {fmt(self.chips)}
                </strong>
              </div>
            )}
            <div className="outcome-stat">
              <span>淘汰陪练</span>
              <strong>
                {win ? `${eliminatedCount} 位` : `${eliminatedCount} / ${totalBots}`}
              </strong>
            </div>
            <div className="outcome-stat">
              <span>{win ? '总手数' : '坚持手数'}</span>
              <strong>{v.hand} 手</strong>
            </div>
          </div>

          {win && eliminatedBots.length > 0 && (
            <div className="outcome-defeated" aria-label="已淘汰陪练">
              {eliminatedBots.map((bot) => (
                <div
                  className="outcome-rival"
                  key={bot.id}
                  title={`${bot.name} · ${jokerOf(bot.joker).name}（已淘汰）`}
                >
                  <Avatar id={bot.joker} />
                  <span>{bot.name}</span>
                </div>
              ))}
            </div>
          )}

          <div className="outcome-actions">
            <button type="button" className="block slate" onClick={onLeave}>
              <Undo2 aria-hidden="true" />
              返回大厅
            </button>
            <button
              type="button"
              className={'block ' + (win ? 'green' : 'red')}
              onClick={onRestart}
            >
              <RotateCcw aria-hidden="true" />
              重开一局
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
