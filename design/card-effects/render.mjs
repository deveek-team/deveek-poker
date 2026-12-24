// Run from the project root with node design/card-effects/render.mjs.
import sharp from 'sharp'

const frames = 24
const tau = Math.PI * 2
const { sin, cos, round } = Math
const repeat = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('')
const group = (art, opacity) => '<g opacity="' + Math.min(1, Math.max(0, opacity)) + '">' + art + '</g>'
const path = (d, color) => '<path d="' + d + '" fill="' + color + '"/>'
const move = (x, y, art, scale = 1) =>
  `<g transform="translate(${round(x)} ${round(y)}) scale(${scale})">${art}</g>`
const paper = art => '<g clip-path="url(#paper)">' + art + '</g>'
const speck = (x, y, c) => move(x, y, path('M0 0h1v1h-1Z', c))
function star(x, y, r, color) {
  return move(x, y,
    path('M-1-7H1V-3H2V-2H3V-1H6V1H3V2H2V3H1V7H-1V3H-2V2H-3V1H-6V-1H-3V-2H-2V-3H-1Z', color)
    + path('M0-4L1-1L4 0L1 1L0 4L-1 1L-4 0L-1-1Z', '#ffffef'), r / 7)
}

function silver(t, p) {
  const pulse = ((1 + cos(t)) / 2) ** 2
  return star(21, -26, (4 + 4 * pulse) * p, '#ffbc37')
}

function foil(t, p) {
  const palette = ['#66e3ea','#86bdff','#ceb4ff','#ffccda','#ffeb98','#8ef7d8']
  const facets = repeat(6, row => repeat(5, col => {
    const index = row * 3 + col
    const half = side => group(path(side ? 'M0 13V0H12Z' : 'M0 13H12V0Z',
      palette[(index + side) % 6]), .56 + .34 * cos(t + index * .84 + side * 1.9))
    return move(col*12-30, row*13-35, half(0)+half(1))
  }))
  const sweep = 55 * (1 - 2 * (t/tau))
  const band = move(sweep, 0, group(path('M-26-32H-14L17 32H5ZM-10-32H-7L24 32H21Z','#fff'), .79))
  return paper(group(facets + band, p) + repeat(7, i =>
    star(i*17%39-19, i*31%51-25, 3.5*Math.max(0,cos(t+i)), '#fff')))
    + star(21,-25, 4 + 3*sin(t), '#85f8ff') + star(-21,27, 4 - 3*sin(t),'#ffbbdf')
}

function orbit(t) {
  const sky = path('M-25 5L-16 13L-8 20L6 18L15 11L25-7V33H-25Z','#5346ac')
    + path('M-25 13L-12 22L1 24L15 17L25 3V33H-25Z','#282465')
    + path('M-6-30L6-26L15-18L25-16V-30Z','#5749bb')
  const trail = (angle,colors) => {
    const point = a => [32*cos(a), 35*sin(a)+4*cos(a)]
    const tail = repeat(19, i => {
      const [x,y] = point(angle - (19-i)*.058)
      return group(move(x,y,path('M-2-2H2V2H-2Z', colors[i<12?0:1]), (6+i)/23), (i+1)/19)
    })
    const [x,y] = point(angle)
    return tail + star(x,y,8,colors[2]) + star(x,y,4,'#fff')
  }
  return paper(sky) + repeat(39, i => {
    const x = (i*29%69)-34, y = (i*17%78)-39
    if (Math.abs(x)<24 && y<19 && (x<10 || y>-19)) return ''
    return i%4 ? speck(x,y, i%2 ? '#fff6ae' : '#aafaff') : star(x,y,2.4+1.7*sin(t+i),'#fff9bc')
  }) + trail(t,['#ff6449','#ffb037','#ffe45d']) + trail(t+Math.PI,['#7159fd','#45d3ff','#94fffd'])
}

function ink(t, p) {
  const sun = move(13, -17 + 11*(1-p), '<circle r="6" fill="#ed432d"/>')
  const ridge = (y, color, k) => {
    const points = repeat(51, i => {
      const x = i-25
      const h = y - Math.abs(x)*.42 + 2*sin(i*.55+k) + 1.4*cos(i*.93+k) + sin(i*3)
      return 'L'+x+' '+round(h)
    })
    return path('M-25 30'+points+'V30Z',color)
  }
  const mountains = move(0, (1-p)*24,
    move(2*sin(t), 0, ridge(18,'#b2b7ad',1)) +
    move(-2*sin(t), 0, ridge(23,'#6a7c80',5)) +
    move(4*cos(t), 0, path('M-26 17H13L-11 19H-26ZM-6 22L28 20V22Z','#f8edd2'))+
    ridge(28,'#213043',2))
  const birds = repeat(3, i => move(6+i*6 + sin(t), -10+i*3+cos(t+i),
    path(sin(t*2+i)>0 ? 'M-3-2L0 0L3-2L0 2Z' : 'M-3 1L0-1L3 1L0 0Z','#432e34')))
  const leaves = repeat(9, i => {
    const f = (t/tau + i*.37) % 1
    const x = (i%2 ? 1 : -1)*(25+4*sin(f*tau+i))
    return group(move(x, f*62-28, `<g transform="rotate(${f*360})">${path('M-1-3H1V-1H2V1H0V3H-1Z', i%3 ? '#e74127' : '#ff9752')}</g>`),sin(f*Math.PI))
  })
  return paper(sun + mountains + birds) + leaves
}

const effects = { '01-silver': silver, '02-foil': foil, '07-orbit': orbit, '10-ink': ink }
for (const [name, draw] of Object.entries(effects)) {
  // The DOM supplies the paper, rank and suit. The PNG is a transparent layer between them.
  const tiles = repeat(frames*2, i => {
    const intro = i < frames
    const a = intro ? Math.max(0, (i-4)/20) : 1
    const p = 1-(1-a)**3
    const t = tau*(intro ? a : i/frames-1)
    const art = draw(t, p)
    const burst = intro && draw !== silver ? repeat(12, j => {
      const angle = j*tau/12
      return star((24+a*18)*cos(angle), (30+a*17)*sin(angle), 4*sin(a*Math.PI), '#fffac5')
    }) : ''
    return move(48+96*(i%frames),intro ? 48 : 144,group(art + burst,p))
  })
  const svg = `<svg width="2304" height="192" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges">
    <defs><clipPath id="paper"><rect x="-22" y="-28" width="44" height="56" rx="2"/></clipPath></defs>
    ${tiles}</svg>`
  await sharp(Buffer.from(svg)).png({palette:true}).toFile('apps/client/public/art/effects/'+name+'.png')
}
