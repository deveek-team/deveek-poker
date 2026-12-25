import { memo } from 'react'
import { chipPieces, splitChips, squidChipIcon } from './chips'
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

export const SquidStack = memo(function SquidStack({ count }: { count: number }) {
  if (count <= 0) return null
  const shown = Math.min(15, count)
  const columns = Math.min(3, Math.max(1, Math.ceil(shown / 5)))
  const height = Math.ceil(shown / columns)
  const step = Math.min(6, 24 / Math.max(1, height - 1))
  return (
    <span
      className="chip-stack squid-stack"
      role="img"
      aria-label={`鱿鱼 ${count} 个`}
      title={`持有 ${count} 只鱿鱼（每只 1 BB）`}
      data-squids={count}
      data-cols={columns}
    >
      <svg viewBox={`0 0 ${32 + (columns - 1) * 29} 46`}>
        {Array.from({ length: shown }, (_, i) => {
          const column = Math.floor(i / height)
          return (
            <image
              key={i}
              href={squidChipIcon}
              width="32"
              height="20"
              x={column * 29}
              y={26 - (i % height) * step}
            />
          )
        })}
      </svg>
    </span>
  )
})

export function SquidDebtBadge({ debt = 0 }: { debt?: number }) {
  if (!debt) return null
  return (
    <span className="squid-debt-pill" title={`尚欠鱿鱼款 ${fmt(debt)}，下次补码将优先偿还`}>
      欠{fmt(debt)}
    </span>
  )
}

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
