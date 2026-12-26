import { useEffect, useRef } from 'react'
import { Hourglass } from 'lucide-react'
import { betweenHands, type Snapshot } from '@deveek/protocol'
import { fmt, Modal } from './common'
import { ChipStack, SquidStack } from './ChipStack'
import { chipIcons } from './chips'
import type { Send } from './Seats'
import { emptyPending, type PendingTracker } from './network'

type Props = { v: Snapshot; send: Send; pending?: PendingTracker }

export function MyChips({
  v,
  chips,
  squids = 0,
  send,
  open,
}: Props & { chips: number; squids?: number; open: () => void }) {
  const balance = (
    <>
      {v.phase === 'waiting' || v.phase === 'draft' ? (
        <img alt="" src={chipIcons.gold} />
      ) : (
        <>
          {squids > 0 && <SquidStack count={squids} />}
          <ChipStack amount={chips} />
        </>
      )}
      {fmt(chips)}
    </>
  )
  if (!v.code) {
    return (
      <span className="balance chip-balance" aria-label={'剩余筹码 ' + fmt(chips)}>
        {balance}
      </span>
    )
  }
  const count = v.pendingRebuys?.length ?? 0
  const status = v.rebuy?.status
  const hint = count
    ? count + ' 条申请待审批'
    : status === 'pending'
      ? '待审批'
      : status === 'approved'
        ? '待到账'
        : ''
  return (
    <button
      type="button"
      className="balance chip-balance my-chips"
      aria-label="补充筹码"
      aria-description={['剩余筹码 ' + fmt(chips), hint].filter(Boolean).join('，')}
      aria-haspopup={v.code ? 'dialog' : undefined}
      disabled={!v.code && status === 'approved'}
      title={hint || '补充筹码'}
      onClick={v.code ? open : () => send({ op: 'rebuy' })}
    >
      {balance}
      {hint && (
        <b className="rebuy-badge" aria-hidden="true">
          {count || <Hourglass size={12} />}
        </b>
      )}
    </button>
  )
}

function RebuyButton({ v, send, pending = emptyPending, close }: Props & { close: () => void }) {
  const status = v.rebuy?.status
  const waiting = status === 'pending' || status === 'approved'
  const submitting = pending.has('rebuy')
  return (
    <button
      className="block green"
      disabled={waiting || submitting}
      data-pending={submitting || undefined}
      data-slow={pending.slow('rebuy') || undefined}
      onClick={() => {
        send({ op: 'rebuy' })
        if (v.me !== v.host) close()
      }}
    >
      {status === 'pending' ? '待审批' : status === 'approved' ? '待到账' : '申请补码'}
    </button>
  )
}

export function RebuyDialog({
  v,
  send,
  pending: pendingTracker = emptyPending,
  notify,
  visible,
  close,
}: Props & {
  notify: (text: string) => void
  visible: boolean
  close: () => void
}) {
  const pending = v.pendingRebuys ?? []
  const latest = pending.at(-1)
  const seen = useRef(0)
  const seenRepay = useRef(v.squidRepayment?.id ?? 0)
  const me = v.players.find((p) => p.seat === v.me)
  const debt = me?.squidDebt ?? 0
  const status = v.rebuy?.status
  const amount = fmt(v.rules.stack)
  const deferred = !betweenHands(v.phase) && v.phase !== 'draft'
  const message =
    status &&
    {
      pending: v.me === v.host ? '你的申请待审批' : '已申请补码，等待房主审批',
      approved: v.code ? '补码已通过，本手结束后到账' : '本手结束后补码 +' + amount,
      credited: '补码已到账 +' + amount,
      rejected: '房主已拒绝补码申请',
    }[status]
  useEffect(() => {
    if (message) notify(message)
  }, [message, v.rebuy?.id, notify])
  useEffect(() => {
    const rep = v.squidRepayment
    if (!rep || rep.id <= seenRepay.current) return
    seenRepay.current = rep.id
    notify(`${rep.fromName} 补码优先还清鱿鱼欠款 ${fmt(rep.total)}`)
  }, [v.squidRepayment, notify])
  useEffect(() => {
    if (!latest || latest.id <= seen.current) return
    seen.current = latest.id
    const player = v.players.find((p) => p.id === latest.playerId)
    if (player && player.seat !== v.me) notify(player.name + ' 申请补码 +' + amount)
  }, [latest, v.players, v.me, amount, notify])

  if (!visible) return null
  return (
    <Modal title="补充筹码" close={close} className="rebuy-dialog" small>
      {pending.length > 0 && (
        <div className="rebuy-queue">
          <strong>待审批 · {pending.length}</strong>
          {pending.map(({ id, playerId }) => {
            const player = v.players.find((p) => p.id === playerId)!
            const scope = 'reviewRebuy:' + id
            const rowPending = pendingTracker.has(scope)
            return (
              <div className="rebuy-row" key={id}>
                <div>
                  <strong>
                    {player.name}
                    {!player.online && '（离线）'}
                  </strong>
                  <b>+{amount}</b>
                </div>
                <button
                  className="block"
                  aria-label={'拒绝 ' + player.name}
                  disabled={rowPending}
                  data-pending={pendingTracker.is(scope, 'reject') || undefined}
                  data-slow={pendingTracker.slow(scope, 'reject') || undefined}
                  onClick={() => send({ op: 'reviewRebuy', id, approve: false })}
                >
                  拒绝
                </button>
                <button
                  className="block green"
                  aria-label={'通过 ' + player.name}
                  disabled={rowPending}
                  data-pending={pendingTracker.is(scope, 'approve') || undefined}
                  data-slow={pendingTracker.slow(scope, 'approve') || undefined}
                  onClick={() => send({ op: 'reviewRebuy', id, approve: true })}
                >
                  通过
                </button>
              </div>
            )
          })}
        </div>
      )}
      <div className="rebuy-self">
        <div>
          我的补码 <b>+{amount}</b>
          <p role="status">
            {message ??
              (debt > 0
                ? `优先偿还鱿鱼欠款 ${fmt(debt)}，剩余 ${fmt(Math.max(0, v.rules.stack - debt))} 入账`
                : deferred
                  ? '通过后，本手结束时到账'
                  : '通过后立即到账')}
          </p>
        </div>
        <RebuyButton v={v} send={send} pending={pendingTracker} close={close} />
      </div>
    </Modal>
  )
}
