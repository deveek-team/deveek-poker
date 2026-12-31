import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { flushSync, preload } from 'react-dom'
import { Bot, Dices, Eye, Flame, Gift, Skull, Sparkles, WifiOff, Zap } from 'lucide-react'
import { gsap } from 'gsap'
import { botStyle } from '@deveek/poker-engine/bots'
import { CHALLENGE_BOT_PERSONAS } from '@deveek/poker-engine/challenge'
import {
  DEFAULT_JOKER,
  HAND_NAMES,
  JOKER_SKILLS,
  SUIT_GLYPH,
  TABLE_TIMING_MS,
  jokerOf,
  rankLabel,
  type Card,
  type ChallengeJokerId,
  type PeekRequest,
  type PlayerView,
  type PokerAction,
  type Snapshot,
  type SuperHandState,
} from '@deveek/protocol'
import { Avatar, Face, fmt, delta, Modal } from './common'
import { CardBack } from './PlayingCard'
import { GAP_SECONDS, revealBoard, settleBoardDom } from './board-reveal'
import { useCountdownWarning } from './countdown'
import type { TableMusic } from './music-tracks'
import { TurnFuse } from './TurnFuse'
import { Actions } from './Actions'
import { SessionSummary } from './History'
import { EffectLogPanel } from './EffectLogPanel'
import { boardSlots } from './table-cues'
import { BackCue, BurnedSlot, CardCue, CueCaption, CueContext, preloadTableCues, SeatCue, SwapFlight, useTableCues } from './TableCues'
import { PracticeOutcome } from './PracticeOutcome'
import { ChallengeStageOverlay, ChallengeTableHud, ChallengeTableLeftTray } from './ChallengeViews'
import type { ChallengeTableOps } from './challenge'
import { tipEvents } from './Tooltip'
import {
  buildChallengeEnemyTip,
  buildChallengeSquadSummaryTip,
  buildConceptTip,
  buildGildedCardTip,
  buildSkillJokerSupplementTip,
  buildSkillJokerTip,
} from './tooltip-builders'
import { MyChips } from './Rebuy'
import { ChipStack, SquidDebtBadge, SquidStack } from './ChipStack'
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

function DealerSeal({ staticView }: { staticView?: boolean }) {
  const clipId = useId()
  return (
    <svg
      className={'dealer-seal' + (staticView ? ' is-static' : '')}
      viewBox="0 0 26 26"
      role="img"
      aria-label="庄家"
      shapeRendering="crispEdges"
    >
      <title>庄家</title>
      <defs>
        <clipPath id={clipId}>
          <rect x="3" y="3" width="20" height="20" />
        </clipPath>
      </defs>
      <g className="dealer-seal-core">
        <g fill="#1c060e">
          <rect x="9" y="1" width="8" height="24" />
          <rect x="6" y="2" width="14" height="22" />
          <rect x="4" y="4" width="18" height="18" />
          <rect x="2" y="6" width="22" height="14" />
          <rect x="1" y="9" width="24" height="8" />
          <rect x="3" y="5" width="2" height="2" />
          <rect x="21" y="17" width="3" height="3" />
        </g>
        <g fill="#c91c34">
          <rect x="9" y="2" width="8" height="22" />
          <rect x="6" y="3" width="14" height="20" />
          <rect x="4" y="5" width="18" height="16" />
          <rect x="3" y="6" width="20" height="14" />
          <rect x="2" y="9" width="22" height="8" />
          <rect x="21" y="18" width="2" height="1" />
        </g>
        <g fill="#ef4657">
          <rect x="9" y="2" width="8" height="2" />
          <rect x="6" y="3" width="5" height="2" />
          <rect x="4" y="5" width="3" height="3" />
          <rect x="3" y="7" width="2" height="5" />
          <rect x="2" y="9" width="2" height="5" />
        </g>
        <rect x="9" y="3" width="5" height="1" fill="#ff9ca6" />
        <rect x="6" y="4" width="2" height="1" fill="#ff9ca6" />
        <rect x="4" y="6" width="1" height="2" fill="#ff8f9b" />
        <g fill="#7d0d21">
          <rect x="9" y="22" width="8" height="2" />
          <rect x="15" y="21" width="5" height="2" />
          <rect x="19" y="18" width="3" height="3" />
          <rect x="21" y="14" width="2" height="5" />
          <rect x="22" y="12" width="2" height="5" />
        </g>
        <rect x="15" y="23" width="4" height="1" fill="#590817" />
        <g fill="#9e1227">
          <rect x="9" y="5" width="8" height="16" />
          <rect x="7" y="6" width="12" height="14" />
          <rect x="6" y="7" width="14" height="12" />
          <rect x="5" y="9" width="16" height="8" />
        </g>
        <g fill="#5c0818">
          <rect x="9" y="5" width="8" height="1" />
          <rect x="7" y="6" width="3" height="1" />
          <rect x="6" y="7" width="2" height="2" />
          <rect x="5" y="9" width="1" height="6" />
        </g>
        <g fill="#e63748">
          <rect x="10" y="20" width="7" height="1" />
          <rect x="16" y="19" width="3" height="1" />
          <rect x="18" y="17" width="2" height="2" />
          <rect x="20" y="11" width="1" height="6" />
        </g>
        <path d="M10 9h5v1h1v1h1v5h-1v1h-1v1h-5zm2 2v5h2v-1h1v-3h-1v-1z" fill="#540715" fillRule="evenodd" />
        <path d="M9 8h5v1h1v1h1v5h-1v1h-1v1H9zm2 2v5h2v-1h1v-3h-1v-1z" fill="#ffcbd2" fillRule="evenodd" />
        <rect x="9" y="8" width="5" height="1" fill="#fff2f4" />
        <rect x="9" y="9" width="1" height="7" fill="#ffe6ea" />
        <rect x="10" y="16" width="4" height="1" fill="#e6919e" />
        <g clipPath={`url(#${clipId})`}>
          <path className="dealer-seal-sheen" d="M2 14L14 2h3L2 17z" fill="#ffffff" />
        </g>
      </g>
    </svg>
  )
}

function TiltCloud() {
  return (
    <svg
      className="aura-tilt"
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
      <div className="joker-embers">
        <i /><i /><i /><i /><i />
      </div>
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
                总是
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function SeatDetail({ p, v, dealer }: { p: PlayerView; v: ClientSnapshot; dealer: boolean }) {
  const enemy = v.challenge?.enemyPersonas[p.seat]
  const persona = enemy && CHALLENGE_BOT_PERSONAS[enemy.persona]
  const style = p.bot && !v.challenge ? botStyle(p) : undefined
  const blind = p.seat === v.small ? '小盲' : p.seat === v.big ? '大盲' : ''
  let hands = 0, entered = 0, raised = 0
  for (const hand of v.history) {
    const result = hand.players.find(row => row.id === p.id)
    if (!result || result.sideBetOnly) continue
    // Older classic summaries omitted only checks/folds. Other modes had no tracking.
    if (result.preflop === undefined && hand.mode !== 'classic') continue
    hands++
    if (result.preflop) entered++
    if (result.preflop === 'raise') raised++
  }
  return (
    <div className="seat-detail">
      <div className="seat-detail-art">
        <Avatar id={p.joker} />
        {dealer && <DealerSeal staticView />}
      </div>
      <div className="seat-summary">
        <div className="seat-identity">
          <strong>{jokerOf(p.joker).name}</strong>
          <span>{persona?.label ?? style?.label ?? blind}</span>
        </div>
        {(persona || style) && <p>{persona?.tip ?? style?.summary}</p>}
        {p.seat === v.me && <div>剩余筹码 <b className="seat-balance">{fmt(p.chips)}</b></div>}
        {(p.handsPlayed > 0 || p.sessionNet !== 0) && (
          <div className="seat-session">
            <span>本桌 <b>{fmt(p.handsPlayed)}</b> 手</span>
            <span>盈亏 <b className={p.sessionNet > 0 ? 'up' : p.sessionNet < 0 ? 'down' : ''}>{delta(p.sessionNet)}</b></span>
          </div>
        )}
      </div>
      {hands > 0 && (
        <div className="seat-rates" role="group" aria-label="近期牌风">
          <span>近 <b>{hands}</b> 手</span>
          <span>主动入池 <b>{Math.round(100 * entered / hands)}%</b></span>
          <span>翻前加注 <b>{Math.round(100 * raised / hands)}%</b></span>
        </div>
      )}
    </div>
  )
}

function Seat({
  p, v, send, pending, openRebuy, motion, settling, fireEnding, bestCards, hit, runoutEquity,
}: {
  p: PlayerView
  v: ClientSnapshot
  send: Send
  pending: PendingTracker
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
  const prevPeeked = useRef({ hand: v.hand, peeked: Boolean(p.peeked) })
  useLayoutEffect(() => {
    if (!motion || p.lastMove?.turn !== displayedTurn.current) {
      setEffect(motion ? p.lastMove : undefined)
      displayedTurn.current = p.lastMove?.turn
    }
  }, [motion, p.lastMove])
  useLayoutEffect(() => {
    const last = prevPeeked.current
    const nowPeeked = Boolean(p.peeked)
    if (last.hand === v.hand && !last.peeked && nowPeeked) {
      play('flip', 1.04, 0.85)
    }
    prevPeeked.current = { hand: v.hand, peeked: nowPeeked }
  }, [v.hand, p.peeked])
  useEffect(() => {
    if (settling || v.actor === v.me) setInspect(false)
    if (settling) setGiftHand(undefined)
  }, [settling, v.actor, v.me])
  const acting = v.actor === p.seat,
    done = v.phase === 'result'
  const heat = !done || settling ? p.heat : undefined
  const fire = motion && heat === 'allin' ? (effect?.kind === 'allin' ? 'ignite' : 'burn') : fireEnding
  const dealer = p.status !== 'waiting' && v.dealer === p.seat
  const eliminated = Boolean(p.eliminated)
  const status = !p.online
    ? '离线'
    : p.away
      ? '暂离'
      : eliminated
        ? '已淘汰'
        : p.status === 'waiting'
          ? '待入座'
          : p.status === 'folded'
            ? '弃牌'
            : p.status === 'allin'
              ? '全下'
              : ''
  const postedBlind = p.last.startsWith('小盲 ') || p.last.startsWith('大盲 ')
  const showdown = done && p.rank !== undefined && p.status !== 'folded'
  // Only flip opponent cards face-up for normal poker reveals (showdown, voluntary full 亮牌, or approved spectator peek).
  const holeCount = p.holeCount ?? 2
  const revealed = !own && p.cards.length === holeCount && Boolean(p.handRevealed || showdown || p.peeked)
  const backs = !own && !revealed && Array.from({ length: holeCount }, (_, i) =>
    <CardBack key={i} className="card back opp-mini-back" />)
  const hasHiddenHand = !own && !revealed && (p.status === 'playing' || p.status === 'allin')
  const canClickOppPeek = !own && !settling && (p.peekState === 'canRequest' || p.peekState === 'canInstant')
  const peekReqPending = pending.has('requestPeek:' + p.id)
  const streakCount = p.winStreak ?? 0
  const foilTier = streakCount >= 3 ? 'blazing' : p.leader ? 'leader' : undefined
  const showBlazeEmbers = foilTier === 'blazing' && heat !== 'allin'
  const badge = !runoutEquity && (!done || p.away || eliminated) && !own && !acting && status && status !== '弃牌' && (
    <span className={'last' + (eliminated ? ' is-eliminated' : '')}>
      {status}
    </span>
  )
  const auraSummary = [
    p.leader && '筹码第一（金箔）',
    streakCount >= 3 && `${streakCount} 连胜（鎏金炽燃）`,
    p.aura === 'tilt' && '刚遭重创 · 上头中',
  ].filter(Boolean).join(' · ')
  const seatTip =
    v.rules.mode === 'skills'
      ? () =>
          buildSkillJokerTip(p.joker, {
            playerName: own ? '我' : p.name,
            wait: p.jokerWait,
            readyNow: own && Boolean(v.skill),
            contextNote: own
              ? p.jokerWait
                ? `技能冷却中，还需 ${p.jokerWait} 手恢复。`
                : v.skill
                  ? '当前满足发动条件，点底栏紫色技能按钮即可发动。'
                  : '已就绪，在满足对应街次与下注条件时可发动。'
              : undefined,
          })
      : v.challenge
        ? own
          ? () => buildChallengeSquadSummaryTip(v.challenge!)
          : v.challenge.enemyPersonas[p.seat]
            ? () => {
                const ep = v.challenge!.enemyPersonas[p.seat]
                return buildChallengeEnemyTip({
                  name: p.name,
                  persona: ep.persona,
                  isBoss: ep.isBoss,
                  bossTitle: ep.isBoss ? v.challenge!.bossTitle : undefined,
                  bossPowerText: ep.isBoss ? v.challenge!.bossPowerText : undefined,
                  bossActiveRule: ep.isBoss ? v.challenge!.bossActiveRule : undefined,
                })
              }
            : undefined
        : undefined
  const profile = {
    type: 'button' as const,
    'aria-label': '查看 ' + p.name,
    'aria-description': [
      canTarget && '可丢道具',
      p.peekState === 'canRequest' && '可点击手牌申请查看',
      p.peekState === 'canInstant' && '可点击手牌直接翻开',
      dealer && '庄家',
      acting && '当前行动',
      auraSummary,
      !done && (status || (!acting && !postedBlind && p.last)),
      done ? p.won > 0 && '本手赢得 ' + fmt(p.won) : '本轮已押 ' + fmt(p.bet),
      '剩余筹码 ' + fmt(p.chips),
    ].filter(Boolean).join('，'),
    'aria-disabled': settling || undefined,
    onClick: () => !settling && setInspect(true),
    ...(seatTip ? tipEvents(seatTip) : { title: p.name + ' · ' + jokerOf(p.joker).name }),
  }
  // Keep portrait profile and direct card-peek / chip controls as sibling buttons (never nested).
  const Hand = own ? 'button' : 'div'
  const PortraitWrap = own ? 'div' : 'button'
  return (
    <>
      <div
        className={[
          'player',
          own ? 'my-profile' : 'seat',
          p.status,
          eliminated ? 'eliminated' : '',
          p.won ? 'won' : '',
        ].filter(Boolean).join(' ')}
        data-seat={p.seat}
        data-player-id={p.id}
        data-aura={p.aura}
        data-leader={p.leader ? 'true' : undefined}
        onClick={!own ? (e) => {
          if (!settling && !(e.target as HTMLElement).closest('button')) setInspect(true)
        } : undefined}
      >
        <Hand className="seat-hand" {...(own && profile)}>
          <PortraitWrap className={own ? 'portrait-wrap' : 'seat-portrait-btn'} {...(!own && profile)}>
            <div className="portrait" data-foil={foilTier}>
              {heat && <JokerHeat key={'heat-' + v.hand} heat={heat} />}
              <div className="joker-art" data-action={effect?.kind} key={'art-' + (effect?.turn ?? 'idle')}>
                {foilTier === 'blazing' && (
                  <div className="foil-track foil-track-back" aria-hidden="true">
                    <div className="foil-halo" />
                  </div>
                )}
                <Avatar id={p.joker} />
                {fire ? <JokerAction kind="allin" fire={fire} /> :
                  effect && effect.kind !== 'allin' && <JokerAction kind={effect.kind} />}
                {foilTier && (
                  <div className="foil-track foil-track-front" aria-hidden="true">
                    <div className="joker-foil" data-tier={foilTier} />
                    {foilTier === 'blazing' && <div className="foil-rim" />}
                    <div className="foil-sparkles" data-tier={foilTier}>
                      <i className="sp sp1" /><i className="sp sp2" />
                      {foilTier === 'blazing' && (
                        <>
                          <i className="sp sp3" /><i className="sp sp4" />
                          <i className="sp sp5" /><i className="sp sp6" />
                        </>
                      )}
                    </div>
                    {showBlazeEmbers && (
                      <div className="foil-embers">
                        <i /><i /><i /><i /><i /><i />
                      </div>
                    )}
                  </div>
                )}
              </div>
              {badge}
              {runoutEquity && <RunoutEquityBadge pct={runoutEquity.pct} outs={runoutEquity.outs} />}
              {p.aura === 'tilt' && <TiltCloud />}
              {dealer && <DealerSeal key={'dealer-' + v.hand} />}
              <PlayerSpeechBubble p={p} v={v} motion={motion} />
              <SeatCue seat={p.seat} />
            </div>
          </PortraitWrap>
          {!own && (
            <div className="seat-cards-slot" data-count={holeCount}>
              {hasHiddenHand && (
                canClickOppPeek ? (
                  <button
                    type="button"
                    className={'opp-backs can-peek' + (p.peekState === 'canInstant' ? ' is-instant' : '')}
                    disabled={peekReqPending}
                    data-sound="none"
                    data-peek-state={p.peekState}
                    data-pending={peekReqPending || undefined}
                    aria-label={
                      p.peekState === 'canInstant'
                        ? `直接查看 ${p.name} 的手牌`
                        : `申请查看 ${p.name} 的手牌`
                    }
                    title={
                      p.peekState === 'canInstant'
                        ? '对方已设总是同意，点击直接翻开手牌（本手将不可对赌）'
                        : '点击申请查看对方手牌（本手将不可对赌）'
                    }
                    onClick={() => {
                      if (p.peekState === 'canRequest') play('pop', 1.05, 0.72)
                      send({ op: 'requestPeek', hand: v.hand, to: p.id })
                    }}
                  >
                    {backs}
                  </button>
                ) : (
                  <div
                    className={
                      'opp-backs'
                      + (p.peekState === 'pending' ? ' is-pending' : '')
                      + (p.peekState === 'rejected' ? ' is-rejected' : '')
                    }
                    data-peek-state={p.peekState}
                    aria-hidden={!p.peekState || p.peekState === 'lockedByBet' ? true : undefined}
                  >
                    {backs}
                    {p.peekState === 'rejected' && (
                      <span className="opp-peek-status is-rejected" role="status">已拒</span>
                    )}
                  </div>
                )
              )}
              {hasHiddenHand && <BackCue seat={p.seat} />}
              {revealed && (
                <div
                  className={'reveal' + (p.peeked ? ' is-peeked' : '') + (runoutEquity ? ' runout-reveal' : '')}
                  data-count={p.cards.length}
                  role="group"
                  aria-label={p.peeked ? '已获准观牌' : showdown ? '摊牌' : '已亮底牌'}
                >
                  {p.cards.map((c, idx) => (
                    <Face key={`${c}-${idx}`} card={c} best={bestCards?.includes(c)} hit={hit} />
                  ))}
                </div>
              )}
            </div>
          )}
          {!own && acting && (
            <TurnFuse key={v.turn} motion={motion} deadline={v.localDeadline} duration={p.bot ? undefined : v.rules.seconds * 1000} />
          )}
        </Hand>
        <div className="player-data">
          <div className="player-name" title={p.name}>
            {!p.online ? <WifiOff /> : p.bot ? <Bot /> : null}
            {own ? '我' : p.name}
          </div>
          {own ? <MyChips v={v} chips={p.chips} squids={p.squids} send={send} open={openRebuy} /> : (
            <div className="balance chip-balance">
              {Boolean(p.squids) && <SquidStack count={p.squids!} />}
              <ChipStack amount={p.chips} />
              {fmt(p.chips)}
            </div>
          )}
          <SquidDebtBadge debt={p.squidDebt} />
          {!own && (
            <div className="seat-wager-slot">
              {!done && p.status !== 'waiting' && <Wager player={p} showCheck={!acting} />}
            </div>
          )}
        </div>
      </div>
      {inspect && !settling && (
        <Modal title={p.name} close={() => setInspect(false)} small className="seat-dialog">
          {canTarget && <ThrowMenu v={v} to={p.id} send={send} close={() => setInspect(false)} />}
          {own && !v.draft && <EmoteMenu v={v} send={send} close={() => setInspect(false)} />}
          {p.peekState && (
            <div className="peek-modal-control">
              {p.peekState === 'canRequest' || p.peekState === 'canInstant' ? (
                <button
                  type="button"
                  className={'block ' + (p.peekState === 'canInstant' ? 'green' : 'blue')}
                  onClick={() => {
                    setInspect(false)
                    send({ op: 'requestPeek', hand: v.hand, to: p.id })
                  }}
                >
                  <Eye /> {p.peekState === 'canInstant' ? '直接看牌（总是同意）' : '申请查看手牌'}
                </button>
              ) : (
                <span className={'peek-modal-note is-' + p.peekState}>
                  <Eye aria-hidden="true" />
                  {p.peekState === 'lockedByBet'
                    ? '已参与本手外围对赌，不可再看牌'
                    : p.peekState === 'pending'
                      ? '已发送看牌申请，等待对方同意…'
                      : p.peekState === 'rejected'
                        ? '对方本手已拒绝看牌申请'
                        : p.peekState === 'always'
                          ? '对方已设总是同意'
                          : '已获准查看对方本手手牌'}
                </span>
              )}
            </div>
          )}
          {p.peekAlwaysGranted && (
            <div className="field-row peek-always-row">
              <span>已设总是允许对方看牌</span>
              <button
                type="button"
                className="peek-revoke"
                onClick={() => send({ op: 'revokePeekAlways', viewerId: p.id })}
              >
                取消总是
              </button>
            </div>
          )}
          <SeatDetail p={p} v={v} dealer={dealer} />
          {v.rules.mode === 'skills' && p.joker !== DEFAULT_JOKER && (
            <div
              className="joker-detail"
              {...tipEvents(() => buildSkillJokerSupplementTip(p.joker))}
            >
              <strong>
                {JOKER_SKILLS[p.joker].name}（{JOKER_SKILLS[p.joker].tag} · {JOKER_SKILLS[p.joker].cooldown}手） ·{' '}
                {p.jokerWait ? `${p.jokerWait} 手后恢复` : '已就绪'}
              </strong>
              <span>{JOKER_SKILLS[p.joker].text}</span>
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

function SuperStateHud({
  state,
  players,
}: {
  state: SuperHandState
  players: readonly PlayerView[]
}) {
  const cardStr = (c: Card) => `${rankLabel(c)}${SUIT_GLYPH[c[1]]}`
  const hookedName =
    state.hookedSeat !== undefined
      ? players.find((p) => p.seat === state.hookedSeat)?.name
      : undefined
  return (
    <div className="super-hud-lane" aria-label="超级模式本手状态">
      {state.tableEvent && (
        <span
          className="super-hud-pill"
          data-tone="gold"
          {...tipEvents(
            () =>
              buildConceptTip('super_events', {
                title: `⚡ 异象 · ${state.tableEvent!.name}`,
                badge: '本手异象',
                body: state.tableEvent!.text,
              }),
            'bottom',
          )}
        >
          ⚡ {state.tableEvent.name}
        </span>
      )}
      {state.lowball && (
        <span
          className="super-hud-pill"
          data-tone="purple"
          {...tipEvents(() => buildConceptTip('lowball_flip'), 'bottom')}
        >
          🔄 倒置比小
        </span>
      )}
      {state.dualRiver && (
        <span
          className="super-hud-pill"
          data-tone="blue"
          {...tipEvents(() => buildConceptTip('dual_river'), 'bottom')}
        >
          🌊 双河跑马
        </span>
      )}
      {state.shortMade && (
        <span
          className="super-hud-pill"
          data-tone="purple"
          {...tipEvents(
            () =>
              buildConceptTip('super_mode', {
                title: '✦ 四牌成神生效',
                badge: '规则改写',
                body: '本手 4 张同花即成同花、4 张连张即成顺子（含 4 张同花顺）！',
              }),
            'bottom',
          )}
        >
          ✦ 4牌同花/顺
        </span>
      )}
      {state.exclusiveCard && (
        <span
          className="super-hud-pill"
          data-tone="gold"
          {...tipEvents(
            () =>
              buildConceptTip('exclusive_board', {
                title: `🌑 独享暗公牌 · ${cardStr(state.exclusiveCard!)}`,
                badge: '仅自己可见',
              }),
            'bottom',
          )}
        >
          🌑 独享 {cardStr(state.exclusiveCard)}
        </span>
      )}
      {state.stashedCard && (
        <span
          className="super-hud-pill"
          data-tone="gold"
          {...tipEvents(
            () =>
              buildConceptTip('stash_card', {
                title: `🍯 袖口藏牌 · ${cardStr(state.stashedCard!)}`,
                badge: '下局带入',
              }),
            'bottom',
          )}
        >
          🍯 下局带入 {cardStr(state.stashedCard)}
        </span>
      )}
      {state.insured && (
        <span
          className="super-hud-pill"
          data-tone="green"
          {...tipEvents(() => buildConceptTip('arcade_shield'), 'bottom')}
        >
          🛡 复活币 50%
        </span>
      )}
      {hookedName && (
        <span
          className="super-hud-pill"
          data-tone="red"
          {...tipEvents(() => buildConceptTip('hook_enemy'), 'bottom')}
        >
          🪝 套牢 {hookedName}
        </span>
      )}
    </div>
  )
}

export function Table({ v, send, pending = emptyPending, motion, openRebuy, leavePractice, restartPractice, coach, challengeOps, challengeDeck, effectLogOpen = false, onCloseEffectLog, onMusicChange, onRankChange, summaryDismissed, onCloseSummary }: {
  v: ClientSnapshot
  send: Send
  pending?: PendingTracker
  motion: boolean
  openRebuy: () => void
  leavePractice: () => void
  restartPractice?: () => void
  coach?: PracticeCoach
  challengeOps?: ChallengeTableOps
  challengeDeck?: readonly Card[]
  effectLogOpen?: boolean
  onCloseEffectLog?: () => void
  summaryDismissed: boolean
  onCloseSummary: () => void
  onMusicChange: (music?: TableMusic) => void
  onRankChange: (rank: FeltTheme) => void
}) {
  const done = v.phase === 'result'
  const turnPending = pending.has('turn')
  const showHandPending = pending.has('showHand')
  const [closingPeeks, setClosingPeeks] = useState<number[]>([])
  const [quickSkillReq, setQuickSkillReq] = useState<{ id: ChallengeJokerId; seq: number }>()
  const [hudInspectTrigger, setHudInspectTrigger] = useState(0)
  useCountdownWarning(v.turn, !v.challenge && v.actor === v.me && v.deadline > 0 && !turnPending ? v.localDeadline : undefined)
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
  const [paidOut, setPaidOut] = useState(enteredOnResult)
  useEffect(() => {
    if (!settled || !motion) return
    const timer = window.setTimeout(() => setPaidOut(v.hand), TABLE_TIMING_MS.settlement)
    return () => clearTimeout(timer)
  }, [settled, motion, v.hand])
  const showSummary = settled && v.settleAfterHand && !summaryDismissed
  useEffect(() => { preloadHandEffects(); preloadTableCues() }, [])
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
  const practiceOutcome = settled && !v.code ? v.practiceOutcome : undefined
  const challengeOutcome = settled && !v.code ? v.challenge?.stageOutcome : undefined
  const anyOutcome = practiceOutcome ?? (challengeOutcome ? (challengeOutcome === 'cleared' || challengeOutcome === 'run_won' ? 'win' : 'loss') : undefined)
  const allIn = hasAllIn && (!settled || (Boolean(bestCards?.length) && !anyOutcome))
  const index = v.players.findIndex((q) => q.seat === v.me)
  const self = v.players[index]
  // Keep the previous street until the combination is visible.
  const visibleHand = pendingRunout ?? (motion ? beforeReveal : undefined) ?? v
  const cues = useTableCues(visibleHand)
  const slots = boardSlots(v)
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
    : anyOutcome
      ? undefined
      : showdownRank > 0
        ? (`rank-music-${Math.min(9, showdownRank)}` as const)
        : !settled && handRank > 0
          ? (`rank-music-${Math.min(9, handRank)}` as const)
          : undefined
  useLayoutEffect(() => onMusicChange(music), [music, onMusicChange])
  const felt: FeltTheme = allIn
    ? 'all-in'
    : anyOutcome === 'win'
      ? 9
      : anyOutcome === 'loss'
        ? -1
        : shownRank > 0
          ? shownRank
          : -1
  useLayoutEffect(() => onRankChange(felt), [felt, onRankChange])
  useLayoutEffect(() => () => onRankChange(-1), [onRankChange])
  useLayoutEffect(() => () => onMusicChange(undefined), [onMusicChange])
  const [outcomeReady, setOutcomeReady] = useState(false)
  const [outcomeDismissed, setOutcomeDismissed] = useState(false)
  const outcomeSoundPlayed = useRef(false)
  useEffect(() => {
    if (!anyOutcome) {
      setOutcomeReady(false)
      return
    }
    if (!motion) {
      setOutcomeReady(true)
      return
    }
    const delay = anyOutcome === 'win' ? 1050 : 900
    const id = window.setTimeout(() => setOutcomeReady(true), delay)
    return () => clearTimeout(id)
  }, [anyOutcome, motion])
  useEffect(() => {
    if (outcomeReady && anyOutcome && !outcomeSoundPlayed.current) {
      outcomeSoundPlayed.current = true
      play(anyOutcome === 'win' ? 'victory' : 'defeat')
    }
  }, [outcomeReady, anyOutcome])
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
    const runoutContender = Boolean(pendingRunout && activeEquityStage && stagePct !== undefined && p.cards.length >= 2)
    const prevSeat = pendingRunout?.players.find((q) => q.id === p.id)
    return (
      <Seat
        p={pendingRunout ? {
          ...p,
          cards: runoutContender ? p.cards : (prevSeat?.cards ?? []),
          chips: p.chips - p.won - (p.bountyNet ?? 0) - (p.squidNet ?? 0) - (p.sideBetNet ?? 0),
          won: 0,
          bountyNet: undefined,
          squidNet: undefined,
          sideBetNet: undefined,
          squids: prevSeat?.squids,
          squidDebt: prevSeat?.squidDebt,
          rank: undefined,
          leader: prevSeat?.leader,
          aura: prevSeat?.aura,
          winStreak: prevSeat?.winStreak,
          eliminated: prevSeat?.eliminated,
        } : p}
        v={v}
        send={send}
        pending={pending}
        openRebuy={openRebuy}
        motion={motion}
        settling={settling}
        fireEnding={motion && settled && v.hand !== enteredOnResult && p.heat === 'allin'
          ? quenched.includes(p) ? 'quench' : 'fade'
          : undefined}
        bestCards={p.seat === winner.seat ? bestCards : undefined}
        hit={p.seat === winner.seat ? hit : undefined}
        runoutEquity={seatRunoutEquity}
        key={'seat-' + p.id}
      />
    )
  }
  const board = useRef<HTMLDivElement>(null)
  const rail = useRef<HTMLDivElement>(null)
  useGiftEffects(rail, v, motion)
  const effects = useRef<gsap.Context | undefined>(undefined)
  const paidHand = useRef(done ? v.hand : -1)
  const paidBountyHand = useRef(done && v.bounty ? v.hand : -1)
  const paidSquidHand = useRef(done && v.squidSettlement ? v.hand : -1)
  const paidRepayId = useRef(v.squidRepayment?.id ?? 0)
  const highlightedHand = useRef(done && v.highlight ? v.hand : -1)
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
    if (settled && v.highlight && highlightedHand.current !== v.hand) {
      highlightedHand.current = v.hand
      if (v.highlight.kind === 'riverKill') play('boom', 1.08, 0.85)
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
    if (!settled || !v.squidSettlement || paidSquidHand.current === v.hand) return
    paidSquidHand.current = v.hand
    const root = rail.current
    if (!root || v.squidSettlement.totalPaid <= 0) return
    const loserBal = chipBalance(root, v.squidSettlement.loserId)
    if (!loserBal) return
    if (!motion) {
      playChipTransferSound()
      return
    }
    const origin = root.getBoundingClientRect()
    const fromRect = chipAnchorRect(loserBal)
    for (const tr of v.squidSettlement.transfers) {
      if (tr.paid <= 0) continue
      const toBal = chipBalance(root, tr.toId)
      if (!toBal) continue
      flyChips(root, fromRect, chipAnchorRect(toBal), 'gift', tr.paid, 0.2, origin)
    }
  }, [settled, v.hand, v.squidSettlement, motion])
  useLayoutEffect(() => {
    const rep = v.squidRepayment
    if (!rep || rep.id <= paidRepayId.current) return
    paidRepayId.current = rep.id
    const root = rail.current
    if (!root) return
    const fromBal = chipBalance(root, rep.fromId)
    if (!fromBal) return
    const deltas: ChipDeltaItem[] = [{ balance: fromBal, amount: -rep.total }]
    if (!motion) {
      playChipTransferSound()
      for (const tr of rep.transfers) {
        const toBal = chipBalance(root, tr.toId)
        if (toBal) deltas.push({ balance: toBal, amount: tr.amount })
      }
      showChipDeltas(root, deltas, false)
      return
    }
    const origin = root.getBoundingClientRect()
    const fromRect = chipAnchorRect(fromBal)
    for (const tr of rep.transfers) {
      const toBal = chipBalance(root, tr.toId)
      if (!toBal) continue
      const arrival = flyChips(root, fromRect, chipAnchorRect(toBal), 'gift', tr.amount, 0.05, origin)
      deltas.push({ balance: toBal, amount: tr.amount, delay: arrival })
    }
    showChipDeltas(root, deltas, true)
  }, [v.squidRepayment, motion])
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
    settleBoardDom(board.current)
    const alreadyFaceUp = new Set(
      (runout.boardPeeks ?? [])
        .map((pk) => pk.slot)
        .filter((slot) => slot >= runout.board.length && slot < v.board.length),
    )
    const sequence = revealBoard(board.current!, runout.board.length, v.revealStyle ?? 'slam', v.board, {
      onStreet: (count) => setRunoutBoard(count),
      alreadyFaceUp,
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
  const previous = useRef({ hand: -1, count: 0, turn: -1, peeks: [] as number[] })
  const latestMove = v.players.reduce<PlayerView['lastMove']>(
    (latest, p) => p.lastMove && (!latest || p.lastMove.turn > latest.turn) ? p.lastMove : latest,
    undefined,
  )
  const actionKind = latestMove?.kind
  const actionTurn = latestMove?.turn
  const peekSignature = (v.boardPeeks ?? []).map((pk) => `${pk.slot}:${pk.startedAt}`).join(',')
  useLayoutEffect(() => {
    const last = previous.current
    const fresh = last.hand !== v.hand
    const n = fresh ? 0 : last.count
    const currentPeekSlots: number[] = (v.boardPeeks ?? []).map((pk) => pk.slot)
    const advanced = last.turn !== v.turn
    const action = !fresh && advanced && actionKind && actionTurn !== undefined && actionTurn >= last.turn
    if (!motion || fresh || v.board.length < n) {
      boardReveal.current?.kill()
      boardReveal.current = undefined
      settleBoardDom(board.current)
      setBeforeReveal(undefined)
      if (fresh) setClosingPeeks([])
    }
    // Flip-back visual feedback when a private 1s board peek expires on an unrevealed slot.
    if (!fresh && motion) {
      const expired = last.peeks.filter((slot) => slot >= v.board.length && !currentPeekSlots.includes(slot))
      if (expired.length) {
        play('flip', 0.9, 0.45)
        setClosingPeeks((prev) => Array.from(new Set([...prev, ...expired])))
        window.setTimeout(() => {
          setClosingPeeks((prev) => prev.filter((slot) => !expired.includes(slot)))
        }, 220)
      }
    }
    if (!done && (fresh || (!motion && n !== v.board.length))) {
      if (fresh || !n) play('deal')
      else play('flip', 1, 0.492)
    }
    if (action) play(actionKind)
    if (motion && !done && !fresh && v.board.length > n) {
      boardReveal.current?.kill()
      settleBoardDom(board.current)
      let index = v.board.length - 1
      if (n === 0 && v.board.length === 3 && self.rank && v.ownBestCards) {
        // A pocket pair is already complete when the first flop card turns over.
        const cards = madeCards(HAND_NAMES.indexOf(self.rank), v.ownBestCards)
        index = Math.max(0, ...cards.map(card => v.board.indexOf(card)))
      }
      const alreadyFaceUp = new Set(last.peeks.filter((slot) => slot >= n && slot < v.board.length))
      const seq = revealBoard(board.current!, n, v.revealStyle ?? 'slam', v.board, {
        alreadyFaceUp,
        cue: {
          index,
          reveal() {
            if (previous.current.count !== v.board.length) return
            // Commit the cards and start music within GSAP's reveal frame.
            flushSync(() => setBeforeReveal(undefined))
          },
        },
      })
      seq.eventCallback('onComplete', () => {
        if (boardReveal.current === seq) boardReveal.current = undefined
        settleBoardDom(board.current)
      })
      boardReveal.current = seq
    }
    previous.current = { hand: v.hand, count: v.board.length, turn: v.turn, peeks: currentPeekSlots }
  }, [v.hand, v.board.length, v.turn, motion, done, actionKind, actionTurn, peekSignature, v.revealStyle])
  useEffect(() => () => {
    boardReveal.current?.kill()
    boardReveal.current = undefined
  }, [])
  const actions = (
    <Actions
      key={v.hand + '-' + v.turn}
      motion={motion}
      v={v}
      settling={settling}
      send={send}
      pending={pending}
      leavePractice={leavePractice}
      restartPractice={restartPractice}
      coach={coach}
      challengeOps={challengeOps}
      quickSkillReq={quickSkillReq}
    />
  )
  const activeHighlight = settled && v.hand !== enteredOnResult ? v.highlight : settled ? v.highlight : undefined
  const latestHandPlayers = settled ? v.history[0]?.players : undefined
  const newlyEliminated = settled && !v.code && !practiceOutcome && latestHandPlayers
    ? v.players.filter((p) => p.bot && p.eliminated && latestHandPlayers.some((h) => h.id === p.id))
    : []
  const remainingBots = newlyEliminated.length
    ? v.players.filter((p) => p.bot && !p.eliminated).length
    : 0
  return (
    <main
      className={[
        'game', count <= 2 && 'few', count >= 7 && 'many', bestCards?.length && 'showdown',
      ].filter(Boolean).join(' ')}
      data-hand={v.hand}
      data-mode={v.challenge ? 'challenge' : v.rules.mode}
      data-settling={settling || undefined}
      data-highlight={settled && v.hand !== enteredOnResult ? v.highlight?.kind : undefined}
    >
      <CueContext.Provider value={cues}>
      <div className="rail" ref={rail}>
        <SwapFlight motion={motion} />
        <div className="north">{top.map(seat)}</div>
        <div className="west">{left.map(seat)}</div>
        <div className="east">{right.map(seat)}</div>
        <div className="community">
          <div className="table-score">
            <div
              className="table-score-slot is-left"
              inert={settling}
              style={settling ? { visibility: 'hidden' } : undefined}
            >
              {!settled && v.sideBets && v.sideBets.length > 0 && (
                <span className="info-pill sidebet-live-pill">
                  <Dices aria-hidden="true" />
                  外围池 <b>{fmt(v.sideBets.reduce((s, b) => s + b.amount, 0))}</b>
                </span>
              )}
            </div>
            <div className="pot">
              <span role="img" aria-label="底池"><ChipStack amount={v.amount} /></span>
              <strong key={v.amount} data-impact={actionKind}>{fmt(v.amount)}</strong>
            </div>
            <div
              className="table-score-slot is-right"
              inert={settling}
              style={settling ? { visibility: 'hidden' } : undefined}
            >
              {!settled && <RoundBets key={settling ? 'runout' : 'live'} v={pendingRunout ?? v} />}
            </div>
          </div>
          <div
            className="board"
            ref={board}
            data-reveal-style={v.revealStyle ?? 'slam'}
            data-count={slots.length}
          >
            {slots.map((i, position) => {
              if (typeof i !== 'number') return <BurnedSlot entry={i} key={position} />
              const official = v.board[i]
              const peek = !official ? v.boardPeeks?.find((pk) => pk.slot === i) : undefined
              const displayCard = official ?? peek?.card
              const state = official ? 'revealed' : peek ? 'peeked' : 'hidden'
              const maxPeekSlot =
                v.phase === 'flop'
                  ? Math.min(5, v.board.length + 2)
                  : v.phase === 'turn'
                    ? Math.min(5, v.board.length + 1)
                    : 5
              const canClickPeek = i < maxPeekSlot && state === 'hidden' && !settling && Boolean(v.canPeekBoard)
              const peekPending = pending.has('peekBoard:' + i)
              const isClosing = state === 'hidden' && closingPeeks.includes(i)
              return (
                <div className={position === 4 ? 'board-slot river-slot' : 'board-slot'} key={position}>
                  <div
                    className={
                      'board-card'
                      + (state === 'peeked' ? ' is-peeked' : '')
                      + (isClosing ? ' peek-closing' : '')
                      + (canClickPeek ? ' can-peek' : '')
                    }
                    data-state={state}
                    data-slot={i}
                    key={v.hand + '-' + i}
                  >
                    {displayCard && (() => {
                      const isGilded = Boolean(official && v.challenge?.gildedCards.includes(official))
                      const cardTagList = official ? v.challenge?.cardTags?.[official] : undefined
                      return (
                        <Face
                          key={`${displayCard}-${i}`}
                          card={displayCard}
                          overlay={official && <CardCue area="board" index={i} />}
                          best={Boolean(official && bestCards?.includes(official))}
                          handRank={official ? rankOf(official) : undefined}
                          hit={official ? hit : undefined}
                          gilded={isGilded}
                          tags={cardTagList}
                          tip={
                            (isGilded || cardTagList?.length || official === 'W*') && v.challenge
                              ? () =>
                                  buildGildedCardTip(official!, {
                                    isGilded,
                                    tags: cardTagList,
                                    relics: v.challenge!.relics,
                                    squad: v.challenge!.squad,
                                    gildedCount: v.challenge!.gildedCards.length,
                                  })
                              : undefined
                          }
                        />
                      )
                    })()}
                    <CardBack className="back" />
                    {canClickPeek && (
                      <button
                        type="button"
                        className="board-peek-trigger"
                        disabled={peekPending}
                        data-sound="none"
                        aria-label={`偷看第 ${i + 1} 张未开公共牌`}
                        title={
                          done
                            ? '点击私密偷看 1 秒'
                            : '点击私密偷看 1 秒（看后本手不可参与外围对赌）'
                        }
                        onClick={() => {
                          play('flip', 1.04, 0.85)
                          send({ op: 'peekBoard', hand: v.hand, slot: i as 0 | 1 | 2 | 3 | 4 })
                        }}
                      />
                    )}
                  </div>
                </div>
              )
            })}
          </div>
          <div className="community-footer">
            {!(settled && (activeHighlight || v.bounty || v.squidSettlement || v.sideBetResult || newlyEliminated.length)) && <CueCaption />}
            {settled &&
              (activeHighlight || v.bounty || v.squidSettlement || v.sideBetResult || newlyEliminated.length > 0) && (
              <div className="table-banners" aria-live="polite">
                {v.bounty && (
                  <div className="table-callout" data-kind="bounty" role="status" key={'bounty-' + v.hand}>
                    <Sparkles aria-hidden="true" />
                    <strong>7-2 赏金</strong>
                    <span>{v.bounty.winnerName} +{fmt(v.bounty.total)}</span>
                  </div>
                )}
                {v.squidSettlement && (
                  <div className="table-callout" data-kind="squid" role="status" key={'squid-' + v.hand}>
                    <Sparkles aria-hidden="true" />
                    <strong>鱿鱼结算</strong>
                    <span>
                      {v.squidSettlement.totalPaid > 0
                        ? `${v.squidSettlement.loserName} 落单赔付 ${fmt(v.squidSettlement.totalPaid)}${v.squidSettlement.unpaid > 0 ? `（欠 ${fmt(v.squidSettlement.unpaid)}）` : ''}`
                        : `${v.squidSettlement.loserName} 落单，筹码已归零${v.squidSettlement.unpaid > 0 ? `（欠 ${fmt(v.squidSettlement.unpaid)}）` : ''}`}
                    </span>
                  </div>
                )}
                {v.sideBetResult && (
                  <div className="table-callout" data-kind="sidebet" role="status" key={'sb-' + v.hand}>
                    <Dices aria-hidden="true" />
                    <strong>{v.sideBetResult.status === 'refunded' ? '外围退回' : '外围开奖'}</strong>
                    <span>
                      {v.sideBetResult.status === 'refunded'
                        ? v.sideBetResult.reason
                        : v.sideBetResult.payouts
                            .filter((p) => p.net > 0)
                            .map((p) => `${p.name} +${fmt(p.net)}`)
                            .join('、') || `彩池 ${fmt(v.sideBetResult.totalPool)}`}
                    </span>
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
                {newlyEliminated.length > 0 && (
                  <div className="table-callout" data-kind="eliminated" role="status" key={'ko-' + v.hand}>
                    <Skull aria-hidden="true" />
                    <strong>淘汰出局</strong>
                    <span>
                      {newlyEliminated.map((p) => p.name).join('、')} 离桌 · 剩余 {remainingBots} 位陪练
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        <div className={'hero-seat ' + self.status}>
          <div className="hero-cards">
            {seat(self)}
            <div className="inhand" key={'inhand-' + v.hand} data-count={self.cards.length}>
              {self.cards.map((c, idx) => {
                const isGilded = Boolean(v.challenge?.gildedCards.includes(c))
                const cardTagList = v.challenge?.cardTags?.[c]
                return (
                  <Face
                    card={c}
                    key={idx}
                    overlay={<CardCue area="holes" index={idx} />}
                    best={self.seat === winner.seat && bestCards?.includes(c)}
                    handRank={rankOf(c)}
                    hit={settled && bestCards && self.seat !== winner.seat ? undefined : hit}
                    gilded={isGilded}
                    tags={cardTagList}
                    tip={
                      (isGilded || cardTagList?.length || c === 'W*') && v.challenge
                        ? () =>
                            buildGildedCardTip(c, {
                              isGilded,
                              tags: cardTagList,
                              relics: v.challenge!.relics,
                              squad: v.challenge!.squad,
                              gildedCount: v.challenge!.gildedCards.length,
                            })
                        : undefined
                    }
                  />
                )
              })}
            </div>
            {v.actor === v.me && !v.challenge && v.deadline > 0 && (
              <TurnFuse
                key={'fuse-' + v.turn}
                motion={motion}
                deadline={v.localDeadline}
                duration={v.rules.seconds * 1000}
                paused={turnPending}
              />
            )}
          </div>
          <div className="my-state">
            <div className="my-wager-slot">
              {!done && (self.status === 'waiting' ? <span>待入座</span> : <Wager player={self} showCheck={v.actor !== v.me} />)}
            </div>
            <div className="my-show-slot">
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
          </div>
        </div>
      </div>
      </CueContext.Provider>
      {v.peekRequests && v.peekRequests.length > 0 && (
        <PeekRequestDock requests={v.peekRequests} send={send} pending={pending} />
      )}
      <div className="table-subbar">
        {showPotList && (
          <PotResults
            v={v}
            selection={winner.seat === undefined ? undefined : { pot: winner.pot, seat: winner.seat }}
            select={(pot, seat) => setSelection({ hand: v.hand, pot, seat })}
          />
        )}
      </div>
      {!v.challenge && v.rules.mode === 'skills' && v.superState && (
        <SuperStateHud state={v.superState} players={v.players} />
      )}
      {v.challenge && challengeOps && (
        <>
          <ChallengeTableHud
            hud={v.challenge}
            myChips={self.chips}
            bigBlind={v.rules.big}
            deck={challengeDeck ?? []}
            openSignal={hudInspectTrigger}
            onPauseChange={challengeOps.setInspectPaused}
          />
          <ChallengeTableLeftTray
            hud={v.challenge}
            canAct={Boolean(v.choices) && !settling}
            onTriggerSkill={(jokerId) => setQuickSkillReq((prev) => ({ id: jokerId, seq: (prev?.seq ?? 0) + 1 }))}
            onOpenBuild={() => setHudInspectTrigger((n) => n + 1)}
          />
        </>
      )}
      {effectLogOpen && onCloseEffectLog && (
        <EffectLogPanel
          entries={v.effectLog ?? []}
          currentHand={v.hand}
          settling={settling}
          challenge={Boolean(v.challenge)}
          onClose={onCloseEffectLog}
        />
      )}
      {actions}
      {outcomeReady && v.challenge && challengeOutcome && challengeOps && (
        <ChallengeStageOverlay
          hud={v.challenge}
          myChips={self.chips}
          onProceed={challengeOps.proceedAfterStage}
          onRetry={challengeOps.retryStage}
          onLeave={leavePractice}
        />
      )}
      {showSummary && (!motion || paidOut === v.hand) && (
        <SessionSummary v={v} close={onCloseSummary} pending={pending.has('room')} send={send} />
      )}
      {outcomeReady && practiceOutcome && !outcomeDismissed && !showSummary && restartPractice && (
        <PracticeOutcome
          v={v}
          self={self}
          outcome={practiceOutcome}
          motion={motion}
          onRestart={restartPractice}
          onLeave={leavePractice}
          onClose={() => setOutcomeDismissed(true)}
        />
      )}
    </main>
  )
}
