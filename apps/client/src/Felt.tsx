import { useEffect, useRef } from 'react'

const vertex = `
in vec2 aPosition;
out vec2 vTextureCoord;
uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;
void main() {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0/uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0*uOutputTexture.z/uOutputTexture.y) - uOutputTexture.z;
  gl_Position = vec4(position,0.,1.);
  vTextureCoord = aPosition;
}`

export type FeltTheme = number | 'all-in'

// HAND_NAMES order. The first color doubles as the non-WebGL backdrop.
const handPalettes = [
  [0x081c30, 0x0b546a, 0x39b5bd, 0xf8c67d],
  [0x0c1935, 0x234d86, 0x65bde8, 0xb1ebff],
  [0x1b1534, 0x483480, 0x9e8ceb, 0xfbcaff],
  [0x2d142a, 0x73365e, 0xd971a4, 0xffc0c4],
  [0x081f28, 0x13534e, 0x56bfa9, 0xc7ffe0],
  [0x412e2d, 0x754e40, 0xb78162, 0xeab691], // Warm contrast for the flush's midnight-blue cards.
  [0x182332, 0x394960, 0x86a9b9, 0xff956e],
  [0x2f1a24, 0x79402b, 0xe38739, 0xffd37b],
  [0x101731, 0x323473, 0x5cbbce, 0xffeda8],
  [0x241d23, 0x685127, 0xe4b651, 0xffebae],
]
const allInIndex = handPalettes.length
const palettes = [...handPalettes, [0x290f20, 0x8a2030, 0xf0592a, 0xffc35f]]
const colors = palettes.map((palette) => palette.map((hex) =>
  new Float32Array([hex >> 16, (hex >> 8) & 255, hex & 255]).map((channel) => channel / 255),
))

const fragment = `
precision highp float;
in vec2 vTextureCoord;
out vec4 finalColor;
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uInk;
uniform vec3 uLight;
uniform vec3 uAccent;
uniform float uAllIn;

vec2 bend(vec2 p, vec2 center, float amount) {
  vec2 v = p - center;
  float a = amount * exp(-3.9 * dot(v,v));
  return center + mat2(cos(a),sin(a),-sin(a),cos(a)) * v;
}
void main(){
  vec2 uv = vTextureCoord - .5;
  float edge = min(1., 1.95 * dot(uv,uv) + .55 * max(abs(uv.x),abs(uv.y)));
  vec2 p = bend(uv * vec2(1.65,1.), vec2(-.57,-.22), 1.22);
  p = bend(p, vec2(.6,.23), -1.35);
  p.y += .038 * sin(8.*p.x + 3.*p.y);
  float f = .53*sin(5.*p.x+10.*p.y+.75*cos(7.*p.x-3.*p.y))
          + .29*cos(8.*p.y-5.*p.x) + .18*sin(12.*p.x+5.*p.y);
  float h = .5 + .5*f;
  float stripe = h*9. + .25*sin(8.*p.x+13.*p.y);
  float line = 1. - step(.17, fract(stripe));
  float ridge = .65*h + .35*floor(stripe)/9.;
  float base = .16 + (.16+.42*edge)*ridge + .22*edge;
  float tint = (.055+.945*edge)*(.055+.48*ridge*ridge+.046*line);
  float accent = edge*.18*exp(-850.*(h-.196)*(h-.196));

  // Time only modulates local brightness. All contours stay anchored.
  float phase = 2.3*sin(4.*p.x+8.*p.y+2.3*f);
  float glow = .63*sin(.52*uTime+phase) + .37*cos(.39*uTime-phase);
  tint += edge*edge*(.013+.087*ridge*ridge+.055*line*h)*glow;
  // A stationary amber rim fades in with the all-in palette.
  accent += uAllIn * smoothstep(.48,1.,edge) * (.12 + .18*line + .035*glow);
  vec3 c = mix(uDeep,uInk,base) + (uLight-uInk)*tint + (uAccent-uInk)*accent;
  finalColor = vec4(c,1.);
}`

export function Felt({ motion, quiet, rank }: { motion: boolean; quiet: boolean; rank: FeltTheme }) {
  const holder = useRef<HTMLDivElement>(null)
  const index = rank === 'all-in' ? allInIndex : colors[rank] ? rank : 0
  const active = useRef({ motion, index })
  active.current = { motion, index }
  useEffect(() => {
    let dispose: (() => void) | undefined
    let stopped = false
    async function start() {
      const canvas = document.createElement('canvas')
      const context = canvas.getContext('webgl2', { alpha: false, antialias: false, stencil: true })
      if (!context) throw new Error('WebGL2 unavailable')
      const { Application, GlProgram, Filter, Sprite, Texture } = await import('pixi.js')
      if (stopped) return
      const app = new Application()
      await app.init({
        canvas,
        context,
        preference: 'webgl',
        width: 400,
        height: 240,
        autoStart: false,
        antialias: false,
        background: palettes[active.current.index][0],
      })
      if (stopped) {
        app.destroy(true)
        return
      }
      holder.current!.appendChild(app.canvas)
      const bg = new Sprite(Texture.WHITE)
      let target = colors[active.current.index]
      const current = target.map((rgb) => rgb.slice())
      const from = current.map((rgb) => rgb.slice())
      let fromRim = target === colors[allInIndex] ? 1 : 0
      let progress = 1
      const filter = new Filter({
        glProgram: GlProgram.from({ vertex, fragment }),
        resources: {
          ink: {
            uTime: { value: 0, type: 'f32' },
            uAllIn: { value: fromRim, type: 'f32' },
            uDeep: { value: current[0], type: 'vec3<f32>' },
            uInk: { value: current[1], type: 'vec3<f32>' },
            uLight: { value: current[2], type: 'vec3<f32>' },
            uAccent: { value: current[3], type: 'vec3<f32>' },
          },
        },
      })
      bg.filters = [filter]
      app.stage.addChild(bg)
      const settings = filter.resources.ink.uniforms
      const size = () => {
        const a = innerWidth / innerHeight
        const h = Math.min(450, Math.ceil(innerHeight * 0.52))
        app.renderer.resize(Math.ceil(h * a), h)
        bg.width = app.screen.width
        bg.height = app.screen.height
        app.render()
      }
      size()
      window.addEventListener('resize', size)
      let last = performance.now()
      let nextGlow = last
      let frame: number
      const tick = (now: number) => {
        frame = requestAnimationFrame(tick)
        const { motion, index } = active.current
        // Throttle only the idle glow. Palette changes follow display frames.
        if (target === colors[index] && progress === 1 && (!motion || now < nextGlow)) return
        const dt = Math.max(0, Math.min((now - last) / 1000, 0.1))
        last = now
        if (target !== colors[index]) {
          current.forEach((rgb, i) => from[i].set(rgb))
          fromRim = settings.uAllIn
          target = colors[index]
          progress = 0
        }
        if (progress < 1) {
          nextGlow = now
          const duration = index === allInIndex ? 1.1 : 1.6
          progress = motion ? Math.min(1, progress + dt / duration) : 1
          const t = progress * progress * (3 - 2 * progress)
          settings.uAllIn = fromRim + ((index === allInIndex ? 1 : 0) - fromRim) * t
          current.forEach((rgb, i) => {
            for (let j = 0; j < rgb.length; j++) {
              rgb[j] = from[i][j] + (target[i][j] - from[i][j]) * t
            }
          })
        }
        if (progress === 1) nextGlow = Math.max(nextGlow + 1000 / 24, now)
        if (motion) settings.uTime += dt
        app.render()
      }
      frame = requestAnimationFrame(tick)
      dispose = () => {
        cancelAnimationFrame(frame)
        window.removeEventListener('resize', size)
        app.destroy(true, { children: true })
      }
    }
    void start().catch(() => {
      holder.current?.classList.add('fallback')
    })
    return () => {
      stopped = true
      dispose?.()
    }
  }, [])
  return (
    <div
      aria-hidden
      className={'felt ' + (quiet ? 'quiet' : '')}
      data-rank={rank}
      style={{ backgroundColor: '#' + palettes[index][0].toString(16).padStart(6, '0') }}
      ref={holder}
    />
  )
}
