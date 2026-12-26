import { useRef, useState } from 'react'
import { Bot, Check, Copy, Crown, Gift, Minus, Play, Sparkles, Swords, UserRound, Users } from 'lucide-react'
import { jokerOf, NEXT_HAND_SECONDS, SEVEN_TWO_BOUNTIES, type Command } from '@deveek/protocol'
import { Avatar, fmt, Modal } from './common'
import { canGift, GiftDialog } from './GiftChips'
import { MyChips } from './Rebuy'
import { ThrowMenu } from './ThrowItems'
import { EmoteMenu, PlayerSpeechBubble } from './Emotes'
import { JokerDraft } from './Jokers'
import { useGiftEffects } from './chip-effects'
import { emptyPending, type ClientSnapshot, type PendingTracker } from './network'
import { tipEvents } from './Tooltip'
import { buildConceptTip, buildSkillJokerTip } from './tooltip-builders'
export type Send = (cmd: Command) => void

export function Code({ code, challenge = false, superMode = false }: {
  code: string
  challenge?: boolean
  superMode?: boolean
}) {
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState(false)
  if (!code) {
    if (challenge) return <span className="local-game"><Swords size={18} />肉鸽爬塔</span>
    if (superMode) {
      return (
        <span className="local-game is-super" {...tipEvents(() => buildConceptTip('super_mode'))}>
          <Sparkles size={18} />超级练习
        </span>
      )
    }
    return <span className="local-game"><Bot size={18} />单人练习</span>
  }
  return (
    <>
      <button
        className="code"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code)
            setCopied(true)
            setTimeout(() => setCopied(false), 1600)
          } catch {
            setManual(true)
          }
        }}
        aria-label="复制房间号"
      >
        <span>{copied ? '已复制' : '房间号'}</span>
        <b>{code}</b>
        {copied ? <Check /> : <Copy />}
      </button>
      {manual && (
        <Modal title="房间号" close={() => setManual(false)} small>
          <input
            className="manual"
            aria-label="选择房间号"
            autoFocus
            readOnly
            value={code}
            onFocus={(e) => e.target.select()}
          />
        </Modal>
      )}
    </>
  )
}
export function Lobby({ v, send, pending = emptyPending, motion, openRebuy }: {
  v: ClientSnapshot; send: Send; pending?: PendingTracker; motion: boolean; openRebuy: () => void
}) {
  const [gift, setGift] = useState<{ id: number; turn: number }>()
  const [targetId, setTargetId] = useState<number>()
  const [emoteModal, setEmoteModal] = useState(false)
  const target = v.players.find(q => q.id === targetId && q.online)
  const lobby = useRef<HTMLElement>(null)
  useGiftEffects(lobby, v, motion)
  const host = v.host === v.me
  const p = v.players.find((p) => p.seat === v.me)!
  const recipient = gift?.turn === v.turn ? v.players.find((q) => q.id === gift.id) : undefined
  const count = v.players.filter((q) => q.online && !q.away && ((v.code && q.bot) || q.chips > 0)).length
  const roomPending = pending.has('room')
  const addBotPending = pending.has('addBot')
  const sitOutPending = pending.has('sitOut')
  const nextHandSeconds = pending.value<number>('nextHandSeconds') ?? v.rules.nextHandSeconds
  const sevenTwoBounty = pending.value<number>('sevenTwoBounty') ?? v.rules.sevenTwoBounty
  const squidGame = pending.value<boolean>('squidGame') ?? v.rules.squidGame
  const wildEvents = pending.value<boolean>('wildEvents') ?? v.rules.wildEvents
  return (
    <main className="lobby" ref={lobby}>
      <div className="room-heading">
        <Code code={v.code} superMode={v.rules.mode === 'skills'} />
        <span>
          <Users />
          {v.players.length} / {v.rules.limit}
          {Boolean(v.eliminatedPlayers?.length) && `（已淘汰 ${v.eliminatedPlayers!.length}）`}
        </span>
      </div>
      <div className="room-settings">
        <b {...(v.rules.mode === 'skills' ? tipEvents(() => buildConceptTip('super_mode')) : {})}>
          {v.rules.mode === 'skills' ? '超级模式' : '普通模式'}
        </b>
        <span>
          盲注{' '}
          <b>
            {v.rules.big / 2}/{v.rules.big}
          </b>
        </span>
        <span>
          起始筹码 <b>{fmt(v.rules.stack)}</b>
        </span>
        <span>
          行动 <b>{v.rules.seconds} 秒</b>
        </span>
        <span>
          下一手{' '}
          {host && !v.draft ? (
            <select
              aria-label="下一手间隔"
              disabled={roomPending}
              value={nextHandSeconds}
              onChange={(e) => send({
                op: 'setNextHandSeconds',
                seconds: NEXT_HAND_SECONDS[e.currentTarget.selectedIndex],
              })}
            >
              {NEXT_HAND_SECONDS.map((n) => <option key={n} value={n}>{n ? n + ' 秒' : '手动'}</option>)}
            </select>
          ) : (
            <b>{v.rules.nextHandSeconds ? v.rules.nextHandSeconds + ' 秒' : '手动'}</b>
          )}
        </span>
        <span {...tipEvents(() => buildConceptTip('seven_two'))}>
          7-2 赏金{' '}
          {host && !v.draft ? (
            <select
              aria-label="7-2 赏金"
              disabled={roomPending}
              value={sevenTwoBounty}
              onChange={(e) => send({
                op: 'setSevenTwoBounty',
                bounty: SEVEN_TWO_BOUNTIES[e.currentTarget.selectedIndex],
              })}
            >
              {SEVEN_TWO_BOUNTIES.map((n) => <option key={n} value={n}>{n ? n + ' BB' : '关闭'}</option>)}
            </select>
          ) : (
            <b>{v.rules.sevenTwoBounty ? v.rules.sevenTwoBounty + ' BB' : '关闭'}</b>
          )}
        </span>
        <span {...tipEvents(() => buildConceptTip('squid_game'))}>
          鱿鱼{' '}
          {host && !v.draft ? (
            <select
              aria-label="鱿鱼游戏"
              disabled={roomPending}
              value={squidGame ? 'on' : 'off'}
              onChange={(e) => send({ op: 'setSquidGame', enabled: e.currentTarget.value === 'on' })}
            >
              <option value="on">开启</option>
              <option value="off">关闭</option>
            </select>
          ) : (
            <b>{v.rules.squidGame ? '开启' : '关闭'}</b>
          )}
        </span>
        {v.rules.mode === 'skills' && (
          <span {...tipEvents(() => buildConceptTip('super_events'))}>
            异象{' '}
            {host && !v.draft ? (
              <select
                aria-label="牌桌异象"
                disabled={roomPending}
                value={wildEvents ? 'on' : 'off'}
                onChange={(e) => send({ op: 'setWildEvents', enabled: e.currentTarget.value === 'on' })}
              >
                <option value="on">每 3 手</option>
                <option value="off">关闭</option>
              </select>
            ) : (
              <b>{v.rules.wildEvents ? '每 3 手' : '关闭'}</b>
            )}
          </span>
        )}
      </div>
      <div className="roster">
        {v.players.map((q) => (
          <div
            className={['entry', q.seat === v.me && 'own', q.eliminated && 'eliminated'].filter(Boolean).join(' ')}
            data-player-id={q.id}
            key={q.id}
            {...(v.rules.mode === 'skills'
              ? tipEvents(() => buildSkillJokerTip(q.joker, { playerName: q.name, inLobby: true }))
              : {})}
          >
            <div className="entry-portrait">
              {q.seat !== v.me && q.online && !v.draft ? (
                <button className="throw-target" aria-label={'向 ' + q.name + ' 丢道具'} onClick={() => setTargetId(q.id)}>
                  <Avatar id={q.joker} />
                </button>
              ) : q.seat === v.me && !v.draft ? (
                <button className="throw-target" aria-label="点击头像发表情" onClick={() => setEmoteModal(true)}>
                  <Avatar id={q.joker} />
                </button>
              ) : <Avatar id={q.joker} />}
              <PlayerSpeechBubble p={q} v={v} motion={motion} />
            </div>
            <div className="identity">
              <strong>
                {q.seat === v.host && <Crown />}
                {q.bot && <Bot />}
                {q.name}
              </strong>
              <span>
                {!q.online ? '离线 · ' : q.away ? '暂离 · ' : q.eliminated ? '已淘汰 · ' : <span className="joker-name">{jokerOf(q.joker).name} · </span>}
                {q.seat === v.me
                  ? <MyChips v={v} chips={q.chips} send={send} open={openRebuy} />
                  : <b className="chip-balance">{fmt(q.chips)}</b>}
              </span>
            </div>
            {canGift(v, q) && (
              <button
                aria-label={'赠送筹码给 ' + q.name}
                title="赠送筹码"
                onClick={() => setGift({ id: q.id, turn: v.turn })}
              >
                <Gift />
              </button>
            )}
            {q.bot && host && !v.draft && (
              <button
                aria-label={'移除 ' + q.name}
                disabled={roomPending || pending.has('removeBot:' + q.seat)}
                data-pending={pending.has('removeBot:' + q.seat) || undefined}
                data-slow={pending.slow('removeBot:' + q.seat) || undefined}
                onClick={() => send({ op: 'removeBot', seat: q.seat })}
              >
                <Minus />
              </button>
            )}
          </div>
        ))}
        {v.code && v.players.length < v.rules.limit && (
          <div className="empty-entry">
            <UserRound />
            等待玩家加入
          </div>
        )}
      </div>
      <div className="lobby-actions">
        {v.draft ? <span role="status">等待 {v.draft.remaining} 位玩家选择小丑</span> : null}
        {p.away ? (
          <button
            className="block green"
            disabled={sitOutPending}
            data-pending={sitOutPending || undefined}
            data-slow={pending.slow('sitOut') || undefined}
            onClick={() => send({ op: 'sitOut', away: false })}
          >
            回到座位
          </button>
        ) : v.draft ? null : host ? (
          <>
            <button
              className="block"
              disabled={roomPending || addBotPending || v.players.length >= v.rules.limit}
              data-pending={addBotPending || undefined}
              data-slow={pending.slow('addBot') || undefined}
              onClick={() => send({ op: 'addBot' })}
            >
              <Bot />
              添加陪练
            </button>
            <button
              className="block red"
              disabled={roomPending || count < 2 || !p.chips}
              data-pending={pending.is('room', 'start') || undefined}
              data-slow={pending.slow('room', 'start') || undefined}
              onClick={() => send({ op: 'start' })}
            >
              <Play />
              开始游戏
            </button>
          </>
        ) : (
          <span>等待房主开局</span>
        )}
      </div>
      {target && !v.draft && (
        <Modal title={target.name} close={() => setTargetId(undefined)} small>
          <ThrowMenu v={v} to={target.id} send={send} close={() => setTargetId(undefined)} />
        </Modal>
      )}
      {emoteModal && !v.draft && (
        <Modal title="表情与聊天" close={() => setEmoteModal(false)} small>
          <EmoteMenu v={v} send={send} close={() => setEmoteModal(false)} />
        </Modal>
      )}
      {recipient && <GiftDialog v={v} to={recipient} send={send} close={() => setGift(undefined)} />}
      {v.draft && v.draft.options.length > 0 && <JokerDraft key={v.turn} v={v} send={send} pending={pending} />}
    </main>
  )
}
