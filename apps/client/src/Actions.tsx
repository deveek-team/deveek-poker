import { useState } from 'react'
import { ChevronsUp, Dices, Eye, Lightbulb, Minus, Plus, SlidersHorizontal, StepForward, Undo2, X } from 'lucide-react'
import {
  DEFAULT_JOKER,
  JOKER_SKILLS,
  SUIT_GLYPH,
  rankLabel,
  type Move,
} from '@deveek/protocol'
import { Avatar, fmt, Face, Modal, Timer } from './common'
import { TurnFuse } from './TurnFuse'
import { previewEffects } from './sound'
import { ChooseHole } from './Jokers'
import { GtoModal } from './GtoPanel'
import type { Send } from './Seats'
import { emptyPending, type ClientSnapshot, type PendingTracker, type PracticeCoach } from './network'

export function Actions({ v, settling = false, send, pending = emptyPending, leavePractice, coach }: {
  v: ClientSnapshot
  settling?: boolean
  send: Send
  pending?: PendingTracker
  leavePractice: () => void
  coach?: PracticeCoach
}) {
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState(v.choices?.minTo ?? 0)
  const [skillOpen, setSkillOpen] = useState(false)
  const [callOpen, setCallOpen] = useState(false)
  const [gtoOpen, setGtoOpen] = useState(false)
  const [sideBetOpen, setSideBetOpen] = useState(false)
  const [show, setShow] = useState<0 | 1>()
  const [betSkill, setBetSkill] = useState<'freeze' | 'dare'>()
  const me = v.players.find((p) => p.seat === v.me)!
  const skill = v.rules.mode === 'skills' && me.joker !== DEFAULT_JOKER ? JOKER_SKILLS[me.joker] : undefined
  const moveAttr = v.code ? 'online' : ''
  const turnPending = pending.has('turn')
  const turnTarget = pending.target('turn')
  const turnSlow = pending.slow('turn')
  const roomPending = pending.has('room')
  const sitOutPending = pending.has('sitOut')
  const move = (move: Move) => send({
    op: 'move',
    hand: v.hand,
    turn: v.turn,
    maxTo: move.type === 'call' || move.type === 'raise' ? v.choices?.maxTo : undefined,
    move,
  })
  if (me.away) return (
    <div className="actions after">
      <span>已暂离</span>
      <button
        className="block green"
        disabled={sitOutPending}
        data-pending={sitOutPending || undefined}
        data-slow={pending.slow('sitOut') || undefined}
        onClick={() => send({ op: 'sitOut', away: false })}
      >
        回到座位
      </button>
    </div>
  )
  if (v.phase === 'result') {
    if (settling && v.rules.nextHandSeconds) {
      const msg = me.status === 'folded'
        ? '本手已弃牌'
        : me.status === 'waiting'
          ? '下一手入座'
          : me.heat === 'allin'
            ? '已全下'
            : ''
      return <div className="actions waiting">{msg}</div>
    }
    return (
      <div className="actions after">
        {!v.code ? (
          <>
            <button className="block" onClick={leavePractice}>
              <Undo2 />
              返回大厅
            </button>
            <button className="block slate" onClick={() => send({ op: 'lobby' })}>
              <SlidersHorizontal />
              练习设置
            </button>
          </>
        ) : v.host === v.me && (
          <button
            className="block"
            disabled={roomPending}
            data-pending={pending.is('room', 'lobby') || undefined}
            data-slow={pending.slow('room', 'lobby') || undefined}
            onClick={() => send({ op: 'lobby' })}
          >
            <Undo2 />
            返回房间
          </button>
        )}
        {!settling && !v.code && !me.chips ? (
          <button className="block green" onClick={() => send({ op: 'rebuy' })}>
            <Plus />
            补码
          </button>
        ) : v.rules.nextHandSeconds ? (
          <span className="next-hand">
            {v.deadline > 0 ? (
              <><Timer deadline={v.localDeadline} />后开始下一手</>
            ) : '等待玩家加入或补码'}
          </span>
        ) : v.host === v.me ? (
          <button
            className="block red"
            disabled={roomPending || !me.chips || v.players.filter((p) => p.online && !p.away && (p.chips || p.bot)).length < 2}
            data-pending={pending.is('room', 'start') || undefined}
            data-slow={pending.slow('room', 'start') || undefined}
            onClick={() => send({ op: 'start' })}
          >
            <StepForward />
            下一手
          </button>
        ) : (
          <span>等待房主继续</span>
        )}
      </div>
    )
  }
  if (!v.choices) {
    const msg = { playing: '', folded: '本手已弃牌', allin: '已全下', waiting: '下一手入座' }[
      me.status
    ]
    const peekTargets = v.players.filter((p) => p.seat !== v.me && p.peekState !== undefined)
    const lockedByBet = peekTargets.some((p) => p.peekState === 'lockedByBet')
    const mySideBet = v.sideBets?.find((b) => b.bettorId === me.id)
    const sidePoolTotal = v.sideBets?.reduce((s, b) => s + b.amount, 0) ?? 0
    const showSideBetBtn = Boolean(v.canSideBet || mySideBet)
    const hasExtras = peekTargets.length > 0 || showSideBetBtn || v.sideBetBlockedReason === 'peeked'
    return (
      <>
        <div className={'actions waiting' + (hasExtras ? ' has-peeks' : '')}>
          {msg && <span className="waiting-msg">{msg}</span>}
          {hasExtras && (
            <div className="peek-bar" role="group" aria-label="淘汰互动：外围对赌与申请看牌">
              {showSideBetBtn && (
                <button
                  type="button"
                  className={'block ' + (mySideBet ? 'green' : 'orange') + ' peek-chip sidebet-trigger'}
                  disabled={pending.has('sideBet')}
                  onClick={() => setSideBetOpen(true)}
                >
                  <Dices aria-hidden="true" />
                  {mySideBet
                    ? `已押 ${mySideBet.targetName} ${fmt(mySideBet.amount)}`
                    : sidePoolTotal > 0
                      ? `外围对赌 · 池 ${fmt(sidePoolTotal)}`
                      : '外围对赌'}
                </button>
              )}
              {v.sideBetBlockedReason === 'peeked' && (
                <span className="peek-pill is-rejected">已看牌·不可对赌</span>
              )}
              {lockedByBet ? (
                <span className="peek-pill is-rejected">对赌中·不可看牌</span>
              ) : (
                peekTargets.map((target) => {
                  const reqPending = pending.has('requestPeek:' + target.id)
                  if (target.peekState === 'canRequest' || target.peekState === 'canInstant') {
                    const instant = target.peekState === 'canInstant'
                    return (
                      <button
                        key={target.id}
                        type="button"
                        className={'block ' + (instant ? 'green' : 'blue') + ' peek-chip'}
                        disabled={reqPending}
                        data-pending={reqPending || undefined}
                        title={instant ? '对方已设总是同意，点击立即看牌（本手将不可对赌）' : '发送看牌申请'}
                        onClick={() => send({ op: 'requestPeek', hand: v.hand, to: target.id })}
                      >
                        <Eye aria-hidden="true" />
                        {instant ? '直接看 ' : '看 '}{target.name}
                      </button>
                    )
                  }
                  const label =
                    target.peekState === 'pending'
                      ? `等 ${target.name} 同意…`
                      : target.peekState === 'rejected'
                        ? `${target.name} 已拒`
                        : `观牌 · ${target.name}`
                  return (
                    <span key={target.id} className={'peek-pill is-' + target.peekState}>
                      <Eye aria-hidden="true" />
                      {label}
                    </span>
                  )
                })
              )}
            </div>
          )}
        </div>
        {sideBetOpen && (v.canSideBet || mySideBet) && (
          <SideBetModal
            v={v}
            me={me}
            mySideBet={mySideBet}
            send={send}
            busy={pending.has('sideBet')}
            close={() => setSideBetOpen(false)}
          />
        )}
      </>
    )
  }
  const { call, minTo, maxTo: regularMax, canRaise } = v.choices
  const maxTo = show !== undefined
    ? (v.skill?.betMax ?? 0)
    : betSkill === 'dare'
      ? (v.skill?.dareBetMax ?? 0)
      : regularMax
  const raise = v.bet ? '加注' : '下注'
  const adjust = (n: number) => setAmount(Math.min(maxTo, Math.max(minTo, n)))
  const invalid = !canRaise || amount < minTo || amount > maxTo || !Number.isSafeInteger(amount)
  const range = minTo === maxTo ? fmt(minTo) : `${fmt(minTo)}–${fmt(maxTo)}`
  const activate = (choice?: string) => {
    if (v.skill?.check) move({ type: 'check', joker: true })
    else send({ op: 'skill', hand: v.hand, turn: v.turn, choice })
    setSkillOpen(false)
  }
  const mustBet = Boolean(v.mustBet && !call)
  const noCall = Boolean(v.noCall && call > 0)
  return (
    <>
      <div className="action-switch">
        <div className="actions moves" inert={open}>
          <button
            className="block fold"
            disabled={turnPending}
            data-poker-move={moveAttr}
            data-pending={turnTarget === 'fold' || undefined}
            data-slow={(turnTarget === 'fold' && turnSlow) || undefined}
            onClick={() => move({ type: 'fold' })}
          >
            弃牌
          </button>
          <button
            className="block blue"
            disabled={turnPending || mustBet || noCall}
            data-poker-move={v.showOnCall ? undefined : moveAttr}
            data-pending={turnTarget === 'call' || undefined}
            data-slow={(turnTarget === 'call' && turnSlow) || undefined}
            onClick={() => {
              if (v.showOnCall) setCallOpen(true)
              else move({ type: call ? 'call' : 'check' })
            }}
          >
            {call
              ? noCall
                ? '不可平跟'
                : (v.showOnCall ? '亮牌跟注 ' : call === me.chips ? '全下 ' : '跟注 ') + fmt(call)
              : mustBet
                ? '不可过牌'
                : '过牌'}
          </button>
          <button className="block red" disabled={turnPending || !canRaise} onClick={() => {
            if (amount < minTo || amount > regularMax) setAmount(minTo)
            setOpen(true)
          }}>
            <ChevronsUp />
            {raise}
          </button>
          {v.skill && skill && (
            <button
              className="block purple joker-activate"
              disabled={turnPending}
              data-pending={turnTarget === 'skill' || undefined}
              data-slow={(turnTarget === 'skill' && turnSlow) || undefined}
              onClick={() => setSkillOpen(true)}
            >
              发动 · {skill.name}
            </button>
          )}
          {!v.code && coach && (
            <button
              type="button"
              className="block orange gto-trigger"
              aria-label="查看 GTO 标准答案"
              onClick={() => setGtoOpen(true)}
            >
              <Lightbulb aria-hidden="true" />
              GTO 答案
            </button>
          )}
        </div>
        <div className="actions raising" inert={!open}>
          <div className="action-status">
            {show !== undefined && (
              <strong className="joker-action-hint">
                摇尾巴 · 亮出 {rankLabel(me.cards[show])}
                {SUIT_GLYPH[me.cards[show][1]]}
              </strong>
            )}
            {betSkill === 'freeze' && (
              <strong className="joker-action-hint">
                冰封 · 下注后本轮禁止加注
              </strong>
            )}
            {betSkill === 'dare' && (
              <strong className="joker-action-hint">
                加戏 · 对手须加注或弃牌
              </strong>
            )}
            <span id="raise-amount-help" className={invalid ? 'invalid-amount' : undefined} aria-live="polite">
              {invalid
                ? minTo === maxTo ? `金额须为 ${range}` : `请输入 ${range} 范围内的整数`
                : <><span>可{raise}至 </span>{range} <strong>本次投入 {fmt(amount - me.bet)}</strong></>}
            </span>
          </div>
          <div className="adjust">
            <button
              className="cancel-raise"
              aria-label={`取消${raise}`}
              disabled={turnPending}
              onClick={() => {
                setOpen(false)
                if (show !== undefined || betSkill) {
                  setShow(undefined)
                  setBetSkill(undefined)
                  setAmount(minTo)
                }
              }}
            >
              <X />
            </button>
            <button className="preset" disabled={turnPending} onClick={() => adjust(v.bet + Math.round((v.amount + call) / 2))}>半池</button>
            <button className="preset" disabled={turnPending} onClick={() => adjust(v.bet + v.amount + call)}>满池</button>
            {show === undefined && betSkill !== 'dare' && <button className="preset allin" disabled={turnPending} onClick={() => adjust(maxTo)}>全下</button>}
          </div>
          <div className="slider">
            <button aria-label="减少筹码" disabled={turnPending} onClick={() => adjust(amount - v.rules.big)}>
              <Minus />
            </button>
            <input
              type="range"
              aria-label={`${raise}滑杆`}
              min={minTo}
              max={maxTo}
              value={amount}
              disabled={turnPending}
              onChange={(e) => {
                const value = e.currentTarget.valueAsNumber
                adjust(value)
                previewEffects((value - minTo) / Math.max(1, maxTo - minTo))
              }}
            />
            <button aria-label="增加筹码" disabled={turnPending} onClick={() => adjust(amount + v.rules.big)}>
              <Plus />
            </button>
            <input
              type="number"
              aria-label={`${raise}金额`}
              aria-describedby="raise-amount-help"
              aria-invalid={invalid}
              inputMode="numeric"
              min={minTo}
              max={maxTo}
              value={amount || ''}
              disabled={turnPending}
              onChange={(e) => setAmount(+e.target.value)}
            />
            <button
              className="block red"
              data-poker-move={moveAttr}
              disabled={turnPending || invalid}
              data-pending={turnTarget === 'raise' || undefined}
              data-slow={(turnTarget === 'raise' && turnSlow) || undefined}
              onClick={() => move({ type: 'raise', to: amount, show, ...(betSkill ? { joker: true as const } : {}) })}
            >
              {amount === regularMax ? '全下' : raise + '至'} {fmt(amount)}
            </button>
          </div>
        </div>
      </div>
      {skillOpen && v.skill && skill && (
        <Modal title={skill.name} close={() => setSkillOpen(false)} small>
          <TurnFuse deadline={v.localDeadline} duration={v.rules.seconds * 1000} paused={turnPending} />
          <p>{skill.text}</p>
          {v.skill.betMax ? (
            <ChooseHole
              cards={me.cards}
              select={(i) => {
                setShow(i)
                setBetSkill(undefined)
                setSkillOpen(false)
                setAmount(minTo)
                setOpen(true)
              }}
            />
          ) : v.skill.freezeBet || v.skill.dareBetMax ? (
            <button
              className="block red"
              onClick={() => {
                setBetSkill(v.skill!.freezeBet ? 'freeze' : 'dare')
                setShow(undefined)
                setSkillOpen(false)
                setAmount(minTo)
                setOpen(true)
              }}
            >
              {v.skill.freezeBet ? '冰封并下注' : '加戏并下注'}
            </button>
          ) : v.skill.hole ? (
            <ChooseHole cards={me.cards} select={(i) => activate(String(i))} />
          ) : v.skill.options ? (
            <div className="joker-options">
              {v.skill.options.map(({ value, label }) => (
                <button className="block" key={value} onClick={() => activate(value)}>
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <button
              className="block red"
              data-poker-move={v.skill.check ? moveAttr : undefined}
              onClick={() => activate()}
            >
              {v.skill.check ? '发动并过牌' : '确认发动'}
            </button>
          )}
        </Modal>
      )}
      {v.skillPending && (
        <Modal title={JOKER_SKILLS[v.skillPending.id].name} small>
          <TurnFuse deadline={v.localDeadline} duration={v.rules.seconds * 1000} paused={turnPending} />
          <p>{v.skillPending.prompt}</p>
          <div className="joker-pending-card">
            <Face card={v.skillPending.card} />
          </div>
          <div className="joker-options">
            {v.skillPending.options.map(({ value, label }) => (
              <button
                className="block"
                key={value}
                disabled={turnPending}
                data-pending={turnTarget === 'skillPending:' + value || undefined}
                data-slow={(turnTarget === 'skillPending:' + value && turnSlow) || undefined}
                onClick={() => send({ op: 'skill', hand: v.hand, turn: v.turn, choice: value })}
              >
                {label}
              </button>
            ))}
          </div>
        </Modal>
      )}
      {callOpen && v.showOnCall && (
        <Modal title={'亮牌并跟注 ' + fmt(call)} close={() => setCallOpen(false)} small>
          <TurnFuse deadline={v.localDeadline} duration={v.rules.seconds * 1000} paused={turnPending} />
          <p>选择一张底牌公开。</p>
          <ChooseHole cards={me.cards} select={(i) => {
            setCallOpen(false)
            move({ type: 'call', show: i })
          }} />
        </Modal>
      )}
      {gtoOpen && !v.code && coach && (
        <GtoModal
          cacheKey={`${v.hand}:${v.turn}`}
          cards={me.cards}
          coach={coach}
          close={() => setGtoOpen(false)}
          onApply={(recommended) => {
            setGtoOpen(false)
            if (recommended.type === 'raise') {
              setShow(undefined)
              setBetSkill(undefined)
              setAmount(Math.min(regularMax, Math.max(minTo, recommended.to)))
              setOpen(true)
            } else {
              move(recommended)
            }
          }}
        />
      )}
    </>
  )
}

function SideBetModal({
  v,
  me,
  mySideBet,
  send,
  busy,
  close,
}: {
  v: ClientSnapshot
  me: ClientSnapshot['players'][number]
  mySideBet?: NonNullable<ClientSnapshot['sideBets']>[number]
  send: Send
  busy: boolean
  close: () => void
}) {
  const liveTargets = v.players.filter(
    (p) => (p.status === 'playing' || p.status === 'allin') && p.online && p.seat !== v.me,
  )
  const minBet = v.rules.big
  const maxBet = me.chips
  const [targetId, setTargetId] = useState<number>(
    () => mySideBet?.targetId ?? liveTargets[0]?.id ?? -1,
  )
  const [stake, setStake] = useState<number>(() => Math.min(maxBet, minBet))
  const selected = liveTargets.find((p) => p.id === targetId) ?? liveTargets[0]
  const canBetMore = Boolean(v.canSideBet && maxBet >= minBet && selected)
  const invalid = !canBetMore || !Number.isSafeInteger(stake) || stake < minBet || stake > maxBet
  const bets = v.sideBets ?? []
  const poolTotal = bets.reduce((s, b) => s + b.amount, 0)
  const presets = [1, 2, 5, 10]
    .map((mult) => ({ label: mult + ' BB', value: mult * minBet }))
    .filter(({ value }) => value <= maxBet)
  return (
    <Modal title="外围对赌" close={close} className="sidebet-modal" small>
      {bets.length > 0 && (
        <div className="sidebet-pool">
          <div className="sidebet-pool-head">
            <span>当前彩池</span>
            <b>{fmt(poolTotal)}</b>
          </div>
          <ul className="sidebet-pool-list">
            {bets.map((b) => (
              <li key={b.id}>
                <span>{b.bettorName}</span>
                <em>押 {b.targetName}</em>
                <b>{fmt(b.amount)}</b>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="sidebet-section">
        <span>选择你看好赢下本手的玩家</span>
        <div className="sidebet-targets" role="radiogroup" aria-label="外围押注目标">
          {liveTargets.map((p) => {
            const locked = Boolean(mySideBet && mySideBet.targetId !== p.id)
            const active = selected?.id === p.id
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={locked}
                className={'sidebet-target' + (active ? ' is-selected' : '')}
                onClick={() => setTargetId(p.id)}
              >
                <Avatar id={p.joker} />
                <span>{p.name}</span>
              </button>
            )
          })}
        </div>
      </div>
      {canBetMore ? (
        <form
          className="sidebet-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (invalid || !selected) return
            send({ op: 'sideBet', hand: v.hand, target: selected.id, amount: stake })
            close()
          }}
        >
          <div className="field-row">
            <span>下注金额（最少 1 BB）</span>
            <b>可用 {fmt(maxBet)}</b>
          </div>
          <div className="sidebet-presets">
            {presets.map(({ label, value }) => (
              <button
                key={value}
                type="button"
                aria-pressed={stake === value}
                onClick={() => setStake(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="sidebet-input-row">
            <input
              type="number"
              aria-label="外围下注金额"
              inputMode="numeric"
              min={minBet}
              max={maxBet}
              value={stake || ''}
              onChange={(e) => setStake(Math.trunc(+e.target.value))}
            />
            <button type="submit" className="block orange" disabled={busy || invalid}>
              <Dices aria-hidden="true" />
              {mySideBet ? '追加 ' : '押注 '}{fmt(stake || 0)}
            </button>
          </div>
          <p className="sidebet-hint">
            押中主池赢家按比例瓜分彩池；单边或无人押中自动退回。下注后本手不可看牌。
          </p>
        </form>
      ) : (
        <p className="sidebet-hint">
          {maxBet < minBet ? `筹码不足 1 BB（${fmt(minBet)}），暂无法继续加注。` : '当前已封盘。'}
        </p>
      )}
    </Modal>
  )
}
