import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync, preload } from 'react-dom'
import { Bot, Eye, Flame, Gift, Rabbit, Sparkles, WifiOff, Zap } from 'lucide-react'
import { gsap } from 'gsap'
import {
  DEFAULT_JOKER,
  HAND_NAMES,
  JOKER_SKILLS,
  STREETS,
  TABLE_TIMING_MS,
  jokerOf,
  type Card,
  type PeekRequest,
  type PlayerView,
  type PokerAction,
  type Snapshot,
} from '@deveek/protocol'
import { Avatar, Face, fmt, delta, Modal } from './common'
import { CardBack } from './PlayingCard'
import { useCountdownWarning } from './countdown'
import type { TableMusic } from './music-tracks'
import { TurnFuse } from './TurnFuse'
import { Actions } from './Actions'
import { MyChips } from './Rebuy'
import { ChipStack, ChipBreakdown } from './ChipStack'
import { canGift, GiftDialog } from './GiftChips'
import { ThrowMenu } from './ThrowItems'
import { EmoteMenu, PlayerSpeechBubble } from './Emotes'
import { RoundBets, Wager } from './Wagers'
import type { Send } from './Seats'
import { emptyPending, type ClientSnapshot, type PendingTracker, type PracticeCoach } from './network'
import type { FeltTheme } from './Felt'
import { play } from './sound'
import { handEffects, handRankOf, madeCards, preloadHandEffects, useMadeHand, type MadeHand } from './hand-effects'
import { chipAnchorRect, chipBalance, flyChips, playChipTransferSound, showChipDeltas, useGiftEffects, type ChipDeltaItem } from './chip-effects'
import './joker-actions.css'
import './table-fun.css'
import { JokerAction } from './JokerAction'

function settleBoardDom(board: HTMLElement | null, from = 0) {
  if (!board) return
  const cards = Array.from(board.querySelectorAll<HTMLElement>('.board-card:not(.rabbit-card)')).slice(from)
  for (const card of cards) {
    gsap.killTweensOf(card)
    gsap.set(card, { clearProps: 'transform' })
    const face = card.querySelector<HTMLElement>('.face')
    const back = card.querySelector<HTMLElement>('.back')
    if (face) {
      gsap.killTweensOf(face)
      gsap.set(face, { clearProps: 'transform,visibility' })
    }
    if (back) {
      gsap.killTweensOf(back)
      gsap.set(back, { clearProps: 'transform,opacity,scale', visibility: 'hidden' })
    }
  }
}

const GAP_SECONDS = TABLE_TIMING_MS.gap / 1000
// The five frames stay on the felt. Only the cards inside them move.
function revealBoard(
  board: HTMLElement,
  from: number,
  cue?: { index: number; reveal: () => void },
  onStreet?: (revealedCount: number) => void,
) {
  const cards = Array.from(board.querySelectorAll<HTMLElement>('.board-card:not(.rabbit-card)'))
  const sequence = gsap.timeline()
  const hidden = cards.slice(from).map(card => card.querySelector('.face')!)
  if (hidden.length) sequence.set(hidden, { visibility: 'hidden', immediateRender: true }, 0)
  let at = GAP_SECONDS
  for (const [first, count, ms] of [
    [0, 3, TABLE_TIMING_MS.flop], [3, 1, TABLE_TIMING_MS.turn], [4, 1, TABLE_TIMING_MS.river],
  ]) {
    if (first < from || first + count > cards.length) continue
    const duration = ms / 1000
    const stagger = 0.21
    const span = duration - (count - 1) * stagger
    const hold = first === 4 ? 0.75 : first === 3 ? 0.33 : 0.2
    const half = (span - hold - 0.08) / 2
    const midpoint = at + hold + half
    cards.slice(first, first + count).forEach((card, i) => {
      const back = card.querySelector('.back')!
      const face = card.querySelector('.face')!
      const start = at + i * stagger
      sequence.fromTo(back, { opacity: 0, scale: 0.965 }, {
        opacity: 1, scale: 1, visibility: 'visible', duration: 0.17, immediateRender: false,
      }, start)
        .to(card, { yPercent: -1, duration: span / 2, repeat: 1, yoyo: true, ease: 'sine.inOut' }, start)
        .to(back, { rotationY: 90, duration: half, ease: 'power1.in' }, start + hold)
        .set(back, { visibility: 'hidden' }, midpoint + i * stagger)
        .fromTo(face, { rotationY: -90 }, {
          rotationY: 0, visibility: 'visible', duration: half, ease: 'power1.out',
          immediateRender: false, clearProps: 'transform,visibility',
        }, midpoint + i * stagger)
    })
    sequence.call(() => play(count === 3 ? 'deal' : 'flip'), [], midpoint)
    if (onStreet) {
      sequence.call(() => onStreet(first + count), [], midpoint + (count - 1) * stagger)
    }
    if (cue && cue.index >= first && cue.index < first + count) {
      sequence.call(cue.reveal, [], midpoint + (cue.index - first) * stagger)
    }
    at += duration + GAP_SECONDS
  }
  return sequence
}

function DealerSeal() {
  return (
    <svg className="dealer-seal" viewBox="0 0 24 24" role="img" aria-label="庄家" fill="currentColor">
      <title>庄家</title>
      <circle cx="12" cy="12" r="12" fill="#122535" />
      <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M11 2h2v3h-2zM11 19h2v3h-2zM2 11h3v2H2zM19 11h3v2h-3z" />
      <path fillRule="evenodd" d="M8 7h6v1h1v1h1v6h-1v1h-1v1H8zM11 9v6h2v-1h1v-4h-1V9z" />
    </svg>
  )
}

function CrownSeal() {
  return (
    <svg className="aura-crown" viewBox="0 0 18 14" role="img" aria-label="筹码领跑" shapeRendering="crispEdges">
      <title>筹码王</title>
      <path d="M1 3h2v2h2V2h2V1h4v1h2v3h2V3h2v9H1z" fill="#181224" />
      <path d="M2 4h1v3h3V3h1V2h4v1h1v4h3V4h1v7H2z" fill="#ffd24a" />
      <rect x="2" y="9" width="14" height="2" fill="#e59324" />
      <rect x="8" y="4" width="2" height="2" fill="#fff7cc" />
      <rect x="8" y="8" width="2" height="2" fill="#ff4757" />
    </svg>
  )
}

function TiltCloud({ shifted }: { shifted?: boolean }) {
  return (
    <svg
      className={'aura-tilt' + (shifted ? ' shifted' : '')}
      viewBox="0 0 22 18"
      role="img"
      aria-label="上头中"
      shapeRendering="crispEdges"
    >
      <title>刚遭重创 · 上头中</title>
      <path d="M4 4h4V2h6v2h3v2h3v4h-2v2H3v-2H1V6h3z" fill="#171b2e" />
      <path d="M5 5h3V3h5v2h3v2h2v3H4V7h1z" fill="#5e7299" />
      <rect x="6" y="4" width="5" height="2" fill="#89a2cf" />
      <path className="tilt-bolt" d="M10 11h4l-2 3h2l-4 4 1-3H9z" fill="#ffd84a" />
    </svg>
  )
}

function JokerHeat({ heat }: { heat: NonNullable<PlayerView['heat']> }) {
  return (
    <div className="joker-heat" data-heat={heat} aria-hidden="true">
      <div className="joker-flames">
        <i /><i /><i /><i /><i />
      </div>
      {heat === 'allin' && <div className="joker-embers"><i /><i /><i /><i /><i /></div>}
    </div>
  )
}

function RunoutEquityBadge({ pct, outs }: { pct: number; outs?: number }) {
  const tone = pct >= 55 ? 'ahead' : pct <= 25 ? 'underdog' : 'even'
  return (
    <div className="runout-equity" data-tone={tone} role="status" aria-label={`胜率 ${pct}%`}>
      <span className="runout-equity-text">
        <b>{pct}%</b>
        {outs !== undefined && outs > 0 && <small>{outs}张</small>}
      </span>
      <span className="runout-equity-bar" aria-hidden="true">
        <i style={{ width: `${Math.max(4, pct)}%` }} />
      </span>
    </div>
  )
}

function PeekRequestDock({
  requests,
  send,
  pending,
}: {
  requests: PeekRequest[]
  send: Send
  pending: PendingTracker
}) {
  const heard = useRef(0)
  const latest = requests.at(-1)
  useEffect(() => {
    if (latest && latest.id > heard.current) {
      heard.current = latest.id
      play('chat')
    }
  }, [latest?.id])
  if (!requests.length) return null
  return (
    <div className="peek-dock" role="region" aria-label="看牌申请">
      {requests.map((req) => {
        const busy = pending.has('respondPeek:' + req.id)
        return (
          <div className="peek-toast" key={req.id}>
            <div className="peek-toast-head">
              <Avatar id={req.fromJoker} />
              <span>
                <strong>{req.fromName}</strong> 申请查看你的手牌
              </span>
            </div>
            <div className="peek-toast-actions">
              <button
                type="button"
                className="block"
                disabled={busy}
                onClick={() => send({ op: 'respondPeek', id: req.id, decision: 'reject' })}
              >
                拒绝
              </button>
              <button
                type="button"
                className="block blue"
                disabled={busy}
                onClick={() => send({ op: 'respondPeek', id: req.id, decision: 'allow' })}
              >
                同意
              </button>
              <button
                type="button"
                className="block green"
                disabled={busy}
                onClick={() => send({ op: 'respondPeek', id: req.id, decision: 'always' })}
              >
                以后都同意
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function Seat({
  p, v, send, openRebuy, motion, settling, fireEnding, bestCards, hit, runoutEquity,
}: {
  p: PlayerView
  v: ClientSnapshot
  send: Send
  openRebuy: () => void
  motion: boolean
  settling: boolean
  fireEnding?: 'quench' | 'fade'
  bestCards?: Card[]
  hit?: MadeHand
  runoutEquity?: { pct: number; outs?: number }
}) {
  const own = p.seat === v.me
  const canTarget = !own && p.online && !settling
  const [inspect, setInspect] = useState(false)
  const [giftHand, setGiftHand] = useState<number>()
  const [effect, setEffect] = useState<PokerAction>()
  const displayedTurn = useRef(p.lastMove?.turn)
  useLayoutEffect(() => {
    if (!motion || p.lastMove?.turn !== displayedTurn.current) {
      setEffect(motion ? p.lastMove : undefined)
      displayedTurn.current = p.lastMove?.turn
    }
  }, [motion, p.lastMove])
  useEffect(() => {
    if (settling || v.actor === v.me) setInspect(false)
    if (settling) setGiftHand(undefined)
  }, [settling, v.actor, v.me])
  const acting = v.actor === p.seat,
    done = v.phase === 'result'
  const heat = !done || settling ? p.heat : undefined
  const fire = motion && heat === 'allin' ? (effect?.kind === 'allin' ? 'ignite' : 'burn') : fireEnding
  const dealer = p.status !== 'waiting' && v.dealer === p.seat
  const status = !p.online
    ? '离线'
    : p.away ? '暂离' : p.status === 'waiting'
      ? '待入座'
      : p.status === 'folded'
        ? '弃牌'
        : p.status === 'allin'
          ? '全下'
          : ''
  const postedBlind = p.last.startsWith('小盲 ') || p.last.startsWith('大盲 ')
  const showdown = done && p.rank !== undefined && p.status !== 'folded'
  const revealed = !own && p.cards.length > 0
  const showHotAura = (p.aura === 'hot' || p.aura === 'blazing') && heat !== 'allin'
  const badge = !runoutEquity && (!done || p.away) && !own && !acting && status && status !== '弃牌' && (
    <span className={'last' + (revealed ? ' reveal-action' : '')}>
      {status}
    </span>
  )
  const auraSummary = [
    p.leader && '筹码领跑',
    p.winStreak && p.winStreak >= 2 && `${p.winStreak} 连胜手热`,
    p.aura === 'tilt' && '刚遭重创 · 上头中',
  ].filter(Boolean).join(' · ')
  const profile = {
    type: 'button' as const,
    'aria-label': '查看 ' + p.name,
    'aria-description': [
      canTarget && '可丢道具',
      p.peekState === 'canRequest' && '可申请查看手牌',
      dealer && '庄家',
      acting && '当前行动',
      auraSummary,
      !done && (status || (!acting && !postedBlind && p.last)),
      done ? p.won > 0 && '本手赢得 ' + fmt(p.won) : '本轮已押 ' + fmt(p.bet),
      '剩余筹码 ' + fmt(p.chips),
    ].filter(Boolean).join('，'),
    'aria-disabled': settling || undefined,
    onClick: () => !settling && setInspect(true),
    title: p.name + ' · ' + jokerOf(p.joker).name,
  }
  // Keep the profile and the local player's chip control as sibling buttons.
  const Player = own ? 'div' : 'button'
  const Hand = own ? 'button' : 'div'
  return (
    <>
      <Player
        {...(!own && profile)}
        className={[
          'player',
          own ? 'my-profile' : 'seat',
          p.status,
          p.won ? 'won' : '',
        ].join(' ')}
        data-seat={p.seat}
        data-player-id={p.id}
        data-aura={p.aura}
        data-leader={p.leader ? 'true' : undefined}
      >
        <Hand className="seat-hand" {...(own && profile)}>
          <div className="portrait">
            {showHotAura && (
              <div className="joker-aura" data-aura={p.aura} aria-hidden="true">
                <i /><i /><i /><i />
              </div>
            )}
            {heat && <JokerHeat key={'heat-' + v.hand} heat={heat} />}
            <div className="joker-art" data-action={effect?.kind} key={'art-' + (effect?.turn ?? 'idle')}>
              <Avatar id={p.joker} />
              {fire ? <JokerAction kind="allin" fire={fire} /> :
                effect && effect.kind !== 'allin' && <JokerAction kind={effect.kind} />}
            </div>
            {!revealed && badge}
            {runoutEquity && <RunoutEquityBadge pct={runoutEquity.pct} outs={runoutEquity.outs} />}
            {p.leader && <CrownSeal />}
            {p.aura === 'tilt' && <TiltCloud shifted={p.leader} />}
            {p.winStreak !== undefined && p.winStreak >= 2 && !runoutEquity && (
              <span className="streak-pip" data-blazing={p.winStreak >= 3 || undefined} aria-label={`${p.winStreak} 连胜`}>
                {p.winStreak}连
              </span>
            )}
            {dealer && <DealerSeal />}
            <PlayerSpeechBubble p={p} v={v} motion={motion} />
          </div>
          {revealed && (
            <div
              className={'reveal' + (p.peeked ? ' is-peeked' : '') + (runoutEquity ? ' runout-reveal' : '')}
              role="group"
              aria-label={p.peeked ? '已获准观牌' : showdown ? '摊牌' : '已亮底牌'}
            >
              {p.cards.map((c) => (
                <Face key={c} card={c} best={bestCards?.includes(c)} hit={hit} />
              ))}
              {p.peeked && (
                <span className="peek-tag" aria-hidden="true">
                  <Eye />
                  观牌
                </span>
              )}
            </div>
          )}
          {!own && acting && (
            <TurnFuse key={v.turn} deadline={v.localDeadline} duration={p.bot ? undefined : v.rules.seconds * 1000} />
          )}
        </Hand>
        <div className="player-data">
          <div className="player-name" title={p.name}>
            {!p.online ? <WifiOff /> : p.bot ? <Bot /> : null}
            {own ? '我' : p.name}
          </div>
          {own ? <MyChips v={v} chips={p.chips} send={send} open={openRebuy} /> : (
            <div className="balance chip-balance">
              <ChipStack amount={p.chips} />
              {fmt(p.chips)}
            </div>
          )}
          {revealed && badge}
          {!own && !done && p.status !== 'waiting' && <Wager player={p} showCheck={!acting} />}
        </div>
      </Player>
      {inspect && !settling && (
        <Modal title={p.name} close={() => setInspect(false)} small>
          {canTarget && <ThrowMenu v={v} to={p.id} send={send} close={() => setInspect(false)} />}
          {own && !v.draft && <EmoteMenu v={v} send={send} close={() => setInspect(false)} />}
          {p.peekState && (
            <div className="peek-modal-control">
              {p.peekState === 'canRequest' ? (
                <button
                  type="button"
                  className="block blue"
                  onClick={() => {
                    setInspect(false)
                    send({ op: 'requestPeek', hand: v.hand, to: p.id })
                  }}
                >
                  <Eye /> 申请查看手牌
                </button>
              ) : (
                <span className={'peek-modal-note is-' + p.peekState}>
                  <Eye aria-hidden="true" />
                  {p.peekState === 'pending'
                    ? '已发送看牌申请，等待对方同意…'
                    : p.peekState === 'rejected'
                      ? '对方本手已拒绝看牌申请'
                      : p.peekState === 'always'
                        ? '对方已默认允许你看牌'
                        : '已获准查看对方本手手牌'}
                </span>
              )}
            </div>
          )}
          {p.peekAlwaysGranted && (
            <div className="field-row peek-always-row">
              <span>已默认允许对方看牌</span>
              <button
                type="button"
                className="peek-revoke"
                onClick={() => send({ op: 'revokePeekAlways', viewerId: p.id })}
              >
                取消默认
              </button>
            </div>
          )}
          <div className="seat-detail">
            <div className="seat-detail-art">
              <Avatar id={p.joker} />
              {dealer && <DealerSeal />}
            </div>
            <span>{jokerOf(p.joker).name}</span>
          </div>
          {auraSummary && (
            <div className="field-row">
              <span>牌桌气场</span>
              <b className="aura-modal-tag">{auraSummary}</b>
            </div>
          )}
          {v.rules.mode === 'skills' && p.joker !== DEFAULT_JOKER && (
            <div className="joker-detail">
              <strong>{JOKER_SKILLS[p.joker].name} · {p.jokerWait ? `${p.jokerWait} 手后恢复` : '已就绪'}</strong>
              <span>{JOKER_SKILLS[p.joker].text}</span>
            </div>
          )}
          <div className="field-row">
            <span>剩余筹码</span>
            <b>{fmt(p.chips)}</b>
          </div>
          <ChipBreakdown amount={p.chips} />
          {!done && (
            <div className="field-row">
              <span>本轮已押</span>
              <Wager player={p} />
            </div>
          )}
          <div className="field-row">
            <span>本手投入</span>
            <b>{fmt(p.invested)}</b>
          </div>
          {(done || !postedBlind) && (
            <div className="field-row">
              <span>{done ? '本手输赢' : '最近行动'}</span>
              <b>{done ? delta(p.net) : status || p.last || '等待'}</b>
            </div>
          )}
          {p.cards.length > 0 && (
            <div className="seat-cards">
              {p.cards.map((c) => (
                <Face key={c} card={c} />
              ))}
              <strong>{p.rank}</strong>
            </div>
          )}
          {canGift(v, p) && (
            <button
              className="block"
              onClick={() => {
                setInspect(false)
                setGiftHand(v.hand)
              }}
            >
              <Gift /> 赠送筹码
            </button>
          )}
        </Modal>
      )}
      {!settling && giftHand === v.hand && (
        <GiftDialog v={v} to={p} send={send} close={() => setGiftHand(undefined)} />
      )}
    </>
  )
}

function PotResults({
  v, selection, select,
}: {
  v: Snapshot
  selection?: { pot: number; seat: number }
  select: (pot: number, seat: number) => void
}) {
  const hand = v.history[0]
  const name = (seat: number) => hand.players.find((p) => p.seat === seat)?.name
  return (
    <div className="pot-results" aria-label="底池结算" role="group" tabIndex={0}>
      {hand.pots.map((pot, index) => (
        <div className="pot-result" key={index}>
          <span>{index ? `边池 ${index}` : '主池'} <strong>{fmt(pot.amount)}</strong></span>
          <div>
            {pot.winners.map((seat) => (
              <button
                key={seat}
                type="button"
                aria-pressed={selection?.pot === index && selection.seat === seat}
                aria-description="高亮这位玩家的获胜五张牌"
                onClick={() => select(index, seat)}
              >
                {name(seat)}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

export function Table({ v, send, pending = emptyPending, motion, openRebuy, leavePractice, coach, onMusicChange, onRankChange }: {
  v: ClientSnapshot
  send: Send
  pending?: PendingTracker
  motion: boolean
  openRebuy: () => void
  leavePractice: () => void
  coach?: PracticeCoach
  onMusicChange: (music?: TableMusic) => void
  onRankChange: (rank: FeltTheme) => void
}) {
  const done = v.phase === 'result'
  const turnPending = pending.has('turn')
  const showHandPending = pending.has('showHand')
  const rabbitPending = pending.has('rabbitHunt')
  useCountdownWarning(v.turn, v.actor === v.me && v.deadline > 0 && !turnPending ? v.localDeadline : undefined)
  const [seen, setSeen] = useState(v)
  const [runout, setRunout] = useState<Snapshot>()
  const [runoutBoard, setRunoutBoard] = useState(0)
  const [beforeReveal, setBeforeReveal] = useState<Snapshot>()
  const hasAllIn = v.players.some((p) => p.heat === 'allin' || p.status === 'allin')
  const [selection, setSelection] = useState<{ hand: number; pot: number; seat: number }>()
  const [enteredOnResult] = useState(() => done ? v.hand : -1)
  // Keep the last action visible before revealing new cards or announcing the winner.
  if (seen !== v) {
    setSeen(v)
    if (motion && !done && seen.hand === v.hand && seen.board.length < v.board.length) {
      setBeforeReveal(seen)
    } else if (beforeReveal && (seen.hand !== v.hand || done)) {
      setBeforeReveal(undefined)
    }
    if (!done || v.hand !== seen.hand) {
      if (runout) setRunout(undefined)
    } else if (motion && seen.phase !== 'result') {
      setRunout(seen)
      setRunoutBoard(seen.board.length)
    }
  }
  const pendingRunout = motion ? runout : undefined
  const settling = Boolean(pendingRunout)
  const settled = done && !settling
  useEffect(() => { preloadHandEffects() }, [])
  if (settling || (motion && beforeReveal)) {
    const seat = settling ? v.history[0].pots[0]?.winners[0] : v.me
    const rank = v.players.find(p => p.seat === seat)?.rank
    const effect = rank && handEffects[HAND_NAMES.indexOf(rank)]
    if (effect) preload('/art/effects/' + effect + '.png', { as: 'image' })
  }
  const activeEquityStage = settling && v.runoutEquity
    ? v.runoutEquity.stages.find((s) => s.boardCount === runoutBoard) ?? v.runoutEquity.stages[0]
    : undefined
  const quenched = settled
    ? v.players.filter((p) => p.heat === 'allin' && p.status !== 'folded' && p.won === 0)
    : []
  const pots = settled ? v.history[0].pots : []
  const primaryWinner = pots[0]?.winners[0]
  const showPotList = pots.length > 1 || (pots[0]?.winners.length ?? 0) > 1
  const winner = settled && selection?.hand === v.hand ? selection : { pot: 0, seat: primaryWinner }
  const winningPlayer = v.players.find((p) => p.seat === winner.seat)
  const bestCards = winningPlayer?.bestCards
  const allIn = hasAllIn && (!settled || Boolean(bestCards?.length))
  const index = v.players.findIndex((q) => q.seat === v.me)
  const self = v.players[index]
  // Keep the previous street until the combination is visible.
  const visibleHand = pendingRunout ?? (motion ? beforeReveal : undefined) ?? v
  const own = visibleHand.players.find((p) => p.id === self.id)
  const ownBest = visibleHand.ownBestCards
  const handRank = handRankOf(own, ownBest)
  const rankOf = (card: Card) => handRank >= 0 && ownBest?.includes(card) ? handRank : undefined
  const hit = useMadeHand({
    hand: v.hand,
    player: bestCards ? winningPlayer : own,
    best: bestCards ?? ownBest,
    inspecting: selection?.hand === v.hand,
    showdown: Boolean(bestCards?.length),
    motion,
  })
  const shownRank = bestCards && winningPlayer?.rank ? HAND_NAMES.indexOf(winningPlayer.rank) : handRank
  const showdownRank = settled && bestCards && winningPlayer?.rank ? HAND_NAMES.indexOf(winningPlayer.rank) : -1
  const music = allIn
    ? 'all-in-music'
    : showdownRank > 0
      ? (`rank-music-${showdownRank}` as const)
      : !settled && handRank > 0
        ? (`rank-music-${handRank}` as const)
        : undefined
  useLayoutEffect(() => onMusicChange(music), [music, onMusicChange])
  const felt = allIn ? 'all-in' : shownRank > 0 ? shownRank : -1
  useLayoutEffect(() => onRankChange(felt), [felt, onRankChange])
  useLayoutEffect(() => () => onRankChange(-1), [onRankChange])
  useLayoutEffect(() => () => onMusicChange(undefined), [onMusicChange])
  const rest = v.players.slice(index + 1).concat(v.players.slice(0, index))
  const count = rest.length
  const side = Math.floor(count / 3)
  const left = rest.slice(0, side).reverse()
  const top = rest.slice(side, count - side)
  const right = rest.slice(count - side)
  const seat = (p: PlayerView) => {
    const stagePct = activeEquityStage?.equities[p.seat]
    const seatRunoutEquity = stagePct !== undefined
      ? { pct: stagePct, outs: activeEquityStage?.outs?.[p.seat] }
      : undefined
    const runoutContender = Boolean(pendingRunout && activeEquityStage && stagePct !== undefined && p.cards.length === 2)
    const prevSeat = pendingRunout?.players.find((q) => q.id === p.id)
    return (
      <Seat
        p={pendingRunout ? {
          ...p,
          cards: runoutContender ? p.cards : (prevSeat?.cards ?? []),
          chips: p.chips - p.won - (p.bountyNet ?? 0),
          won: 0,
          bountyNet: undefined,
          rank: undefined,
          leader: prevSeat?.leader,
          aura: prevSeat?.aura,
          winStreak: prevSeat?.winStreak,
        } : p}
        v={v}
        send={send}
        openRebuy={openRebuy}
        motion={motion}
        settling={settling}
        fireEnding={motion && settled && v.hand !== enteredOnResult && p.heat === 'allin'
          ? quenched.includes(p) ? 'quench' : 'fade'
          : undefined}
        bestCards={p.seat === winner.seat ? bestCards : undefined}
        hit={p.seat === winner.seat ? hit : undefined}
        runoutEquity={seatRunoutEquity}
        key={p.id}
      />
    )
  }
  const board = useRef<HTMLDivElement>(null)
  const rail = useRef<HTMLDivElement>(null)
  useGiftEffects(rail, v, motion)
  const effects = useRef<gsap.Context | undefined>(undefined)
  const paidHand = useRef(done ? v.hand : -1)
  const paidBountyHand = useRef(done && v.bounty ? v.hand : -1)
  const highlightedHand = useRef(done && v.highlight ? v.hand : -1)
  const rabbitSoundHand = useRef(done && v.rabbitBoard?.length ? v.hand : -1)
  const previousTable = useRef<ClientSnapshot | undefined>(undefined)
  const collectedAt = useRef(0)
  useLayoutEffect(() => {
    if (!motion) return
    const root = rail.current!
    const context = gsap.context(() => {}, root)
    effects.current = context
    return () => {
      context.revert()
      effects.current = undefined
    }
  }, [motion, v.hand])
  useLayoutEffect(() => {
    if (settled && v.rabbitBoard?.length && rabbitSoundHand.current !== v.hand) {
      rabbitSoundHand.current = v.hand
      play('flip')
    }
  }, [settled, v.hand, v.rabbitBoard?.length])
  useLayoutEffect(() => {
    if (settled && v.highlight && highlightedHand.current !== v.hand) {
      highlightedHand.current = v.hand
      if (v.highlight.kind === 'riverKill') play('boom', 1.08, 0.58)
      else play('raise', 0.92, 0.72)
    }
  }, [settled, v.hand, v.highlight])
  useLayoutEffect(() => {
    if (!settled || !v.bounty || paidBountyHand.current === v.hand) return
    paidBountyHand.current = v.hand
    const root = rail.current
    if (!root) return
    const winnerBal = chipBalance(root, v.bounty.winnerId)
    if (!winnerBal) return
    const deltaItems: ChipDeltaItem[] = []
    if (!motion) {
      playChipTransferSound()
      play('win')
      for (const payer of v.bounty.payers) {
        const bal = chipBalance(root, payer.id)
        if (bal) deltaItems.push({ balance: bal, amount: -payer.amount })
      }
      deltaItems.push({ balance: winnerBal, amount: v.bounty.total })
      showChipDeltas(root, deltaItems, false)
      return
    }
    const origin = root.getBoundingClientRect()
    const winnerRect = chipAnchorRect(winnerBal)
    let latestArrival = 0
    for (const payer of v.bounty.payers) {
      const bal = chipBalance(root, payer.id)
      if (!bal) continue
      const fromRect = chipAnchorRect(bal)
      const arrival = flyChips(root, fromRect, winnerRect, 'gift', payer.amount, 0.08, origin)
      latestArrival = Math.max(latestArrival, arrival)
      deltaItems.push({ balance: bal, amount: -payer.amount, delay: 0.08 })
    }
    deltaItems.push({ balance: winnerBal, amount: v.bounty.total, delay: latestArrival })
    effects.current?.add(() => {
      gsap.delayedCall(latestArrival, () => play('win'))
    })
    showChipDeltas(root, deltaItems, true)
  }, [settled, v.hand, v.bounty, motion])
  useLayoutEffect(() => {
    const prev = previousTable.current
    previousTable.current = v
    if (!motion || prev?.hand !== v.hand) collectedAt.current = 0
    const award = settled && paidHand.current !== v.hand
    const root = rail.current!
    const sameHand = prev?.hand === v.hand
    const wagers: { balance: HTMLElement; change: number; stamp: boolean }[] = []
    if (sameHand || (v.phase === 'preflop' && v.players.every(p => !p.lastMove))) {
      for (const p of v.players) {
        const before = sameHand ? prev.players.find(q => q.id === p.id)?.invested : 0
        if (before === undefined || before === p.invested) continue
        const balance = chipBalance(root, p.id)
        if (!balance) continue
        wagers.push({
          balance,
          change: p.invested - before,
          stamp: p.lastMove?.kind === 'bet' || p.lastMove?.kind === 'raise',
        })
      }
    }
    if (prev?.hand === v.hand && v.jokerNotice && prev.jokerNotice !== v.jokerNotice) play('joker')
    if (award) {
      paidHand.current = v.hand
      if (quenched.length) play('quench')
    }
    if (!motion) {
      if (wagers.length > 0 || (award && v.players.some(p => p.won > 0))) playChipTransferSound()
      if (award) {
        if (self.net > 0) play('win')
        const items: ChipDeltaItem[] = []
        for (const p of v.players) {
          const balance = chipBalance(root, p.id)
          if (balance) items.push({ balance, amount: p.net })
        }
        showChipDeltas(root, items, false)
      }
      return
    }
    const pot = root.querySelector<HTMLElement>('.pot')!
    effects.current?.add(() => {
      const awardBalances = award
        ? v.players.map((q) => ({ q, balance: chipBalance(root, q.id) })).filter((item): item is { q: PlayerView; balance: HTMLElement } => Boolean(item.balance))
        : []

      // Read all DOM rects upfront before inserting flying chips or delta spans.
      const needsRects = wagers.length > 0 || awardBalances.some(({ q }) => q.won > 0)
      const origin = needsRects ? root.getBoundingClientRect() : undefined
      const potRect = needsRects ? chipAnchorRect(pot) : undefined
      const wagerRects = wagers.map(({ balance }) => chipAnchorRect(balance))
      const awardRects = awardBalances.map(({ q, balance }) => (q.won ? chipAnchorRect(balance) : undefined))

      wagers.forEach(({ change, stamp }, i) => {
        const duration = change > 0
          ? flyChips(root, wagerRects[i], potRect!, 'wager', change, stamp ? 0.425 : 0, origin)
          : flyChips(root, potRect!, wagerRects[i], 'refund', -change, 0, origin)
        collectedAt.current = Math.max(collectedAt.current, gsap.ticker.time + duration)
      })
      if (!award) return
      const winning = root.querySelectorAll<HTMLElement>('.best-card')
      if (winning.length) {
        gsap.to(winning, {
          y: '-11%',
          scale: 1.05,
          duration: 0.4,
          stagger: 0.094,
          repeat: 1,
          yoyo: true,
          ease: 'power2.out',
          clearProps: 'transform',
        })
      }
      const pause = winning.length ? 0.85 : 0.325
      const delay = Math.max(pause, collectedAt.current - gsap.ticker.time)
      if (self.net > 0) gsap.delayedCall(delay, () => play('win'))
      const deltaItems: ChipDeltaItem[] = []
      awardBalances.forEach(({ q, balance }, i) => {
        if (q.won && awardRects[i]) flyChips(root, potRect!, awardRects[i]!, 'award', q.won, delay, origin)
        deltaItems.push({ balance, amount: q.net })
      })
      showChipDeltas(root, deltaItems, true)
    })
  }, [motion, v, self.net, settled, quenched.length])
  const boardReveal = useRef<gsap.core.Timeline | undefined>(undefined)
  useLayoutEffect(() => {
    if (!runout) return
    boardReveal.current?.kill()
    boardReveal.current = undefined
    if (!motion) {
      settleBoardDom(board.current)
      setRunout(undefined)
      return
    }
    settleBoardDom(board.current, 0)
    const sequence = revealBoard(board.current!, runout.board.length, undefined, (count) => {
      setRunoutBoard(count)
    })
    sequence.to({}, { duration: GAP_SECONDS })
    sequence.eventCallback('onComplete', () => {
      settleBoardDom(board.current)
      setRunout(undefined)
    })
    return () => {
      sequence.kill()
      settleBoardDom(board.current)
    }
  }, [motion, runout])
  const previous = useRef({ hand: -1, count: 0, turn: -1 })
  const latestMove = v.players.reduce<PlayerView['lastMove']>(
    (latest, p) => p.lastMove && (!latest || p.lastMove.turn > latest.turn) ? p.lastMove : latest,
    undefined,
  )
  const actionKind = latestMove?.kind
  const actionTurn = latestMove?.turn
  useLayoutEffect(() => {
    const last = previous.current
    const fresh = last.hand !== v.hand
    const n = fresh ? 0 : last.count
    const advanced = last.turn !== v.turn
    const action = !fresh && advanced && actionKind && actionTurn !== undefined && actionTurn >= last.turn
    if (!motion || fresh) {
      boardReveal.current?.kill()
      boardReveal.current = undefined
      settleBoardDom(board.current)
      setBeforeReveal(undefined)
    }
    if (!done && (fresh || (!motion && n !== v.board.length))) play(fresh || !n ? 'deal' : 'flip')
    if (action) play(actionKind)
    if (motion && !done && !fresh && v.board.length > n) {
      boardReveal.current?.kill()
      settleBoardDom(board.current)
      let index = v.board.length - 1
      if (v.board.length === 3 && self.rank && v.ownBestCards) {
        // A pocket pair is already complete when the first flop card turns over.
        const cards = madeCards(HAND_NAMES.indexOf(self.rank), v.ownBestCards)
        index = Math.max(0, ...cards.map(card => v.board.indexOf(card)))
      }
      const seq = revealBoard(board.current!, n, {
        index,
        reveal() {
          if (previous.current.count !== v.board.length) return
          // Commit the cards and start music within GSAP's reveal frame.
          flushSync(() => setBeforeReveal(undefined))
        },
      })
      seq.eventCallback('onComplete', () => {
        if (boardReveal.current === seq) boardReveal.current = undefined
        settleBoardDom(board.current)
      })
      boardReveal.current = seq
    }
    previous.current = { hand: v.hand, count: v.board.length, turn: v.turn }
  }, [v.hand, v.board.length, v.turn, motion, done, actionKind, actionTurn])
  useEffect(() => () => {
    boardReveal.current?.kill()
    boardReveal.current = undefined
  }, [])
  const phase = v.phase === 'waiting' || v.phase === 'draft' || v.phase === 'result' ? undefined : STREETS[v.phase]
  const actions = (
    <Actions
      key={v.hand + '-' + v.turn}
      v={v}
      settling={settling}
      send={send}
      pending={pending}
      leavePractice={leavePractice}
      coach={coach}
    />
  )
  const activeHighlight = settled && v.hand !== enteredOnResult ? v.highlight : settled ? v.highlight : undefined
  return (
    <main
      className={[
        'game', count <= 2 && 'few', count >= 7 && 'many', bestCards?.length && 'showdown',
      ].filter(Boolean).join(' ')}
      data-settling={settling || undefined}
      data-highlight={settled && v.hand !== enteredOnResult ? v.highlight?.kind : undefined}
    >
      <div className="rail" ref={rail}>
        <div className="north">{top.map(seat)}</div>
        <div className="west">{left.map(seat)}</div>
        <div className="east">{right.map(seat)}</div>
        <div className="community">
          <div className="table-score">
            <div className="street">
              {phase && <strong>{phase}</strong>}
              <span>
                第 {v.hand} 手 · {v.rules.big / 2}/{v.rules.big}
                {v.rules.sevenTwoBounty > 0 && (
                  <span className="street-bounty"> · 7-2 赏 {v.rules.sevenTwoBounty}BB</span>
                )}
              </span>
            </div>
            <div className="pot">
              <span role="img" aria-label="底池"><ChipStack amount={v.amount} /></span>
              <strong key={v.amount} data-impact={actionKind}>{fmt(v.amount)}</strong>
            </div>
          </div>
          <div className="board" ref={board}>
            {Array.from({ length: 5 }, (_, i) => {
              const card = v.board[i]
              const rabbitCard = !card && settled && v.rabbitBoard ? v.rabbitBoard[i - v.board.length] : undefined
              return (
                <div className={i === 4 ? 'board-slot river-slot' : 'board-slot'} key={i}>
                  <div className="vacant" aria-hidden="true" />
                  {card && (
                    <div className="board-card" key={v.hand + '-' + card}>
                      <Face card={card} best={bestCards?.includes(card)} handRank={rankOf(card)} hit={hit} />
                      <CardBack className="back" />
                    </div>
                  )}
                  {rabbitCard && (
                    <div className="board-card rabbit-card" key={v.hand + '-rabbit-' + rabbitCard}>
                      <Face card={rabbitCard} />
                      <span className="rabbit-badge" aria-hidden="true">余牌</span>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          {!settled && (
            <div className="information" inert={settling} style={settling ? { visibility: 'hidden' } : undefined}>
              {v.bet > 0 && <span>当前注额 {fmt(v.bet)}</span>}
              <RoundBets key={settling ? 'runout' : 'live'} v={pendingRunout ?? v} />
            </div>
          )}
          {settled && (v.canRabbitHunt || v.rabbitBoard?.length) && (
            <div className="information rabbit-bar">
              {v.bounty && (
                <div className="table-callout inline-callout" data-kind="bounty" role="status" key={'bounty-' + v.hand}>
                  <Sparkles aria-hidden="true" />
                  <strong>7-2 赏金</strong>
                  <span>{v.bounty.winnerName} +{fmt(v.bounty.total)}</span>
                </div>
              )}
              {v.canRabbitHunt ? (
                <button
                  type="button"
                  className="rabbit-btn"
                  data-sound="flip"
                  disabled={rabbitPending}
                  data-pending={rabbitPending || undefined}
                  onClick={() => send({ op: 'rabbitHunt', hand: v.hand })}
                >
                  <Rabbit aria-hidden="true" />
                  偷看余牌
                </button>
              ) : (
                <span className="rabbit-tag">
                  <Rabbit aria-hidden="true" />
                  {v.rabbitBy} 偷看了余牌
                </span>
              )}
            </div>
          )}
          {settled && !(v.canRabbitHunt || v.rabbitBoard?.length) && (activeHighlight || v.bounty) && (
            <div className="table-banners" aria-live="polite">
              {v.bounty && (
                <div className="table-callout" data-kind="bounty" role="status" key={'bounty-' + v.hand}>
                  <Sparkles aria-hidden="true" />
                  <strong>7-2 赏金</strong>
                  <span>{v.bounty.winnerName} +{fmt(v.bounty.total)}</span>
                </div>
              )}
              {activeHighlight && (
                <div
                  className="table-callout"
                  data-kind={activeHighlight.kind}
                  role="status"
                  key={'hl-' + v.hand}
                >
                  {activeHighlight.kind === 'riverKill' ? <Zap aria-hidden="true" /> : <Flame aria-hidden="true" />}
                  <strong>{activeHighlight.label}</strong>
                  <span>{activeHighlight.detail}</span>
                </div>
              )}
            </div>
          )}
        </div>
        <div className={'hero-seat ' + self.status}>
          <div className="hero-cards">
            {seat(self)}
            <div className="inhand" key={v.hand}>
              {self.cards.map((c) => (
                <Face
                  card={c}
                  key={c}
                  best={self.seat === winner.seat && bestCards?.includes(c)}
                  handRank={rankOf(c)}
                  hit={settled && bestCards && self.seat !== winner.seat ? undefined : hit}
                />
              ))}
            </div>
            {v.actor === v.me && (
              <TurnFuse
                key={v.turn}
                deadline={v.localDeadline}
                duration={v.rules.seconds * 1000}
                paused={turnPending}
              />
            )}
          </div>
          {(!done || v.canShowHand !== undefined) && (
            <div className="my-state">
              {!done && (self.status === 'waiting' ? <span>待入座</span> : <Wager player={self} showCheck={v.actor !== v.me} />)}
              {v.canShowHand !== undefined && (
                <button
                  type="button"
                  className={'show-hand' + (settled && v.canClaimSevenTwo ? ' seven-two-claim' : '')}
                  data-sound="flip"
                  disabled={!v.canShowHand || showHandPending}
                  data-pending={showHandPending || undefined}
                  data-slow={pending.slow('showHand') || undefined}
                  title={
                    settled && v.canClaimSevenTwo
                      ? `亮出 7-2，向每位参与本手的玩家领取 ${v.rules.sevenTwoBounty} BB 赏金`
                      : v.canShowHand
                        ? '向全桌公开两张底牌，本手内无法收回'
                        : '两张底牌已向全桌公开'
                  }
                  onClick={() => send({ op: 'showHand', hand: v.hand })}
                >
                  {settled && v.canClaimSevenTwo ? <Sparkles aria-hidden="true" /> : <Eye aria-hidden="true" />}
                  {settled && v.canClaimSevenTwo ? '亮 7-2 领赏' : v.canShowHand ? '亮牌' : '已亮牌'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      {v.peekRequests && v.peekRequests.length > 0 && (
        <PeekRequestDock requests={v.peekRequests} send={send} pending={pending} />
      )}
      {(v.jokerNotice || v.jokerPrivate) && (
        <div
          className="joker-feedback"
          role="status"
          key={JSON.stringify([v.jokerNotice, v.jokerPrivate])}
        >
          <Sparkles aria-hidden="true" />
          {v.jokerNotice && <span>{v.jokerNotice}</span>}
          {v.jokerPrivate && <strong>仅自己可见 · {v.jokerPrivate}</strong>}
        </div>
      )}
      {showPotList ? (
        <div className="action-stack result-actions">
          <PotResults
            v={v}
            selection={winner.seat === undefined ? undefined : { pot: winner.pot, seat: winner.seat }}
            select={(pot, seat) => setSelection({ hand: v.hand, pot, seat })}
          />
          {actions}
        </div>
      ) : actions}
    </main>
  )
}
