import { cardBackSrc, useCardBack, type CardBackId } from './card-backs'

// Pixel outlines use a 13-unit cap height. Rotate the six for the nine.
const indices: Record<string, string> = {
  '2': 'M2 0H8V1H9V2H10V6H9V7H7V8H5V9H3V11H8V10H10V13H0V9H1V8H3V7H5V6H6V5H7V3H6V2H4V3H3V5H0V2H1V1H2Z',
  '3': 'M2 0H8V1H9V2H10V5H9V6H8V7H9V8H10V11H9V12H8V13H2V12H1V11H0V9H3V10H4V11H6V10H7V8H6V7H3V5H6V4H7V3H6V2H4V3H3V4H0V2H1V1H2Z',
  '4': 'M6 0H9V8H11V10H9V11H11V13H4V11H6V10H0V7H1V6H2V4H3V3H4V2H5V1H6ZM6 4H5V5H4V6H3V7H2V8H6Z',
  '5': 'M1 0H10V2H3V5H4V4H8V5H9V6H10V11H9V12H8V13H2V12H1V11H0V9H3V10H4V11H6V10H7V7H6V6H4V7H1Z',
  '6': 'M3 0H8V1H9V2H10V4H7V3H6V2H4V3H3V6H4V5H8V6H9V7H10V11H9V12H8V13H2V12H1V11H0V3H1V2H2V1H3ZM4 7V8H3V10H4V11H6V10H7V8H6V7Z',
  '7': 'M0 0H10V3H9V5H8V7H7V9H6V13H3V9H4V7H5V5H6V3H7V2H2V4H0Z',
  '8': 'M2 0H8V1H9V2H10V5H9V6H8V7H9V8H10V11H9V12H8V13H2V12H1V11H0V8H1V7H2V6H1V5H0V2H1V1H2ZM4 2V3H3V5H4V6H6V5H7V3H6V2ZM4 8H3V10H4V11H6V10H7V8Z',
  '10': 'M2 0H4V11H6V13H0V11H1V3H0V2H1V1H2ZM9 0H13V1H14V2H15V11H14V12H13V13H9V12H8V11H7V2H8V1H9ZM10 2V3H9V10H10V11H12V10H13V3H12V2Z',
  J: 'M3 0H10V2H9V11H8V12H7V13H2V12H1V11H0V8H3V10H4V11H5V10H6V2H3Z',
  Q: 'M3 0H8V1H10V3H11V10H10V11H9V12H10V13H12V15H9V14H8V13H3V12H1V10H0V3H1V1H3ZM4 2V3H3V10H4V11H6V10H5V8H7V9H8V3H7V2Z',
  K: 'M0 0H6V2H5V6H6V5H7V3H8V2H7V0H12V2H11V3H10V4H9V5H8V7H9V8H10V10H11V11H12V13H7V11H8V10H7V9H6V8H5V11H6V13H0V11H2V2H0Z',
  A: 'M5 0H8V2H9V5H10V8H11V11H13V13H7V11H8V10H4V11H5V13H0V11H1V9H2V7H3V5H4V2H5ZM6 4V6H5V8H8V7H7V4Z',
  W: 'M0 0H3V9H5V5H8V9H10V0H13V11H12V13H8V11H7V9H6V11H5V13H1V11H0Z',
}

// A 21 × 21 grid gives each tip a single pixel and each edge ten equal steps.
const diamond = 'M-.5-10.5H.5' + 'v1h1'.repeat(10) + 'v1h-1'.repeat(10)
  + 'v1h-1' + 'v-1h-1'.repeat(10) + 'v-1h1'.repeat(10) + 'Z'

// Pixel 8-point star pip for Challenge Wild Joker cards (`W*`).
const wildStar =
  'M-1.5-11H1.5V-5H4V-7.5H7.5V-4H5V-1.5H11V1.5H5V4H7.5V7.5H4V5H1.5V11H-1.5V5H-4V7.5H-7.5V4H-5V1.5H-11V-1.5H-5V-4H-7.5V-7.5H-4V-5H-1.5Z'

function suitScale(suit: string, scale = 1) {
  // Keep the diamond's original 20 × 24 proportions.
  return suit === 'd' ? `scale(${scale * 20 / 21} ${scale * 24 / 21})` : `scale(${scale})`
}

// Balance top/bottom paper margins and match heart optical height.
const RANK_TRANSFORM = 'translate(-15.5 -18.3) scale(.93 .97)'

function pipTransform(suit: string) {
  const y = suit === 'h' ? 8.5 : 8.1
  const scale = suit === 'h' ? 0.89 * 1.07 : 0.89
  return `translate(0 ${y}) ${suitScale(suit, scale)}`
}

const symbols: Record<string, string> = {
  s: 'M-1-11H1V-10H2V-9H3V-8H4V-7H5V-6H6V-5H7V-4H8V-3H9V-2H10V0H11V5H10V6H9V7H8V8H4V7H3V6H1V8H2V10H4V11H5V12H-5V11H-4V10H-2V8H-1V6H-3V7H-4V8H-8V7H-9V6H-10V5H-11V0H-10V-2H-9V-3H-8V-4H-7V-5H-6V-6H-5V-7H-4V-8H-3V-9H-2V-10H-1Z',
  h: 'M-8-10H-4V-9H-2V-8H-1V-7H1V-8H2V-9H4V-10H8V-9H10V-7H11V-2H10V0H9V2H8V3H7V4H6V5H5V6H4V7H3V8H2V9H1V10H-1V9H-2V8H-3V7H-4V6H-5V5H-6V4H-7V3H-8V2H-9V0H-10V-2H-11V-7H-10V-9H-8Z',
  d: diamond,
  c: 'M-2-12H2V-11H4V-10H5V-8H6V-5H5V-3H4V-2H6V-3H9V-2H11V0H12V5H11V6H10V7H9V8H5V7H3V6H2V5H1V8H2V10H4V11H5V12H-5V11H-4V10H-2V8H-1V5H-2V6H-3V7H-5V8H-9V7H-10V6H-11V5H-12V0H-11V-2H-9V-3H-6V-2H-4V-3H-5V-5H-6V-8H-5V-10H-4V-11H-2Z',
  '*': wildStar,
}

// Unified 73 x 93 Option D pixel-art cardstock chassis (exact match to scripts/card-backs.mjs).
// Tight [3, 1, 1] pixel rounded corners, 1px soft slate outer ink border (#28354a),
// 1px top/left light catch + right/bottom bevel, and slim 2px shaded 3D cardstock lip.
const PIXEL_OUTLINE = 'M3 0H70V1H72V3H73V90H72V92H70V93H3V92H1V90H0V3H1V1H3Z'
const PIXEL_LIP_BOT = 'M3 1H70V2H71V3H72V90H71V91H70V92H3V91H2V90H1V3H2V2H3Z'
const PIXEL_LIP_TOP = 'M3 1H70V2H71V3H72V90H70V91H3V90H1V3H2V2H3Z'
const PIXEL_FACE_SHADE = 'M3 1H70V2H71V3H72V89H70V90H3V89H1V3H2V2H3Z'
const PIXEL_FACE_HI = 'M3 1H70V2H70V3H71V88H70V89H3V88H1V3H2V2H3Z'
const PIXEL_FACE_FILL = 'M3 2H70V3H71V88H70V89H3V88H2V3H3Z'

const PAPER_PALETTE = {
  normal: {
    outline: '#28354a',
    lipBot: '#bdb29d',
    lipTop: '#d8cebc',
    faceShade: '#ede5d5',
    faceHi: '#ffffff',
    faceFill: '#fffbf2',
  },
  wild: {
    outline: '#ffda54',
    lipBot: '#8c5f12',
    lipTop: '#c99224',
    faceShade: '#1c102e',
    faceHi: '#6b4499',
    faceFill: '#301c4a',
  },
} as const

export function Suit({ s }: { s: string }) {
  return (
    <svg className={'suit ' + (s === '*' ? 'wild' : s)} viewBox="-12 -12 24 24" fill="currentColor" aria-hidden="true">
      <path d={symbols[s] ?? wildStar} transform={suitScale(s)} />
    </svg>
  )
}

export function CardPrint({ rank, suit }: { rank: string; suit: string }) {
  const isWild = suit === '*' || rank === '鬼' || rank === 'W'
  const glyphKey = isWild ? 'W' : rank === '9' ? '6' : rank
  const pipKey = isWild ? '*' : suit
  const pal = isWild ? PAPER_PALETTE.wild : PAPER_PALETTE.normal
  return (
    <>
      <svg className="card-print card-paper" viewBox="0 0 73 93" shapeRendering="crispEdges" aria-hidden="true">
        <rect x="0" y="0" width="73" height="93" fill="none" />
        <path d={PIXEL_OUTLINE} fill={pal.outline} />
        <path d={PIXEL_LIP_BOT} fill={pal.lipBot} />
        <path d={PIXEL_LIP_TOP} fill={pal.lipTop} />
        <path d={PIXEL_FACE_SHADE} fill={pal.faceShade} />
        <path d={PIXEL_FACE_HI} fill={pal.faceHi} />
        <path d={PIXEL_FACE_FILL} fill={pal.faceFill} />
      </svg>
      <svg className="card-print" viewBox="-20 -24 40 51" fill="currentColor" aria-hidden="true">
        <g className="card-top">
          <g transform={RANK_TRANSFORM}>
            <path
              fillRule="evenodd"
              d={indices[glyphKey] ?? indices.W}
              transform={rank === '9' ? 'rotate(180 5 6.5)' : undefined}
            />
          </g>
        </g>
        <path className="card-pip" d={symbols[pipKey] ?? wildStar} transform={pipTransform(pipKey)} />
      </svg>
    </>
  )
}

export function CardBack({
  className = 'card back',
  styleId,
}: {
  className?: string
  styleId?: CardBackId
}) {
  const active = useCardBack()
  const resolved = styleId ?? active
  return (
    <div className={className} data-card-back={resolved} role="img" aria-label="牌背">
      <img
        className="card-print card-back-art"
        width={73}
        height={93}
        draggable={false}
        src={cardBackSrc(resolved)}
        alt=""
      />
    </div>
  )
}

export function cardFaceMarkup(card: string): string {
  const isWild = card === 'W*' || card[0] === 'W'
  const rank = isWild ? 'W' : card[0] === 'T' ? '10' : card[0]
  const suit = isWild ? '*' : card[1]
  const idx = indices[rank === '9' ? '6' : rank] ?? indices.W
  const rot9 = rank === '9' ? ' transform="rotate(180 5 6.5)"' : ''
  const cls = isWild ? 'wild' : suit
  const pal = isWild ? PAPER_PALETTE.wild : PAPER_PALETTE.normal
  return `<div class="card rv-reel-face ${cls}">
    <svg class="card-print card-paper" viewBox="0 0 73 93" shape-rendering="crispEdges" aria-hidden="true">
      <rect x="0" y="0" width="73" height="93" fill="none"/>
      <path d="${PIXEL_OUTLINE}" fill="${pal.outline}"/>
      <path d="${PIXEL_LIP_BOT}" fill="${pal.lipBot}"/>
      <path d="${PIXEL_LIP_TOP}" fill="${pal.lipTop}"/>
      <path d="${PIXEL_FACE_SHADE}" fill="${pal.faceShade}"/>
      <path d="${PIXEL_FACE_HI}" fill="${pal.faceHi}"/>
      <path d="${PIXEL_FACE_FILL}" fill="${pal.faceFill}"/>
    </svg>
    <svg class="card-print" viewBox="-20 -24 40 51" fill="currentColor" aria-hidden="true">
      <g class="card-top"><g transform="${RANK_TRANSFORM}"><path fill-rule="evenodd" d="${idx}"${rot9}/></g></g>
      <path class="card-pip" d="${symbols[suit] ?? wildStar}" transform="${pipTransform(suit)}"/>
    </svg>
  </div>`
}
