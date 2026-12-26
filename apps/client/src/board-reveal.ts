import { gsap } from 'gsap'
import { TABLE_TIMING_MS, type BoardRevealStyle, type Card } from '@deveek/protocol'
import { cardFaceMarkup } from './PlayingCard'
import { play } from './sound'

export const GAP_SECONDS = TABLE_TIMING_MS.gap / 1000

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)
const easeInCubic = (t: number) => t * t * t
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const easeOutQuart = (t: number) => 1 - Math.pow(1 - t, 4)
const easeInExpo = (t: number) => (t === 0 ? 0 : Math.pow(2, 10 * t - 10))
const easeOutBack = (t: number, s = 1.55) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2)
const seg = (t: number, start: number, dur: number) => clamp01((t - start) / Math.max(1, dur))

function cleanupCard(card: HTMLElement) {
  gsap.killTweensOf(card)
  card.style.transform = ''
  card.style.filter = ''
  card.style.zIndex = ''
  card.querySelectorAll('.reveal-fx').forEach((n) => n.remove())
  const face = card.querySelector<HTMLElement>('.face')
  const back = card.querySelector<HTMLElement>('.back')
  if (face) {
    gsap.killTweensOf(face)
    face.style.transform = ''
    face.style.opacity = ''
    face.style.filter = ''
    face.style.zIndex = ''
    face.style.visibility = ''
  }
  if (back) {
    gsap.killTweensOf(back)
    back.style.transform = ''
    back.style.opacity = ''
    back.style.zIndex = ''
    back.style.visibility = ''
  }
}

export function settleBoardDom(board: HTMLElement | null) {
  if (!board) return
  gsap.killTweensOf(board)
  board.style.transform = ''
  board.querySelectorAll('.board-fx-layer').forEach((n) => n.remove())
  const cards = Array.from(board.querySelectorAll<HTMLElement>('.board-card'))
  for (const card of cards) cleanupCard(card)
}

function makeFx(parent: HTMLElement, className: string) {
  const el = document.createElement('div')
  el.className = 'reveal-fx ' + className
  parent.appendChild(el)
  return el
}

function makeSheen(card: HTMLElement) {
  const bar = makeFx(card, 'rv-sheen')
  const inner = document.createElement('i')
  bar.appendChild(inner)
  return inner
}

function driveSheen(sheen: HTMLElement, p: number) {
  const c = clamp01(p)
  if (c <= 0 || c >= 1) {
    sheen.style.opacity = '0'
    return
  }
  sheen.style.opacity = String(Math.sin(c * Math.PI) * 0.9)
  sheen.style.left = `${lerp(-125, 135, c)}%`
}

function spawnSparks(card: HTMLElement, colors: string[], count: number, spread = 34) {
  const out: { el: HTMLElement; dx: number; dy: number }[] = []
  for (let i = 0; i < count; i++) {
    const el = makeFx(card, 'rv-spark')
    const a = (Math.PI * 2 * i) / count + (i % 2 ? 0.35 : -0.2)
    const dist = spread * (0.65 + (i % 3) * 0.25)
    el.style.background = colors[i % colors.length]
    el.style.opacity = '0'
    out.push({ el, dx: Math.cos(a) * dist, dy: Math.sin(a) * dist - 6 })
  }
  return out
}

function spawnStars(card: HTMLElement, positions: [string, string, string][]) {
  return positions.map(([lx, ly, color]) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('class', 'reveal-fx rv-star')
    svg.setAttribute('viewBox', '0 0 10 10')
    svg.style.left = lx
    svg.style.top = ly
    svg.style.opacity = '0'
    svg.innerHTML = `<path fill="${color}" d="M4 0h2v4h4v2H6v4H4V6H0V4h4z"/>`
    card.appendChild(svg)
    return svg
  })
}

function revealOffsetMs(style: BoardRevealStyle, street: 'flop' | 'turn' | 'river', localIndex: number): number {
  if (style === 'dealer') {
    if (street === 'flop') return 120 + localIndex * 240 + 288
    if (street === 'turn') return 781
    return 1520
  }
  if (style === 'slam') {
    if (street === 'flop') return localIndex * 240 + 340
    if (street === 'turn') return 877
    return 1345
  }
  if (style === 'joker') {
    if (street === 'flop') return (localIndex === 1 ? 460 : 660) + 243
    if (street === 'turn') return 940
    return 1360
  }
  if (style === 'katana') {
    if (street === 'flop') return 390 + localIndex * 150 + 168
    if (street === 'turn') return 845
    return 1369
  }
  // arcade
  if (street === 'flop') return localIndex * 210 + 360
  if (street === 'turn') return 769
  return 1480
}

function lastRevealOffsetMs(style: BoardRevealStyle, street: 'flop' | 'turn' | 'river'): number {
  if (street !== 'flop') return revealOffsetMs(style, street, 0)
  return Math.max(
    revealOffsetMs(style, 'flop', 0),
    revealOffsetMs(style, 'flop', 1),
    revealOffsetMs(style, 'flop', 2),
  )
}

interface CardNodes {
  slot: number
  el: HTMLElement
  face: HTMLElement
  back: HTMLElement
  skip: boolean
}

function buildStreetRunner(
  board: HTMLElement,
  allCards: HTMLElement[],
  nodes: CardNodes[],
  style: BoardRevealStyle,
  street: 'flop' | 'turn' | 'river',
  boardCodes: readonly Card[],
  onReveal: (slot: number) => void,
) {
  const sheens = nodes.map((n) => makeSheen(n.el))
  const revealed = new Set<number>()
  const showFace = (n: CardNodes) => {
    if (!revealed.has(n.slot)) {
      revealed.add(n.slot)
      onReveal(n.slot)
    }
    n.back.style.visibility = 'hidden'
    n.face.style.visibility = 'visible'
  }
  const promoteSheen = (idx: number, t: number, startMs: number) => {
    const n = nodes[idx]
    const p = seg(t, startMs, 360)
    if (p > 0) showFace(n)
    else {
      n.face.style.visibility = 'visible'
      n.back.style.visibility = 'hidden'
    }
    n.el.style.transform = p > 0 && p < 1 ? `scale(${1 + Math.sin(p * Math.PI) * 0.04})` : ''
    driveSheen(sheens[idx], p)
  }

  // ------------------------------------------------------------------
  // 1. 荷官搓翻 (dealer)
  // ------------------------------------------------------------------
  if (style === 'dealer') {
    if (street === 'flop') {
      const flipped = [false, false, false]
      return {
        update(t: number) {
          nodes.forEach((n, i) => {
            const start = 120 + i * 240
            if (n.skip) {
              promoteSheen(i, t, start + 260)
              return
            }
            const fp = seg(t, start, 640)
            const lift = -Math.sin(fp * Math.PI) * 14
            const sc = 1 + Math.sin(fp * Math.PI) * 0.08
            const rot = Math.sin(fp * Math.PI) * 5
            n.el.style.transform = `translate3d(0, ${lift}px, 0) rotateZ(${rot}deg) scale(${sc})`
            if (fp <= 0) {
              n.back.style.visibility = 'visible'
              n.back.style.transform = ''
              n.face.style.visibility = 'hidden'
            } else if (fp < 0.45) {
              n.back.style.visibility = 'visible'
              n.back.style.transform = `rotateY(${easeInCubic(fp / 0.45) * 90}deg)`
              n.face.style.visibility = 'hidden'
            } else {
              if (!flipped[i]) {
                flipped[i] = true
                play('flip', 0.96 + i * 0.06, 0.492)
              }
              showFace(n)
              n.face.style.transform = `rotateY(${lerp(-90, 0, easeOutBack((fp - 0.45) / 0.55, 1.2))}deg)`
              driveSheen(sheens[i], seg(t, start + 300, 340))
            }
          })
        },
        finish() {
          nodes.forEach((n) => cleanupCard(n.el))
        },
      }
    }
    if (street === 'turn') {
      const n = nodes[0]
      let lifted = false
      let flipped = false
      return {
        update(t: number) {
          if (n.skip) {
            promoteSheen(0, t, 760)
            return
          }
          n.el.style.zIndex = '6'
          const nudge = seg(t, 80, 260)
          const fp = seg(t, 420, 820)
          if (!lifted && t >= 420) {
            lifted = true
            play('reveal-lift', 1.12, 0.72)
          }
          const y = Math.sin(nudge * Math.PI) * 5 - Math.sin(fp * Math.PI) * 18
          const rot = -Math.sin(nudge * Math.PI) * 4 + Math.sin(fp * Math.PI) * 7
          const sc = 1 + Math.sin(fp * Math.PI) * 0.1
          n.el.style.transform = `translate3d(0, ${y}px, 0) rotateZ(${rot}deg) scale(${sc})`
          if (fp <= 0) {
            n.back.style.visibility = 'visible'
            n.face.style.visibility = 'hidden'
          } else if (fp < 0.44) {
            n.back.style.visibility = 'visible'
            n.back.style.transform = `rotateY(${easeInCubic(fp / 0.44) * 90}deg)`
            n.face.style.visibility = 'hidden'
          } else {
            if (!flipped) {
              flipped = true
              play('flip', 1.05, 0.512)
            }
            showFace(n)
            n.face.style.transform = `rotateY(${lerp(-90, 0, easeOutBack((fp - 0.44) / 0.56, 1.3))}deg)`
            driveSheen(sheens[0], seg(t, 800, 380))
          }
        },
        finish() {
          cleanupCard(n.el)
        },
      }
    }
    // River: Slow Corner Squeeze
    const n = nodes[0]
    const crease = makeFx(n.el, 'rv-crease')
    let rubbed = false
    let snapped = false
    return {
      update(t: number) {
        if (n.skip) {
          promoteSheen(0, t, 1480)
          return
        }
        n.el.style.zIndex = '8'
        n.face.style.zIndex = '2'
        n.back.style.zIndex = '4'
        const lift = easeOutCubic(seg(t, 60, 260))
        const peel = easeInOutCubic(seg(t, 420, 920))
        if (!rubbed && t >= 420) {
          rubbed = true
          play('reveal-squeeze')
        }
        const trP = seg(t, 800, 720)
        const tremor = trP > 0 && t < 1520 ? Math.sin(t * 0.085) * 1.15 * Math.sin(trP * Math.PI) : 0
        const snap = seg(t, 1520, 440)
        const y = -7 * lift * (1 - easeOutCubic(snap))
        const sc = snap > 0 ? lerp(1.1, 1, easeOutBack(snap, 1.2)) : lerp(1, 1.08, lift)
        n.el.style.transform = `translate3d(${tremor}px, ${y}px, 0) scale(${sc})`
        if (snap <= 0) {
          if (peel > 0.02) {
            if (!revealed.has(n.slot)) {
              revealed.add(n.slot)
              onReveal(n.slot)
            }
            n.face.style.visibility = 'visible'
          } else {
            n.face.style.visibility = 'hidden'
          }
          n.back.style.visibility = 'visible'
          n.back.style.opacity = '1'
          n.back.style.transform = `translate3d(${peel * 38}%, ${peel * 34}%, 4px) rotateZ(${peel * 14}deg) rotateY(${-peel * 16}deg) rotateX(${peel * 10}deg)`
          crease.style.opacity = String(peel * 0.9)
        } else {
          if (!snapped) {
            snapped = true
            play('reveal-snap', 1.02)
          }
          showFace(n)
          const fly = easeOutQuart(snap)
          n.back.style.transform = `translate3d(${lerp(38, 125, fly)}%, ${lerp(34, 82, fly)}%, 8px) rotateZ(${lerp(14, 34, fly)}deg)`
          n.back.style.opacity = String(clamp01(1 - fly * 1.55))
          n.back.style.visibility = fly > 0.72 ? 'hidden' : 'visible'
          crease.style.opacity = String(clamp01(1 - fly * 3))
          driveSheen(sheens[0], seg(t, 1540, 380))
        }
      },
      finish() {
        cleanupCard(n.el)
      },
    }
  }

  // ------------------------------------------------------------------
  // 2. 重锤落印 (slam)
  // ------------------------------------------------------------------
  if (style === 'slam') {
    if (street === 'flop') {
      const rings = nodes.map((n) => (n.skip ? null : makeFx(n.el, 'rv-ring')))
      const lifted = [false, false, false]
      const slammed = [false, false, false]
      return {
        update(t: number) {
          nodes.forEach((n, i) => {
            const start = i * 240
            if (n.skip) {
              promoteSheen(i, t, start + 340)
              return
            }
            n.el.style.zIndex = String(5 + i)
            const rise = easeOutCubic(seg(t, start, 210))
            const drop = easeInCubic(seg(t, start + 210, 250))
            const land = seg(t, start + 460, 400)
            if (t >= start && !lifted[i]) {
              lifted[i] = true
              play('reveal-lift', 1.0 + i * 0.08, 0.72)
            }
            const peak = -30 - i * 2
            const y = t < start + 210 ? lerp(0, peak, rise) : lerp(peak, 0, drop)
            let sx = t < start + 210 ? lerp(1, 1.3, rise) : lerp(1.3, 1, drop)
            let sy = sx
            if (drop >= 1) {
              if (!slammed[i]) {
                slammed[i] = true
                play('reveal-slam', 0.94 + i * 0.06, 0.92 + i * 0.06)
              }
              const sq = Math.sin(clamp01(land * 2.3) * Math.PI) * (1 - land)
              sx = 1 + sq * 0.15
              sy = 1 - sq * 0.13
            }
            n.el.style.transform = `translate3d(0, ${y}px, 0) scale(${sx}, ${sy})`
            if (drop <= 0) {
              n.back.style.visibility = 'visible'
              n.back.style.transform = `rotateX(${-14 * rise}deg)`
              n.face.style.visibility = 'hidden'
            } else if (drop < 0.52) {
              n.back.style.visibility = 'visible'
              n.back.style.transform = `rotateX(${lerp(-14, 90, drop / 0.52)}deg)`
              n.face.style.visibility = 'hidden'
            } else {
              showFace(n)
              n.face.style.transform = `rotateX(${lerp(-90, 0, (drop - 0.52) / 0.48)}deg)`
            }
            const ring = rings[i]
            if (ring) {
              if (land > 0 && land < 1) {
                const rp = easeOutCubic(land)
                ring.style.opacity = String((1 - rp) * 0.92)
                ring.style.transform = `scale(${lerp(1, 1.32, rp)})`
              } else {
                ring.style.opacity = '0'
              }
            }
          })
        },
        finish() {
          nodes.forEach((n) => cleanupCard(n.el))
        },
      }
    }
    if (street === 'turn') {
      const n = nodes[0]
      const r1 = n.skip ? null : makeFx(n.el, 'rv-ring')
      const r2 = n.skip ? null : makeFx(n.el, 'rv-ring rv-ring-warm')
      let lifted = false
      let slammed = false
      return {
        update(t: number) {
          if (n.skip) {
            promoteSheen(0, t, 870)
            return
          }
          n.el.style.zIndex = '8'
          const crouch = seg(t, 40, 140)
          const rise = easeOutCubic(seg(t, 180, 360))
          if (!lifted && t >= 180) {
            lifted = true
            play('reveal-lift', 1.0)
          }
          const drop = easeInCubic(seg(t, 700, 340))
          const land = seg(t, 1040, 420)
          let y: number
          let sx: number
          let sy: number
          if (t < 180) {
            const c = Math.sin(crouch * Math.PI)
            y = c * 4
            sx = 1 + c * 0.08
            sy = 1 - c * 0.08
          } else if (t < 700) {
            y = lerp(0, -32, rise)
            sx = sy = lerp(1, 1.34, rise)
          } else {
            y = lerp(-32, 0, drop)
            sx = sy = lerp(1.34, 1, drop)
          }
          if (drop >= 1) {
            if (!slammed) {
              slammed = true
              play('reveal-slam', 0.98, 1.04)
            }
            const sq = Math.sin(clamp01(land * 2.4) * Math.PI) * (1 - land)
            sx = 1 + sq * 0.16
            sy = 1 - sq * 0.14
            board.style.transform = `translate3d(0, ${Math.sin(land * Math.PI * 5) * (1 - land) * 3}px, 0)`
          } else {
            board.style.transform = ''
          }
          n.el.style.transform = `translate3d(0, ${y}px, 0) scale(${sx}, ${sy})`
          if (drop <= 0) {
            n.back.style.visibility = 'visible'
            n.back.style.transform = `rotateX(${-18 * easeOutCubic(seg(t, 360, 300))}deg)`
            n.face.style.visibility = 'hidden'
          } else if (drop < 0.52) {
            n.back.style.visibility = 'visible'
            n.back.style.transform = `rotateX(${lerp(-18, 90, drop / 0.52)}deg)`
            n.face.style.visibility = 'hidden'
          } else {
            showFace(n)
            n.face.style.transform = `rotateX(${lerp(-90, 0, (drop - 0.52) / 0.48)}deg)`
          }
          if (r1 && r2) {
            if (land > 0 && land < 1) {
              const p1 = easeOutCubic(land)
              const p2 = easeOutCubic(clamp01((land - 0.12) / 0.88))
              r1.style.opacity = String((1 - p1) * 0.92)
              r1.style.transform = `scale(${lerp(1, 1.34, p1)})`
              r2.style.opacity = String((1 - p2) * 0.68)
              r2.style.transform = `scale(${lerp(1, 1.48, p2)})`
            } else {
              r1.style.opacity = '0'
              r2.style.opacity = '0'
            }
          }
        },
        finish() {
          board.style.transform = ''
          cleanupCard(n.el)
        },
      }
    }
    // River: Charged Guillotine Boss Slam
    const n = nodes[0]
    const chargeEl = n.skip ? null : makeFx(n.el, 'rv-charge')
    const ringEl = n.skip ? null : makeFx(n.el, 'rv-ring rv-ring-thick')
    const flashEl = n.skip ? null : makeFx(n.el, 'rv-flash')
    const sparks = n.skip ? [] : spawnSparks(n.el, ['#ffda54', '#ff6944', '#fff7df', '#ff9800'], 8, 42)
    let lifted = false
    let charged = false
    let slammed = false
    return {
      update(t: number) {
        if (n.skip) {
          promoteSheen(0, t, 1420)
          return
        }
        n.el.style.zIndex = '9'
        const rise = easeOutCubic(seg(t, 60, 320))
        if (!lifted && t >= 60) {
          lifted = true
          play('reveal-lift', 0.92)
        }
        const charge = seg(t, 360, 860)
        if (!charged && t >= 380) {
          charged = true
          play('reveal-charge')
        }
        const slam = easeInExpo(seg(t, 1220, 250))
        const land = seg(t, 1470, 490)
        let y = t < 1220 ? lerp(0, -34, rise) : lerp(-34, 0, slam)
        let sx = t < 1220 ? lerp(1, 1.36, rise) : lerp(1.36, 1, slam)
        let sy = sx
        let jx = 0
        let jy = 0
        if (charge > 0 && t < 1220) {
          const amp = 0.8 + charge * 2.5
          jx = Math.sin(t * 0.14) * amp
          jy = Math.cos(t * 0.19) * amp * 0.6
          const pulse = (charge * 2.3) % 1
          if (chargeEl) {
            chargeEl.style.opacity = String(Math.sin(pulse * Math.PI) * 0.94)
            chargeEl.style.transform = `scale(${lerp(1.52, 1.04, pulse)})`
          }
        } else if (chargeEl) {
          chargeEl.style.opacity = '0'
        }
        if (slam >= 1) {
          if (!slammed) {
            slammed = true
            play('reveal-boss', 1.0, 1.04)
          }
          const sq = Math.sin(clamp01(land * 2.5) * Math.PI) * (1 - land)
          sx = 1 + sq * 0.18
          sy = 1 - sq * 0.15
          const rec = Math.sin(land * Math.PI * 6) * (1 - land) * 4.5
          board.style.transform = `translate3d(${rec * 0.35}px, ${rec}px, 0)`
        } else {
          board.style.transform = ''
        }
        n.el.style.transform = `translate3d(${jx}px, ${y + jy}px, 0) scale(${sx}, ${sy})`
        if (slam <= 0) {
          n.back.style.visibility = 'visible'
          n.back.style.transform = `rotateX(${-24 * easeInOutCubic(charge)}deg)`
          n.face.style.visibility = 'hidden'
        } else if (slam < 0.5) {
          n.back.style.visibility = 'visible'
          n.back.style.transform = `rotateX(${lerp(-24, 90, slam / 0.5)}deg)`
          n.face.style.visibility = 'hidden'
        } else {
          showFace(n)
          n.face.style.transform = `rotateX(${lerp(-90, 0, (slam - 0.5) / 0.5)}deg)`
        }
        if (land > 0 && land < 1) {
          if (flashEl) flashEl.style.opacity = String(clamp01(1 - land * 5) * 0.74)
          const rp = easeOutQuart(land)
          if (ringEl) {
            ringEl.style.opacity = String((1 - rp) * 0.95)
            ringEl.style.transform = `scale(${lerp(1, 1.5, rp)})`
          }
          sparks.forEach((p) => {
            p.el.style.opacity = String(clamp01(1 - rp * 1.15))
            p.el.style.transform = `translate3d(${p.dx * rp}px, ${p.dy * rp}px, 0) scale(${lerp(1.2, 0.3, rp)})`
          })
          driveSheen(sheens[0], seg(t, 1500, 360))
        } else {
          if (flashEl) flashEl.style.opacity = '0'
          if (ringEl) ringEl.style.opacity = '0'
          sparks.forEach((p) => { p.el.style.opacity = '0' })
        }
      },
      finish() {
        board.style.transform = ''
        cleanupCard(n.el)
      },
    }
  }

  // ------------------------------------------------------------------
  // 3. 小丑戏法 (joker)
  // ------------------------------------------------------------------
  if (style === 'joker') {
    if (street === 'flop') {
      const stars = nodes.map((n) =>
        n.skip ? [] : spawnStars(n.el, [['-4px', '-4px', '#ffda54'], ['calc(100% - 6px)', 'calc(100% - 6px)', '#98f5d0']]),
      )
      let fanned = false
      const fired = [false, false, false]
      return {
        update(t: number) {
          if (!fanned && t >= 60 && nodes.some((n) => !n.skip)) {
            fanned = true
            play('reveal-fan')
          }
          const lift = easeOutBack(seg(t, 60, 360), 1.3)
          nodes.forEach((n, i) => {
            const fStart = i === 1 ? 460 : 660
            if (n.skip) {
              promoteSheen(i, t, fStart + 240)
              return
            }
            n.el.style.zIndex = i === 1 ? '6' : '4'
            const fp = seg(t, fStart, 540)
            const settle = easeOutCubic(seg(t, fStart + 220, 440))
            const fanY = (i === 1 ? -22 : -13) * lift * (1 - settle)
            const rot = (i - 1) * 13 * lift * (1 - settle)
            const sc = 1 + 0.08 * lift * (1 - settle) + Math.sin(fp * Math.PI) * 0.06
            n.el.style.transform = `translate3d(0, ${fanY}px, 0) rotateZ(${rot}deg) scale(${sc})`
            if (fp <= 0) {
              n.back.style.visibility = 'visible'
              n.face.style.visibility = 'hidden'
            } else if (fp < 0.45) {
              n.back.style.visibility = 'visible'
              n.back.style.transform = `rotateY(${easeInCubic(fp / 0.45) * 90}deg)`
              n.face.style.visibility = 'hidden'
            } else {
              if (!fired[i]) {
                fired[i] = true
                play('reveal-magic', i === 1 ? 1 : 1.12, 0.86)
              }
              showFace(n)
              n.face.style.transform = `rotateY(${lerp(-90, 0, easeOutBack((fp - 0.45) / 0.55, 1.2))}deg)`
              const sp = seg(t, fStart + 240, 460)
              stars[i].forEach((st, idx) => {
                const a = Math.sin(sp * Math.PI)
                st.style.opacity = String(a)
                st.style.transform = `scale(${0.5 + a * 0.9}) rotate(${(idx ? -45 : 45) * sp}deg)`
              })
            }
          })
        },
        finish() {
          nodes.forEach((n) => cleanupCard(n.el))
        },
      }
    }
    if (street === 'turn') {
      const n = nodes[0]
      const stars = n.skip
        ? []
        : spawnStars(n.el, [['-6px', '10%', '#ffda54'], ['calc(100% - 4px)', '15%', '#ffaddf'], ['calc(50% - 5px)', '-8px', '#98f5d0']])
      let whir = false
      let fired = false
      return {
        update(t: number) {
          if (n.skip) {
            promoteSheen(0, t, 900)
            return
          }
          n.el.style.zIndex = '8'
          const lift = easeOutCubic(seg(t, 40, 240))
          const spin = easeOutCubic(seg(t, 160, 960))
          if (!whir && t >= 160) {
            whir = true
            play('reveal-whir')
          }
          const land = easeOutBack(seg(t, 1100, 360), 1.3)
          const y = t < 1100 ? lerp(0, -22, lift) : lerp(-22, 0, land)
          const rot = t < 1100 ? lerp(0, -8, lift) : lerp(-8, 0, land)
          const sc = t < 1100 ? lerp(1, 1.13, lift) : lerp(1.13, 1, land)
          n.el.style.transform = `translate3d(0, ${y}px, 0) rotateZ(${rot}deg) scale(${sc})`
          const angle = spin * 540
          const mod = ((angle % 360) + 360) % 360
          if (angle < 450) {
            n.back.style.visibility = 'visible'
            n.face.style.visibility = 'hidden'
            n.back.style.transform = `rotateY(${mod < 90 ? mod : mod >= 270 ? mod - 360 : mod - 180}deg)`
          } else {
            if (!fired) {
              fired = true
              play('reveal-magic', 1.04)
            }
            showFace(n)
            n.face.style.transform = `rotateY(${mod - 180}deg)`
          }
          const sp = seg(t, 320, 900)
          stars.forEach((st, idx) => {
            const w = Math.sin(clamp01(sp * 1.4 - idx * 0.15) * Math.PI)
            st.style.opacity = String(w * 0.95)
            st.style.transform = `scale(${0.4 + w * 0.9}) rotate(${sp * 120}deg)`
          })
        },
        finish() {
          cleanupCard(n.el)
        },
      }
    }
    // River: Phantom Spin + Parry Flash
    const n = nodes[0]
    const g1 = n.skip ? null : makeFx(n.el, 'rv-ghost rv-ghost-cyan')
    const g2 = n.skip ? null : makeFx(n.el, 'rv-ghost rv-ghost-gold')
    const flashEl = n.skip ? null : makeFx(n.el, 'rv-flash')
    const stars = n.skip
      ? []
      : spawnStars(n.el, [['-7px', '-6px', '#ffda54'], ['calc(100% - 3px)', '-5px', '#7ef3ff'], ['-6px', 'calc(100% - 4px)', '#ffaddf'], ['calc(100% - 3px)', 'calc(100% - 4px)', '#ffda54']])
    let spun = false
    let flashed = false
    return {
      update(t: number) {
        if (n.skip) {
          promoteSheen(0, t, 1360)
          return
        }
        n.el.style.zIndex = '9'
        const lift = easeOutCubic(seg(t, 60, 280))
        const acc = seg(t, 280, 1080)
        if (!spun && t >= 290) {
          spun = true
          play('reveal-phantom')
        }
        const parry = seg(t, 1360, 140)
        const drop = easeOutBack(seg(t, 1480, 460), 1.25)
        const y = t < 1480 ? lerp(0, -24, lift) : lerp(-24, 0, drop)
        const sc = t < 1360 ? lerp(1, 1.13, lift) : t < 1480 ? 1.18 : lerp(1.18, 1, drop)
        n.el.style.transform = `translate3d(0, ${y}px, 0) scale(${sc})`
        if (t < 1360) {
          const mod = (((Math.pow(acc, 1.85) * 1080) % 360) + 360) % 360
          n.back.style.visibility = 'visible'
          n.face.style.visibility = 'hidden'
          n.back.style.transform = `rotateY(${mod < 90 ? mod : mod >= 270 ? mod - 360 : mod - 180}deg)`
          const ga = Math.sin(acc * Math.PI) * 13
          if (g1) {
            g1.style.opacity = String(acc * 0.72)
            g1.style.transform = `translate3d(${-ga}px, 0, -4px) scale(0.98)`
          }
          if (g2) {
            g2.style.opacity = String(acc * 0.72)
            g2.style.transform = `translate3d(${ga}px, 0, -4px) scale(0.98)`
          }
        } else {
          if (!flashed) {
            flashed = true
            play('reveal-parry')
          }
          if (g1) g1.style.opacity = '0'
          if (g2) g2.style.opacity = '0'
          showFace(n)
          n.face.style.transform = ''
          if (flashEl) flashEl.style.opacity = String(parry < 1 ? Math.sin((1 - parry) * Math.PI * 0.5) * 0.92 : 0)
          driveSheen(sheens[0], seg(t, 1460, 380))
        }
        stars.forEach((st, idx) => {
          if (t < 1360) {
            const o = acc * Math.PI * 3 + idx * (Math.PI / 2)
            const r = lerp(20, 5, acc)
            st.style.opacity = String(acc * 0.85)
            st.style.transform = `translate3d(${Math.cos(o) * r}px, ${Math.sin(o) * r}px, 0)`
          } else {
            const out = easeOutCubic(seg(t, 1360, 560))
            st.style.opacity = String((1 - out) * 0.95)
            st.style.transform = `translate3d(${(idx % 2 ? 1 : -1) * 13 * out}px, ${(idx < 2 ? -1 : 1) * 13 * out}px, 0) scale(${lerp(1.2, 0.3, out)})`
          }
        })
      },
      finish() {
        cleanupCard(n.el)
      },
    }
  }

  // ------------------------------------------------------------------
  // 4. 暗夜快切 (katana)
  // ------------------------------------------------------------------
  if (style === 'katana') {
    if (street === 'flop') {
      const fxLayer = document.createElement('div')
      fxLayer.className = 'board-fx-layer'
      const beam = document.createElement('div')
      beam.className = 'rv-blade'
      beam.style.top = '48%'
      beam.style.left = '-6%'
      beam.style.width = '36%'
      beam.style.opacity = '0'
      beam.style.transform = 'rotate(-5deg)'
      fxLayer.appendChild(beam)
      board.appendChild(fxLayer)
      let swept = false
      const cut = [false, false, false]
      return {
        update(t: number) {
          const coil = easeOutCubic(seg(t, 60, 260))
          const sw = seg(t, 340, 460)
          if (!swept && t >= 340 && nodes.some((n) => !n.skip)) {
            swept = true
            play('reveal-slash', 1.02)
          }
          if (sw > 0 && sw < 1) {
            beam.style.opacity = String(Math.sin(sw * Math.PI))
            beam.style.left = `${lerp(-8, 36, easeOutCubic(sw))}%`
          } else {
            beam.style.opacity = '0'
          }
          nodes.forEach((n, i) => {
            const hit = 390 + i * 150
            if (n.skip) {
              promoteSheen(i, t, hit + 160)
              return
            }
            const fp = seg(t, hit, 400)
            const sc = fp <= 0 ? lerp(1, 0.94, coil) : lerp(0.94, 1, easeOutQuart(fp))
            n.el.style.transform = `scale(${sc})`
            if (fp <= 0) {
              n.back.style.visibility = 'visible'
              n.face.style.visibility = 'hidden'
            } else if (fp < 0.42) {
              n.back.style.visibility = 'visible'
              n.back.style.transform = `rotate3d(1, 1, 0, ${easeInCubic(fp / 0.42) * 90}deg)`
              n.face.style.visibility = 'hidden'
            } else {
              if (!cut[i]) {
                cut[i] = true
                play('flip', 1.1 + i * 0.06, 0.384)
              }
              showFace(n)
              n.face.style.transform = `rotate3d(1, 1, 0, ${lerp(-90, 0, easeOutQuart((fp - 0.42) / 0.58))}deg)`
              driveSheen(sheens[i], seg(t, hit + 160, 320))
            }
          })
        },
        finish() {
          fxLayer.remove()
          nodes.forEach((n) => cleanupCard(n.el))
        },
      }
    }
    if (street === 'turn') {
      const n = nodes[0]
      const cutEl = n.skip ? null : makeFx(n.el, 'rv-blade rv-blade-turn')
      let slashed = false
      return {
        update(t: number) {
          if (n.skip) {
            promoteSheen(0, t, 840)
            return
          }
          n.el.style.zIndex = '8'
          const coil = easeOutCubic(seg(t, 80, 440))
          const sl = seg(t, 640, 260)
          const fp = seg(t, 670, 460)
          const sc = fp <= 0 ? lerp(1, 0.93, coil) : lerp(0.93, 1, easeOutQuart(fp))
          n.el.style.transform = `scale(${sc})`
          if (cutEl) {
            if (sl > 0 && sl < 1) {
              if (!slashed) {
                slashed = true
                play('reveal-slash', 1.12)
              }
              cutEl.style.opacity = String(Math.sin(sl * Math.PI))
              cutEl.style.transform = `rotate(-42deg) translateX(${lerp(-22, 22, sl)}px)`
            } else {
              cutEl.style.opacity = '0'
            }
          }
          if (fp <= 0) {
            n.back.style.visibility = 'visible'
            n.face.style.visibility = 'hidden'
          } else if (fp < 0.38) {
            n.back.style.visibility = 'visible'
            n.back.style.transform = `rotate3d(1, -1, 0, ${easeInCubic(fp / 0.38) * 90}deg)`
            n.face.style.visibility = 'hidden'
          } else {
            showFace(n)
            n.face.style.transform = `rotate3d(1, -1, 0, ${lerp(-90, 0, easeOutQuart((fp - 0.38) / 0.62))}deg)`
            driveSheen(sheens[0], seg(t, 840, 360))
          }
        },
        finish() {
          cleanupCard(n.el)
        },
      }
    }
    // River: Iaijutsu Flash
    const n = nodes[0]
    const line = n.skip ? null : makeFx(n.el, 'rv-line')
    const star = n.skip ? null : spawnStars(n.el, [['calc(50% - 5px)', 'calc(50% - 5px)', '#ffffff']])[0]
    const blade = n.skip ? null : makeFx(n.el, 'rv-blade rv-blade-river')
    let focused = false
    let flashed = false
    return {
      update(t: number) {
        if (n.skip) {
          promoteSheen(0, t, 1360)
          return
        }
        n.el.style.zIndex = '9'
        const foc = seg(t, 120, 1080)
        if (!focused && t >= 180) {
          focused = true
          play('reveal-focus')
        }
        const sl = seg(t, 1220, 260)
        const fp = seg(t, 1250, 340)
        const set = easeOutQuart(seg(t, 1520, 440))
        const dim = foc > 0 && t < 1250 ? lerp(1, 0.72, easeOutCubic(foc)) : lerp(0.72, 1, easeOutCubic(seg(t, 1250, 360)))
        for (let i = 0; i < 4; i++) {
          if (allCards[i]) allCards[i].style.filter = dim < 0.999 ? `brightness(${dim})` : ''
        }
        const sc = fp <= 0
          ? lerp(1, 0.92, foc)
          : fp < 0.35
            ? lerp(0.92, 1.07, easeOutCubic(fp / 0.35))
            : lerp(1.07, 1, set)
        n.el.style.transform = `scale(${sc})`
        if (foc > 0 && t < 1220) {
          const p = easeInOutCubic(foc)
          const sp = seg(t, 860, 360)
          if (line) {
            line.style.opacity = String(Math.sin(p * Math.PI) * 0.95)
            line.style.transform = `scaleX(${lerp(1.2, 0.12, p)})`
          }
          if (star) {
            star.style.opacity = String(Math.sin(sp * Math.PI))
            star.style.transform = `scale(${lerp(0.4, 2.2, Math.sin(sp * Math.PI))}) rotate(${sp * 90}deg)`
          }
        } else {
          if (line) line.style.opacity = '0'
          if (star) star.style.opacity = '0'
        }
        if (blade) {
          if (sl > 0 && sl < 1) {
            if (!flashed) {
              flashed = true
              play('reveal-flash', 1.0, 1.04)
            }
            blade.style.opacity = String(Math.sin(sl * Math.PI))
            blade.style.transform = `rotate(-35deg) translateX(${lerp(-30, 30, sl)}px)`
          } else {
            blade.style.opacity = '0'
          }
        }
        if (fp <= 0) {
          n.back.style.visibility = 'visible'
          n.face.style.visibility = 'hidden'
        } else if (fp < 0.35) {
          n.back.style.visibility = 'visible'
          n.back.style.transform = `rotate3d(1, 1, 0, ${easeInCubic(fp / 0.35) * 90}deg)`
          n.face.style.visibility = 'hidden'
        } else {
          showFace(n)
          n.face.style.transform = `rotate3d(1, 1, 0, ${lerp(-90, 0, easeOutQuart((fp - 0.35) / 0.65))}deg)`
          n.face.style.filter = `brightness(${lerp(1.36, 1, easeOutCubic(seg(t, 1360, 380)))})`
          driveSheen(sheens[0], seg(t, 1380, 420))
        }
      },
      finish() {
        for (let i = 0; i < 4; i++) if (allCards[i]) allCards[i].style.filter = ''
        cleanupCard(n.el)
      },
    }
  }

  // ------------------------------------------------------------------
  // 5. 弹跳街机 (arcade)
  // ------------------------------------------------------------------
  if (street === 'flop') {
    const hopped = [false, false, false]
    const landed = [false, false, false]
    return {
      update(t: number) {
        nodes.forEach((n, i) => {
          const st = i * 210
          if (n.skip) {
            promoteSheen(i, t, st + 360)
            return
          }
          const sq = seg(t, st, 120)
          const hop = seg(t, st + 120, 480)
          const bnc = seg(t, st + 600, 340)
          let y = 0
          let sx = 1
          let sy = 1
          if (t >= st && t < st + 120) {
            const c = Math.sin(sq * Math.PI)
            sx = 1 + c * 0.14
            sy = 1 - c * 0.18
            y = c * 5
          } else if (t >= st + 120 && t < st + 600) {
            if (!hopped[i]) {
              hopped[i] = true
              play('reveal-boing', 0.92 + i * 0.11, 0.86)
            }
            const arc = Math.sin(hop * Math.PI)
            y = -arc * 32
            sx = 1 - arc * 0.08
            sy = 1 + arc * 0.12
          } else if (t >= st + 600) {
            if (!landed[i]) {
              landed[i] = true
              play('pop', 0.96 + i * 0.08, 0.4)
            }
            const w = Math.sin(bnc * Math.PI * 2.5) * (1 - bnc)
            sx = 1 + w * 0.15
            sy = 1 - w * 0.13
          }
          n.el.style.transform = `translate3d(0, ${y}px, 0) scale(${sx}, ${sy})`
          if (hop <= 0) {
            n.back.style.visibility = 'visible'
            n.face.style.visibility = 'hidden'
          } else if (hop < 0.5) {
            n.back.style.visibility = 'visible'
            n.back.style.transform = `rotateX(${(hop / 0.5) * 90}deg)`
            n.face.style.visibility = 'hidden'
          } else {
            showFace(n)
            n.face.style.transform = `rotateX(${lerp(-90, 0, easeOutCubic((hop - 0.5) / 0.5))}deg)`
          }
        })
      },
      finish() {
        nodes.forEach((n) => cleanupCard(n.el))
      },
    }
  }
  if (street === 'turn') {
    const n = nodes[0]
    const sparks = n.skip ? [] : spawnSparks(n.el, ['#ffda54', '#35bd86', '#0093ff', '#ff4c40'], 6, 30)
    let coiled = false
    let jumped = false
    let landed = false
    return {
      update(t: number) {
        if (n.skip) {
          promoteSheen(0, t, 760)
          return
        }
        n.el.style.zIndex = '8'
        const coil = easeInOutCubic(seg(t, 80, 420))
        if (!coiled && t >= 90) {
          coiled = true
          play('reveal-coil')
        }
        const jump = seg(t, 500, 560)
        if (!jumped && t >= 500) {
          jumped = true
          play('reveal-boing', 1.08)
        }
        const bnc = seg(t, 1060, 400)
        let y = 0
        let sx = 1
        let sy = 1
        let rot = 0
        if (t < 500) {
          sx = lerp(1, 1.18, coil)
          sy = lerp(1, 0.74, coil)
          y = lerp(0, 8, coil)
          rot = Math.sin(coil * Math.PI * 3) * 3 * coil
        } else if (t < 1060) {
          const st = Math.sin(jump * Math.PI)
          y = -st * 34
          sx = 1 - st * 0.08
          sy = 1 + st * 0.12
        } else {
          if (!landed) {
            landed = true
            play('pop', 1.05, 0.4125)
          }
          const w = Math.sin(bnc * Math.PI * 2.5) * (1 - bnc)
          sx = 1 + w * 0.15
          sy = 1 - w * 0.13
        }
        n.el.style.transform = `translate3d(0, ${y}px, 0) rotateZ(${rot}deg) scale(${sx}, ${sy})`
        if (jump <= 0) {
          n.back.style.visibility = 'visible'
          n.face.style.visibility = 'hidden'
        } else if (jump < 0.48) {
          n.back.style.visibility = 'visible'
          n.back.style.transform = `rotateY(${(jump / 0.48) * 90}deg)`
          n.face.style.visibility = 'hidden'
        } else {
          showFace(n)
          n.face.style.transform = `rotateY(${lerp(-90, 0, easeOutBack((jump - 0.48) / 0.52, 1.2))}deg)`
        }
        if (bnc > 0 && bnc < 1) {
          const bp = easeOutCubic(bnc)
          sparks.forEach((p) => {
            p.el.style.opacity = String(1 - bp)
            p.el.style.transform = `translate3d(${p.dx * bp}px, ${p.dy * bp}px, 0)`
          })
        } else {
          sparks.forEach((p) => { p.el.style.opacity = '0' })
        }
      },
      finish() {
        cleanupCard(n.el)
      },
    }
  }
  // River: Slot-Machine Vertical Reel Lock
  const n = nodes[0]
  const targetCode = boardCodes[4] ?? 'As'
  const decoyPool = ['7s', 'Kd', '4c', 'Jh', '2d', '9s', 'Qc', '5h', '8c', '3h', '6d', 'Ac', '2s', 'Td']
  const decoys = decoyPool.filter((c) => !boardCodes.includes(c)).slice(0, 7)
  const vp = n.skip ? null : makeFx(n.el, 'rv-reel')
  let strip: HTMLDivElement | null = null
  if (vp) {
    vp.style.opacity = '0'
    strip = document.createElement('div')
    strip.className = 'rv-reel-strip'
    for (const c of [...decoys, targetCode]) {
      const item = document.createElement('div')
      item.className = 'rv-reel-item'
      item.innerHTML = cardFaceMarkup(c)
      strip.appendChild(item)
    }
    vp.appendChild(strip)
  }
  const confetti = n.skip ? [] : spawnSparks(n.el, ['#ffda54', '#ff4c40', '#35bd86', '#0093ff', '#ff9800', '#ffaddf'], 10, 40)
  let locked = false
  let lastNotch = -1
  return {
    update(t: number) {
      if (n.skip) {
        promoteSheen(0, t, 1480)
        return
      }
      n.el.style.zIndex = '9'
      const wake = seg(t, 0, 180)
      const spin = seg(t, 180, 1300)
      const pop = seg(t, 1480, 480)
      if (t < 180) {
        n.el.style.transform = `scale(${1 + Math.sin(wake * Math.PI) * 0.06})`
        if (vp) vp.style.opacity = '0'
        return
      }
      if (t < 1480) {
        if (vp) vp.style.opacity = '1'
        n.back.style.visibility = 'hidden'
        n.face.style.visibility = 'hidden'
        const pos = spin < 0.88
          ? lerp(0, 7.14, easeOutQuart(spin / 0.88))
          : lerp(7.14, 7.0, easeOutCubic((spin - 0.88) / 0.12))
        const notch = Math.floor(pos)
        if (notch !== lastNotch && notch <= 7) {
          lastNotch = notch
          play('tick', 0.92 + notch * 0.045, 0.15375)
        }
        if (strip) strip.style.transform = `translate3d(0, ${-pos * 100}%, 0)`
        n.el.style.transform = `scale(${1 + Math.sin(spin * Math.PI) * 0.04})`
      } else {
        if (!locked) {
          locked = true
          play('reveal-jackpot', 1.0, 1.02)
        }
        if (vp) vp.style.opacity = '0'
        showFace(n)
        const sc = pop < 0.35
          ? lerp(1, 1.15, easeOutCubic(pop / 0.35))
          : lerp(1.15, 1, easeOutBack((pop - 0.35) / 0.65, 1.2))
        n.el.style.transform = `scale(${sc})`
        driveSheen(sheens[0], seg(t, 1500, 380))
        const cp = easeOutCubic(pop)
        confetti.forEach((p) => {
          p.el.style.opacity = String(clamp01(1 - cp * 1.1))
          p.el.style.transform = `translate3d(${p.dx * cp}px, ${p.dy * cp + cp * cp * 14}px, 0) rotate(${cp * 180}deg)`
        })
      }
    },
    finish() {
      cleanupCard(n.el)
    },
  }
}

export function revealBoard(
  board: HTMLElement,
  from: number,
  style: BoardRevealStyle,
  boardCodes: readonly Card[],
  options?: {
    cue?: { index: number; reveal: () => void }
    onStreet?: (revealedCount: number) => void
    alreadyFaceUp?: ReadonlySet<number>
  },
) {
  const allCards = Array.from(board.querySelectorAll<HTMLElement>('.board-card'))
  const revealedCount = Math.min(boardCodes.length, allCards.length)
  const sequence = gsap.timeline()
  const already = options?.alreadyFaceUp

  // Keep unrevealed cards untouched, hide newly-dealt faces until their street plays
  // (EXCEPT cards the player was already peeking — keep those continuously face-up!).
  for (let i = from; i < revealedCount; i++) {
    const card = allCards[i]
    const face = card.querySelector<HTMLElement>('.face')
    const back = card.querySelector<HTMLElement>('.back')
    if (already?.has(i)) {
      if (face) sequence.set(face, { visibility: 'visible', immediateRender: true }, 0)
      if (back) sequence.set(back, { visibility: 'hidden', immediateRender: true }, 0)
    } else {
      if (face) sequence.set(face, { visibility: 'hidden', immediateRender: true }, 0)
      if (back) sequence.set(back, { visibility: 'visible', immediateRender: true }, 0)
    }
  }

  let at = GAP_SECONDS
  const streets: [number, number, number, 'flop' | 'turn' | 'river'][] =
    from < 3 && (from > 0 || revealedCount < 3)
      ? (() => {
          const burned: [number, number, number, 'flop' | 'turn' | 'river'][] = []
          if (from < revealedCount) burned.push([from, 1, TABLE_TIMING_MS.turn, 'turn'])
          if (from + 1 < revealedCount) burned.push([from + 1, 1, TABLE_TIMING_MS.river, 'river'])
          for (let extra = from + 2; extra < revealedCount; extra++) {
            burned.push([extra, 1, TABLE_TIMING_MS.turn, 'turn'])
          }
          return burned
        })()
      : (() => {
          const normal: [number, number, number, 'flop' | 'turn' | 'river'][] = [
            [0, 3, TABLE_TIMING_MS.flop, 'flop'],
            [3, 1, TABLE_TIMING_MS.turn, 'turn'],
            [4, 1, TABLE_TIMING_MS.river, 'river'],
          ]
          for (let extra = 5; extra < revealedCount; extra++) {
            normal.push([extra, 1, TABLE_TIMING_MS.turn, 'turn'])
          }
          return normal
        })()

  for (const [first, count, ms, street] of streets) {
    if (first < from || first + count > revealedCount) continue
    const duration = ms / 1000
    const nodes: CardNodes[] = []
    for (let k = 0; k < count; k++) {
      const slot = first + k
      const el = allCards[slot]
      const face = el.querySelector<HTMLElement>('.face')
      const back = el.querySelector<HTMLElement>('.back')
      if (!face || !back) continue
      nodes.push({ slot, el, face, back, skip: Boolean(already?.has(slot)) })
    }
    if (!nodes.length) {
      at += duration + GAP_SECONDS
      continue
    }
    let runner: ReturnType<typeof buildStreetRunner> | undefined
    const clock = { ms: 0 }
    let cueFired = false
    const onReveal = (slot: number) => {
      if (!cueFired && options?.cue && options.cue.index === slot) {
        cueFired = true
        options.cue.reveal()
      }
    }
    sequence.to(
      clock,
      {
        ms,
        duration,
        ease: 'none',
        onStart() {
          runner = buildStreetRunner(board, allCards, nodes, style, street, boardCodes, onReveal)
        },
        onUpdate() {
          runner?.update(clock.ms)
        },
        onComplete() {
          if (!cueFired && options?.cue && options.cue.index >= first && options.cue.index < first + count) {
            cueFired = true
            options.cue.reveal()
          }
          runner?.finish()
        },
      },
      at,
    )
    if (options?.onStreet) {
      const streetDoneAt = at + lastRevealOffsetMs(style, street) / 1000
      sequence.call(() => options.onStreet!(first + count), [], streetDoneAt)
    }
    at += duration + GAP_SECONDS
  }

  return sequence
}
