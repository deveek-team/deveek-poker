import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Backpack, ChevronsUp, Dices, Lightbulb, Minus, Plus, RotateCcw, SlidersHorizontal, Sparkles, StepForward, Undo2, X } from 'lucide-react'
import {
  DEFAULT_JOKER,
  JOKER_SKILLS,
  RANKS,
  SUIT_GLYPH,
  isWildCard,
  rankLabel,
  type Card,
  type ChallengeJokerId,
  type Move,
} from '@deveek/protocol'
import { CHALLENGE_ITEMS, getChallengeJokerSpec } from '@deveek/poker-engine/challenge'
import { ChallengeJokerPortrait } from './ChallengeViews'
import { Avatar, fmt, Face, Modal, Timer } from './common'
import { TurnFuse } from './TurnFuse'
import { previewEffects } from './sound'
import { ChooseHole } from './Jokers'
import { GtoModal } from './GtoPanel'
import type { Send } from './Seats'
import type { ChallengeTableOps } from './challenge'
import { emptyPending, type ClientSnapshot, type PendingTracker, type PracticeCoach } from './network'
import { tipEvents } from './Tooltip'
import {
  buildChallengeItemTip,
  buildChallengeJokerTip,
  buildConceptTip,
  buildSkillJokerTip,
} from './tooltip-builders'

export function Actions({
  v,
  settling = false,
  send,
  pending = emptyPending,
  leavePractice,
  restartPractice,
  coach,
  challengeOps,
  quickSkillReq,
}: {
  v: ClientSnapshot
  settling?: boolean
  send: Send
  pending?: PendingTracker
  leavePractice: () => void
  restartPractice?: () => void
  coach?: PracticeCoach
  challengeOps?: ChallengeTableOps
  quickSkillReq?: { id: ChallengeJokerId; seq: number }
}) {
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState(v.choices?.minTo ?? 0)
  const [skillOpen, setSkillOpen] = useState(false)
  const [selectedSquadJoker, setSelectedSquadJoker] = useState<ChallengeJokerId>()
  const [swapHolePick, setSwapHolePick] = useState<number>()
  const [itemsOpen, setItemsOpen] = useState(false)
  const [selectedItemSlot, setSelectedItemSlot] = useState<number>()
  const [callOpen, setCallOpen] = useState(false)
  const [gtoOpen, setGtoOpen] = useState(false)
  const [sideBetOpen, setSideBetOpen] = useState(false)
  const [show, setShow] = useState<number>()
  const [betSkill, setBetSkill] = useState<'freeze' | 'dare' | 'hook'>()
  const [hookSeat, setHookSeat] = useState<number>()
  const [superStepHole, setSuperStepHole] = useState<number>()
  const me = v.players.find((p) => p.seat === v.me)!
  const ch = v.challenge
  const squadReady = ch ? ch.activeSkills.filter((a) => a.ready) : []
  const handledSkillSeq = useRef(quickSkillReq?.seq ?? 0)
  useEffect(() => {
    if (!quickSkillReq || quickSkillReq.seq === handledSkillSeq.current) return
    handledSkillSeq.current = quickSkillReq.seq
    if (!ch || !challengeOps || !v.choices || settling) return
    const opt = ch.activeSkills.find((a) => a.jokerId === quickSkillReq.id && a.ready)
    if (!opt) return
    if (opt.needsTarget) {
      setSelectedSquadJoker(opt.jokerId)
      setSkillOpen(true)
    } else {
      challengeOps.useSquadSkill(opt.jokerId)
    }
  }, [quickSkillReq, ch, challengeOps, v.choices, settling])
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
    if (settling && (v.rules.nextHandSeconds || v.practiceOutcome || ch?.stageOutcome)) {
      const msg = me.status === 'waiting'
        ? '下一手入座'
        : me.heat === 'allin'
          ? '已全下'
          : ''
      return <div className="actions waiting">{msg}</div>
    }
    if (ch?.stageOutcome && challengeOps) {
      return (
        <div className="actions after practice-ended">
          <button className="block" onClick={leavePractice}>
            <Undo2 />
            返回大厅
          </button>
          {ch.stageOutcome === 'life_lost' ? (
            <button className="block red" onClick={challengeOps.retryStage}>
              <RotateCcw />
              重战本关
            </button>
          ) : (
            <button
              className={'block ' + (ch.stageOutcome === 'run_lost' ? 'red' : 'green')}
              onClick={challengeOps.proceedAfterStage}
            >
              <ArrowRight />
              {ch.stageOutcome === 'cleared' ? '领取战利品' : '查看战报'}
            </button>
          )}
        </div>
      )
    }
    if (!v.code && v.practiceOutcome) {
      return (
        <div className="actions after practice-ended">
          <button className="block" onClick={leavePractice}>
            <Undo2 />
            返回大厅
          </button>
          <button
            className={'block ' + (v.practiceOutcome === 'win' ? 'green' : 'red')}
            onClick={restartPractice}
          >
            <RotateCcw />
            重开一局
          </button>
        </div>
      )
    }
    return (
      <div className="actions after">
        {!v.code ? (
          <>
            <button className="block" onClick={leavePractice}>
              <Undo2 />
              {ch ? '暂存返回' : '返回大厅'}
            </button>
            {!ch && (
              <button className="block slate" onClick={() => send({ op: 'lobby' })}>
                <SlidersHorizontal />
                练习设置
              </button>
            )}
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
        {v.rules.nextHandSeconds ? (
          <span className="next-hand">
            {v.deadline > 0 ? (
              <><Timer deadline={v.localDeadline} />后开始下一手</>
            ) : '等待玩家加入或补码'}
          </span>
        ) : v.host === v.me ? (
          <button
            className="block red"
            disabled={roomPending || !me.chips || v.players.filter((p) => p.online && !p.away && (p.chips || (v.code && p.bot))).length < 2}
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
    const msg = { playing: '', folded: '', allin: '已全下', waiting: '下一手入座' }[
      me.status
    ]
    const mySideBet = v.sideBets?.find((b) => b.bettorId === me.id)
    const sidePoolTotal = v.sideBets?.reduce((s, b) => s + b.amount, 0) ?? 0
    const showSideBetBtn = Boolean(v.canSideBet || mySideBet)
    return (
      <>
        <div className="actions waiting">
          {showSideBetBtn ? (
            <button
              type="button"
              className={'block ' + (mySideBet ? 'green' : 'orange') + ' sidebet-trigger'}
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
          ) : (
            msg && <span className="waiting-msg">{msg}</span>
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
      : betSkill === 'hook'
        ? (v.skill?.hookBetMax ?? 0)
        : regularMax
  const raise = v.bet ? '加注' : '下注'
  const adjust = (n: number) => setAmount(Math.min(maxTo, Math.max(minTo, n)))
  const invalid = !canRaise || amount < minTo || amount > maxTo || !Number.isSafeInteger(amount)
  const range = minTo === maxTo ? fmt(minTo) : `${fmt(minTo)}–${fmt(maxTo)}`
  const activate = (choice?: string) => {
    if (v.skill?.check) move({ type: 'check', joker: true })
    else send({ op: 'skill', hand: v.hand, turn: v.turn, choice })
    setSkillOpen(false)
    setSuperStepHole(undefined)
  }
  const mustBet = Boolean(v.mustBet && !call)
  const noCall = Boolean(v.noCall && call > 0)
  const hooked = Boolean(v.superState?.hooked && call > 0)
  const hookTargetName =
    hookSeat !== undefined ? v.players.find((p) => p.seat === hookSeat)?.name : undefined
  const shiftPreview = (card: Card, delta: 1 | -1) => {
    const idx = RANKS.indexOf(card[0])
    const next = RANKS[(idx + delta + RANKS.length) % RANKS.length]
    return `${rankLabel(next)}${SUIT_GLYPH[card[1]]}`
  }
  return (
    <>
      <div className="action-switch">
        <div className="actions moves" inert={open}>
          <button
            className="block fold"
            disabled={turnPending || hooked}
            data-poker-move={moveAttr}
            data-pending={turnTarget === 'fold' || undefined}
            data-slow={(turnTarget === 'fold' && turnSlow) || undefined}
            onClick={() => move({ type: 'fold' })}
            {...(hooked ? tipEvents(() => buildConceptTip('hook_enemy'), 'top') : {})}
          >
            {hooked ? '不可弃牌' : '弃牌'}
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
            {...(noCall
              ? tipEvents(() => buildConceptTip('force_dare'), 'top')
              : mustBet
                ? tipEvents(() => buildConceptTip('lion_roar'), 'top')
                : v.showOnCall
                  ? tipEvents(() => buildConceptTip('tail_wag'), 'top')
                  : {})}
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
          {ch ? (
            <>
              {squadReady.length > 0 && challengeOps && (
                <button
                  className="block purple joker-activate"
                  disabled={turnPending}
                  onClick={() => {
                    setSelectedSquadJoker(squadReady.length === 1 ? squadReady[0].jokerId : undefined)
                    setSkillOpen(true)
                  }}
                >
                  <Sparkles aria-hidden="true" />
                  {squadReady.length === 1
                    ? '发动 · ' + squadReady[0].name
                    : `小丑技能 (${squadReady.length})`}
                </button>
              )}
              {ch.items.length > 0 && challengeOps && (
                <button
                  type="button"
                  className="block orange gto-trigger"
                  aria-label="打开老千道具袋"
                  onClick={() => {
                    setSelectedItemSlot(undefined)
                    setItemsOpen(true)
                  }}
                >
                  <Backpack aria-hidden="true" />
                  道具 ({ch.items.length})
                </button>
              )}
            </>
          ) : (
            <>
              {v.skill && skill && (
                <button
                  className="block purple joker-activate"
                  disabled={turnPending}
                  data-pending={turnTarget === 'skill' || undefined}
                  data-slow={(turnTarget === 'skill' && turnSlow) || undefined}
                  onClick={() => setSkillOpen(true)}
                  {...tipEvents(() => buildSkillJokerTip(me.joker, { readyNow: true }), 'top')}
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
            </>
          )}
        </div>
        <div className="actions raising" inert={!open}>
          <div className="action-status">
            {show !== undefined && (
              <strong className="joker-action-hint" {...tipEvents(() => buildConceptTip('tail_wag'), 'top')}>
                摇尾巴 · 亮出 {rankLabel(me.cards[show])}
                {SUIT_GLYPH[me.cards[show][1]]}
              </strong>
            )}
            {betSkill === 'freeze' && (
              <strong className="joker-action-hint" {...tipEvents(() => buildConceptTip('frost_freeze'), 'top')}>
                冰封 · 下注后本轮禁止加注
              </strong>
            )}
            {betSkill === 'dare' && (
              <strong className="joker-action-hint" {...tipEvents(() => buildConceptTip('force_dare'), 'top')}>
                强制加戏 · 对手须加注或弃牌
              </strong>
            )}
            {betSkill === 'hook' && (
              <strong className="joker-action-hint" {...tipEvents(() => buildConceptTip('hook_enemy'), 'top')}>
                船长铁钩 · 套牢 {hookTargetName ?? '对手'}（≤1 倍底池，不可弃牌）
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
                  setHookSeat(undefined)
                  setAmount(minTo)
                }
              }}
            >
              <X />
            </button>
            <button className="preset" disabled={turnPending} onClick={() => adjust(v.bet + Math.round((v.amount + call) / 2))}>半池</button>
            <button className="preset" disabled={turnPending} onClick={() => adjust(v.bet + v.amount + call)}>满池</button>
            {show === undefined && betSkill !== 'dare' && betSkill !== 'hook' && <button className="preset allin" disabled={turnPending} onClick={() => adjust(maxTo)}>全下</button>}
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
              onClick={() =>
                move({
                  type: 'raise',
                  to: amount,
                  show,
                  ...(betSkill ? { joker: true as const } : {}),
                  ...(betSkill === 'hook' && hookSeat !== undefined ? { hookSeat } : {}),
                })
              }
            >
              {amount === regularMax ? '全下' : raise + '至'} {fmt(amount)}
            </button>
          </div>
        </div>
      </div>
      {skillOpen && ch && challengeOps && (
        <Modal
          title={
            selectedSquadJoker
              ? (ch.activeSkills.find((a) => a.jokerId === selectedSquadJoker)?.name ?? '小丑技能')
              : '小丑主动技能'
          }
          close={() => {
            setSkillOpen(false)
            setSelectedSquadJoker(undefined)
            setSwapHolePick(undefined)
          }}
          small
        >
          {selectedSquadJoker && ch.activeSkills.find((a) => a.jokerId === selectedSquadJoker && a.ready) ? (() => {
            const opt = ch.activeSkills.find((a) => a.jokerId === selectedSquadJoker)!
            const liveOpps = v.players.filter(
              (p) =>
                p.seat !== v.me &&
                (p.status === 'playing' || p.status === 'allin') &&
                (opt.needsTarget !== 'hiddenEnemy' || p.cards.length < 2),
            )
            return (
              <>
                <p>{opt.text}</p>
                {opt.needsTarget === 'hole' ? (
                  <ChooseHole
                    cards={me.cards}
                    gildedCards={ch.gildedCards}
                    cardTags={ch.cardTags}
                    select={(i) => {
                      challengeOps.useSquadSkill(opt.jokerId, i)
                      setSkillOpen(false)
                      setSelectedSquadJoker(undefined)
                    }}
                  />
                ) : opt.needsTarget === 'board' ? (
                  <ChooseHole
                    cards={v.board}
                    gildedCards={ch.gildedCards}
                    cardTags={ch.cardTags}
                    select={(i) => {
                      challengeOps.useSquadSkill(opt.jokerId, i)
                      setSkillOpen(false)
                      setSelectedSquadJoker(undefined)
                    }}
                  />
                ) : opt.needsTarget === 'holeAndBoard' ? (
                  swapHolePick === undefined ? (
                    <>
                      <p>第 1 步：选择你要换出去的底牌（或点下方自动最优互换）</p>
                      <ChooseHole
                        cards={me.cards}
                        gildedCards={ch.gildedCards}
                        cardTags={ch.cardTags}
                        select={(i) => setSwapHolePick(i)}
                      />
                      <button
                        type="button"
                        className="block purple"
                        onClick={() => {
                          challengeOps.useSquadSkill(opt.jokerId)
                          setSkillOpen(false)
                          setSelectedSquadJoker(undefined)
                          setSwapHolePick(undefined)
                        }}
                      >
                        智能最优互换
                      </button>
                    </>
                  ) : (
                    <>
                      <p>第 2 步：选择要换入的公共牌</p>
                      <ChooseHole
                        cards={v.board}
                        gildedCards={ch.gildedCards}
                        cardTags={ch.cardTags}
                        select={(bi) => {
                          challengeOps.useSquadSkill(opt.jokerId, `${swapHolePick}:${bi}`)
                          setSkillOpen(false)
                          setSelectedSquadJoker(undefined)
                          setSwapHolePick(undefined)
                        }}
                      />
                    </>
                  )
                ) : opt.needsTarget === 'enemy' || opt.needsTarget === 'hiddenEnemy' ? (
                  <div className="ch-action-list">
                    {liveOpps.map((opp) => (
                      <div className="ch-action-item is-ready" key={opp.id}>
                        <Avatar id={opp.joker} />
                        <div className="ch-action-item-body">
                          <strong>{opp.name}</strong>
                          <span>剩余筹码 {fmt(opp.chips)}</span>
                        </div>
                        <button
                          type="button"
                          className="block purple"
                          onClick={() => {
                            challengeOps.useSquadSkill(opt.jokerId, opp.id)
                            setSkillOpen(false)
                            setSelectedSquadJoker(undefined)
                          }}
                        >
                          指定
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <button
                    className="block purple"
                    onClick={() => {
                      challengeOps.useSquadSkill(opt.jokerId)
                      setSkillOpen(false)
                      setSelectedSquadJoker(undefined)
                    }}
                  >
                    确认发动 · {opt.name}
                  </button>
                )}
              </>
            )
          })() : (
            <div className="ch-action-list">
              {ch.activeSkills.map((opt) => {
                const spec = getChallengeJokerSpec(opt.jokerId)
                const member = ch.squad.find((j) => j.id === opt.jokerId)
                return (
                  <div
                    className={'ch-action-item' + (opt.ready ? ' is-ready' : '')}
                    key={opt.jokerId}
                    {...tipEvents(() =>
                      buildChallengeJokerTip(opt.jokerId, {
                        level: member?.level ?? 1,
                        wait: member?.wait ?? 0,
                        ready: opt.ready,
                        disabledReason: opt.disabledReason,
                        inTable: true,
                      }),
                    )}
                  >
                    <ChallengeJokerPortrait id={opt.jokerId} level={member?.level ?? 1} />
                    <div className="ch-action-item-body">
                      <strong>
                        {spec.name} · {opt.name} {(member?.level ?? 1) >= 2 ? '★' : ''}
                      </strong>
                      <span>{opt.text}</span>
                    </div>
                    <button
                      type="button"
                      className={'block ' + (opt.ready ? 'purple' : 'slate')}
                      disabled={!opt.ready}
                      onClick={() => {
                        if (opt.needsTarget) {
                          setSelectedSquadJoker(opt.jokerId)
                        } else {
                          challengeOps.useSquadSkill(opt.jokerId)
                          setSkillOpen(false)
                        }
                      }}
                    >
                      {opt.ready ? '发动' : (opt.disabledReason ?? '不可用')}
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </Modal>
      )}
      {ch?.pendingSkill && challengeOps && (
        <Modal title={getChallengeJokerSpec(ch.pendingSkill.jokerId).name} small>
          <p>{ch.pendingSkill.prompt}</p>
          <div className="joker-pending-card">
            {ch.pendingSkill.cards.map((card, i) => (
              <Face
                key={`${card}-${i}`}
                card={card}
                gilded={ch.gildedCards.includes(card)}
                tags={ch.cardTags[card]}
              />
            ))}
          </div>
          <div className="joker-options">
            {ch.pendingSkill.options.map(({ value, label }) => (
              <button
                className="block"
                key={value}
                onClick={() => challengeOps.resolvePendingSkill(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </Modal>
      )}
      {itemsOpen && ch && challengeOps && (() => {
        const selectedItem =
          selectedItemSlot !== undefined
            ? ch.items.find((it) => it.slot === selectedItemSlot)
            : undefined
        return (
        <Modal
          title={selectedItem ? CHALLENGE_ITEMS[selectedItem.id].name : '老千道具袋'}
          close={() => {
            setItemsOpen(false)
            setSelectedItemSlot(undefined)
            setSwapHolePick(undefined)
          }}
          small
        >
          {selectedItem ? (() => {
            const slotObj = selectedItem
            const spec = CHALLENGE_ITEMS[slotObj.id]
            const liveOpps = v.players.filter(
              (p) =>
                p.seat !== v.me &&
                (p.status === 'playing' || p.status === 'allin') &&
                (spec.needsTarget !== 'hiddenEnemy' || p.cards.length < 2),
            )
            return (
              <>
                <p>{spec.text}</p>
                {spec.needsTarget === 'hole' ? (
                  <ChooseHole
                    cards={me.cards}
                    gildedCards={ch.gildedCards}
                    cardTags={ch.cardTags}
                    select={(i) => {
                      challengeOps.useItem(slotObj.slot, i)
                      setItemsOpen(false)
                      setSelectedItemSlot(undefined)
                    }}
                  />
                ) : spec.needsTarget === 'board' ? (
                  <ChooseHole
                    cards={v.board}
                    gildedCards={ch.gildedCards}
                    cardTags={ch.cardTags}
                    select={(i) => {
                      challengeOps.useItem(slotObj.slot, i)
                      setItemsOpen(false)
                      setSelectedItemSlot(undefined)
                    }}
                  />
                ) : spec.needsTarget === 'holeAndBoard' ? (
                  swapHolePick === undefined ? (
                    <>
                      <p>第 1 步：选择你要换出去的底牌（或点下方自动最优互换）</p>
                      <ChooseHole
                        cards={me.cards}
                        gildedCards={ch.gildedCards}
                        cardTags={ch.cardTags}
                        select={(i) => setSwapHolePick(i)}
                      />
                      <button
                        type="button"
                        className="block orange"
                        onClick={() => {
                          challengeOps.useItem(slotObj.slot)
                          setItemsOpen(false)
                          setSelectedItemSlot(undefined)
                          setSwapHolePick(undefined)
                        }}
                      >
                        智能最优互换
                      </button>
                    </>
                  ) : (
                    <>
                      <p>第 2 步：选择要换入的公共牌</p>
                      <ChooseHole
                        cards={v.board}
                        gildedCards={ch.gildedCards}
                        cardTags={ch.cardTags}
                        select={(bi) => {
                          challengeOps.useItem(slotObj.slot, `${swapHolePick}:${bi}`)
                          setItemsOpen(false)
                          setSelectedItemSlot(undefined)
                          setSwapHolePick(undefined)
                        }}
                      />
                    </>
                  )
                ) : (
                  <div className="ch-action-list">
                    {liveOpps.map((opp) => (
                      <div className="ch-action-item is-ready" key={opp.id}>
                        <Avatar id={opp.joker} />
                        <div className="ch-action-item-body">
                          <strong>{opp.name}</strong>
                          <span>剩余筹码 {fmt(opp.chips)}</span>
                        </div>
                        <button
                          type="button"
                          className="block orange"
                          onClick={() => {
                            challengeOps.useItem(slotObj.slot, opp.id)
                            setItemsOpen(false)
                            setSelectedItemSlot(undefined)
                          }}
                        >
                          指定
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )
          })() : (
            <div className="ch-action-list">
              {ch.items.map((item) => {
                const spec = CHALLENGE_ITEMS[item.id]
                const disabledPreflop = Boolean(spec.postflopOnly && v.phase === 'preflop')
                const disabledNoBoard = Boolean(
                  (spec.needsTarget === 'board' || spec.needsTarget === 'holeAndBoard') &&
                    !disabledPreflop &&
                    v.board.length < 1,
                )
                const noEnemy =
                  (spec.needsTarget === 'enemy' || spec.needsTarget === 'hiddenEnemy') &&
                  !v.players.some(
                    (p) =>
                      p.seat !== v.me &&
                      (p.status === 'playing' || p.status === 'allin') &&
                      (spec.needsTarget !== 'hiddenEnemy' || p.cards.length < 2),
                  )
                const disabledReason = disabledPreflop
                  ? '翻牌后可用'
                  : disabledNoBoard
                    ? '桌面已无公牌'
                    : noEnemy
                      ? '无目标'
                      : undefined
                const disabled = Boolean(disabledReason)
                return (
                  <div
                    className={'ch-action-item' + (!disabled ? ' is-ready' : '')}
                    key={item.slot}
                    {...tipEvents(() =>
                      buildChallengeItemTip(item.id, {
                        inTable: true,
                        usable: !disabled,
                        disabledReason,
                      }),
                    )}
                  >
                    <div className="ch-action-item-body">
                      <strong>{spec.name}</strong>
                      <span>{spec.text}</span>
                    </div>
                    <button
                      type="button"
                      className={'block ' + (!disabled ? 'orange' : 'slate')}
                      disabled={disabled}
                      onClick={() => {
                        if (spec.needsTarget) {
                          setSwapHolePick(undefined)
                          setSelectedItemSlot(item.slot)
                        } else {
                          challengeOps.useItem(item.slot)
                          setItemsOpen(false)
                        }
                      }}
                    >
                      {disabledReason ?? '使用'}
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </Modal>
        )
      })()}
      {skillOpen && !ch && v.skill && skill && (
        <Modal
          title={`${skill.name} · ${skill.tag}`}
          close={() => {
            setSkillOpen(false)
            setSuperStepHole(undefined)
          }}
          small
        >
          <TurnFuse deadline={v.localDeadline} duration={v.rules.seconds * 1000} paused={turnPending} />
          <p>{skill.text}</p>
          {v.skill.kind === 'bet_show' ? (
            <ChooseHole
              cards={me.cards}
              select={(i) => {
                setShow(i)
                setBetSkill(undefined)
                setHookSeat(undefined)
                setSkillOpen(false)
                setAmount(minTo)
                setOpen(true)
              }}
            />
          ) : v.skill.kind === 'bet_freeze' || v.skill.kind === 'bet_dare' ? (
            <button
              className="block red"
              onClick={() => {
                setBetSkill(v.skill!.kind === 'bet_freeze' ? 'freeze' : 'dare')
                setShow(undefined)
                setHookSeat(undefined)
                setSkillOpen(false)
                setAmount(minTo)
                setOpen(true)
              }}
            >
              {v.skill.kind === 'bet_freeze' ? '冰封并下注' : '加戏并下注'}
            </button>
          ) : v.skill.kind === 'bet_hook' && v.skill.targets?.length ? (
            v.skill.targets.length === 1 ? (
              <button
                className="block red"
                onClick={() => {
                  setBetSkill('hook')
                  setHookSeat(v.skill!.targets![0].seat)
                  setShow(undefined)
                  setSkillOpen(false)
                  setAmount(minTo)
                  setOpen(true)
                }}
              >
                套牢 {v.skill.targets[0].name} 并下注
              </button>
            ) : (
              <div className="joker-target-list">
                {v.skill.targets.map((t) => (
                  <button
                    key={t.seat}
                    type="button"
                    className="joker-target-row"
                    onClick={() => {
                      setBetSkill('hook')
                      setHookSeat(t.seat)
                      setShow(undefined)
                      setSkillOpen(false)
                      setAmount(minTo)
                      setOpen(true)
                    }}
                  >
                    <Avatar id={t.joker} />
                    <span>
                      <b>{t.name}</b>
                      <em>{fmt(t.chips)}</em>
                    </span>
                  </button>
                ))}
              </div>
            )
          ) : v.skill.kind === 'hole' ? (
            <ChooseHole
              cards={me.cards.filter((c) => !isWildCard(c))}
              select={(filteredIdx) => {
                const realIdx = me.cards
                  .map((c, idx) => (!isWildCard(c) ? idx : -1))
                  .filter((idx) => idx >= 0)[filteredIdx]
                if (realIdx !== undefined) activate(String(realIdx))
              }}
            />
          ) : v.skill.kind === 'board' ? (
            <ChooseHole cards={v.board} select={(i) => activate(String(i))} />
          ) : v.skill.kind === 'hole_board' ? (
            superStepHole === undefined ? (
              <>
                <p>第 1 步：选一张你要放上公牌的底牌</p>
                <ChooseHole cards={me.cards} select={(i) => setSuperStepHole(i)} />
              </>
            ) : (
              <>
                <p>第 2 步：选一张要取走收入手牌的公共牌</p>
                <ChooseHole cards={v.board} select={(bi) => activate(`${superStepHole}:${bi}`)} />
              </>
            )
          ) : v.skill.kind === 'target' && v.skill.targets?.length ? (
            v.skill.targets.length === 1 ? (
              <button className="block red" onClick={() => activate(String(v.skill!.targets![0].seat))}>
                指定 {v.skill.targets[0].name} 发动
              </button>
            ) : (
              <div className="joker-target-list">
                {v.skill.targets.map((t) => (
                  <button
                    key={t.seat}
                    type="button"
                    className="joker-target-row"
                    onClick={() => activate(String(t.seat))}
                  >
                    <Avatar id={t.joker} />
                    <span>
                      <b>{t.name}</b>
                      <em>{fmt(t.chips)}</em>
                    </span>
                  </button>
                ))}
              </div>
            )
          ) : v.skill.kind === 'hole_target' && v.skill.targets?.length ? (
            superStepHole === undefined ? (
              <>
                <p>第 1 步：选一张你要送出的底牌</p>
                <ChooseHole
                  cards={me.cards}
                  select={(i) => {
                    if (v.skill!.targets!.length === 1) {
                      activate(`${i}:${v.skill!.targets![0].seat}`)
                    } else {
                      setSuperStepHole(i)
                    }
                  }}
                />
              </>
            ) : (
              <>
                <p>第 2 步：选择要互换底牌的对手</p>
                <div className="joker-target-list">
                  {v.skill.targets.map((t) => (
                    <button
                      key={t.seat}
                      type="button"
                      className="joker-target-row"
                      onClick={() => activate(`${superStepHole}:${t.seat}`)}
                    >
                      <Avatar id={t.joker} />
                      <span>
                        <b>{t.name}</b>
                        <em>{fmt(t.chips)}</em>
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )
          ) : v.skill.kind === 'hole_rank_shift' ? (
            <div className="joker-rank-dial">
              {me.cards.map((card, i) =>
                isWildCard(card) ? null : (
                  <div className="joker-rank-card" key={`${card}-${i}`}>
                    <Face card={card} />
                    <div className="joker-rank-btns">
                      <button type="button" className="block green" onClick={() => activate(`${i}:+1`)}>
                        +1 → {shiftPreview(card, 1)}
                      </button>
                      <button type="button" className="block blue" onClick={() => activate(`${i}:-1`)}>
                        -1 → {shiftPreview(card, -1)}
                      </button>
                    </div>
                  </div>
                ),
              )}
            </div>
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
          {!ch && v.deadline > 0 && (
            <TurnFuse deadline={v.localDeadline} duration={v.rules.seconds * 1000} paused={turnPending} />
          )}
          <p>{v.skillPending.prompt}</p>
          <div className="joker-pending-card">
            {(v.skillPending.cards ?? (v.skillPending.card ? [v.skillPending.card] : [])).map((card, idx) => (
              <Face key={`${card}-${idx}`} card={card} />
            ))}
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
          {!ch && v.deadline > 0 && (
            <TurnFuse deadline={v.localDeadline} duration={v.rules.seconds * 1000} paused={turnPending} />
          )}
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
