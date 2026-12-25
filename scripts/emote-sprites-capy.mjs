// 12 bare-headed & costumed Bread-Loaf Capybara animated pixel emotes (all 16 frames x 32x32).
// Invoked automatically by scripts/emote-sprites.mjs.

const INK = '#171329'

const CAPY_THEMES = {
  normal: {
    topGlint: '#fff0d6', hi: '#fae0ba', body: '#e5aa6e',
    snout: '#d4935d', shade: '#c48350', ear: '#ba7c49',
    foot: '#7d4929', nose: '#4d2712',
  },
  rage: {
    topGlint: '#ffd1d6', hi: '#ff9ca6', body: '#f05461',
    snout: '#d93848', shade: '#bd2637', ear: '#bd2637',
    foot: '#7a1926', nose: '#470d16',
  },
}

const COIN_FRAMES = [
  ['.xxxx.', 'xwyoyx', 'xyyoyx', 'xyonox', 'xoonox', '.xxxx.'],
  ['..xx..', '.xwyx.', '.xyox.', '.xynx.', '.xonx.', '..xx..'],
  ['..xx..', '..wx..', '..yx..', '..ox..', '..nx..', '..xx..'],
  ['..xx..', '.xwyx.', '.xyox.', '.xynx.', '.xonx.', '..xx..'],
]
const COIN_PAL = { x: INK, w: '#fffef7', y: '#ffe85c', o: '#ff9b24', n: '#cf5b15' }
const LETTER_Z = ['xxxx', '..x.', '.x..', 'xxxx']
const SMALL_Z = ['xxx', '..x', '.x.', 'xxx']

function ellipseClamped(canvas, cx, cy, rx, ry, hex, alpha = 255, maxY = 31) {
  for (let y = Math.floor(cy - ry); y <= Math.min(maxY, Math.ceil(cy + ry)); y++) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.02) canvas.px(x, y, hex, alpha)
    }
  }
}

export async function buildCapyEmotes(ctx) {
  const { PixelCanvas, HEART_PAL, MINI_HEART, drawSparkle, writeStrip } = ctx

  function drawKapibara(target, ox = 0, oy = 0, opts = {}) {
    const {
      theme = 'normal',
      eye = 'chill',
      mouth = 'calm',
      squish = 0,
      feet = 'sit',
      blush = 'normal',
      earDip = 0,
      showEar = true,
      clipMaxY = 27,
      shadow = true,
      paintOutfit = null,
      clownNose = false,
    } = opts
    const th = CAPY_THEMES[theme] ?? CAPY_THEMES.normal
    const layer = new PixelCanvas()

    if (shadow) {
      const shRx = Math.max(7.5, 11.4 + squish * 0.5 - Math.max(0, -oy) * 0.5)
      target.ellipse(16 + ox, 29, shRx, 1.3, INK, Math.max(28, 54 - Math.max(0, -oy) * 5))
    }

    const by = 23.2 + oy + squish * 0.6
    const hy = 20.8 + oy + squish * 0.7
    const maxY = Math.min(clipMaxY, Math.round(27 + oy))

    const earY = 16.4 + oy + squish * 0.7 + earDip
    if (showEar) {
      layer.ellipse(13.5 + ox, earY, 1.8, 1.5, th.ear)
      layer.px(13 + ox, earY - 0.8, th.hi)
      layer.px(14 + ox, earY + 0.2, th.foot)
    }

    ellipseClamped(layer, 14.5 + ox, by, 10.6 + squish * 0.55, Math.max(3.8, 5.0 - squish * 0.45), th.body, 255, maxY)
    ellipseClamped(layer, 20.6 + ox, hy, 6.2 + squish * 0.2, Math.max(3.6, 4.6 - squish * 0.4), th.body, 255, maxY)
    ellipseClamped(layer, 24.0 + ox, hy + 1.0, 3.6, Math.max(2.6, 3.2 - squish * 0.2), th.body, 255, maxY)

    ellipseClamped(layer, 14.0 + ox, by - 2.2, 8.2, Math.max(1.5, 2.2 - squish * 0.2), th.hi, 255, Math.min(maxY, 26 + oy))
    ellipseClamped(layer, 19.8 + ox, hy - 2.2, 4.6, Math.max(1.3, 1.8 - squish * 0.15), th.hi, 255, Math.min(maxY, 26 + oy))
    layer.rect(14 + ox, Math.round(hy - 3.6), 7, 1, th.topGlint)

    if (maxY >= 24) {
      ellipseClamped(layer, 15.5 + ox, maxY - 0.8, 9.2 + squish * 0.4, 1.5, th.shade, 255, maxY)
    }

    const fy = Math.min(maxY - 1, Math.round(26 + oy))
    if (feet === 'sit') {
      layer.rect(8 + ox, fy, 3, 2, th.foot)
      layer.rect(20 + ox, fy, 3, 2, th.foot)
    } else if (feet === 'hop') {
      layer.rect(8 + ox, fy + 1, 3, 2, th.foot)
      layer.rect(20 + ox, fy + 1, 3, 2, th.foot)
    }

    if (paintOutfit) paintOutfit(layer, { ox, oy, by, hy, maxY, squish })

    const ey = Math.round(hy - 0.8)
    if (eye === 'chill') {
      layer.rect(19 + ox, ey, 3, 1, INK)
    } else if (eye === 'happy') {
      layer.px(19 + ox, ey, INK); layer.px(20 + ox, ey - 1, INK); layer.px(21 + ox, ey, INK)
    } else if (eye === 'sleep') {
      layer.px(19 + ox, ey, INK); layer.px(20 + ox, ey + 1, INK); layer.px(21 + ox, ey, INK)
    } else if (eye === 'dot') {
      layer.rect(19 + ox, ey - 1, 2, 2, INK)
      layer.px(19 + ox, ey - 1, '#fffef7')
    } else if (eye === 'cry') {
      layer.rect(19 + ox, ey, 3, 2, INK)
      layer.px(19 + ox, ey, '#dff9ff')
      layer.px(20 + ox, ey + 1, '#47b6f5')
    } else if (eye === 'sparkle') {
      layer.rect(19 + ox, ey - 1, 3, 2, INK)
      layer.px(19 + ox, ey - 1, '#ffe85c')
      layer.px(21 + ox, ey, '#fffef7')
    }

    if (blush !== 'none') {
      const col = blush === 'bright' ? '#ff708e' : '#ffa1b3'
      layer.rect(18 + ox, ey + 2, 3, 2, col)
      layer.px(18 + ox, ey + 2, '#ffd4de')
    }

    const ny = Math.round(hy + 0.2)
    layer.ellipse(25.2 + ox, ny + 0.5, 2.0, 1.6, th.snout)
    if (clownNose) {
      layer.circle(26.5 + ox, ny - 0.5, 1.7, '#ee3647')
      layer.px(26 + ox, ny - 1, '#ff9eb0')
      layer.px(25 + ox, ny + 1, th.nose)
    } else {
      layer.px(26 + ox, ny - 1, th.nose); layer.px(27 + ox, ny - 1, th.nose)
      if (mouth === 'open') {
        layer.rect(25 + ox, ny + 1, 2, 2, '#7d1e3b')
        layer.px(26 + ox, ny + 2, '#ff7a96')
      } else {
        layer.px(26 + ox, ny, th.nose)
        layer.px(25 + ox, ny + 1, th.nose)
      }
    }

    layer.outline(INK)
    target.composite(layer, 0, 0)
  }

  function drawOrange(c, cx, cy, rx, ry, leaf = true, leafTilt = 0) {
    const g = new PixelCanvas()
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x - cx) / rx, dy = (y - cy) / ry
        if (dx * dx + dy * dy <= 1.02) {
          let col = '#ff941a'
          if (dy > 0.45) col = '#d95d14'
          else if (dx < 0.2 && dy < 0.15) col = '#ffd257'
          g.px(x, y, col)
        }
      }
    }
    g.px(Math.round(cx - rx * 0.35), Math.round(cy - ry * 0.35), '#fffef7')
    if (leaf) {
      g.px(Math.round(cx), Math.round(cy - ry - 0.5), '#1f8a3d')
      g.rect(Math.round(cx + 1), Math.round(cy - ry - 1.5 - leafTilt), 2, 2, '#4fd165')
      g.px(Math.round(cx + 2), Math.round(cy - ry - 1.5 - leafTilt), '#8bf07a')
    }
    g.outline(INK)
    c.composite(g, 0, 0)
  }

  const makeFrames = (fn) => Array.from({ length: 16 }, (_, i) => fn(i))

  // 1. 情绪稳定 (capy-chill) — 初始素豚本豚（光头清爽不顶橘子）
  await writeStrip('capy-chill', makeFrames((i) => {
    const c = new PixelCanvas()
    const breath = (i >= 2 && i <= 6) || (i >= 11 && i <= 14) ? 0.65 : 0
    const happy = i >= 7 && i <= 10
    drawKapibara(c, 0, -1, {
      eye: happy ? 'happy' : 'chill',
      blush: happy ? 'bright' : 'normal',
      squish: breath,
      earDip: i === 3 || i === 12 ? 1 : 0,
    })
    if (i >= 2 && i <= 6) {
      const t = i - 2
      c.px(28, 18 - Math.floor(t * 0.6), '#7daec4')
      if (t >= 1) c.px(29, 17 - Math.floor(t * 0.6), '#a8d5e5')
      if (t >= 2 && t <= 4) c.px(30, 16 - Math.floor(t * 0.6), '#a8d5e5')
    }
    if (happy) {
      c.stamp(MINI_HEART, HEART_PAL, 16, 8 - Math.floor((i - 7) * 0.7))
      drawSparkle(c, 7, 11 + (i % 2), i, '#ffe85c')
      drawSparkle(c, 25, 10, i + 1, '#8ce8b6')
    } else if (i % 8 < 4) {
      drawSparkle(c, 6, 12, Math.floor(i / 2), '#8ce8b6')
      drawSparkle(c, 24, 11, Math.floor(i / 2) + 2, '#ffe85c')
    }
    return c
  }))

  // 2. 叠橘杂技 (capy-stack) — 叠叠双橘摇晃
  await writeStrip('capy-stack', makeFrames((i) => {
    const c = new PixelCanvas()
    const breath = (i >= 2 && i <= 5) || (i >= 10 && i <= 13) ? 0.6 : 0
    const sway = Math.round(Math.sin((i / 16) * Math.PI * 2) * 1.4)
    const happy = i >= 6 && i <= 10
    drawKapibara(c, 0, 0, {
      eye: happy ? 'happy' : 'chill',
      blush: happy ? 'bright' : 'normal',
      squish: breath,
      earDip: i === 4 || i === 12 ? 1 : 0,
    })
    const bigY = 13.4 + breath
    const bigX = 18.0 + Math.round(sway * 0.4)
    drawOrange(c, bigX, bigY, 3.1, 2.4, false)
    drawOrange(c, bigX + sway, bigY - 4.1 + (sway ? 0.3 : 0), 2.1, 1.7, true, sway ? 1 : 0)
    if (happy) {
      c.stamp(MINI_HEART, HEART_PAL, 5, 11 - Math.floor((i - 6) * 0.6))
      drawSparkle(c, 26, 9 + (i % 2), i, '#ffe85c')
    } else if (i % 8 < 4) drawSparkle(c, 6, 13, Math.floor(i / 2), '#8ce8b6')
    return c
  }))

  // 3. 泡汤毛巾 (capy-bath) — 温泉木桶 + 折叠日式白毛巾 + 水面小黄鸭
  await writeStrip('capy-bath', makeFrames((i) => {
    const c = new PixelCanvas()
    const bob = (i >= 3 && i <= 6) || (i >= 11 && i <= 14) ? 1 : 0
    const happy = i >= 7 && i <= 12
    c.ellipse(16, 29, 12.2, 1.3, INK, 54)

    const backTub = new PixelCanvas()
    backTub.ellipse(16, 20.4, 11.4, 2.2, '#b87640')
    backTub.ellipse(16, 20.6, 10.2, 1.6, '#6ed4ff')
    backTub.outline(INK)
    c.composite(backTub, 0, 0)

    drawKapibara(c, -1, -5 + bob, {
      eye: happy ? 'happy' : 'chill',
      blush: 'bright',
      feet: 'none',
      clipMaxY: 21,
      shadow: false,
    })

    const towel = new PixelCanvas()
    const ty = 9 + bob
    towel.rect(14, ty, 7, 3, '#fffef7')
    towel.rect(15, ty, 5, 1, '#ffffff')
    towel.rect(14, ty + 2, 7, 1, '#c8dce8')
    towel.rect(15, ty + 1, 5, 1, '#e6f2f8')
    towel.rect(16, ty + 1, 3, 1, '#ff8090')
    towel.outline('#435e73')
    c.composite(towel, 0, 0)

    const tub = new PixelCanvas()
    tub.ellipse(16, 21.4, 11.2, 1.7, '#5ac8fa')
    tub.ellipse(16, 20.9, 9.8, 1.0, '#c2f2ff')
    const rip = (i % 8) < 4 ? 0 : 1
    tub.rect(7 + rip, 21, 3, 1, '#fffef7')
    tub.rect(21 - rip, 21, 3, 1, '#fffef7')
    for (let y = 22; y <= 27; y++) {
      const hw = y < 25 ? 11 : 10
      for (let x = 16 - hw; x <= 16 + hw; x++) {
        let col = '#c98d52'
        if (y === 22) col = '#f2c48a'
        else if (y === 24 || y === 26) col = '#7a4722'
        else if (x === 9 || x === 16 || x === 23) col = '#9c6230'
        else if (x < 10) col = '#e3ab6f'
        else if (x > 22) col = '#a36834'
        tub.px(x, y, col)
      }
    }
    tub.rect(7, 24, 3, 1, '#ad6d36')
    tub.rect(7, 26, 3, 1, '#ad6d36')
    tub.outline(INK)
    c.composite(tub, 0, 0)

    const dk = new PixelCanvas()
    const dky = 18 + (bob ? 0 : 1)
    dk.rect(6, dky + 1, 4, 2, '#ffe44d')
    dk.rect(7, dky - 1, 3, 2, '#fff078')
    dk.px(8, dky, INK)
    dk.px(10, dky, '#ff7b1a')
    dk.outline(INK)
    c.composite(dk, 0, 0)

    const s1 = i % 8, sy1 = 13 - Math.floor(s1 * 0.9)
    if (sy1 >= 4) { c.px(4 + (s1 % 4 < 2 ? 0 : 1), sy1, '#7daec4'); c.px(5, sy1 - 1, '#a8d5e5'); c.px(4, sy1 - 2, '#7daec4') }
    const s2 = (i + 4) % 8, sy2 = 13 - Math.floor(s2 * 0.9)
    if (sy2 >= 4) { c.px(27 - (s2 % 4 < 2 ? 0 : 1), sy2, '#7daec4'); c.px(26, sy2 - 1, '#a8d5e5'); c.px(27, sy2 - 2, '#7daec4') }
    if (happy) c.stamp(MINI_HEART, HEART_PAL, 24, 5 - Math.floor((i - 7) * 0.4))
    return c
  }))

  // 4. 小丑豚了 (capy-jester) — 红蓝三尖小丑帽 + 金铃铛 + 白荷叶领 + 红鼻子
  await writeStrip('capy-jester', makeFrames((i) => {
    const c = new PixelCanvas()
    const bob = i % 8 === 2 || i % 8 === 3 ? 0.8 : 0
    const bellSway = Math.round(Math.sin((i / 8) * Math.PI * 2))
    const honk = i === 6 || i === 7 || i === 14 || i === 15
    drawKapibara(c, 0, 0, {
      eye: honk ? 'happy' : 'chill',
      blush: 'bright',
      squish: bob,
      showEar: false,
      clownNose: true,
      paintOutfit: (layer, { hy }) => {
        const cy = Math.round(hy + 2.5)
        layer.rect(14, cy, 4, 4, '#fffef7')
        layer.px(15, cy - 1, '#fffef7')
        layer.px(14, cy + 1, '#dce6f2')
        layer.px(16, cy + 3, '#dce6f2')
        ellipseClamped(layer, 10.5, 22.8 + bob * 0.6, 5.2, 3.6, '#5745b8', 255, 26)
        layer.px(9, 22 + Math.round(bob), '#ffe85c')
        layer.px(12, 23 + Math.round(bob), '#ee3647')
      },
    })
    const hat = new PixelCanvas()
    const hy0 = Math.round(16 + bob)
    hat.rect(14, hy0, 9, 2, '#ffe85c')
    hat.rect(15, hy0 + 1, 7, 1, '#cf5b15')
    hat.line(15, hy0, 10 + bellSway, hy0 - 5, '#ee3647')
    hat.line(16, hy0, 11 + bellSway, hy0 - 5, '#ff6b7a')
    hat.rect(13, hy0 - 3, 4, 3, '#ee3647')
    hat.rect(17, hy0 - 5, 3, 5, '#3b7df5')
    hat.px(18 + bellSway, hy0 - 6, '#6ba6ff')
    hat.px(19 + bellSway, hy0 - 7, '#3b7df5')
    hat.line(21, hy0, 24 + bellSway, hy0 - 4, '#ee3647')
    hat.line(20, hy0, 23 + bellSway, hy0 - 4, '#ff6b7a')
    hat.rect(9 + bellSway, hy0 - 6, 2, 2, '#ffe85c')
    hat.rect(19 + bellSway, hy0 - 8, 2, 2, '#ffe85c')
    hat.rect(24 + bellSway, hy0 - 5, 2, 2, '#ffe85c')
    hat.outline(INK)
    c.composite(hat, 0, 0)
    if (honk) {
      drawSparkle(c, 29, 17, 1, '#ee3647')
      drawSparkle(c, 6, 10, i, '#ffe85c')
    } else if (i % 4 < 2) drawSparkle(c, 27, 9, i, '#6ba6ff')
    return c
  }))

  // 5. 红袍豚王 (capy-king) — 镶毛边红丝绒国王披风 + 宝石金皇冠
  await writeStrip('capy-king', makeFrames((i) => {
    const c = new PixelCanvas()
    const breath = (i >= 4 && i <= 8) ? 0.5 : 0
    const flutter = i % 4 < 2 ? 0 : 1
    const wink = i >= 10 && i <= 13
    drawKapibara(c, 0, 0, {
      eye: wink ? 'happy' : 'chill',
      blush: 'normal',
      squish: breath,
      paintOutfit: (layer, { by }) => {
        ellipseClamped(layer, 10.8, by - 0.5, 7.6, 4.4, '#c92238', 255, 26)
        ellipseClamped(layer, 10.0, by - 1.8, 5.8, 2.2, '#ee3b51', 255, 25)
        layer.rect(15, Math.round(by - 3.6), 3, 6, '#fffef7')
        layer.px(16, Math.round(by - 2), INK)
        layer.px(16, Math.round(by + 1), INK)
        layer.rect(4 - flutter, 24, 12, 2, '#fffef7')
        layer.px(6, 25, '#dce6f2'); layer.px(11, 25, '#dce6f2')
        layer.rect(17, Math.round(by - 1.5), 2, 2, '#ffe85c')
      },
    })
    const cr = new PixelCanvas()
    const cy = Math.round(12 + breath)
    cr.rect(16, cy + 2, 7, 3, '#ffe85c')
    cr.rect(16, cy + 4, 7, 1, '#cf6f15')
    cr.rect(16, cy, 2, 2, '#ffe85c'); cr.px(16, cy, '#fffef7')
    cr.rect(19, cy - 1, 2, 3, '#ffe85c'); cr.px(19, cy - 1, '#fffef7')
    cr.rect(22, cy, 2, 2, '#ff9b24')
    cr.px(19, cy + 3, '#ee3647')
    cr.px(17, cy + 3, '#47b6f5')
    cr.px(22, cy + 3, '#47b6f5')
    cr.outline(INK)
    c.composite(cr, 0, 0)
    drawSparkle(c, 19, 6 + (i % 2), Math.floor(i / 2), '#ffe85c')
    if (i % 8 < 5) drawSparkle(c, 5, 11, Math.floor(i / 2) + 1, '#ffe85c')
    if ((i + 4) % 8 < 5) drawSparkle(c, 27, 11, Math.floor(i / 2) + 2, '#ffe85c')
    return c
  }))

  // 6. 下饭大厨 (capy-chef) — 高厨师帽 + 厨师服红领巾 + 颠勺抛煎蛋
  const eggYs = [17, 17, 15, 11, 8, 6, 6, 8, 12, 16, 17, 17, 17, 17, 17, 17]
  await writeStrip('capy-chef', makeFrames((i) => {
    const c = new PixelCanvas()
    const toss = i === 2 || i === 3
    const catchSq = i === 10 ? 0.8 : 0
    const happy = i >= 10 && i <= 14
    drawKapibara(c, -3, 0, {
      eye: happy ? 'happy' : 'dot',
      blush: 'normal',
      squish: catchSq,
      showEar: false,
      paintOutfit: (layer, { ox, by, hy }) => {
        ellipseClamped(layer, 12 + ox, by + 0.5, 6.4, 3.7, '#fffef7', 255, 26)
        ellipseClamped(layer, 12 + ox, by + 2.2, 5.6, 1.6, '#dce6f2', 255, 26)
        layer.rect(16 + ox, Math.round(hy + 1), 2, 4, '#ee3647')
        layer.px(17 + ox, Math.round(hy + 4), '#ff7a8a')
      },
    })
    const hat = new PixelCanvas()
    const hy0 = Math.round(14 + catchSq)
    hat.rect(12, hy0, 8, 3, '#fffef7')
    hat.rect(12, hy0 + 2, 8, 1, '#c8d9e6')
    hat.circle(13.5, hy0 - 2.5, 2.5, '#fffef7')
    hat.circle(16.2, hy0 - 3.5, 2.8, '#fffef7')
    hat.circle(19.0, hy0 - 2.2, 2.4, '#fffef7')
    hat.px(14, hy0 - 1, '#dce6f2'); hat.px(17, hy0 - 1, '#dce6f2')
    hat.outline(INK)
    c.composite(hat, 0, 0)

    const pan = new PixelCanvas()
    const py = toss ? 20 : 21
    pan.rect(23, py + 1, 2, 1, '#7d4929')
    pan.rect(25, py, 6, 3, '#3b4259')
    pan.rect(26, py, 4, 1, '#6c7796')
    pan.outline(INK)
    c.composite(pan, 0, 0)

    const ey = eggYs[i]
    const egg = new PixelCanvas()
    if (i >= 4 && i <= 7) {
      egg.ellipse(27.5, ey, 2.4, 1.4, '#fffef7')
      egg.ellipse(27.5, ey - 0.3, 1.3, 1.0, '#ffe047')
    } else {
      egg.ellipse(27.5, ey + 1.5, 2.5, 1.3, '#fffef7')
      egg.circle(27.5, ey + 1.0, 1.2, '#ffae24')
      egg.px(27, ey + 0.5, '#ffe85c')
    }
    egg.outline(INK)
    c.composite(egg, 0, 0)

    if (i === 5 || i === 6) drawSparkle(c, 27, 2, i - 5, '#ffe85c')
    if (happy) drawSparkle(c, 6, 10, i, '#ffe85c')
    return c
  }))

  // 7. 魔法改命 (capy-wizard) — 星空巫师帽 + 披风 + 挥星星魔杖
  await writeStrip('capy-wizard', makeFrames((i) => {
    const c = new PixelCanvas()
    const cast = i >= 5 && i <= 11
    const bob = i === 6 || i === 7 ? -1 : 0
    drawKapibara(c, -3, bob, {
      eye: cast ? 'sparkle' : 'chill',
      blush: 'normal',
      showEar: false,
      paintOutfit: (layer, { ox, by }) => {
        ellipseClamped(layer, 11.5 + ox, by - 0.2, 7.2, 4.2, '#4d3596', 255, 26)
        ellipseClamped(layer, 10.5 + ox, by - 1.5, 5.2, 2.0, '#7252cc', 255, 25)
        layer.px(8 + ox, Math.round(by), '#ffe85c')
        layer.px(12 + ox, Math.round(by + 1), '#ffe85c')
        layer.px(14 + ox, Math.round(by - 1), '#8ee4ff')
      },
    })
    const hat = new PixelCanvas()
    const hy0 = 16 + bob
    hat.ellipse(15.5, hy0, 6.2, 1.6, '#4d3596')
    hat.rect(11, hy0 - 1, 9, 1, '#7252cc')
    hat.rect(12, hy0 - 2, 7, 1, '#ffe85c')
    hat.rect(12, hy0 - 5, 6, 3, '#4d3596')
    hat.rect(11, hy0 - 7, 5, 2, '#5e42b5')
    hat.rect(9, hy0 - 9, 4, 2, '#7252cc')
    hat.px(8, hy0 - 8, '#4d3596')
    hat.px(15, hy0 - 4, '#ffe85c')
    hat.outline(INK)
    c.composite(hat, 0, 0)

    const wandTilt = cast ? -2 : 0
    const wand = new PixelCanvas()
    wand.line(25, 24 + bob, 28, 17 + bob + wandTilt, '#9c5a2b')
    const sx = 28, sy = 16 + bob + wandTilt
    wand.rect(sx - 1, sy - 1, 3, 3, '#ffe85c')
    wand.px(sx, sy, '#fffef7')
    wand.outline(INK)
    c.composite(wand, 0, 0)

    if (cast) {
      drawSparkle(c, 27, 8 + (i % 3), i, '#ffe85c')
      drawSparkle(c, 22, 6 + ((i + 1) % 3), i + 1, '#b678ff')
      drawSparkle(c, 5, 11 + (i % 2), i + 2, '#7ce5ff')
    } else if (i % 4 < 2) drawSparkle(c, 26, 10, i, '#ffe85c')
    return c
  }))

  // 8. 睡帽打盹 (capy-sleep) — 蓝白条纹毛球睡帽 + 鼻涕泡 + Zz
  await writeStrip('capy-sleep', makeFrames((i) => {
    const c = new PixelCanvas()
    const breath = i >= 4 && i <= 11 ? 0.9 : 0.2
    drawKapibara(c, -2, 0, {
      eye: 'sleep',
      blush: 'normal',
      squish: breath,
      showEar: false,
    })
    const cap = new PixelCanvas()
    const cy = Math.round(16 + breath * 0.7)
    cap.rect(12, cy, 8, 2, '#fffef7')
    cap.rect(12, cy + 1, 8, 1, '#c8dce8')
    cap.rect(11, cy - 3, 8, 3, '#4794eb')
    cap.rect(12, cy - 2, 6, 1, '#fffef7')
    cap.rect(8, cy - 4, 6, 3, '#4794eb')
    cap.rect(9, cy - 3, 4, 1, '#fffef7')
    cap.rect(6, cy - 2, 3, 2, '#3574c4')
    const pomY = cy + (breath > 0.5 ? 1 : 0)
    cap.circle(5.5, pomY, 1.8, '#fffef7')
    cap.px(5, pomY + 1, '#c8dce8')
    cap.outline(INK)
    c.composite(cap, 0, 0)

    if (i <= 11) {
      const r = i < 3 ? 1.4 : i < 6 ? 2.1 : i < 9 ? 2.8 : 3.2
      const bx = 26 + Math.round(r * 0.4)
      const by = 20.5 - Math.round(r * 0.2)
      const bbl = new PixelCanvas()
      bbl.circle(bx, by, r, '#9be4ff', 225)
      bbl.circle(bx - 0.4, by - 0.4, Math.max(0.8, r - 0.8), '#dff9ff', 245)
      bbl.px(Math.round(bx - r * 0.35), Math.round(by - r * 0.35), '#fffef7')
      bbl.outline('#3678b5')
      c.composite(bbl, 0, 0)
    } else if (i === 12 || i === 13) {
      const d = (i - 12) * 2
      c.px(25 - d, 18 - d, '#47b6f5'); c.px(29, 17 - d, '#47b6f5')
      c.px(29, 23 + d, '#7ce5ff'); c.px(26, 24 + d, '#47b6f5')
    }
    const z1y = 11 - Math.floor((i % 16) * 0.5)
    const z1x = 18 + Math.round(Math.sin(i * 0.5) * 1.2)
    if (z1y >= 2) c.stamp(SMALL_Z, { x: '#386fa4' }, z1x, z1y)
    const z2phase = (i + 8) % 16
    const z2y = 11 - Math.floor(z2phase * 0.55)
    const z2x = 22 + Math.round(Math.cos(z2phase * 0.5) * 1.2)
    if (z2y >= 1 && z2phase < 14) c.stamp(LETTER_Z, { x: '#1e4b85' }, z2x, z2y)
    return c
  }))

  // 9. 青蛙雨衣 (capy-frog) — 绿色大眼青蛙连帽雨衣 + 雨滴踩水蹦跶
  const frogHops = [0, 0, -1, -2, -2, -1, 0, 0.7, 0, 0, -1, -2, -1, 0, 0.6, 0]
  await writeStrip('capy-frog', makeFrames((i) => {
    const c = new PixelCanvas()
    const dy = frogHops[i]
    const oy = dy < 0 ? Math.round(dy) : 0
    const sq = dy > 0 ? dy : 0
    const happy = i === 3 || i === 4 || i === 11 || i === 12
    c.ellipse(16, 28.5, 11.5, 1.4, '#6ed4ff', 175)
    if (sq > 0) {
      c.px(4, 26, '#47b6f5'); c.px(28, 26, '#47b6f5')
      c.px(3, 25, '#dff9ff'); c.px(29, 25, '#dff9ff')
    }
    drawKapibara(c, 0, oy, {
      eye: happy ? 'happy' : 'dot',
      blush: 'bright',
      squish: sq,
      feet: oy < 0 ? 'hop' : 'sit',
      showEar: false,
      shadow: false,
      paintOutfit: (layer, { by, hy, maxY }) => {
        ellipseClamped(layer, 12.2, by - 0.4, 8.8, 4.7, '#43c45b', 255, maxY - 1)
        ellipseClamped(layer, 11.6, by - 2.0, 6.8, 2.3, '#8bf07a', 255, maxY - 2)
        ellipseClamped(layer, 12.6, maxY - 1.2, 7.6, 1.4, '#238c43', 255, maxY - 1)
        layer.ellipse(18.0, hy - 2.6, 5.8, 2.5, '#43c45b')
        layer.ellipse(17.4, hy - 3.3, 4.4, 1.4, '#8bf07a')
        layer.rect(14, Math.round(hy - 1), 3, 5, '#43c45b')
        layer.px(17, Math.round(hy - 1), '#238c43')
        layer.rect(16, Math.round(hy + 3), 2, 2, '#ffe85c')
      },
    })
    const fe = new PixelCanvas()
    const fy0 = 13 + oy + Math.round(sq)
    fe.circle(15.2, fy0, 2.3, '#43c45b')
    fe.px(14.5, fy0 - 1.5, '#8bf07a')
    fe.rect(14, fy0 - 1, 2, 2, '#fffef7'); fe.px(15, fy0, INK)
    fe.circle(20.6, fy0, 2.3, '#43c45b')
    fe.px(20, fy0 - 1.5, '#8bf07a')
    fe.rect(20, fy0 - 1, 2, 2, '#fffef7'); fe.px(21, fy0, INK)
    fe.outline(INK)
    c.composite(fe, 0, 0)

    const drops = [[5, 3], [11, 6], [26, 4], [29, 9]]
    drops.forEach(([dx, phase], idx) => {
      const ry = ((i * 2 + phase * 3) % 16) + 1
      if (ry <= 13) { c.px(dx, ry, '#47b6f5'); c.px(dx, ry - 1, '#a8e4ff') }
      if (idx === 0 && happy) c.stamp(MINI_HEART, HEART_PAL, 6, 7)
    })
    return c
  }))

  // 10. 墨镜暴富 (capy-rich) — 素头黑墨镜 + 粗金链 + 漫天金币雨
  await writeStrip('capy-rich', makeFrames((i) => {
    const c = new PixelCanvas()
    const squish = i === 6 || i === 14 ? 0.7 : 0
    drawKapibara(c, 0, 0, {
      eye: 'none',
      blush: 'normal',
      squish,
      paintOutfit: (layer, { hy }) => {
        const cy = Math.round(hy + 2.5)
        layer.line(14, cy, 18, cy + 3, '#ffe85c')
        layer.line(22, cy + 1, 18, cy + 3, '#ffe85c')
        layer.rect(17, cy + 2, 3, 2, '#ff9b24')
        layer.px(18, cy + 2, '#fffef7')
      },
    })
    const sy = Math.round(19.2 + squish * 0.7)
    const sg = new PixelCanvas()
    sg.rect(14, sy, 3, 1, INK)
    sg.rect(17, sy, 5, 3, INK)
    sg.rect(18, sy + 1, 3, 1, '#2b2745')
    sg.px(22, sy, INK)
    sg.rect(23, sy, 4, 3, INK)
    sg.rect(24, sy + 1, 2, 1, '#2b2745')
    const gf = i % 8
    if (gf < 3) {
      sg.px(18 + gf, sy, '#fffef7'); sg.px(18 + gf, sy + 1, '#bfefff')
      if (24 + gf <= 25) { sg.px(24 + gf, sy, '#fffef7'); sg.px(24 + gf, sy + 1, '#bfefff') }
    } else {
      sg.px(18, sy + 1, '#8496c9'); sg.px(24, sy + 1, '#8496c9')
    }
    c.composite(sg, 0, 0)

    const c1y = ((i * 2) % 16) - 2
    const c2y = (((i + 5) * 2) % 16) - 2
    const c3y = (((i + 11) * 2) % 16) - 2
    if (c1y >= 0 && c1y <= 11) c.stamp(COIN_FRAMES[i % 4], COIN_PAL, 17, c1y)
    if (c2y >= 0 && c2y <= 12) c.stamp(COIN_FRAMES[(i + 2) % 4], COIN_PAL, 4, c2y)
    if (c3y >= 0 && c3y <= 11) c.stamp(COIN_FRAMES[(i + 1) % 4], COIN_PAL, 25, c3y)
    if (i % 4 < 2) drawSparkle(c, 12, 9, i, '#ffe85c')
    if (i === 6 || i === 14) drawSparkle(c, 26, 14, 1, '#ffe85c')
    return c
  }))

  // 11. 红温烧水 (capy-rage) — 气成番茄红但强装淡定，喷出白汽与火星
  await writeStrip('capy-rage', makeFrames((i) => {
    const c = new PixelCanvas()
    const shakeX = i % 2 === 0 ? -1 : 1
    const shakeY = i % 4 === 1 ? -1 : 0
    drawKapibara(c, shakeX, shakeY, {
      theme: 'rage',
      eye: 'chill',
      blush: 'none',
      squish: i % 2 === 0 ? 0.6 : 0,
      earDip: i % 2,
    })
    if (i % 4 < 3) {
      const vx = 16 + shakeX, vy = 15 + shakeY
      c.px(vx, vy, '#ffe85c'); c.px(vx + 2, vy, '#ffe85c')
      c.px(vx + 1, vy + 1, '#fffef7')
      c.px(vx, vy + 2, '#ffe85c'); c.px(vx + 2, vy + 2, '#ffe85c')
    }
    const drawSteamCloud = (cx, cy, size) => {
      const s = new PixelCanvas()
      if (size === 0) {
        s.ellipse(cx, cy, 2.3, 1.8, '#d8eef7')
        s.px(cx - 1, cy - 1, '#fffef7')
      } else if (size === 1) {
        s.circle(cx - 1.2, cy + 0.5, 2.1, '#d8eef7')
        s.circle(cx + 1.3, cy, 2.3, '#d8eef7')
        s.circle(cx, cy - 1.0, 2.1, '#fffef7')
      } else {
        s.circle(cx - 1.8, cy + 0.5, 1.8, '#d8eef7')
        s.circle(cx + 1.8, cy - 0.5, 1.8, '#d8eef7')
        s.circle(cx, cy - 0.8, 1.8, '#fffef7')
      }
      s.outline('#5c859e')
      c.composite(s, 0, 0)
    }
    const p1 = i % 8
    const y1 = 12 - Math.floor(p1 * 1.1)
    if (y1 >= 4) drawSteamCloud(11 - Math.floor(p1 * 0.45), y1, p1 < 3 ? 0 : p1 < 6 ? 1 : 2)
    const p2 = (i + 4) % 8
    const y2 = 12 - Math.floor(p2 * 1.1)
    if (y2 >= 4) drawSteamCloud(21 + Math.floor(p2 * 0.45), y2, p2 < 3 ? 0 : p2 < 6 ? 1 : 2)
    c.px(9 + shakeX, 15, '#ffe85c'); c.px(9 + shakeX, 14, '#ff6b2b')
    c.px(21 + shakeX, 15, '#ffe85c'); c.px(21 + shakeX, 14, '#ff6b2b')
    drawSparkle(c, 5, 11 + (i % 3), i, '#ff6b2b')
    drawSparkle(c, 27, 10 + ((i + 1) % 3), i + 2, '#ffe85c')
    return c
  }))

  // 12. 裹被泪崩 (capy-cry) — 裹蓝格小被子发抖，头顶乌云哗哗像素泪瀑
  await writeStrip('capy-cry', makeFrames((i) => {
    const c = new PixelCanvas()
    const shiver = i % 2 === 0 ? -1 : 0
    const pudRx = 10 + (i % 4 < 2 ? 0.8 : 0)
    c.ellipse(18, 28.5, pudRx, 1.8, '#47b6f5', 220)
    c.ellipse(19, 28.2, pudRx - 3, 1.0, '#b5eeff', 240)
    drawKapibara(c, shiver, 0, {
      eye: 'cry',
      mouth: i % 4 < 2 ? 'open' : 'calm',
      blush: 'none',
      squish: i % 4 < 2 ? 0.6 : 0.2,
      earDip: 1,
      shadow: false,
      paintOutfit: (layer, { ox, by }) => {
        ellipseClamped(layer, 11.2 + ox, by - 0.4, 8.2, 4.7, '#70a8e0', 255, 27)
        ellipseClamped(layer, 10.5 + ox, by - 1.8, 6.2, 2.3, '#a6d2fa', 255, 25)
        layer.rect(6 + ox, Math.round(by), 10, 1, '#4c80bd')
        layer.rect(10 + ox, Math.round(by - 3), 1, 6, '#4c80bd')
        layer.rect(14 + ox, Math.round(by - 2), 1, 5, '#fffef7')
      },
    })
    const cl = new PixelCanvas()
    const clY = 6 + (i % 4 < 2 ? 0 : 1)
    cl.ellipse(15, clY + 1, 5.5, 2.2, '#7b97b8')
    cl.ellipse(13, clY - 0.5, 3.0, 2.2, '#a3bdd9')
    cl.ellipse(17, clY - 0.3, 2.6, 2.0, '#a3bdd9')
    cl.rect(11, clY + 2, 9, 1, '#557094')
    cl.outline(INK)
    c.composite(cl, 0, 0)
    const rPhase = i % 4
    c.px(12, 10 + rPhase, '#47b6f5')
    c.px(16, 11 + ((rPhase + 2) % 4), '#7ce5ff')
    c.px(20, 10 + ((rPhase + 1) % 4), '#47b6f5')
    const tx = 20 + shiver
    const flow = i % 4
    for (let y = 20; y <= 28; y++) {
      const col = (y + flow) % 3 === 0 ? '#dff9ff' : '#47b6f5'
      c.px(tx, y, col)
      c.px(tx - 1, y, '#1e69b8')
      c.px(tx + 1, y, (y + flow) % 2 === 0 ? '#8ee4ff' : '#47b6f5')
    }
    const d1 = i % 4
    c.px(18 - d1, 18 - (d1 < 2 ? 1 : 0), '#47b6f5')
    c.px(23 + d1, 18 - (d1 < 2 ? 1 : 0), '#47b6f5')
    c.px(tx - 3, 27 - (i % 2), '#dff9ff')
    c.px(tx + 3, 27 - ((i + 1) % 2), '#47b6f5')
    return c
  }))
}
