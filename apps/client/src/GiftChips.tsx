import { useState } from 'react'
import { betweenHands, type PlayerView, type Snapshot } from '@deveek/protocol'
import { fmt, Modal } from './common'
import type { Send } from './Seats'

function giftLimit(v: Snapshot) {
  const me = v.players.find((p) => p.seat === v.me)
  if (me?.status === 'allin' && !betweenHands(v.phase)) return 0
  return Math.max(0, (me?.chips ?? 0) - 1)
}

export function canGift(v: Snapshot, to: PlayerView) {
  return !!v.code && v.phase !== 'draft' && to.seat !== v.me && to.online && !to.bot && giftLimit(v) > 0
}

export function GiftDialog({
  v,
  to,
  send,
  close,
}: {
  v: Snapshot
  to: PlayerView
  send: Send
  close: () => void
}) {
  const [value, setValue] = useState('')
  const amount = Number(value)
  const max = giftLimit(v)
  const available = canGift(v, to)
  const valid = available && Number.isSafeInteger(amount) && amount > 0 && amount <= max
  return (
    <Modal title={`赠送筹码 · ${to.name}`} close={close} className="gift-dialog" small>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!valid) return
          send({ op: 'giftChips', to: to.id, amount, turn: v.turn })
          close()
        }}
      >
        <label className="field-row">
          <span>筹码数量</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={max}
            step={1}
            placeholder={max > 1 ? `1–${fmt(max)}` : String(max)}
            required
            disabled={!available}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        {!available && <span role="status">{to.online ? '当前无法赠送筹码' : '对方已离线'}</span>}
        <button className="block green" type="submit" disabled={!valid}>
          确认赠送
        </button>
      </form>
    </Modal>
  )
}
