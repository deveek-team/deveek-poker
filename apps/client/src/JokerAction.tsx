import { useLayoutEffect, useRef } from 'react'
import type { PokerAction } from '@deveek/protocol'

export const JOKER_ACTION_MS = 1000
type Action = Exclude<PokerAction['kind'], 'check'>
type FirePhase = 'ignite' | 'burn' | 'fade' | 'quench'
const { abs, sin, cos, PI, max, min, round, floor } = Math
const clamp = (t: number) => min(1, max(0, t))
const ease = (t: number) => 1 - (1 - clamp(t)) ** 3
const smooth = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t))
const pulse = (t: number, peak = 0.32) => (t < peak ? ease(t / peak) : 1 - smooth((t - peak) / (1 - peak)))
function noise(seed: number) {
  const n = sin(seed * 125.79 + 588) * 43758.541
  return n - floor(n)
}
const crimson = ['#d93848', '#ff6b4a', '#ffb84d', '#fff4cc']
const gold = ['#ef7037', '#ffb82e', '#ffde66', '#ffffdf']
const ash = ['#29434e', '#59838b', '#92b4af', '#f0ecd8']
const fire = ['#e73844', '#ff6a2c', '#ffce39', '#fff5a1']
const fireBytes: readonly [number, number, number][] = [
  [0xe7, 0x38, 0x44],
  [0xff, 0x6a, 0x2c],
  [0xff, 0xce, 0x39],
  [0xff, 0xf5, 0xa1],
]
const littleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1
const fire32 = Uint32Array.from(fireBytes, ([r, g, b]) =>
  littleEndian ? (0xff000000 | (b << 16) | (g << 8) | r) >>> 0 : ((r << 24) | (g << 16) | (b << 8) | 0xff) >>> 0,
)

// Read the current portrait once. Keep the artwork's alpha and shade at native pixel resolution.
function material(image: HTMLImageElement, action: Action) {
  const tile = document.createElement('canvas')
  tile.width = 71
  tile.height = 95
  const ctx = tile.getContext('2d')
  if (!ctx) return
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(image, 0, 0, 71, 95)
  const pixels = ctx.getImageData(0, 0, 71, 95)
  const original = pixels.data.slice()
  const data = pixels.data
  const luma = new Float32Array(71 * 95)
  const position = new Float32Array(71 * 95)
  for (let j = 0; j < luma.length; j++) {
    const i = j * 4,
      x = j % 71,
      y = floor(j / 71)
    luma[j] = (data[i] * 0.3 + data[i + 1] * 0.58 + data[i + 2] * 0.12) / 255
    position[j] =
      action === 'fold'
        ? (y / 95) * 0.72 + noise(floor(x / 3) * 219 + floor(y / 3)) * 0.28
        : action === 'bet'
          ? y
          : x * 0.71 + y * 0.36
  }
  return (t: number, strength: number) => {
    const edge = 1.1 * ease(t * 0.91)
    const wave = 108 - clamp((t - 0.34) / 0.48) * 126
    const rimBurst = t >= 0.36 && t <= 0.5 ? pulse((t - 0.36) / 0.14, 0.35) * 0.85 : 0
    for (let j = 0; j < luma.length; j++) {
      const i = j * 4,
        l = luma[j],
        u = position[j]
      if (action === 'fold') {
        // The ash front only moves down, so untouched rows still hold the original pixels.
        if (u > edge) continue
        const rim = u > edge - 0.048
        data[i] = rim ? 14 : l * 88 + 15
        data[i + 1] = rim ? 28 : l * 106 + 24
        data[i + 2] = rim ? 34 : l * 119 + 35
        continue
      }
      const shine = max(0, 1 - abs(u + 17 - 118 * t) / 14)
      let a = strength,
        r,
        g,
        b
      if (action === 'call') {
        const phase = u * 0.08 + sin(floor(j / 71) * 0.08 + t * 5) + t * 6
        const k = shine * 0.55 + 0.17
        r = l * (199 - k * (144 + 106 * cos(phase))) + shine * 62
        g = l * (255 - k * (130 + 117 * cos(phase + 2.1))) + 5 + shine * 82
        b = l * (255 - k * (124 + 110 * cos(phase + 4.2))) + 20 + shine * 100
        a *= clamp(shine * 2 + 0.31)
      } else if (action === 'bet') {
        const waveShine = t >= 0.35 ? max(0, 1 - abs(u - wave) / 15) : 0
        const rimShine = rimBurst ? max(0, 1 - (95 - u) / 26) * rimBurst : 0
        const s = min(1, waveShine + rimShine)
        r = min(255, 338 * l + 8 + s * 105)
        g = min(255, 118 * l ** 1.42 + 4 + s * 138)
        b = min(255, 56 * l * l + 6 + s * 150)
      } else {
        r = 342 * l
        g = 202 * l ** 1.35 + 8 + shine * 84
        b = 68 * l * l + 12 + shine * 160
      }
      data[i] = original[i] + (r - original[i]) * a
      data[i + 1] = original[i + 1] + (g - original[i + 1]) * a
      data[i + 2] = original[i + 2] + (b - original[i + 2]) * a
    }
    ctx.putImageData(pixels, 0, 0)
    return tile
  }
}

function renderer(canvas: HTMLCanvasElement, image: HTMLImageElement, action: Action, phase?: FirePhase) {
  const context = canvas.getContext('2d')
  const shade = material(image, action)
  if (!context || !shade) return
  const ctx = context
  ctx.imageSmoothingEnabled = false
  ctx.setTransform(1, 0, 0, 1, 80, 80)

  function rect(x: number, y: number, w: number, h: number, c: string) {
    ctx.fillStyle = c
    ctx.fillRect(round(x), round(y), round(w), round(h))
  }
  function star(x: number, y: number, size: number, c: string, core = '#fffde7') {
    const r = round(size)
    if (r < 2) return
    for (let k = -r; k <= r; k++) {
      const w = floor(r * 0.72 * (1 - abs(k / r)) ** 3)
      rect(x - w, y + k, 2 * w + 1, 1, c)
    }
    rect(x - r * 0.23, y - r * 0.23, r * 0.46, r * 0.46, core)
  }
  function stampRing(rp: number, front: boolean) {
    if (rp <= 0 || rp >= 1) return
    const e = ease(rp)
    const rx = 24 + 46 * e
    const ry = 6 + 15 * e
    const cy = 49
    for (let k = 0; k < 96; k++) {
      const a = (k / 96) * PI * 2
      if ((sin(a) >= 0) !== front) continue
      if (rp > 0.52 && noise(k * 13.7 + 2) > (1 - rp) * 2.05) continue
      const sz = rp < 0.3 ? 3 : 2
      const col = crimson[rp < 0.24 ? 3 : rp < 0.5 ? 2 : rp < 0.78 ? 1 : 0]
      rect(cos(a) * rx - sz / 2, cy + sin(a) * ry - sz / 2, sz, sz, col)
      if (rp < 0.42) {
        rect(cos(a) * (rx - 3.5) - 1, cy + sin(a) * (ry - 1.5) - 1, 2, 2, rp < 0.22 ? '#ffffff' : crimson[3])
      }
    }
  }
  function sparks(t: number, palette: string[], count: number) {
    for (let i = 1; i <= count; i++) {
      const p = clamp((t - noise(i) * 0.26) * 1.42)
      const x = (i % 2 ? 1 : -1) * (32 + noise(i) * 23)
      const y = 43 - (65 + noise(i + 5) * 52) * p
      const r = sin(PI * p) * (0.9 + noise(i * 7) * 1.7)
      if (i % 4 === 0) star(x, y, 4 * r, palette[3])
      else rect(x - r, y - r, r * 2, r * 2, palette[i % 4])
    }
  }
  let flameCanvas: HTMLCanvasElement | undefined
  let flameCtx: CanvasRenderingContext2D | null = null
  let flameImg: ImageData | undefined
  let flamePixels: Uint32Array | undefined
  function flames(t: number, front: boolean, power: number) {
    if (!flameCanvas) {
      flameCanvas = document.createElement('canvas')
      flameCanvas.width = 161
      flameCanvas.height = 157
      flameCtx = flameCanvas.getContext('2d')
      if (flameCtx) {
        flameImg = flameCtx.createImageData(161, 157)
        flamePixels = new Uint32Array(flameImg.data.buffer)
      }
    }
    if (!flameCtx || !flameImg || !flamePixels) return
    flamePixels.fill(0)
    const baseY = front ? 129 : 131
    for (let x = -50; x <= 50; x += 2) {
      const side = abs(x)
      if (front && side > 37) continue
      const h = (front ? 7 + max(0, side - 23) * 0.95 : 60 + 49 * cos((side - 31) * 0.085)) * power
      const tip =
        h *
        (0.81 +
          0.15 * sin(x * 0.43 + t * 23) +
          0.13 * sin(x * 0.81 - t * 34) +
          0.16 * noise(x + floor(t * 14)))
      for (let y = 0; y < tip; y += 2) {
        const drift = sin(y * 0.13 + t * 19 + x * 0.08) * y * 0.065
        const v = y / tip + noise(x + y) * 0.1
        const col = fire32[v < 0.26 ? 3 : v < 0.55 ? 2 : v < 0.8 ? 1 : 0]
        const px = round(x + drift) + 80
        const py = round(baseY - y)
        if (py >= 0 && py < 157) {
          const row0 = py * 161
          if (px >= 0 && px < 161) flamePixels[row0 + px] = col
          if (px + 1 >= 0 && px + 1 < 161) flamePixels[row0 + px + 1] = col
          if (px + 2 >= 0 && px + 2 < 161) flamePixels[row0 + px + 2] = col
        }
        if (py + 1 >= 0 && py + 1 < 157) {
          const row1 = (py + 1) * 161
          if (px >= 0 && px < 161) flamePixels[row1 + px] = col
          if (px + 1 >= 0 && px + 1 < 161) flamePixels[row1 + px + 1] = col
          if (px + 2 >= 0 && px + 2 < 161) flamePixels[row1 + px + 2] = col
        }
      }
    }
    flameCtx.putImageData(flameImg, 0, 0)
    ctx.drawImage(flameCanvas, -80, -80)
  }
  function quench(t: number) {
    const water = ['#2465c7', '#329df9', '#72daff', '#ebffff']
    // Stagger the leading edge and split the stream around the Joker's face.
    for (let i = -10; i <= 10; i++) {
      const p = t - noise(i) * 0.048
      const bottom = Math.min(49, -80 + 129 * (p / 0.3) ** 2)
      const top = -80 + 132 * smooth((p - 0.12) / 0.34)
      for (let y = top; y < bottom; y += 3) {
        const x = i * (2.1 + 2.6 * smooth((y + 68) / 85)) + 2 * sin(y * 0.1 + t * 27)
        ctx.globalAlpha = abs(i) < 6 ? 0.38 : 0.95
        const foam = y > bottom - 5 || y < top + 3
        rect(x - 2, y, 5, 3, water[foam ? 3 : floor(noise(i + floor(y / 24 - t * 8)) * 3)])
      }
    }
    ctx.globalAlpha = 1
    for (let i = 0; i < 36; i++) {
      const p = clamp((t - 0.27 - noise(i) * 0.11) / 0.41)
      const x = (i % 2 ? 1 : -1) * (noise(i + 1) * 28 + p * (23 + noise(i + 2) * 30))
      const y = 43 - p * (1 - p) * (52 + noise(i + 3) * 202) + p * 10
      const size = (1 - p) * (3 + noise(i + 4) * 5)
      if (p === 0 || p === 1) continue
      rect(x, y, size, size + 2, water[i % 3])
      rect(x, y, size, 2, water[3])
    }
    for (let i = 0; i < 13; i++) {
      const p = clamp((t - 0.34 - noise(i) * 0.19) / 0.47)
      if (p === 0 || p === 1) continue
      const x = (i % 2 ? 1 : -1) * (23 + noise(i + 1) * 20) + 6 * sin(p * 6 + i)
      const y = 38 - p * (70 + 35 * noise(i + 2))
      const r = 3 + p * 9
      ctx.globalAlpha = 0.67 * sin(PI * p)
      rect(x - r, y - r / 2, 2 * r, r, '#c0e4ef')
      rect(x - r / 2, y - r, r, r, '#edffff')
    }
    ctx.globalAlpha = 1
  }
  function card(
    tile: HTMLCanvasElement | HTMLImageElement,
    y: number,
    angle: number,
    sx: number,
    sy = sx,
    shadowDy = 0,
  ) {
    ctx.save()
    ctx.translate(0, round(y))
    ctx.rotate(angle)
    ctx.scale(sx, sy)
    ctx.fillStyle = '#05151ed9'
    ctx.beginPath()
    ctx.roundRect(-34, -42 + shadowDy, 71, 95, 5)
    ctx.fill()
    ctx.drawImage(tile, -35, -47, 71, 95)
    ctx.restore()
  }
  return (t: number, clock = t) => {
    ctx.clearRect(-80, -80, 161, 157)
    const kick = pulse(t)
    const bounce = sin(PI * t * 3) * (1 - t)
    switch (action) {
      case 'bet': {
        let y = 0,
          angle = 0,
          sx = 1,
          sy = 1,
          shadowDy = 0
        if (t < 0.28) {
          const u = smooth(t / 0.28)
          y = -9 * u
          sx = 1 + 0.04 * u
          sy = 1 + 0.06 * u
          angle = -0.045 * u
          shadowDy = 2 * u
        } else if (t < 0.4) {
          const d = ((t - 0.28) / 0.12) ** 2
          y = -9 + 16 * d
          sx = 1.04 + 0.06 * d
          sy = 1.06 - 0.16 * d
          angle = -0.045 * (1 - d)
          shadowDy = 2 * (1 - d) - 2 * d
        } else {
          const u = (t - 0.4) / 0.6
          const damp = cos(u * PI * 2.5) * (1 - u) ** 2
          y = 7 * damp
          sx = 1 + 0.1 * damp
          sy = 1 - 0.1 * damp
          shadowDy = -2 * damp
        }
        const strength =
          t < 0.34
            ? 0.32 * smooth(t / 0.34)
            : t < 0.44
              ? 0.32 + 0.64 * ease((t - 0.34) / 0.1)
              : 0.96 * (1 - smooth((t - 0.44) / 0.56))
        const rp = clamp((t - 0.37) / 0.46)
        stampRing(rp, false)
        card(shade(t, strength), y, angle, sx, sy, shadowDy)
        stampRing(rp, true)
        for (let i = 1; i <= 30; i++) {
          const p = clamp((t - 0.35 - noise(i * 3) * 0.11) / 0.48)
          if (p <= 0 || p >= 1) continue
          const sxPos = (i % 2 ? 1 : -1) * (22 + (28 + noise(i * 5) * 40) * ease(p))
          const syPos = 45 - (16 + noise(i * 9) * 32) * sin(PI * p * 0.85) + 12 * p * p - noise(i * 2) * 14 * p
          const r = sin(PI * p) * (1.2 + noise(i * 7) * 1.7)
          if (i % 7 === 0) star(sxPos, syPos, 3.8 * r, crimson[3])
          else rect(sxPos - r, syPos - r, r * 2, r * 2, crimson[i % 4])
        }
        star(-44, 30, 10 * pulse(clamp((t - 0.35) / 0.45)), crimson[2], crimson[3])
        star(44, 16, 11 * pulse(clamp((t - 0.42) / 0.46)), crimson[3], '#ffffff')
        break
      }
      case 'raise':
        sparks(t, gold, 39)
        card(shade(t, kick), -15 * kick + 5 * sin(PI * 5 * t) * (1 - t), -0.11 * bounce, 1 + 0.11 * kick)
        for (let i = 0; i < 5; i++)
          star(32 * (i % 2 ? 1 : -1), 36 - i * 21, 9 * sin(PI * clamp(t * 2 - i * 0.22)), gold[2])
        break
      case 'fold': {
        const p = ease(t * 0.91)
        const settle = smooth((t - 0.74) / 0.26)
        card(shade(t, 1), 6 * p * (1 - settle), 0, 1 - 0.09 * p * (1 - settle))
        for (let i = 0; i < 180; i++) {
          const u = clamp((t - 0.48 * noise(i)) * 2.2)
          if (u === 0 || u === 1) continue
          const x = noise(i * 11) * 67 - 33 - 34 * u * u
          const y = 78 * ease(noise(i) * 0.48) - 44 + u * 32
          const r = (1 - u) * 2.4
          rect(x - r, y - r, r * 2, r * 2, ash[i % 4])
        }
        break
      }
      case 'call':
        card(shade(t, kick), 6 * bounce, 0.13 * bounce, 1 - 0.075 * bounce)
        star(-36, -29, 10 * pulse(clamp(t * 1.7)), '#96ffd4')
        star(35, 29, 11 * pulse(clamp(t * 1.8 - 0.74)), '#fffef0')
        break
      case 'allin': {
        const ignite = phase === 'ignite' && t < 1
        const idle = 0.84 + 0.05 * sin(clock * 7)
        let power = idle
        if (ignite) power = t < 0.39 ? ease(t / 0.39) : idle + (1 - idle) * pulse(t, 0.39)
        if (phase === 'fade') power *= 1 - smooth(t)
        if (phase === 'quench') power *= 1 - smooth((t - 0.16) / 0.21)
        flames(clock, false, power)
        if (ignite) card(shade(t, kick * 0.52), -4 * kick, sin(t * PI * 7) * kick * 0.063, 1 + 0.087 * kick)
        else card(image, 0, 0, 1)
        flames(clock, true, power)
        if (ignite) sparks(t, fire, 48)
        for (let i = 0; i < 16; i++) {
          const p = (clock * (0.9 + noise(i) * 0.55) + noise(i + 3)) % 1
          const x = (i % 2 ? 1 : -1) * (36 + 16 * noise(i) + 4 * sin(p * 6 + i))
          const size = 4 * sin(p * PI) * power
          rect(x, 14 - p * 82, size, size, fire[i % 4])
        }
        if (phase === 'quench') quench(t)
        break
      }
    }
  }
}

function PaintedAction({ action, fire }: { action: Action; fire?: FirePhase }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = ref.current!
    const image = canvas.previousElementSibling
    if (!(image instanceof HTMLImageElement)) return
    let frame = 0
    const start = () => {
      const draw = renderer(canvas, image, action, fire)
      if (!draw) return
      const began = performance.now()
      const duration = fire === 'quench' ? 1312 : fire === 'fade' ? 462 : JOKER_ACTION_MS
      const continuous = fire === 'burn' || fire === 'ignite'
      let last = -Infinity
      const tick = (now: number) => {
        frame = 0
        if (document.hidden) return
        const t = clamp((now - began) / duration)
        if (!continuous && t >= 1) {
          canvas.hidden = true
          return
        }
        if (t < 1 || now - last >= 1000 / 30 - 1) {
          draw(t, now / 1100)
          last = now
          canvas.hidden = false
        }
        frame = requestAnimationFrame(tick)
      }
      const onVisibility = () => {
        if (document.hidden) {
          cancelAnimationFrame(frame)
          frame = 0
        } else if (!frame) {
          tick(performance.now())
        }
      }
      document.addEventListener('visibilitychange', onVisibility)
      cleanupVisibility = () => document.removeEventListener('visibilitychange', onVisibility)
      tick(began)
    }
    let cleanupVisibility: (() => void) | undefined
    if (image.naturalWidth) start()
    else image.addEventListener('load', start, { once: true })
    return () => {
      cleanupVisibility?.()
      image.removeEventListener('load', start)
      cancelAnimationFrame(frame)
    }
  }, [action, fire])
  return <canvas ref={ref} width={161} height={157} data-fire={fire}
    className={fire === 'quench' ? 'joker-paint joker-water' : 'joker-paint'} aria-hidden hidden />
}

export function JokerAction({ kind, fire }: { kind: PokerAction['kind']; fire?: FirePhase }) {
  if (kind === 'check') {
    return (
      <div className="joker-action-effect" aria-hidden>
        <i />
        <i />
        <i />
      </div>
    )
  }
  return <PaintedAction action={kind} fire={fire} />
}
