import { THROW_MS, type ThrowItem } from '@deveek/protocol'

export const flight = 460
const clamp = (n: number) => Math.max(0, Math.min(1, n))
const noise = (i: number) => (Math.sin(i * 145.39) * 43758.54 % 1 + 1) % 1
type Brush = CanvasRenderingContext2D

function stamp(c: Brush, sprite: HTMLImageElement, x: number, y: number, size: number, angle = 0, squash = 1) {
  if (!sprite.naturalWidth) return
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  c.scale(1, squash)
  c.drawImage(sprite, -size / 2, -size / 2, size, size)
  c.restore()
}

// Work in card coordinates so the ash and the original portrait line up at every seat size.
function explode(c: Brush, avatar: HTMLImageElement, ms: number) {
  const revive = clamp((ms - 1950) / 420)
  const collapse = clamp((ms - 660) / 820)
  if (revive > 0) {
    const scale = 1 - (1 - revive) ** 3 + 0.15 * Math.sin(revive * Math.PI)
    c.drawImage(avatar, -35.5 * scale, 47.5 - 95 * scale, 71 * scale, 95 * scale)
  } else if (collapse < 1) {
    c.save()
    c.translate(Math.sin(ms / 12) * 7 * (1 - clamp(ms / 340)), 0)
    c.beginPath()
    for (let i = 0; i < 18; i++) {
      const top = clamp(collapse * 1.2 - noise(i) * 0.2) * 95
      c.rect(-35.5 + i * 4, top - 47.5, 4, 95 - top)
    }
    c.clip()
    c.drawImage(avatar, -35.5, -47.5, 71, 95)
    c.globalCompositeOperation = 'source-atop'
    c.fillStyle = '#090811db'
    c.fillRect(-36, -48, 72, 96)
    c.globalCompositeOperation = 'source-over'
    // A pair of blinking eyes in the soot.
    c.fillStyle = '#fff6cd'
    for (const x of [-9, 3]) {
      c.fillRect(x, -7, 6, ms > 430 && ms < 525 ? 2 : 9)
      c.fillStyle = '#201827'
      c.fillRect(x + 2, -4, 3, 4)
      c.fillStyle = '#fff6cd'
    }
    c.restore()
  }
  if (ms > 660) {
    c.globalAlpha = 1 - clamp((ms - 1790) / 340)
    for (let i = 0; i < 360; i++) {
      const col = i % 18
      const row = Math.floor(i / 18)
      const age = (ms - 660) / 820 - (row / 20 + noise(col) * 0.2) / 1.2
      if (age < 0) continue
      const x = col * 4 - 36 + (noise(i) - 0.5) * Math.min(1, age * 3) * 24
      const floor = 46 - noise(i + 1) * Math.max(0, 14 - Math.abs(x) / 3)
      const y = Math.min(floor, row * 4.75 - 48 + 265 * age ** 2)
      c.fillStyle = ['#333342', '#64616d', '#aaa8ab', '#dfd9c8'][i % 4]
      c.fillRect(Math.round(x), Math.round(y), 3 + noise(i) * 3, 4)
    }
    c.globalAlpha = 1
  }
  if (ms < 520) {
    const t = ms / 520
    c.globalAlpha = 1 - t ** 2
    for (let i = 0; i < 34; i++) {
      const angle = i * 2.4
      const radius = (1 - (1 - t) ** 3) * (42 + 35 * noise(i))
      const size = 26 * (1 - t) ** 2 + 3
      c.fillStyle = ['#ff4927', '#ff9828', '#ffdf46', '#fffada'][i % 4]
      c.fillRect(Math.cos(angle) * radius - size / 2, Math.sin(angle) * radius - size / 2, size, size)
    }
    c.globalAlpha = 1
  }
}

function impact(c: Brush, sprite: HTMLImageElement, item: ThrowItem, t: number) {
  c.globalAlpha = clamp((1 - t) * 5)
  if (item === 'snow') {
    for (let i = 0; i < 28; i++) {
      const x = 106 * (noise(i) - 0.5) + Math.sin(i + t * 10) * 4
      const y = (noise(i + 1) * 110 + 100 * t) % 110 - 55
      c.fillStyle = i % 2 ? '#fff' : '#98e2ff'
      c.fillRect(x, y, 4, 4)
    }
    const shake = clamp((t - 0.6) * 5)
    c.translate(5 * shake * Math.sin(t * 69), -4 + 62 * clamp((t - 0.8) * 5) ** 2)
    stamp(c, sprite, 0, 0, 74 + 15 * (1 - clamp(t * 7)))
    if (t < 0.1) return
    c.fillStyle = '#172c46'
    for (const x of [-13, 7]) c.fillRect(x, -10, 6, 7)
    for (let i = -2; i <= 2; i++) c.fillRect(6 * i - 2, 13 - i * i, 4, 4)
    c.fillStyle = '#fa7119'
    for (let i = 0; i < 4; i++) c.fillRect(-3 + 5 * i, -1 + i, 5, 8 - 2 * i)
    c.fillStyle = '#dd193e'
    c.fillRect(-23, 23, 46, 8)
    c.fillRect(11, 28, 9, 16)
    c.fillStyle = '#ffd446'
    c.fillRect(11, 36, 9, 4)
  } else if (item === 'heart') {
    for (let i = 0; i < 10; i++) {
      const rise = (t + i / 10) % 1
      stamp(c, sprite, (i % 2 ? 1 : -1) * (28 + 10 * Math.sin(i + t * 10)),
        24 - 84 * rise, 16 * Math.sin(rise * Math.PI), Math.sin(i + t * 9) / 3)
    }
    const pulse = 22 + 7 * Math.sin(t * 14) ** 4
    for (const i of [-1, 1]) stamp(c, sprite, i * 11, -3, pulse, i * 0.18)
  } else if (item === 'egg' || item === 'tomato') {
    const egg = item === 'egg'
    const spread = clamp(t * 9)
    c.fillStyle = egg ? '#fff9e6' : '#ef2938'
    for (let i = 0; i < 20; i++) {
      const x = Math.cos(i * 2.4) * (16 + noise(i) * 32) * spread
      const y = Math.sin(i * 2.4) * 30 * spread + 63 * t * t
      c.fillRect(x, y, 5, 5)
    }
    c.translate(0, 35 * t ** 3)
    for (let i = -7; i <= 7; i++) {
      const h = (Math.sqrt(49 - i * i) * 2 + noise(i) * 10) * spread
      const drip = i % 3 === 0 ? 28 * t * noise(i + 9) : 0
      c.fillStyle = egg ? '#ffd884' : '#981533'
      c.fillRect(i * 4 - 2, -h, 4, h * 2 + drip + 3)
      c.fillStyle = egg ? '#fff9e6' : '#ef2938'
      c.fillRect(i * 4 - 2, -h, 4, h * 2 + drip)
    }
    if (egg) {
      c.translate(Math.sin(t * 26) * (1 - t) * 4, 0)
      c.fillStyle = '#ff9418'
      c.fillRect(-11, -6, 22, 15)
      c.fillRect(-7, -10, 14, 22)
      c.fillStyle = '#ffda2e'
      c.fillRect(-9, -7, 18, 13)
      c.fillStyle = '#fff'
      c.fillRect(-6, -6, 5, 4)
    } else {
      c.fillStyle = '#ffb73a'
      for (let i = 1; i <= 8; i++) c.fillRect(noise(i) * 40 - 20, noise(i + 1) * 22 - 11, 3, 4)
    }
  } else if (item === 'chip') {
    for (let i = -2; i <= 2; i++) {
      const bounce = Math.abs(Math.sin(t * 5.1)) * (1 - t) * (70 - 12 * Math.abs(i))
      stamp(c, sprite, i * t * 29, 44 * t - bounce, 29, i * t * 4, 0.3 + Math.abs(Math.cos(t * 10)) * 0.7)
    }
  } else if (item === 'poop') {
    const slide = 62 * t ** 4
    for (let i = 0; i < 16; i++) {
      const r = (18 + 30 * noise(i)) * clamp(t * 8)
      const x = Math.cos(i * 2.4) * r
      const y = Math.sin(i * 2.4) * r * 0.7
      c.fillStyle = i % 2 ? '#a04a27' : '#693027'
      c.fillRect(x, y + slide, 5, 6 + 18 * noise(i) * t)
    }
    stamp(c, sprite, 0, slide, 62 + 18 * (1 - clamp(t * 6)), 0.15, 0.64 + 0.36 * clamp(t * 6))
    for (let i = -1; i <= 1; i++) {
      c.fillStyle = '#c4eb50'
      for (let j = 0; j < 6; j++) {
        c.fillRect(i * 17 + 3 * Math.sin(t * 16 + j), -28 - j * 4 - (t * 30 % 10) + slide, 4, 5)
      }
    }
  } else {
    for (let i = 0; i < 22; i++) {
      const x = (noise(i) - 0.5) * 120 * clamp(t * 4) + Math.sin(i + t * 10) * 7
      const y = (135 * t - 60 - noise(i + 1) * 32) * clamp(t * 5)
      c.fillStyle = ['#ff4462', '#ffadc0', '#ff7085'][i % 3]
      c.fillRect(x, y, 8, 3 + 4 * Math.abs(Math.cos(i + t * 9)))
    }
    for (const i of [-1, 1, 0]) {
      const bloom = clamp(t * 5 - Math.abs(i) * 0.5)
      stamp(c, sprite, i * 22 * bloom, 25 + Math.abs(i) * 6, 44 * bloom, i * 0.58)
    }
  }
}

const portrait = (id: number) =>
  document.querySelector<HTMLImageElement>(`[data-player-id="${id}"] .avatar`)

const charredRefs = new WeakMap<HTMLElement, number>()
const hitRefs = new WeakMap<HTMLElement, Map<number, ThrowItem>>()

function acquireCharred(seat: HTMLElement) {
  const n = (charredRefs.get(seat) ?? 0) + 1
  charredRefs.set(seat, n)
  seat.setAttribute('data-charred', '')
}
function releaseCharred(seat: HTMLElement) {
  const n = (charredRefs.get(seat) ?? 1) - 1
  if (n <= 0) {
    charredRefs.delete(seat)
    seat.removeAttribute('data-charred')
  } else {
    charredRefs.set(seat, n)
  }
}
function acquireHit(seat: HTMLElement, id: number, item: ThrowItem) {
  let map = hitRefs.get(seat)
  if (!map) {
    map = new Map()
    hitRefs.set(seat, map)
  }
  map.set(id, item)
  seat.setAttribute('data-hit-item', item)
}
function releaseHit(seat: HTMLElement, id: number) {
  const map = hitRefs.get(seat)
  if (!map) return
  map.delete(id)
  if (!map.size) {
    hitRefs.delete(seat)
    seat.removeAttribute('data-hit-item')
  } else {
    const latest = [...map.values()].at(-1)!
    seat.setAttribute('data-hit-item', latest)
  }
}

export function animateThrow(canvas: HTMLCanvasElement, sprite: HTMLImageElement, id: number, from: number,
  to: number, item: ThrowItem, start: number, motion: boolean) {
  const brush = canvas.getContext('2d')
  if (!brush) return
  let frame = 0
  let charred: HTMLElement | null = null
  let hitSeat: HTMLElement | null = null
  function restore() {
    if (charred) {
      releaseCharred(charred)
      charred = null
    }
    if (hitSeat) {
      releaseHit(hitSeat, id)
      hitSeat = null
    }
  }
  const draw = (now: number) => {
    const ms = now - start
    if (canvas.width !== innerWidth) canvas.width = innerWidth
    if (canvas.height !== innerHeight) canvas.height = innerHeight
    brush.clearRect(0, 0, canvas.width, canvas.height)
    if (ms >= THROW_MS[item]) {
      restore()
      return
    }
    frame = requestAnimationFrame(draw)
    const avatar = portrait(to)
    if (!avatar?.naturalWidth) return
    const rect = avatar.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2
    const size = Math.max(30, rect.width * 0.65)
    brush.imageSmoothingEnabled = false
    const seat = avatar.closest<HTMLElement>('[data-player-id]')
    if (!motion) {
      if (seat && hitSeat !== seat) {
        if (hitSeat) releaseHit(hitSeat, id)
        hitSeat = seat
        acquireHit(seat, id, item)
      }
      stamp(brush, sprite, x + rect.width * 0.35, y - rect.height * 0.22, size)
      return
    }
    if (ms < flight) {
      const src = portrait(from)?.getBoundingClientRect() ?? rect
      const t = clamp(ms / flight)
      const arc = Math.sin(Math.PI * t)
      const left = (src.left + src.width / 2) * (1 - t) + x * t
      const top = (src.top + src.height / 2) * (1 - t) + y * t
      stamp(brush, sprite, left + arc * (x > innerWidth / 2 ? -44 : 44),
        Math.max(size / 2, top - arc * Math.min(100, top * 0.6)), size * (1 + arc * 0.4), t * 6.28)
      return
    }
    const reactionWindow = item === 'bomb' ? 520 : Math.min(1350, THROW_MS[item] - flight - 180)
    if (seat && ms - flight < reactionWindow) {
      if (hitSeat !== seat) {
        if (hitSeat) releaseHit(hitSeat, id)
        hitSeat = seat
        acquireHit(seat, id, item)
      }
    } else if (hitSeat) {
      releaseHit(hitSeat, id)
      hitSeat = null
    }
    brush.save()
    brush.translate(x, y)
    brush.scale(rect.width / 71, rect.height / 95)
    if (item === 'bomb') {
      if (charred !== seat) {
        if (charred) releaseCharred(charred)
        charred = seat
        if (seat) acquireCharred(seat)
      }
      explode(brush, avatar, ms - flight)
    } else {
      impact(brush, sprite, item, (ms - flight) / (THROW_MS[item] - flight))
    }
    brush.restore()
  }
  frame = requestAnimationFrame(draw)
  return () => {
    cancelAnimationFrame(frame)
    restore()
  }
}
