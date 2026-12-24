import { memo } from 'react'
import { chipPieces, splitChips } from './chips'
import { fmt } from './common'
import './chips.css'

export const ChipStack = memo(function ChipStack({ amount }: { amount: number }) {
  const pieces = chipPieces(amount)
  const columns = Math.min(3, Math.max(1, Math.ceil(pieces.length / 5)))
  const height = Math.ceil(pieces.length / columns)
  const step = Math.min(6, 24 / Math.max(1, height - 1))
  return (
    <span className="chip-stack" aria-hidden="true" data-amount={amount}>
      {amount > 0 && (
        <svg viewBox={`0 0 ${32 + (columns - 1) * 29} 46`}>
          {pieces.map(({ value, src }, i) => {
            const column = Math.floor(i / height)
            return (
              <image
                key={i}
                data-value={value}
                href={src}
                width="32" height="20"
                x={column * 29}
                y={26 - (i % height) * step}
              />
            )
          })}
        </svg>
      )}
    </span>
  )
})

export function ChipBreakdown({ amount }: { amount: number }) {
  if (!amount) return null
  return (
    <div className="chip-breakdown" role="group" aria-label="筹码明细">
      {splitChips(amount).map(({ value, count, src }) => (
        <span key={value}><img src={src} alt="" />{fmt(value)} × {count}</span>
      ))}
    </div>
  )
}
