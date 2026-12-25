import { useId } from 'react'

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
}

// A 21 × 21 grid gives each tip a single pixel and each edge ten equal steps.
const diamond = 'M-.5-10.5H.5' + 'v1h1'.repeat(10) + 'v1h-1'.repeat(10)
  + 'v1h-1' + 'v-1h-1'.repeat(10) + 'v-1h1'.repeat(10) + 'Z'

function suitScale(suit: string, scale = 1) {
  // Keep the diamond's original 20 × 24 proportions.
  return suit === 'd' ? `scale(${scale * 20 / 21} ${scale * 24 / 21})` : `scale(${scale})`
}

const symbols: Record<string, string> = {
  s: 'M-1-11H1V-10H2V-9H3V-8H4V-7H5V-6H6V-5H7V-4H8V-3H9V-2H10V0H11V5H10V6H9V7H8V8H4V7H3V6H1V8H2V10H4V11H5V12H-5V11H-4V10H-2V8H-1V6H-3V7H-4V8H-8V7H-9V6H-10V5H-11V0H-10V-2H-9V-3H-8V-4H-7V-5H-6V-6H-5V-7H-4V-8H-3V-9H-2V-10H-1Z',
  h: 'M-8-10H-4V-9H-2V-8H-1V-7H1V-8H2V-9H4V-10H8V-9H10V-7H11V-2H10V0H9V2H8V3H7V4H6V5H5V6H4V7H3V8H2V9H1V10H-1V9H-2V8H-3V7H-4V6H-5V5H-6V4H-7V3H-8V2H-9V0H-10V-2H-11V-7H-10V-9H-8Z',
  d: diamond,
  c: 'M-2-12H2V-11H4V-10H5V-8H6V-5H5V-3H4V-2H6V-3H9V-2H11V0H12V5H11V6H10V7H9V8H5V7H3V6H2V5H1V8H2V10H4V11H5V12H-5V11H-4V10H-2V8H-1V5H-2V6H-3V7H-5V8H-9V7H-10V6H-11V5H-12V0H-11V-2H-9V-3H-6V-2H-4V-3H-5V-5H-6V-8H-5V-10H-4V-11H-2Z',
}

export function Suit({ s }: { s: string }) {
  return (
    <svg className={'suit ' + s} viewBox="-12 -12 24 24" fill="currentColor" aria-hidden="true">
      <path d={symbols[s]} transform={suitScale(s)} />
    </svg>
  )
}

export function CardPrint({ rank, suit }: { rank: string; suit: string }) {
  const paper = useId()
  return (
    <>
      <svg className="card-print card-paper" viewBox="-20 -24 40 51" aria-hidden="true">
        <defs>
          <linearGradient id={paper} x2=".22" y2="1">
            <stop stopColor="#fffcf5" />
            <stop offset="1" stopColor="#f7f1e6" />
          </linearGradient>
        </defs>
        <rect x="-19.3" y="-23.25" width="38.6" height="49" rx="2.65" fill="#c9beac" stroke="#10172bc9" strokeWidth=".95" />
        <rect x="-19.3" y="-23" width="38.6" height="47.35" rx="2.65" fill={`url(#${paper})`} stroke="#fff" strokeWidth=".55" />
      </svg>
      <svg className="card-print" viewBox="-20 -24 40 51" fill="currentColor" aria-hidden="true">
        <g className="card-top">
          <g transform="translate(-16 -20) scale(.9 .94)">
            <path
              fillRule="evenodd"
              d={indices[rank === '9' ? '6' : rank]}
              transform={rank === '9' ? 'rotate(180 5 6.5)' : undefined}
            />
          </g>
        </g>
        <path className="card-pip" d={symbols[suit]} transform={`translate(0 2.4) ${suitScale(suit, .82)}`} />
      </svg>
    </>
  )
}

export function CardBack({ className = 'card back' }: { className?: string }) {
  return (
    <div className={className} role="img" aria-label="牌背">
      <svg className="card-print" viewBox="0 0 40 56" shapeRendering="crispEdges" aria-hidden="true">
        <path fill="#a62e40" d="M0 0H40V56H0Z" />
        <path fill="none" stroke="#ffdf95" d="M3 3H37V53H3ZM20 7L36 28L20 49L4 28Z" />
        <path fill="#591e38" stroke="#fff2cb" d="M20 12L32 28L20 44L8 28Z" />
        <path fill="#ffe5a0" d={symbols.d} transform={`translate(20 28) ${suitScale('d', .525)}`} />
        <path fill="#fff2cb" d="M6 6h4v4H6zM30 6h4v4h-4zM6 46h4v4H6zM30 46h4v4h-4z" />
      </svg>
    </div>
  )
}

let reelPaperUid = 0
export function cardFaceMarkup(card: string): string {
  const rank = card[0] === 'T' ? '10' : card[0]
  const suit = card[1]
  const gid = 'rv-paper-' + (++reelPaperUid)
  const idx = indices[rank === '9' ? '6' : rank]
  const rot9 = rank === '9' ? ' transform="rotate(180 5 6.5)"' : ''
  return `<div class="card rv-reel-face ${suit}">
    <svg class="card-print card-paper" viewBox="-20 -24 40 51" aria-hidden="true">
      <defs><linearGradient id="${gid}" x2=".22" y2="1"><stop stop-color="#fffcf5"/><stop offset="1" stop-color="#f7f1e6"/></linearGradient></defs>
      <rect x="-19.3" y="-23.25" width="38.6" height="49" rx="2.65" fill="#c9beac" stroke="#10172bc9" stroke-width=".95"/>
      <rect x="-19.3" y="-23" width="38.6" height="47.35" rx="2.65" fill="url(#${gid})" stroke="#fff" stroke-width=".55"/>
    </svg>
    <svg class="card-print" viewBox="-20 -24 40 51" fill="currentColor" aria-hidden="true">
      <g class="card-top"><g transform="translate(-16 -20) scale(.9 .94)"><path fill-rule="evenodd" d="${idx}"${rot9}/></g></g>
      <path class="card-pip" d="${symbols[suit]}" transform="translate(0 2.4) ${suitScale(suit, .82)}"/>
    </svg>
  </div>`
}
