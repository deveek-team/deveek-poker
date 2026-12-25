// 30 additional Stardew-chicken x Balatro-poker animated pixel emotes (all 16 frames x 32x32).
// Invoked automatically by scripts/emote-sprites.mjs.

const FRAMES = 16

function makeFrames(fn) {
  return Array.from({ length: FRAMES }, (_, f) => fn(f))
}

function drawMiniCard(c, x, y, suit = 's') {
  const layer = new c.constructor()
  layer.rect(x, y, 10, 13, '#fffef7')
  layer.rect(x, y + 11, 10, 2, '#ead7b7')
  const col = suit === 'h' || suit === 'd' ? '#ee3647' : '#171329'
  // Mini corner pip + center suit
  layer.px(x + 2, y + 2, col)
  if (suit === 'h') {
    layer.px(x + 4, y + 5, col); layer.px(x + 6, y + 5, col)
    layer.rect(x + 3, y + 6, 5, 2, col)
    layer.rect(x + 4, y + 8, 3, 1, col)
    layer.px(x + 5, y + 9, col)
  } else if (suit === 'd') {
    layer.px(x + 5, y + 5, col)
    layer.rect(x + 4, y + 6, 3, 1, col)
    layer.rect(x + 3, y + 7, 5, 1, col)
    layer.rect(x + 4, y + 8, 3, 1, col)
    layer.px(x + 5, y + 9, col)
  } else {
    // Spade
    layer.px(x + 5, y + 4, col)
    layer.rect(x + 4, y + 5, 3, 1, col)
    layer.rect(x + 3, y + 6, 5, 2, col)
    layer.px(x + 5, y + 8, col)
    layer.rect(x + 4, y + 9, 3, 1, col)
  }
  layer.outline('#171329')
  c.composite(layer)
}

function drawAngerMark(c, x, y, pulse = false) {
  const col = pulse ? '#ff8090' : '#ee3647'
  c.px(x, y + 1, col); c.px(x + 1, y + 1, col); c.px(x + 1, y, col)
  c.px(x + 3, y, col); c.px(x + 3, y + 1, col); c.px(x + 4, y + 1, col)
  c.px(x, y + 3, col); c.px(x + 1, y + 3, col); c.px(x + 1, y + 4, col)
  c.px(x + 3, y + 4, col); c.px(x + 3, y + 3, col); c.px(x + 4, y + 3, col)
}

export async function buildExtraEmotes(api) {
  const { PixelCanvas, PAL, HEART_PAL, MINI_HEART, CHIP, drawStardewChicken, drawFeather, drawSparkle, writeStrip } = api

  // 1. 「偷瞄」 peek: Chicken peeking mischievously over two oversized Ace poker cards!
  const peek = makeFrames((f) => {
    const c = new PixelCanvas()
    const peekY = [14, 13, 10, 8, 7, 7, 7, 7, 7, 7, 7, 8, 10, 13, 14, 14][f]
    const eye = f < 5 ? 'left' : f < 9 ? 'right' : f < 12 ? 'sly' : 'normal'
    drawStardewChicken(c, 7, peekY, { eye, feet: 'none', wing: 'tucked' })
    drawMiniCard(c, 5, 17, 's')
    drawMiniCard(c, 16, 16, 'h')
    if (f >= 4 && f <= 10 && f % 2 === 0) drawSparkle(c, 26, 7, false)
    return c
  })

  // 2. 「掀桌」 flip: Angry chicken flipping a mini teal poker table & sending cards/chips flying!
  const flip = makeFrames((f) => {
    const c = new PixelCanvas()
    if (f <= 3) {
      // Winding up with red cheeks beside the teal poker table
      drawStardewChicken(c, 2, 13 + (f === 2 || f === 3 ? 1 : 0), {
        theme: f >= 2 ? 'rage' : 'white',
        eye: 'angry',
        beak: 'open',
        wing: 'down',
        squish: f >= 2 ? 1 : 0,
      })
      const tbl = new PixelCanvas()
      tbl.rect(17, 20, 12, 3, '#1d7a6e')
      tbl.rect(18, 20, 10, 1, '#46efad')
      tbl.rect(18, 23, 2, 6, '#8a4f2b')
      tbl.rect(26, 23, 2, 6, '#8a4f2b')
      tbl.outline('#171329')
      c.composite(tbl)
      c.stamp(CHIP, PAL, 20, 15)
    } else {
      const t = f - 4
      drawStardewChicken(c, 2, 12 - (t < 3 ? 1 : 0), {
        theme: t < 6 ? 'rage' : 'white',
        eye: 'angry',
        beak: 'open',
        wing: 'up',
        feet: 'splay',
      })
      // Table flying upside down to the upper-right!
      const tx = Math.min(24, 15 + Math.floor(t * 1.1))
      const ty = Math.max(4, 17 - t * 2 + Math.floor(t * t * 0.14))
      const tbl = new PixelCanvas()
      if (t % 4 < 2) {
        tbl.rect(tx - 2, ty + 4, 10, 3, '#1d7a6e')
        tbl.rect(tx - 1, ty, 2, 4, '#8a4f2b')
        tbl.rect(tx + 5, ty, 2, 4, '#8a4f2b')
      } else {
        tbl.rect(tx, ty, 3, 10, '#1d7a6e')
        tbl.rect(tx + 3, ty + 1, 4, 2, '#8a4f2b')
        tbl.rect(tx + 3, ty + 7, 4, 2, '#8a4f2b')
      }
      tbl.outline('#171329')
      c.composite(tbl)
      // Flying mini card & chip
      const cx = Math.min(27, 16 + t)
      const cy = Math.max(1, 14 - Math.round(Math.sin(t * 0.4) * 11))
      c.rect(cx, cy, 4, 5, '#171329')
      c.rect(cx + 1, cy + 1, 2, 3, '#fffef7')
      c.px(cx + 1, cy + 2, '#ee3647')
      c.stamp(CHIP, PAL, Math.min(26, 13 + t), Math.min(25, 4 + Math.floor(t * 1.6)))
      if (t < 4) drawSparkle(c, 16, 17, true, '#ff9624')
    }
    return c
  })

  // 3. 「拜河牌」 pray: Pure-hearted chicken praying under heavenly golden light beams for a miracle river card!
  const pray = makeFrames((f) => {
    const c = new PixelCanvas()
    // Warm golden heavenly sunbeams descending from top
    const pulse = Math.sin(f * 0.4) * 1.2
    for (let y = 0; y < 29; y++) {
      const half = 4.5 + y * 0.34 + pulse * 0.4
      for (let x = 2; x < 30; x++) {
        if (Math.abs(x - 15.5) <= half) {
          c.px(x, y, y < 10 ? '#fff6b8' : '#ffe85c', f % 4 < 2 ? 120 : 90)
        }
      }
    }
    const bob = Math.round(Math.sin(f * 0.4) * 1)
    drawStardewChicken(c, 6, 13 + (bob > 0 ? 1 : 0), {
      eye: 'sleep',
      beak: 'closed',
      wing: 'clap',
      feet: 'tucked',
      blush: true,
    })
    // Floating golden halo & tiny glowing river Ace card overhead
    const haloY = 3 + (f % 8 < 4 ? 0 : 1)
    const card = new PixelCanvas()
    card.rect(13, haloY, 6, 8, '#fffef7')
    card.px(15, haloY + 3, '#ee3647'); card.px(16, haloY + 3, '#ee3647')
    card.rect(15, haloY + 4, 2, 2, '#ee3647')
    card.outline('#ff9624')
    c.composite(card)
    drawSparkle(c, 7, 8 + (f % 4), false)
    drawSparkle(c, 25, 9 - (f % 4), false)
    if (f % 4 < 2) drawSparkle(c, 16, 1, false, '#fffef7')
    return c
  })

  // 4. 「炖了」 cook: Hilarious hotpot chicken paddling in a bubbling cauldron with carrots, scallions & steam!
  const cook = makeFrames((f) => {
    const c = new PixelCanvas()
    const bob = f % 4 < 2 ? 0 : 1
    // Rising cozy steam puffs behind/above (cool pearl-blue rim so steam reads crisply on cream bubbles!)
    for (let i = 0; i < 3; i++) {
      const sy = 9 - ((f + i * 5) % 9)
      const sx = 6 + i * 9 + Math.round(Math.sin((f + i * 3) * 0.6) * 1.4)
      const st = new PixelCanvas()
      st.circle(sx, sy, 1.8, '#fffef7')
      st.px(sx, sy - 1, '#dff9ff')
      st.outline('#7daec4')
      c.composite(st, 0, 0, 0.85)
    }
    // Chicken poking out of the soup pot sweating nervously!
    drawStardewChicken(c, 6, 7 + bob, {
      eye: f % 8 < 4 ? 'shock' : 'left',
      beak: f % 6 < 2 ? 'open' : 'closed',
      feet: 'none',
      wing: f % 4 < 2 ? 'up' : 'tucked',
      blush: true,
    })
    // Broth surface with carrot coins, green scallion rings & bubbles
    const pot = new PixelCanvas()
    pot.ellipse(16, 20, 12, 3, '#ff9624')
    pot.ellipse(16, 19.5, 11, 2.2, '#ffe078')
    // Floating carrot + green scallion bits
    pot.circle(8 + (f % 2), 19, 1.6, '#ff6b2b')
    pot.rect(22 - (f % 2), 18, 3, 2, '#46efad')
    pot.px(23 - (f % 2), 19, '#1d7a6e')
    // Bubbling broth bubbles
    pot.circle(12, 18 - (f % 3), f % 3 === 0 ? 1.4 : 0.9, '#fffef7')
    pot.circle(20, 19 - ((f + 2) % 3), 1.1, '#fffef7')
    // Cast-iron cauldron body & handles
    pot.rect(4, 20, 24, 6, '#36324d')
    pot.ellipse(16, 26, 11.5, 3.5, '#252138')
    pot.rect(6, 21, 3, 4, '#5a557a')
    pot.rect(2, 21, 2, 3, '#252138')
    pot.rect(28, 21, 2, 3, '#252138')
    // Tiny flickering fire under pot
    pot.px(11 + (f % 2), 30, '#ee3647'); pot.px(15, 30, '#ff9624'); pot.px(19 - (f % 2), 30, '#ee3647')
    pot.px(13, 29, '#ffe85c'); pot.px(17, 29, '#ffe85c')
    pot.outline('#171329')
    c.composite(pot)
    // Nervous sweatdrop beside temple
    c.stamp(['.x.', 'xib', '.x.'], PAL, 3, 8 + (f % 4))
    return c
  })

  // 5. 「灵魂出窍」 ghost: Shell-shocked pale chicken while a glowing cyan mini ghost-chicken soul floats out!
  const ghost = makeFrames((f) => {
    const c = new PixelCanvas()
    drawStardewChicken(c, 5, 15, {
      theme: 'pale',
      eye: 'blank',
      beak: 'open',
      feet: 'tucked',
      wing: 'down',
      squish: 1,
    })
    // Translucent cyan ghost-chicken rising gently out of the open beak!
    const gy = 14 - Math.floor(f * 0.72)
    const gx = 20 + Math.round(Math.sin(f * 0.55) * 1.6)
    const soul = new PixelCanvas()
    soul.ellipse(gx, gy + 2, 4.6, 3.6, '#8aefff')
    soul.ellipse(gx, gy + 1, 3.4, 2.5, '#dff9ff')
    // Tapered spirit tail trailing back toward beak
    soul.rect(gx - 2, gy + 5, 4, 2, '#70e4ff')
    soul.px(gx - 1, gy + 7 + (f % 2), '#47b6f5')
    soul.px(gx + 1, gy + 7, '#70e4ff')
    // Tiny ghost comb & o-o face
    soul.rect(gx - 1, gy - 2, 3, 1, '#a68cff')
    soul.px(gx - 1, gy + 1, '#1e69b8')
    soul.px(gx + 1, gy + 1, '#1e69b8')
    soul.px(gx + 3, gy + 2, '#ffe85c')
    soul.outline('#2689dc')
    c.composite(soul, 0, 0, f > 12 ? 0.5 : 0.88)
    // Tiny rising spirit wisps
    c.px(gx - 4, gy + 4, '#dff9ff', 170)
    c.px(gx + 5, gy - 1, '#a68cff', 170)
    return c
  })

  // 6. 「小丑竟是我」 clown: Balatro classic red-blue Jester hat & shiny red clown nose popping onto the chicken!
  const clown = makeFrames((f) => {
    const c = new PixelCanvas()
    const landed = f >= 5
    const squish = f === 5 || f === 6 ? 1 : 0
    drawStardewChicken(c, 6, 13, {
      eye: landed ? 'blank' : 'normal',
      beak: 'closed',
      feet: 'stand',
      wing: 'tucked',
      squish,
      comb: false,
    })
    // Balatro 3-prong red & blue jester hat dropping snugly onto the chicken's head!
    const hatY = f < 5 ? 3 + f * 3 : 15 + squish
    const hat = new PixelCanvas()
    // Center tall blue peak with dangling bell
    hat.rect(15, hatY - 6, 4, 5, '#47b6f5')
    hat.rect(16, hatY - 7, 3, 2, '#1e69b8')
    hat.rect(18, hatY - 7, 2, 2, '#ffe85c')
    // Left curling crimson horn + bell
    hat.rect(10, hatY - 4, 5, 3, '#ee3647')
    hat.rect(8, hatY - 2, 3, 2, '#ee3647')
    hat.rect(7, hatY - 1, 2, 2, '#ffe85c')
    // Right curling blue horn + bell
    hat.rect(19, hatY - 4, 5, 3, '#47b6f5')
    hat.rect(23, hatY - 2, 3, 2, '#47b6f5')
    hat.rect(25, hatY - 1, 2, 2, '#ffe85c')
    // Gold-trimmed crown band resting directly on forehead
    hat.rect(12, hatY - 1, 10, 2, '#ffe85c')
    hat.outline('#171329')
    c.composite(hat)

    // Shiny red clown nose popping onto beak after landing (with honk sparkles!)
    if (f >= 8) {
      const nose = new PixelCanvas()
      nose.circle(23, 21, f === 8 ? 2.5 : 2.1, '#ee3647')
      nose.px(22, 20, '#fffef7')
      nose.outline('#171329')
      c.composite(nose)
      if (f <= 11) {
        drawSparkle(c, 27, 17, f === 9, '#ff8090')
        drawSparkle(c, 7, 10, false, '#ffe85c')
      }
    }
    return c
  })

  // 7. 「敲敲」 bonk: Giant wooden BONK mallet swinging down -> chicken squishes flat with spinning stars!
  const bonk = makeFrames((f) => {
    const c = new PixelCanvas()
    const hit = f >= 4 && f <= 9
    const flat = hit ? 2 : f >= 10 && f <= 12 ? 1 : 0
    drawStardewChicken(c, 5, 13, {
      eye: f >= 4 ? 'dizzy' : 'shock',
      beak: hit ? 'open' : 'closed',
      feet: hit ? 'splay' : 'stand',
      wing: hit ? 'down' : 'up',
      squish: flat,
    })
    // Wooden BONK hammer swinging down from top-right
    const mal = new PixelCanvas()
    if (f <= 2) {
      // Raised high at top-right
      mal.rect(18, 2, 9, 6, '#c97e3c')
      mal.rect(19, 3, 7, 2, '#f0b66e')
      mal.rect(21, 8, 3, 7, '#8a4f2b')
    } else if (f === 3) {
      // Mid-swing blur
      mal.rect(14, 7, 10, 6, '#c97e3c')
      mal.rect(15, 8, 8, 2, '#f0b66e')
      mal.rect(22, 10, 6, 3, '#8a4f2b')
    } else if (f <= 7) {
      // SMASH directly on chicken head!
      mal.rect(10, 10 + (f === 4 ? 1 : 0), 10, 6, '#c97e3c')
      mal.rect(11, 11 + (f === 4 ? 1 : 0), 8, 2, '#f0b66e')
      mal.rect(20, 12, 8, 3, '#8a4f2b')
    } else if (f <= 10) {
      // Rebounding up
      mal.rect(16, 4, 9, 6, '#c97e3c')
      mal.rect(17, 5, 7, 2, '#f0b66e')
      mal.rect(21, 10, 3, 6, '#8a4f2b')
    }
    mal.outline('#171329')
    c.composite(mal)
    // Impact flash & orbiting dizzy stars!
    if (f === 4 || f === 5) {
      drawSparkle(c, 9, 11, true, '#ffe85c')
      drawSparkle(c, 22, 9, true, '#ff9624')
    } else if (f >= 6) {
      const ang = (f - 6) * 0.65
      drawSparkle(c, 15 + Math.round(Math.cos(ang) * 7), 8 + Math.round(Math.sin(ang) * 2), false)
      drawSparkle(c, 15 + Math.round(Math.cos(ang + Math.PI) * 7), 8 + Math.round(Math.sin(ang + Math.PI) * 2), false, '#ff8090')
    }
    return c
  })

  // 8. 「红温」 rage: Chicken turning beet-red and blasting twin white locomotive steam jets out of both sides!
  const rage = makeFrames((f) => {
    const c = new PixelCanvas()
    const shake = f % 2 === 0 ? -1 : 1
    const hot = f >= 3
    drawStardewChicken(c, 7 + (hot ? shake : 0), 13, {
      theme: hot ? 'rage' : 'white',
      eye: 'angry',
      beak: 'open',
      feet: 'splay',
      wing: f % 2 === 0 ? 'up' : 'down',
      squish: f % 4 < 2 ? 0 : 1,
    })
    // Twin locomotive white steam clouds puffing out left and right!
    if (hot) {
      const p = (f - 3) % 6
      const steam = new PixelCanvas()
      steam.circle(5 - p * 0.6, 15 - p * 0.9, 2.2 + p * 0.25, '#fffef7')
      steam.circle(27 + p * 0.4, 15 - p * 0.9, 2.2 + p * 0.25, '#fffef7')
      if (p >= 2) {
        steam.circle(3, 9 - p * 0.5, 1.8, '#dce6f2')
        steam.circle(28, 9 - p * 0.5, 1.8, '#dce6f2')
      }
      steam.outline('#4e497a')
      c.composite(steam, 0, 0, 0.92)
    }
    // Pulsing comic anger veins
    drawAngerMark(c, 4, 4, f % 4 < 2)
    drawAngerMark(c, 23, 5, f % 4 >= 2)
    return c
  })

  // 9. 「溜了」 run: Panicking chicken turbo-sprinting away with spinning wheel-legs & billowing dust clouds!
  const run = makeFrames((f) => {
    const c = new PixelCanvas()
    const bounce = f % 2 === 0 ? 0 : -1
    const ox = 11 + (f % 4 === 2 ? 1 : 0)
    const oy = 12 + bounce
    drawStardewChicken(c, ox, oy, {
      eye: 'shock',
      beak: 'open',
      feet: 'none',
      wing: f % 2 === 0 ? 'up' : 'down',
    })
    // Cartoon spinning turbo wheel legs!
    const wheel = new PixelCanvas()
    wheel.ellipse(ox + 9, oy + 15, 4.5, 2.5, '#ff9624')
    wheel.ellipse(ox + 9, oy + 15, 2.5, 1.4, '#ffe85c')
    if (f % 2 === 0) {
      wheel.line(ox + 5, oy + 15, ox + 13, oy + 15, '#cf5b15')
    } else {
      wheel.line(ox + 7, oy + 13, ox + 11, oy + 17, '#cf5b15')
    }
    wheel.outline('#171329')
    c.composite(wheel)
    // Billowing white cartoon dust clouds trailing left
    const dust = new PixelCanvas()
    const d1 = f % 4
    dust.circle(8 - d1 * 1.4, 24 - d1 * 0.6, 3.2 - d1 * 0.3, '#fffef7')
    dust.circle(4 - ((f + 2) % 4) * 0.8, 22 - ((f + 2) % 4) * 0.8, 2.4, '#dce6f2')
    dust.outline('#4e497a')
    c.composite(dust)
    // Speed lines
    c.rect(2, 10 + (f % 3) * 3, 6, 1, '#fffef7')
    c.rect(1, 15 + ((f + 1) % 3) * 2, 5, 1, '#dff9ff')
    return c
  })

  // 10. 「躺平」 dead: Upside-down flopped chicken lying flat on its back with X X eyes & twitching orange feet!
  const dead = makeFrames((f) => {
    const c = new PixelCanvas()
    // Ground shadow
    c.ellipse(16, 28, 11, 2, '#171329', 70)
    const layer = new PixelCanvas()
    // Plump oval body flopped flat on its back
    layer.ellipse(15, 23, 9.5, 4.8, '#fff1ce')
    layer.ellipse(15, 21.5, 8, 3, '#fffef7')
    layer.ellipse(15, 25.5, 8.5, 2.2, '#e3be8c')
    // Flat comb flopped down on right side
    layer.rect(23, 24, 3, 3, '#ee3647')
    layer.px(24, 24, '#ff8090')
    // Head on right side with X X eyes & limp open beak
    layer.ellipse(21, 21, 4.2, 3.6, '#fffef7')
    layer.px(19, 19, '#171329'); layer.px(21, 19, '#171329'); layer.px(20, 20, '#171329'); layer.px(19, 21, '#171329'); layer.px(21, 21, '#171329')
    // Beak pointing up-right
    layer.rect(23, 18, 3, 2, '#ff9624')
    layer.px(24, 18, '#ffe85c')
    // Little orange feet sticking straight up in the air and twitching weakly!
    const tw = f === 6 || f === 7 || f === 13 ? 1 : 0
    layer.rect(10, 14 + tw, 2, 4, '#ff9624'); layer.rect(8, 13 + tw, 4, 1, '#cf5b15')
    layer.rect(15, 14 - tw, 2, 4, '#ff9624'); layer.rect(14, 13 - tw, 4, 1, '#cf5b15')
    // Limp wing resting on belly
    layer.ellipse(14, 23, 3.5, 1.6, '#e3be8c')
    layer.outline('#171329')
    c.composite(layer)
    // Tiny dreamy white star floating gently upward
    drawSparkle(c, 24 + Math.round(Math.sin(f * 0.4) * 1.5), 11 - Math.floor((f % 10) * 0.7), false, '#a68cff')
    return c
  })

  // 11. 「冻住了」 frozen: Shivering chicken trapped inside a gleaming translucent Glacier ice cube!
  const frozen = makeFrames((f) => {
    const c = new PixelCanvas()
    const shiver = f % 2 === 0 ? 0 : 1
    drawStardewChicken(c, 6 + (f % 4 < 2 ? shiver : 0), 12, {
      theme: 'pale',
      eye: 'shock',
      beak: f % 2 === 0 ? 'open' : 'closed',
      feet: 'stand',
      wing: 'tucked',
    })
    // Translucent gleaming cyan ice cube encapsulating the chicken
    const ice = new PixelCanvas()
    ice.rect(4, 6, 24, 23, '#7ce0ff', 110)
    // Top bright icy cap & diagonal shine stripes
    ice.rect(5, 7, 22, 3, '#dff9ff', 155)
    for (let i = 0; i < 12; i++) {
      ice.px(7 + i, 19 - i, '#fffef7', 175)
      ice.px(8 + i, 19 - i, '#dff9ff', 135)
    }
    for (let i = 0; i < 6; i++) {
      ice.px(19 + i, 24 - i, '#fffef7', 160)
    }
    // Ice cube crisp pixel rim
    ice.rect(4, 6, 24, 1, '#2689dc', 230)
    ice.rect(4, 28, 24, 1, '#1e69b8', 230)
    ice.rect(4, 6, 1, 23, '#2689dc', 230)
    ice.rect(27, 6, 1, 23, '#1e69b8', 230)
    c.composite(ice)
    // Falling sparkling snowflakes
    const s1y = 2 + (f % 16)
    const s2y = 2 + ((f + 8) % 16)
    c.px(2, s1y, '#dff9ff'); c.px(29, s2y, '#fffef7')
    drawSparkle(c, 26, 7, f % 4 < 2, '#dff9ff')
    return c
  })

  // 12. 「吓飞」 shock: Chicken rocketing straight up into midair with bursting feathers & giant comic !
  const shock = makeFrames((f) => {
    const c = new PixelCanvas()
    const jump = [0, -5, -8, -9, -8, -7, -6, -5, -6, -7, -6, -4, -2, 0, 1, 0][f]
    // Ground shadow shrinking as chicken flies high
    c.ellipse(15, 29, Math.max(3, 7 + jump * 0.4), 1.4, '#171329', 70)
    drawStardewChicken(c, 5, 13 + jump, {
      eye: 'shock',
      beak: 'open',
      feet: jump < -2 ? 'splay' : 'stand',
      wing: jump < -1 ? 'up' : 'tucked',
      squish: jump > 0 ? 1 : 0,
    })
    // Bursting feathers when airborne
    if (f >= 1 && f <= 12) {
      drawFeather(c, Math.max(0, 4 - Math.floor(f * 0.4)), 14 + Math.floor(f * 0.8), 0)
      drawFeather(c, Math.min(26, 21 + Math.floor(f * 0.3)), 16 + Math.floor(f * 0.6), 1)
    }
    // Giant red-gold comic exclamation mark!
    if (f >= 1 && f <= 11) {
      const ex = new PixelCanvas()
      ex.rect(26, 3 + (f % 2), 3, 8, '#ee3647')
      ex.rect(27, 4 + (f % 2), 1, 6, '#ffe85c')
      ex.rect(26, 13 + (f % 2), 3, 3, '#ee3647')
      ex.outline('#171329')
      c.composite(ex)
    }
    return c
  })

  // 13. 「笑死」 laugh: ROFL chicken leaning back laughing uncontrollably, kicking legs & shedding happy tears!
  const laugh = makeFrames((f) => {
    const c = new PixelCanvas()
    const rock = f % 4 < 2 ? 0 : 1
    drawStardewChicken(c, 5 + rock, 13 - rock, {
      eye: 'happy',
      beak: 'open',
      feet: f % 2 === 0 ? 'dangleA' : 'dangleB',
      wing: f % 2 === 0 ? 'up' : 'clap',
      blush: true,
      squish: rock,
    })
    // Flying joyful laughing teardrops spraying outward from both eyes!
    const t1 = f % 6
    c.stamp(['.xx.', 'xibx', 'xbbx', '.xx.'], PAL, 2 + Math.floor(t1 * 0.4), 13 - t1)
    const t2 = (f + 3) % 6
    c.stamp(['.xx.', 'xibx', 'xbbx', '.xx.'], PAL, 24 + Math.floor(t2 * 0.4), 13 - t2)
    // Comic "Ha!" bouncy motion lines above beak
    if (f % 4 < 2) {
      c.line(25, 9, 28, 7, '#ff9624')
      c.line(26, 13, 29, 12, '#ee3647')
    } else {
      c.line(25, 11, 28, 9, '#ffe85c')
      c.line(26, 15, 29, 15, '#ff9624')
    }
    drawSparkle(c, 7, 6 + (f % 3), false)
    return c
  })

  // 14. 「欧皇附体」 lucky: Golden Stardew chicken sparkling with a polychrome rainbow halo & emerald 4-leaf clover!
  const lucky = makeFrames((f) => {
    const c = new PixelCanvas()
    // Subtle rotating polychrome rainbow aura rings
    const rainbow = ['#ff6b7a', '#ff9624', '#ffe85c', '#46efad', '#47b6f5', '#b79cff']
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + f * 0.39
      const sx = 16 + Math.round(Math.cos(ang) * 12)
      const sy = 17 + Math.round(Math.sin(ang) * 11)
      drawSparkle(c, sx, sy, i % 2 === f % 2, rainbow[i])
    }
    const hop = f % 4 === 1 || f % 4 === 2 ? -1 : 0
    drawStardewChicken(c, 6, 13 + hop, {
      theme: 'gold',
      eye: 'star',
      beak: f % 8 < 4 ? 'open' : 'closed',
      feet: hop < 0 ? 'splay' : 'stand',
      wing: f % 4 < 2 ? 'up' : 'tucked',
      blush: true,
    })
    // Crisp emerald 4-leaf clover hovering above comb (clear petals with dark notches)!
    const clov = new PixelCanvas()
    const cy = 6 + (f % 4 < 2 ? 0 : 1)
    clov.rect(13, cy - 3, 3, 3, '#2ecc71'); clov.px(13, cy - 3, '#a8ffcb')
    clov.rect(17, cy - 3, 3, 3, '#46efad'); clov.px(19, cy - 3, '#a8ffcb')
    clov.rect(13, cy + 1, 3, 3, '#46efad')
    clov.rect(17, cy + 1, 3, 3, '#2ecc71')
    clov.rect(16, cy, 1, 1, '#ffe85c')
    clov.rect(16, cy + 2, 1, 4, '#1d7a6e')
    clov.outline('#171329')
    c.composite(clov)
    return c
  })

  // 15. 「庆祝」 party: Striped party cone hat, curling horn blower & rainbow pixel confetti!
  const party = makeFrames((f) => {
    const c = new PixelCanvas()
    const hop = [0, -1, -2, -1][f % 4]
    const cy = 13 + hop
    drawStardewChicken(c, 5, cy, {
      eye: 'happy',
      beak: 'closed',
      feet: hop <= -2 ? 'splay' : 'stand',
      wing: f % 2 === 0 ? 'up' : 'clap',
      blush: true,
      comb: false,
    })
    // Colorful party cone hat
    const hat = new PixelCanvas()
    hat.px(15, cy - 5, '#ffe85c') // pom-pom
    hat.rect(14, cy - 4, 3, 2, '#ff5c8a')
    hat.rect(13, cy - 2, 5, 2, '#47b6f5')
    hat.rect(12, cy, 7, 2, '#ffe85c')
    hat.outline('#171329')
    c.composite(hat)
    // Curling/extending party blower horn from beak!
    const ext = f % 8 < 4 ? 7 : 3
    const horn = new PixelCanvas()
    horn.rect(22, cy + 7, ext, 2, '#ee3647')
    horn.rect(23, cy + 7, Math.max(1, ext - 2), 1, '#ffe85c')
    if (ext < 5) horn.circle(25, cy + 8, 1.5, '#ff5c8a')
    horn.outline('#171329')
    c.composite(horn)
    // Falling colorful confetti pieces
    const confColors = ['#ff5c8a', '#ffe85c', '#46efad', '#47b6f5', '#b79cff']
    for (let i = 0; i < 6; i++) {
      const cx = (i * 5 + 2 + Math.round(Math.sin(f * 0.5 + i) * 2)) % 30
      const confY = (f * 2 + i * 5) % 28
      c.rect(cx, confY, 2, 2, confColors[i % confColors.length])
    }
    return c
  })

  // 16. 「强啊」 flex: Hilariously buff chicken posing proudly with flexing muscular arms & bicep sparkles!
  const flex = makeFrames((f) => {
    const c = new PixelCanvas()
    const pump = f % 4 < 2 ? 0 : 1
    drawStardewChicken(c, 6, 13, {
      eye: 'sly',
      beak: 'closed',
      feet: 'stand',
      wing: 'none',
      squish: pump,
    })
    // Two comical buff muscular cartoon arms flexing left & right!
    const arms = new PixelCanvas()
    // Left arm flexing up
    arms.rect(3, 18 + pump, 6, 3, '#fff1ce')
    arms.circle(6, 17 + pump, 2.3 + pump * 0.3, '#fffef7') // bicep bulge!
    arms.rect(2, 13 + pump, 3, 6, '#fffef7')
    arms.circle(3, 12 + pump, 2.1, '#ff9624') // fist
    // Right arm flexing up
    arms.rect(22, 18 + pump, 5, 3, '#fff1ce')
    arms.circle(24, 17 + pump, 2.3 + pump * 0.3, '#fffef7')
    arms.rect(26, 13 + pump, 3, 6, '#fffef7')
    arms.circle(27, 12 + pump, 2.1, '#ff9624')
    arms.outline('#171329')
    c.composite(arms)
    // Sparkling bicep glints!
    if (f % 4 < 2) drawSparkle(c, 6, 12, true, '#ffe85c')
    else drawSparkle(c, 25, 11, true, '#ffe85c')
    drawSparkle(c, 16, 4 + pump, false, '#ff9624')
    return c
  })

  // 17. 「稳了」 king: Smug chicken relaxing on a plush crimson royal throne with golden scepter & crown!
  const king = makeFrames((f) => {
    const c = new PixelCanvas()
    const bob = f % 8 < 4 ? 0 : 1
    // Plush crimson & gold royal throne behind chicken
    const throne = new PixelCanvas()
    throne.rect(5, 8, 22, 21, '#a31934')
    throne.rect(7, 10, 18, 17, '#ee3647')
    throne.rect(4, 7, 24, 2, '#ffe85c')
    throne.rect(4, 27, 24, 2, '#ff9624')
    throne.rect(4, 19, 3, 9, '#ffe85c')
    throne.rect(25, 19, 3, 9, '#ffe85c')
    throne.outline('#171329')
    c.composite(throne)
    drawStardewChicken(c, 6, 12 + bob, {
      eye: 'sly',
      beak: 'closed',
      feet: 'tucked',
      wing: 'tucked',
    })
    // Royal crown
    const crown = new PixelCanvas()
    crown.px(14, 9 + bob, '#ffe85c'); crown.px(17, 8 + bob, '#fffef7'); crown.px(20, 9 + bob, '#ffe85c')
    crown.rect(14, 10 + bob, 7, 2, '#ffe85c')
    crown.px(17, 11 + bob, '#47b6f5')
    crown.outline('#171329')
    c.composite(crown)
    // Golden diamond scepter bobbing gently in right side
    const scep = new PixelCanvas()
    scep.rect(25, 13 - bob, 2, 12, '#ff9624')
    scep.circle(26, 12 - bob, 2.2, '#ffe85c')
    scep.px(26, 12 - bob, '#47b6f5')
    scep.outline('#171329')
    c.composite(scep)
    drawSparkle(c, 26, 7, f % 4 < 2)
    return c
  })

  // 18. 「么么哒」 kiss: Rosy winking chicken blowing a floating plump pixel red heart kiss!
  const kiss = makeFrames((f) => {
    const c = new PixelCanvas()
    const lean = f >= 3 && f <= 7 ? 1 : 0
    drawStardewChicken(c, 3 + lean, 13, {
      eye: f >= 2 && f <= 9 ? 'wink' : 'happy',
      beak: 'closed',
      feet: 'stand',
      wing: f >= 3 && f <= 8 ? 'clap' : 'tucked',
      blush: true,
    })
    // Floating red heart kiss growing and drifting out from the beak!
    if (f >= 3) {
      const t = f - 3
      const hx = Math.min(26, 20 + Math.floor(t * 0.7))
      const hy = Math.max(3, 18 - Math.floor(t * 1.1) + Math.round(Math.sin(t * 0.6) * 1))
      if (t >= 3 && t <= 10) {
        // Plump big heart
        const heart = new PixelCanvas()
        heart.circle(hx - 1, hy, 1.9, '#ff4778')
        heart.circle(hx + 2, hy, 1.9, '#ff4778')
        heart.rect(hx - 2, hy + 1, 6, 2, '#ff4778')
        heart.rect(hx - 1, hy + 3, 4, 1, '#ee3647')
        heart.rect(hx, hy + 4, 2, 1, '#ee3647')
        heart.px(hx - 1, hy, '#ffc2d4')
        heart.outline('#171329')
        c.composite(heart)
      } else {
        c.stamp(MINI_HEART, HEART_PAL, hx - 1, hy)
      }
      if (t >= 5) c.stamp(MINI_HEART, HEART_PAL, 18, Math.max(2, 11 - Math.floor((t - 5) * 0.9)))
    }
    return c
  })

  // 19. 「吃瓜」 popcorn: Relaxed chicken with a red-white striped popcorn bucket tossing popcorn into its beak!
  const popcorn = makeFrames((f) => {
    const c = new PixelCanvas()
    const munch = f % 4 === 2 || f % 4 === 3
    drawStardewChicken(c, 3, 13, {
      eye: f % 8 < 4 ? 'right' : 'happy',
      beak: munch ? 'open' : 'closed',
      feet: 'stand',
      wing: munch ? 'clap' : 'tucked',
    })
    // Striped red & white cinema popcorn bucket in front-right
    const bkt = new PixelCanvas()
    bkt.rect(20, 21, 9, 8, '#fffef7')
    bkt.rect(21, 21, 2, 8, '#ee3647')
    bkt.rect(25, 21, 2, 8, '#ee3647')
    // Fluffy yellow-white popcorn heap on top
    bkt.circle(22, 20, 2, '#ffe85c'); bkt.circle(25, 19, 2.2, '#fffef7'); bkt.circle(27, 20, 1.8, '#ffe85c')
    bkt.outline('#171329')
    c.composite(bkt)
    // Tossed popcorn kernel arcing from bucket into the chicken's open beak!
    const t = f % 8
    if (t <= 5) {
      const px = Math.round(25 - t * 1.1)
      const py = Math.round(17 - Math.sin((t / 5) * Math.PI) * 7 + t * 0.6)
      c.rect(px, py, 3, 3, '#171329')
      c.rect(px + 1, py + 1, 1, 1, '#fffef7')
      c.px(px + 1, py, '#ffe85c')
    }
    return c
  })

  // 20. 「喝茶」 tea: Zen peaceful chicken sipping from a steaming jade porcelain teacup!
  const tea = makeFrames((f) => {
    const c = new PixelCanvas()
    const sip = f >= 4 && f <= 10
    drawStardewChicken(c, 4, 13 + (sip ? 1 : 0), {
      eye: 'sleep',
      beak: 'closed',
      feet: 'tucked',
      wing: 'tucked',
      blush: true,
    })
    // Warm rounded ceramic teacup & saucer with visible matcha tea surface!
    const cupY = sip ? 19 : 21
    const cup = new PixelCanvas()
    // Saucer underneath
    cup.rect(19, cupY + 6, 10, 2, '#dff9ff')
    // Rounded porcelain cup tapering at base
    cup.rect(20, cupY + 1, 8, 3, '#fffef7')
    cup.rect(21, cupY + 4, 6, 2, '#dce6f2')
    cup.rect(21, cupY + 2, 6, 1, '#46efad') // jade decorative band
    // Warm green tea liquid visible at rim
    cup.rect(21, cupY, 6, 1, '#2bb88a')
    // Cute curved handle on right
    cup.rect(28, cupY + 1, 2, 3, '#dce6f2')
    cup.px(28, cupY + 2, '#171329')
    cup.outline('#171329')
    c.composite(cup)
    // Crisp curling pale-blue/white steam wisps clearly visible against cream bubble!
    for (let i = 0; i < 2; i++) {
      const sy = cupY - 2 - ((f + i * 7) % 10)
      const sx = 22 + i * 3 + Math.round(Math.sin((f + i * 4) * 0.55) * 1.3)
      c.px(sx, sy, '#7daec4', 220)
      c.px(sx, sy - 1, '#a8d5e5', 200)
      c.px(sx + 1, sy - 2, '#dff9ff', 220)
    }
    return c
  })

  // 21. 「啥情况」 question: Puzzled blinking chicken surrounded by bouncing colorful pixel question marks!
  const Q_MARK = [
    '.xxx.',
    'xqqqx',
    'x..qx',
    '..xq.',
    '..x..',
    '..q..',
  ]
  const question = makeFrames((f) => {
    const c = new PixelCanvas()
    const tilt = f % 8 < 4 ? 0 : 1
    drawStardewChicken(c, 6 + tilt, 13, {
      eye: f % 8 === 7 ? 'sleep' : f % 8 < 4 ? 'left' : 'right',
      beak: 'closed',
      feet: 'stand',
      wing: 'tucked',
    })
    const q1y = 3 + Math.round(Math.sin(f * 0.5) * 1.5)
    const q2y = 5 + Math.round(Math.cos(f * 0.5) * 1.5)
    const q3y = 2 + Math.round(Math.sin(f * 0.5 + 2) * 1.5)
    c.stamp(Q_MARK, { x: '#171329', q: '#ffe85c' }, 3, q1y)
    c.stamp(Q_MARK, { x: '#171329', q: '#ff8090' }, 14, q3y)
    c.stamp(Q_MARK, { x: '#171329', q: '#47b6f5' }, 24, q2y)
    return c
  })

  // 22. 「晕了」 dizzy: Woozily swaying chicken with spiral eyes and orbiting golden stars!
  const dizzy = makeFrames((f) => {
    const c = new PixelCanvas()
    const sway = Math.round(Math.sin(f * 0.39) * 2.2)
    drawStardewChicken(c, 6 + sway, 13, {
      eye: 'dizzy',
      beak: f % 6 < 2 ? 'open' : 'closed',
      feet: 'stand',
      wing: sway > 0 ? 'up' : 'down',
      blush: true,
    })
    // 3 orbiting golden pixel stars circling above its head in a tilted 3D ellipse
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2 + f * 0.39
      const sx = 16 + sway * 0.4 + Math.round(Math.cos(ang) * 9)
      const sy = 7 + Math.round(Math.sin(ang) * 2.8)
      drawSparkle(c, sx, sy, Math.sin(ang) > 0.3, i === 1 ? '#ff8090' : '#ffe85c')
    }
    return c
  })

  // 23. 「害羞」 shy: Bashful chicken hiding behind both fluffy wings with glowing pink cheeks & shy sparkles!
  const shy = makeFrames((f) => {
    const c = new PixelCanvas()
    const wig = Math.round(Math.sin(f * 0.78) * 1)
    drawStardewChicken(c, 6 + wig, 13, {
      eye: f % 8 < 4 ? 'left' : 'happy',
      beak: 'closed',
      feet: f % 4 < 2 ? 'walkA' : 'walkB',
      wing: 'shy',
      blush: true,
    })
    // Extra rosy shy blush glow + tiny floating pastel pink hearts
    c.rect(13 + wig, 20, 3, 2, '#ff8aa1')
    c.rect(19 + wig, 20, 3, 2, '#ff8aa1')
    c.stamp(MINI_HEART, HEART_PAL, 3, 8 + (f % 4 < 2 ? 0 : 1))
    if (f % 4 < 2) drawSparkle(c, 26, 9, false, '#ffc2d4')
    else drawSparkle(c, 25, 7, false, '#ffe85c')
    return c
  })

  // 24. 「干杯」 cheers: Festive chicken raising a frothy golden beer/juice mug with sparkling clink bursts!
  const cheers = makeFrames((f) => {
    const c = new PixelCanvas()
    const raise = f >= 4 && f <= 10 ? -2 : 0
    drawStardewChicken(c, 3, 13 + (raise < 0 ? -1 : 0), {
      eye: 'happy',
      beak: raise < 0 ? 'open' : 'closed',
      feet: 'stand',
      wing: raise < 0 ? 'up' : 'tucked',
      blush: true,
    })
    // Frothy golden pixel stein rising high
    const my = 15 + raise
    const mug = new PixelCanvas()
    mug.rect(21, my + 2, 7, 9, '#ff9624')
    mug.rect(22, my + 3, 4, 7, '#ffe85c')
    mug.rect(28, my + 4, 2, 5, '#ff9624') // handle
    // Overflowing white foam head
    mug.circle(22, my + 2, 2, '#fffef7')
    mug.circle(25, my + 1, 2.2, '#fffef7')
    mug.circle(27, my + 2, 1.8, '#dce6f2')
    mug.outline('#171329')
    c.composite(mug)
    if (f >= 5 && f <= 10) {
      drawSparkle(c, 25, 5 + (f % 2), f === 6 || f === 8, '#ffe85c')
      c.px(29, 9 - (f % 3), '#fffef7')
    }
    return c
  })

  // 25. 「蓝鸡」 blue: Iconic Stardew Valley Shane's Blue Chicken happily strutting & sparkling!
  const blue = makeFrames((f) => {
    const c = new PixelCanvas()
    const hop = [0, -1, 0, 0, 0, -2, -1, 0][f % 8]
    drawStardewChicken(c, 6, 13 + hop, {
      theme: 'blue',
      eye: hop < -1 ? 'happy' : 'normal',
      beak: hop < -1 ? 'open' : 'closed',
      feet: f % 4 < 2 ? 'walkA' : 'walkB',
      wing: hop < 0 ? 'up' : 'tucked',
      blush: true,
    })
    // Sparkling cyan-blue stardrops drifting around Shane's beloved blue chicken!
    drawSparkle(c, 4, 9 - (f % 5), f % 4 === 0, '#73d0ff')
    drawSparkle(c, 26, 10 - ((f + 3) % 5), f % 4 === 2, '#dff9ff')
    c.stamp(MINI_HEART, { x: '#171329', h: '#47b6f5', l: '#dff9ff' }, 14, 3 + (f % 4 < 2 ? 0 : 1))
    return c
  })

  // 26. 「虚空鸡」 void: Iconic Stardew Valley Void Chicken with glowing red eyes & dark violet lightning sparks!
  const voidChicken = makeFrames((f) => {
    const c = new PixelCanvas()
    // Dark arcane aura glow behind void chicken
    c.ellipse(15, 22, 10 + (f % 4 < 2 ? 1 : 0), 7, '#6c35de', 60)
    drawStardewChicken(c, 6, 13, {
      theme: 'void',
      eye: 'void',
      beak: f % 8 === 4 || f % 8 === 5 ? 'open' : 'closed',
      feet: 'stand',
      wing: f % 8 < 2 ? 'up' : 'tucked',
    })
    // Crackling purple & crimson arcane sparks
    drawSparkle(c, 4 + (f % 3), 10 + (f % 4), f % 4 === 0, '#c87cff')
    drawSparkle(c, 26 - (f % 2), 8 + ((f + 2) % 4), f % 4 === 2, '#ee3647')
    c.px(10 + (f % 5) * 2, 5 + (f % 3), '#c87cff')
    c.px(22 - (f % 4) * 2, 6 + ((f + 1) % 3), '#ffe85c')
    return c
  })

  // 27. 「小鸡仔」 chick: Tiny chubby yellow baby chick hatching out of a cracked white eggshell!
  const chick = makeFrames((f) => {
    const c = new PixelCanvas()
    const hop = [0, 0, -2, -4, -3, -1, 0, 1][f % 8]
    const cy = 17 + hop
    // Cracked bottom eggshell resting on ground
    const shell = new PixelCanvas()
    shell.ellipse(16, 25, 8, 5, '#fffef7')
    shell.ellipse(16, 27, 7, 3, '#ead7b7')
    // Clear jagged crack opening at top of shell
    for (let x = 8; x <= 24; x++) {
      const top = 21 + ((x % 4 < 2) ? 0 : 2)
      for (let y = 18; y < top; y++) {
        const o = (y * 32 + x) * 4
        shell.buf[o + 3] = 0
      }
    }
    // Chubby tiny yellow baby chick popping up from shell!
    const baby = new PixelCanvas()
    baby.ellipse(16, cy, 5.2, 4.6, '#ffe85c')
    baby.ellipse(15.5, cy - 1, 3.8, 3, '#fff6a6')
    baby.ellipse(16, cy + 2, 4.5, 2, '#f7b52c')
    // Tiny flapping yellow wings
    baby.rect(10, cy - (hop < 0 ? 2 : 0), 2, 3, '#ffe85c')
    baby.rect(20, cy - (hop < 0 ? 2 : 0), 2, 3, '#ffe85c')
    // Cute wide baby eyes + rosy cheeks + tiny orange beak
    baby.rect(13, cy - 1, 2, 2, '#171329'); baby.px(13, cy - 1, '#fffef7')
    baby.rect(18, cy - 1, 2, 2, '#171329'); baby.px(18, cy - 1, '#fffef7')
    baby.px(12, cy + 1, '#ff8aa1'); baby.px(20, cy + 1, '#ff8aa1')
    baby.rect(15, cy + 1, 3, 2, '#ff9624')
    // Adorable mini cracked eggshell cap perched on chick's head!
    baby.ellipse(16, cy - 5, 4.5, 2.5, '#fffef7')
    baby.px(13, cy - 3, '#ead7b7'); baby.px(16, cy - 3, '#ead7b7'); baby.px(19, cy - 3, '#ead7b7')
    baby.outline('#171329')
    shell.outline('#171329')
    c.composite(baby)
    c.composite(shell)
    if (hop <= -3) {
      drawSparkle(c, 6, 11, false, '#ffe85c')
      drawSparkle(c, 26, 12, false, '#ff8090')
    }
    return c
  })

  // 28. 「外星带走」 ufo: Tiny pixel UFO saucer projecting a neon-green tractor beam levitating the bewildered chicken!
  const ufo = makeFrames((f) => {
    const c = new PixelCanvas()
    // Glowing neon-green tractor beam cone from saucer down to ground
    for (let y = 8; y < 30; y++) {
      const half = 3 + (y - 8) * 0.42
      for (let x = 3; x < 29; x++) {
        if (Math.abs(x - 15.5) <= half) {
          const band = (y + f) % 4 === 0
          c.px(x, y, band ? '#c8ffdb' : '#46efad', band ? 160 : 95)
        }
      }
    }
    // Levitating bewildered chicken floating upward & dangling legs!
    const floatY = 14 - Math.round(Math.sin((f / 16) * Math.PI) * 5)
    const sway = Math.round(Math.sin(f * 0.78) * 1.4)
    drawStardewChicken(c, 6 + sway, floatY, {
      eye: 'shock',
      beak: f % 4 < 2 ? 'open' : 'closed',
      feet: f % 2 === 0 ? 'dangleA' : 'dangleB',
      wing: f % 2 === 0 ? 'up' : 'down',
    })
    // Silver pixel UFO saucer hovering at top with blinking colorful lights!
    const ship = new PixelCanvas()
    const sx = 16 + Math.round(Math.sin(f * 0.39) * 1.5)
    ship.ellipse(sx, 5, 4.5, 2.5, '#7ce0ff')
    ship.px(sx - 1, 4, '#fffef7')
    ship.ellipse(sx, 7.5, 8.5, 2.4, '#b8c8db')
    ship.ellipse(sx, 7, 7, 1.4, '#eef6ff')
    const blink = f % 3
    ship.px(sx - 5, 7, blink === 0 ? '#ffe85c' : '#ee3647')
    ship.px(sx, 8, blink === 1 ? '#46efad' : '#ffe85c')
    ship.px(sx + 5, 7, blink === 2 ? '#47b6f5' : '#ff8090')
    ship.outline('#171329')
    c.composite(ship)
    return c
  })

  // 29. 「魔术师」 magic: Top-hat magician chicken waving a starry wand & conjuring a sparkling Ace!
  const magic = makeFrames((f) => {
    const c = new PixelCanvas()
    drawStardewChicken(c, 3, 13, {
      eye: 'sly',
      beak: 'closed',
      feet: 'stand',
      wing: 'tucked',
      comb: false,
    })
    // Tall black magician top hat with crimson ribbon
    const hat = new PixelCanvas()
    hat.rect(10, 11, 10, 2, '#2b2745')
    hat.rect(12, 5, 6, 6, '#2b2745')
    hat.rect(13, 6, 2, 4, '#4e497a')
    hat.rect(12, 9, 6, 2, '#ee3647')
    hat.outline('#171329')
    c.composite(hat)
    // Magic wand waving on right side
    const wave = Math.round(Math.sin(f * 0.78) * 2)
    const wand = new PixelCanvas()
    wand.line(18, 22, 24, 15 + wave, '#2b2745')
    wand.px(24, 15 + wave, '#fffef7')
    wand.outline('#171329')
    c.composite(wand)
    // POOF! Conjured floating pixel Ace card & purple/gold magic stars
    if (f >= 4) {
      const cardY = 5 + Math.round(Math.sin(f * 0.5) * 1.5)
      const card = new PixelCanvas()
      card.rect(23, cardY, 6, 8, '#fffef7')
      card.px(25, cardY + 3, '#171329'); card.rect(24, cardY + 4, 4, 2, '#171329'); card.px(25, cardY + 6, '#171329')
      card.outline('#a68cff')
      c.composite(card)
    }
    drawSparkle(c, 25, 13 + wave, f % 4 < 2, '#b79cff')
    drawSparkle(c, 21, 7, f % 4 >= 2, '#ffe85c')
    return c
  })

  // 30. 「撒钱」 money: Starry-eyed chicken tossing fluttering green pixel banknotes ($) into the air!
  const BILL = [
    '.xxxxx.',
    'xgggggx',
    'xglylgx',
    'xgggggx',
    '.xxxxx.',
  ]
  const BILL_PAL = { x: '#171329', g: '#2ecc71', l: '#a8ffcb', y: '#ffe85c' }
  const money = makeFrames((f) => {
    const c = new PixelCanvas()
    const hop = [0, -1, -2, -1][f % 4]
    drawStardewChicken(c, 6, 13 + hop, {
      eye: 'star',
      beak: f % 4 < 2 ? 'open' : 'closed',
      feet: hop < -1 ? 'splay' : 'stand',
      wing: f % 2 === 0 ? 'up' : 'clap',
      blush: true,
    })
    // Fluttering green pixel cash bills flying upward & drifting down!
    const bills = [
      { x: 1, phase: 0 },
      { x: 12, phase: 5 },
      { x: 23, phase: 10 },
      { x: 6, phase: 13 },
    ]
    for (const b of bills) {
      const t = (f + b.phase) % 16
      const bx = b.x + Math.round(Math.sin(t * 0.6) * 2)
      const by = 14 - Math.round(Math.sin((t / 15) * Math.PI) * 13)
      c.stamp(BILL, BILL_PAL, bx, by)
    }
    drawSparkle(c, 4, 5, f % 4 < 2)
    drawSparkle(c, 27, 6, f % 4 >= 2, '#46efad')
    return c
  })

  const pack = {
    peek, flip, pray, cook, ghost, clown,
    bonk, rage, run, dead, frozen, shock,
    laugh, lucky, party, flex, king, kiss,
    popcorn, tea, question, dizzy, shy, cheers,
    blue, void: voidChicken, chick, ufo, magic, money,
  }
  for (const [name, frames] of Object.entries(pack)) {
    await writeStrip(name, frames)
  }
}
