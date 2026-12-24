// The approved blue joker. The last column of each half-row lies on x = 35.
const side = [
  '......nnnnnnn',
  '.....nclllllcn',
  '....ncllllllccn',
  '...nclllccccccs',
  '..ncllccccccccs',
  '..nlccccccccccs',
  '.ncccccssccccsd',
  '.ncccsnnnsccssd',
  '.ncscn...nssddn',
  '.nccn....ndddn',
  '.ncnn....nnnn',
  'nnnnn',
  'nwwwn',
  'nwwwn',
  'ntttn',
  '.nnn',
]
const peak = [
  '..............nnnn',
  '............nnbbbbnn',
  '...........nbbbbbbbbn',
  '..........nabbbbbbbbn',
  '.........nabbbbbbbbbbn',
  '........nabbbbbbbnnnnn',
  '........nbbbbbbbbnwwwn',
  '.......nabbbbbbbbnwwwn',
  '......nabbbbbbbbbntttn',
  '......nbbbbbbbbbbnnnn',
  '.....nabbbbbbbbbbn',
  '.....nbbbbbbbbbbbn',
  '....nabbbbbbbbbbbbn',
  '....nbbbbbbbbbbbbbn',
  '...nabbbbbbbbbbbbbbn',
  '...nbbbbbbbbbbbbbbbn',
  '...nbbbbbbbbbbbbbbbn',
  '..nabbbbbbbbbbbbbbbbn',
  '..nbbbbbbbbbbbbbbbbbn',
  '..nbbbbbbbbbbbbbbbbbn',
  '.nabbbbbbbbbbbbbbbbbbn',
  '.nbbbbbbbbbbbbbbbbbbbn',
  'nbbbbbbbbbbbbbbbbbbbbbn',
]
const ruff = [
  'nnnnnnnnnnnnn',
  'nnnssccccccccccc',
  'nnscclllhhhhhhhhhl',
  'nscclllhhhhhhhhhlllc',
  'nscclllhhhhhlllccclll',
  'nscclllhhhlllcclllhhhh',
  'nscccllhhlllccllhhhhll',
  'nscccllllllccllhhhlllcc',
  'nsccclllllccllhhhllcccs',
  'nscccclllcccllhhllccsss',
  'nscccscllcccllhllccssss',
  'nsscsssclcccllllccssssd',
  'nsssssssccllllccssddddd',
  'nssssdddscccllccssddnnn',
  'ndssddnnnscllccssddnn..',
  'ndddnn..nscclccssddn...',
  'nkkkn...nscclcsssdn....',
  '.kkk....nscclcssdn.....',
  '........nscclssdn......',
  '........nsccssdn.......',
  '........ndcssdn........',
  '........nkkkkn.........',
  '........nkkkn..........',
  '.........kkk...........',
]
const face = [
  'nbbbbbbbbb',
  'nbbbbbnnnnn',
  'nbbbbbnntwww',
  'nbbbbnntwwww',
  'nbbbntwwwwww',
  'nbbbnkkktwwww',
  'kbbnkkkkkktww',
  'kbbnnkwttwktw',
  'knbtwwkwkkktw',
  'knntwwtkkktww',
  'oktwwwttwwww',
  'otwwwwwwwwtw',
  'gtwrrwwwwwtg',
  'otwRrrrwwwww',
  'otwprrrrrrrr',
  'ogwrrrrrrrr',
  'ogwrrrrfff',
  'gtwrrrpff',
  'gtwrrrpp',
  'gtwRrrrr',
  'twwrrrr',
  'twwwww',
  'twwww',
  'ttt',
]
const pair = [
  '.......uu',
  '.....uu..u',
  '...uu....u',
  '.uu.......u',
  'u.........u',
  'u..........u',
  '.u...vv....u',
  '.u...vv....u',
  '..u........u',
  '..u........u',
  '...u.....uu',
  '...u...uu',
  '....uuu',
]

// Half-widths include the centre pixel. Guard the approved mouth-to-chin taper.
const jaw = [12, 12, 12, 11, 10, 9, 8, 8, 7, 6, 5, 3]
if (jaw.some((size, i) => face[38 - 26 + i]?.length !== size))
  throw Error('Joker cheek and chin widths must match the classic template')

// The crown (n/b/a) and the folded fabric (n/d/s/c/l/h) have independent ramps.
// A costume can change the material without changing the contours.
const blue = {
  n: '344f60',
  b: '416882',
  a: '4b7792',
  d: '39729e',
  s: '488fc1',
  c: '68bcf4',
  l: '85ceff',
  h: 'a3dcff',
}
const red = {
  n: '8f273f',
  b: 'ee3b42',
  a: 'ff7b66',
  d: 'ad203b',
  s: 'da2c39',
  c: 'fa4946',
  l: 'ff6e5c',
  h: 'ffa680',
}
const black = {
  n: '172331',
  b: '293846',
  a: '475a6c',
  d: '202c3b',
  s: '2a3949',
  c: '394c5d',
  l: '52667b',
  h: '8196a3',
}
const silver = { n: '52617a', d: '8b98ae', s: 'acbbd1', c: 'd9e4ee', l: 'f0faff', h: 'ffffff' }
const gold = {
  n: '95521c',
  b: 'efaa34',
  a: 'ffda72',
  d: 'b6651d',
  s: 'd28521',
  c: 'f6b335',
  l: 'ffd260',
  h: 'ffe799',
}
const pink = {
  n: '82426f',
  b: 'ea84ae',
  a: 'ffbed6',
  d: 'af598a',
  s: 'd4719c',
  c: 'f597b7',
  l: 'ffbdcb',
  h: 'ffe0d6',
}
const mint = {
  n: '16584f',
  b: '159a77',
  a: '59d99e',
  d: '14715c',
  s: '18896b',
  c: '24b585',
  l: '60dfa3',
  h: 'c0fcc5',
}
const violet = {
  n: '402962',
  b: '383d81',
  a: '7579cd',
  d: '482f76',
  s: '653e9b',
  c: '8856cb',
  l: 'ad80ef',
  h: 'd3b4ff',
}
const lime = {
  n: 'fff4a5',
  b: 'eee854',
  a: 'fff7a4',
  d: '233aac',
  s: '3c52cd',
  c: '526bfa',
  l: '789bff',
  h: '96caff',
}
const skin = {
  k: '2b4149',
  w: 'fcffff',
  t: 'd9eaee',
  g: 'a2b7bd',
  o: '72888e',
  r: 'ef4543',
  R: 'dd3b3b',
  p: 'ff8773',
  f: 'ffebe2',
}
const gilded = {
  k: '824417',
  w: 'ffc85c',
  t: 'efaa34',
  g: 'dc8925',
  o: 'a55a1a',
  r: 'ab5a18',
  R: '9b5018',
  p: 'f7b238',
  f: 'fff0af',
}
const inverted = {
  k: 'fafa8f',
  w: '202943',
  t: '334670',
  g: '6583ba',
  o: 'a8c9e7',
  r: 'f4ef60',
  R: 'fffc90',
  p: '8ea254',
  f: '242c51',
}
const brass = { w: 'ffdc61', t: 'efa02b', k: 'd18423' }

export const costumes = {
  classic: { extra: 'cards' },
  scarlet: { crown: red, collar: red, right: blue, flip: true, expression: 'smirk' },
  heart: { crown: red, sides: red, collar: red, expression: 'laugh', extra: 'heart' },
  spade: { crown: black, sides: silver, collar: black, right: silver, expression: 'wink', extra: 'spade' },
  gold: { crown: gold, sides: gold, collar: gold, skin: gilded, motif: 'sun' },
  prism: {
    crown: pink,
    collar: pink,
    right: gold,
    style: 'foil',
    skin: { k: '583e70', r: 'e13a88', R: 'bd336f' },
    extra: 'fan',
  },
  duo: { style: 'duo', expression: 'wink' },
  negative: { crown: lime, sides: gold, collar: lime, style: 'negative', skin: inverted },
  mask: { crown: red, sides: black, collar: red, right: black, expression: 'mask', motif: 'checks' },
  mint: {
    crown: mint,
    sides: gold,
    collar: mint,
    expression: 'wink',
    motif: 'gem',
    bells: brass,
    extra: 'club',
  },
  moon: {
    crown: violet,
    sides: violet,
    collar: violet,
    style: 'night',
    skin: { k: '382453', t: 'ded7ff', r: 'a252c5', R: '733f9a', p: 'da8ad4' },
    motif: 'moon',
    flip: true,
    bells: brass,
  },
  diamond: {
    crown: blue,
    sides: red,
    collar: blue,
    right: red,
    expression: 'laugh',
    motif: 'stripes',
    flip: true,
    extra: 'diamond',
  },
}

// Layer the costume details over one outline. Expressions only repaint the
// inside of the face, so the temples, cheeks and jaw stay the same width.
export function drawJoker(spec, width, height) {
  const { crown = blue, sides = blue, collar = blue, right = collar, flip = false, expression, motif } = spec
  const yOffset = spec.extra ? 0 : 7
  const pixels = Buffer.alloc(width * height * 4)
  const colors = new Map()
  function pixel(x, y, key, hex) {
    if (!hex) throw Error('Missing color at ' + x + ',' + y)
    if (spec.style === 'duo') {
      const light = 'wtlhcfp'.includes(key)
      hex = light === x < 35 ? 'fffefa' : '293f43'
    }
    if (!colors.has(hex)) colors.set(hex, parseInt(hex + 'ff', 16))
    pixels.writeUInt32BE(colors.get(hex), 4 * (y * width + x))
  }
  function stamp(x, y, rows, inks, reverse = false) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const key = row[i]
        if (key !== '.') pixel(reverse ? width - 1 - x - i : x + i, y + j, key, inks[key])
      }
    })
  }
  function half(y, rows, inks, reverse) {
    rows.forEach((row, j) => stamp(36 - row.length, y + j + yOffset, [row], inks, reverse))
  }
  const paint = { ...skin, ...spec.skin }
  const cap = { ...paint, ...crown, ...spec.bells }
  for (const reverse of [false, true]) {
    const horn = spec.style === 'negative' && reverse ? silver : sides
    stamp(14, 18 + yOffset, side, { ...paint, ...horn, ...spec.bells }, reverse)
    half(46, ruff, { ...paint, ...(reverse ? right : collar), ...spec.bells }, reverse)
  }
  stamp(24, 6 + yOffset, peak, cap, flip)
  for (const reverse of [false, true]) {
    half(26, face, { ...paint, ...crown }, reverse)
    if (expression === 'laugh') {
      stamp(
        27,
        31 + yOffset,
        ['.wwwwww', 'tkkkwww', 'kkwkkww', 'wwwwwww', 'wkkkkww', 'kkwwkkw'],
        paint,
        reverse,
      )
      stamp(30, 41 + yOffset, ['.rrrrr', '.fffff', '..kkkk', '..kkkk', '...ppp'], paint, reverse)
    }
    if (expression === 'mask') {
      stamp(
        26,
        31 + yOffset,
        [
          'kk........',
          'kkkkkk....',
          'kkkkkkkkkk',
          'kkwwwkkkkk',
          'kkkwkkkwwk',
          '.kkkkkkkk.',
          '..kkkkk...',
          '...kkk....',
          '....k.....',
        ],
        { ...paint, k: '1d2434' },
        reverse,
      )
    }
    if (expression === 'smirk' || motif === 'moon') {
      stamp(28, 36 + yOffset, ['xxx', '.x.'], { x: motif === 'moon' ? violet.c : blue.s }, reverse)
    }
  }
  if (expression === 'wink') stamp(37, 33 + yOffset, ['wwwwwww', 'wtwwwwt', 'wwkkkkk', 'wktwwwk'], paint)
  if (expression === 'smirk') {
    stamp(37, 30 + yOffset, ['..kkk..', '.kwwwk.', 'kwwwwwk'], paint)
    stamp(
      26,
      38 + yOffset,
      ['wwwww', 'wwwww', 'trrwww', 'wrrrrrr', '.wprrrfff', '..wrrrpfff', '...wrrrpp', '....wRrrr'],
      paint,
    )
  }

  for (let i = 0; i < 8; i++) {
    const y = 38 + i + yOffset
    for (let x = 21; x <= 49; x++) {
      const filled = pixels[4 * (y * width + x) + 3] !== 0
      if (filled !== Math.abs(x - 35) < jaw[i]) throw Error('Joker expression changed the jaw at row ' + y)
    }
  }

  const trim = { k: black.n, l: 'fff4b1', y: 'ffca39', w: 'ffffff', r: red.c, o: gold.n }
  if (motif === 'checks') {
    for (const [x, y] of [
      [33, 12],
      [30, 18],
      [36, 18],
    ])
      stamp(x, y + yOffset, ['..k..', '.kkk.', 'kkkkk', '.kkk.', '..k..'], trim)
    for (const reverse of [false, true]) {
      stamp(
        22,
        51 + yOffset,
        ['..x..', '.xxx.', 'xxxxx', '.xxx.', '..x..'],
        { x: reverse ? red.c : black.n },
        reverse,
      )
    }
  }
  if (motif === 'gem')
    stamp(32, 16, ['...o...', '..olo..', '.owllyo', 'ollllyo', '.oyyyo.', '..oyo..', '...o...'], trim)
  if (motif === 'stripes')
    stamp(
      29,
      11,
      [
        '.........ww',
        '.......wwww',
        '.....wwwww',
        '....www',
        '...ww',
        '..........w',
        '......wwwww',
        '....wwwwwww',
        '..wwwwwww',
        '.wwwww',
        '.ww',
      ],
      trim,
      flip,
    )
  if (motif === 'moon')
    stamp(33, 14 + yOffset, ['..lll', '.ly', 'ly', 'ly', 'ly...l', '.lyyyl', '..lll'], trim)
  if (motif === 'sun') {
    for (const [x, y] of [
      [17, 14],
      [55, 19],
      [25, 81],
    ])
      stamp(x - 2, y - 2, ['..y..', '..y..', 'yylyy', '..y..', '..y..'], trim)
  }
  if (spec.extra === 'cards') {
    for (const reverse of [false, true]) stamp(24, 70, pair, { u: 'c1cbd0', v: '909ea7' }, reverse)
  }
  return pixels
}
