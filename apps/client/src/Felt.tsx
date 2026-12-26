import { useEffect, useRef } from 'react'

const vertex = `#version 300 es
out vec2 vTextureCoord;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
  vTextureCoord = vec2(x * 0.5 + 0.5, 0.5 - y * 0.5);
}`

export type FeltTheme = number | 'all-in'

// HAND_NAMES order. The first color doubles as the non-WebGL backdrop.
// Each rank pairs a softer, muted felt tint with the deeper chroma of its matching card effect.
const handPalettes = [
  [0x081c30, 0x0b546a, 0x39b5bd, 0xf8c67d], // 0 · 默认 / 高牌（经典暗青桌布）
  [0x1a3246, 0x346180, 0x7cb5d6, 0xcceeff], // 1 · 一对（淡冰蓝，配深冰青银箔）
  [0x262846, 0x4c5182, 0x959bd1, 0xdfe2ff], // 2 · 两对（淡薰衣草蓝紫，配深紫蓝棱箔）
  [0x36243b, 0x67466e, 0xb58bb8, 0xf7d2e6], // 3 · 三条（淡霞紫粉，配浓郁丝绸流彩）
  [0x183836, 0x2f6b64, 0x72bfb2, 0xcdf7ec], // 4 · 顺子（淡薄荷青，配深霓虹薄荷）
  [0x22304d, 0x415987, 0x85a2d1, 0xd4e6ff], // 5 · 同花（淡星雾靛蓝，配深蓝星夜）
  [0x3d2835, 0x734e62, 0xc293ac, 0xfad9e8], // 6 · 葫芦（淡樱雾粉，配浓郁樱霞落樱）
  [0x402629, 0x784846, 0xc27e70, 0xf7cba4], // 7 · 四条（淡余烬绯灰，配深黑曜烈焰）
  [0x262954, 0x4b518c, 0x8d97cf, 0xdce4ff], // 8 · 同花顺（淡星穹紫蓝，配深星穹双彗）
  [0x3c3323, 0x736140, 0xc2aa76, 0xf7e8be], // 9 · 皇家同花顺（淡香槟暖金，配深炽金流星）
  [0x3e222f, 0x7d3a50, 0xd48292, 0xffdf99], // 10 · 五条（猩红炽金）
  [0x382042, 0x6f3b80, 0xc082cf, 0xffe2a8], // 11 · 同花葫芦（星紫流金）
  [0x26254d, 0x4e4a96, 0x9992e0, 0xffe6a6], // 12 · 同花四条（穹宇曜金）
  [0x44321c, 0x8a642f, 0xdfb462, 0xfff3cc], // 13 · 同花五条（圣金极耀）
]
const allInIndex = handPalettes.length
const palettes = [...handPalettes, [0x290f20, 0x8a2030, 0xf0592a, 0xffc35f]]
const colors = palettes.map((palette) => palette.map((hex) =>
  new Float32Array([hex >> 16, (hex >> 8) & 255, hex & 255]).map((channel) => channel / 255),
))

const contourMath = `
vec2 bend(vec2 p, vec2 center, float amount) {
  vec2 v = p - center;
  float a = amount * exp(-3.9 * dot(v,v));
  return center + mat2(cos(a),sin(a),-sin(a),cos(a)) * v;
}`

// Static contour fields depend only on viewport UV and are baked once per resize.
const bakeFragment = `#version 300 es
precision highp float;
in vec2 vTextureCoord;
layout(location = 0) out vec4 fieldA;
layout(location = 1) out vec4 fieldB;
${contourMath}
void main() {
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
  float phase = 2.3*sin(4.*p.x+8.*p.y+2.3*f);
  float tintAmp = edge*edge*(.013+.087*ridge*ridge+.055*line*h);
  float rim = smoothstep(.48,1.,edge);
  fieldA = vec4(base, tint, tintAmp, phase);
  fieldB = vec4(accent, rim * (.12 + .18*line), rim * .035, 0.);
}`

const bakedFragment = `#version 300 es
precision highp float;
out vec4 finalColor;
uniform sampler2D uFieldA;
uniform sampler2D uFieldB;
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uInk;
uniform vec3 uLight;
uniform vec3 uAccent;
uniform float uAllIn;
void main() {
  ivec2 coord = ivec2(gl_FragCoord.xy);
  vec4 a = texelFetch(uFieldA, coord, 0);
  vec4 b = texelFetch(uFieldB, coord, 0);
  float glow = .63*sin(.52*uTime+a.w) + .37*cos(.39*uTime-a.w);
  float tint = a.y + a.z * glow;
  float accent = b.x + uAllIn * (b.y + b.z * glow);
  vec3 c = mix(uDeep,uInk,a.x) + (uLight-uInk)*tint + (uAccent-uInk)*accent;
  finalColor = vec4(c,1.);
}`

// Direct single-pass fallback when half-float render targets are unavailable.
const directFragment = `#version 300 es
precision highp float;
in vec2 vTextureCoord;
out vec4 finalColor;
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uInk;
uniform vec3 uLight;
uniform vec3 uAccent;
uniform float uAllIn;
${contourMath}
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
  float phase = 2.3*sin(4.*p.x+8.*p.y+2.3*f);
  float glow = .63*sin(.52*uTime+phase) + .37*cos(.39*uTime-phase);
  tint += edge*edge*(.013+.087*ridge*ridge+.055*line*h)*glow;
  accent += uAllIn * smoothstep(.48,1.,edge) * (.12 + .18*line + .035*glow);
  vec3 c = mix(uDeep,uInk,base) + (uLight-uInk)*tint + (uAccent-uInk)*accent;
  finalColor = vec4(c,1.);
}`

function compileShader(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)
  if (!shader) throw new Error('Shader allocation failed')
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader)
    gl.deleteShader(shader)
    throw new Error(info || 'Shader compile failed')
  }
  return shader
}

function createProgram(gl: WebGL2RenderingContext, vs: WebGLShader, fsSource: string) {
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource)
  const program = gl.createProgram()
  if (!program) {
    gl.deleteShader(fs)
    throw new Error('Program allocation failed')
  }
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program)
    gl.deleteProgram(program)
    throw new Error(info || 'Program link failed')
  }
  return program
}

function createFieldTexture(gl: WebGL2RenderingContext) {
  const tex = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  return tex
}

export function Felt({ motion, quiet, rank }: { motion: boolean; quiet: boolean; rank: FeltTheme }) {
  const holder = useRef<HTMLDivElement>(null)
  const index = rank === 'all-in' ? allInIndex : colors[rank] ? rank : 0
  const active = useRef({ motion, index })
  active.current = { motion, index }
  const wake = useRef<(() => void) | undefined>(undefined)

  useEffect(() => {
    wake.current?.()
  }, [motion, index])

  useEffect(() => {
    const el = holder.current
    if (!el) return
    let gl: WebGL2RenderingContext | null = null
    let canvas: HTMLCanvasElement | undefined
    let frame = 0
    let vs: WebGLShader | null = null
    let renderProgram: WebGLProgram | null = null
    let bakeProgram: WebGLProgram | null = null
    let vao: WebGLVertexArrayObject | null = null
    let fbo: WebGLFramebuffer | null = null
    let texA: WebGLTexture | null = null
    let texB: WebGLTexture | null = null

    try {
      canvas = document.createElement('canvas')
      gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'low-power',
      })
      if (!gl) throw new Error('WebGL2 unavailable')

      vs = compileShader(gl, gl.VERTEX_SHADER, vertex)
      vao = gl.createVertexArray()
      gl.bindVertexArray(vao)

      const canBake = Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))
      let useBaked = false
      if (canBake) {
        try {
          bakeProgram = createProgram(gl, vs, bakeFragment)
          renderProgram = createProgram(gl, vs, bakedFragment)
          fbo = gl.createFramebuffer()
          texA = createFieldTexture(gl)
          texB = createFieldTexture(gl)
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 2, 2, 0, gl.RGBA, gl.HALF_FLOAT, null)
          gl.bindTexture(gl.TEXTURE_2D, texA)
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 2, 2, 0, gl.RGBA, gl.HALF_FLOAT, null)
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texA, 0)
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, texB, 0)
          gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1])
          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
            useBaked = true
          }
          gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        } catch {
          useBaked = false
        }
      }
      if (!useBaked) {
        if (bakeProgram) { gl.deleteProgram(bakeProgram); bakeProgram = null }
        if (renderProgram) { gl.deleteProgram(renderProgram); renderProgram = null }
        if (fbo) { gl.deleteFramebuffer(fbo); fbo = null }
        if (texA) { gl.deleteTexture(texA); texA = null }
        if (texB) { gl.deleteTexture(texB); texB = null }
        renderProgram = createProgram(gl, vs, directFragment)
      }

      const program = renderProgram!
      gl.useProgram(program)
      const uTime = gl.getUniformLocation(program, 'uTime')
      const uAllIn = gl.getUniformLocation(program, 'uAllIn')
      const uDeep = gl.getUniformLocation(program, 'uDeep')
      const uInk = gl.getUniformLocation(program, 'uInk')
      const uLight = gl.getUniformLocation(program, 'uLight')
      const uAccent = gl.getUniformLocation(program, 'uAccent')
      if (useBaked) {
        gl.uniform1i(gl.getUniformLocation(program, 'uFieldA'), 0)
        gl.uniform1i(gl.getUniformLocation(program, 'uFieldB'), 1)
      }

      el.appendChild(canvas)

      let target = colors[active.current.index]
      const current = target.map((rgb) => rgb.slice())
      const from = current.map((rgb) => rgb.slice())
      let rimValue = target === colors[allInIndex] ? 1 : 0
      let fromRim = rimValue
      let progress = 1
      let time = 0

      const draw = () => {
        if (!gl || !renderProgram) return
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.viewport(0, 0, canvas!.width, canvas!.height)
        gl.useProgram(renderProgram)
        if (useBaked) {
          gl.activeTexture(gl.TEXTURE0)
          gl.bindTexture(gl.TEXTURE_2D, texA)
          gl.activeTexture(gl.TEXTURE1)
          gl.bindTexture(gl.TEXTURE_2D, texB)
        }
        gl.uniform1f(uTime, time)
        gl.uniform1f(uAllIn, rimValue)
        gl.uniform3fv(uDeep, current[0])
        gl.uniform3fv(uInk, current[1])
        gl.uniform3fv(uLight, current[2])
        gl.uniform3fv(uAccent, current[3])
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }

      const bake = (w: number, h: number) => {
        if (!gl || !useBaked || !bakeProgram) return
        gl.bindTexture(gl.TEXTURE_2D, texA)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null)
        gl.bindTexture(gl.TEXTURE_2D, texB)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null)
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
        gl.viewport(0, 0, w, h)
        gl.useProgram(bakeProgram)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      }

      const size = () => {
        const a = innerWidth / Math.max(1, innerHeight)
        const h = Math.max(1, Math.min(450, Math.ceil(innerHeight * 0.52)))
        const w = Math.max(1, Math.ceil(h * a))
        if (canvas!.width !== w || canvas!.height !== h) {
          canvas!.width = w
          canvas!.height = h
          bake(w, h)
        }
        draw()
      }

      let last = performance.now()
      let nextGlow = last

      const needsLoop = () =>
        !document.hidden && (active.current.motion || target !== colors[active.current.index] || progress < 1)

      const tick = (now: number) => {
        frame = 0
        if (document.hidden) return
        const { motion, index } = active.current
        const dirty = target !== colors[index] || progress < 1
        if (!dirty && !motion) return
        if (dirty || now >= nextGlow) {
          const dt = Math.max(0, Math.min((now - last) / 1000, 0.1))
          last = now
          if (target !== colors[index]) {
            current.forEach((rgb, i) => from[i].set(rgb))
            fromRim = rimValue
            target = colors[index]
            progress = 0
          }
          if (progress < 1) {
            nextGlow = now
            const duration = index === allInIndex ? 1.1 : 1.6
            progress = motion ? Math.min(1, progress + dt / duration) : 1
            const t = progress * progress * (3 - 2 * progress)
            rimValue = fromRim + ((index === allInIndex ? 1 : 0) - fromRim) * t
            current.forEach((rgb, i) => {
              for (let j = 0; j < rgb.length; j++) {
                rgb[j] = from[i][j] + (target[i][j] - from[i][j]) * t
              }
            })
          }
          if (progress === 1) nextGlow = Math.max(nextGlow + 1000 / 24, now)
          if (motion) time += dt
          draw()
        }
        if (needsLoop()) frame = requestAnimationFrame(tick)
      }

      const schedule = () => {
        if (!frame && needsLoop()) {
          last = performance.now()
          if (target !== colors[active.current.index]) nextGlow = last
          frame = requestAnimationFrame(tick)
        }
      }

      const onResize = () => {
        size()
        schedule()
      }

      const onVisibility = () => {
        if (document.hidden) {
          cancelAnimationFrame(frame)
          frame = 0
        } else {
          schedule()
        }
      }

      size()
      wake.current = schedule
      window.addEventListener('resize', onResize)
      document.addEventListener('visibilitychange', onVisibility)
      schedule()

      return () => {
        wake.current = undefined
        cancelAnimationFrame(frame)
        window.removeEventListener('resize', onResize)
        document.removeEventListener('visibilitychange', onVisibility)
        if (gl) {
          if (vs) gl.deleteShader(vs)
          if (bakeProgram) gl.deleteProgram(bakeProgram)
          if (renderProgram) gl.deleteProgram(renderProgram)
          if (texA) gl.deleteTexture(texA)
          if (texB) gl.deleteTexture(texB)
          if (fbo) gl.deleteFramebuffer(fbo)
          if (vao) gl.deleteVertexArray(vao)
        }
        canvas?.remove()
      }
    } catch {
      el.classList.add('fallback')
      canvas?.remove()
      return undefined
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
