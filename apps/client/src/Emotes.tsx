import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { MessageSquareText, SendHorizontal, Smile } from 'lucide-react'
import {
  CHAT_COOLDOWN_MS,
  CHAT_MAX_LENGTH,
  EMOTES,
  EMOTE_COOLDOWN_MS,
  type ChatMessage,
  type Emote,
  type PlayerChat,
  type PlayerEmote,
  type PlayerView,
} from '@deveek/protocol'
import { Avatar, ToolPanel } from './common'
import type { ClientSnapshot } from './network'
import type { Send } from './Seats'
import { play } from './sound'
import './emotes.css'

export type EmoteSound =
  | 'emote-bluff'
  | 'emote-catch'
  | 'emote-spotlight'
  | 'emote-allin'
  | 'emote-rich'
  | 'emote-cry'
  | 'emote-sweat'
  | 'emote-gg'
  | 'emote-sleep'
  | 'emote-laugh'
  | 'emote-bonk'
  | 'emote-magic'
  | 'emote-panic'
  | 'emote-love'
  | 'emote-party'

export type EmoteGroup = 'table' | 'chaos' | 'joy' | 'cute' | 'capy'

export const EMOTE_GROUPS: { id: 'all' | EmoteGroup; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'table', label: '牌桌' },
  { id: 'chaos', label: '上头' },
  { id: 'joy', label: '开心' },
  { id: 'cute', label: '萌鸡' },
  { id: 'capy', label: '水豚' },
]

export const EMOTE_META: Record<
  Emote,
  {
    label: string
    sound: EmoteSound
    group: EmoteGroup
    frames: number
    frameWidth: number
    frameHeight: number
  }
> = {
  bluff: { label: '偷鸡', sound: 'emote-bluff', group: 'table', frames: 4, frameWidth: 24, frameHeight: 24 },
  catch: { label: '抓鸡', sound: 'emote-catch', group: 'table', frames: 16, frameWidth: 32, frameHeight: 32 },
  spotlight: { label: '抓现行', sound: 'emote-spotlight', group: 'table', frames: 16, frameWidth: 32, frameHeight: 32 },
  allin: { label: '梭哈', sound: 'emote-allin', group: 'table', frames: 16, frameWidth: 32, frameHeight: 32 },
  rich: { label: '赢麻了', sound: 'emote-rich', group: 'joy', frames: 16, frameWidth: 32, frameHeight: 32 },
  cry: { label: '破防了', sound: 'emote-cry', group: 'chaos', frames: 16, frameWidth: 32, frameHeight: 32 },
  sweat: { label: '汗流浃背', sound: 'emote-sweat', group: 'chaos', frames: 16, frameWidth: 32, frameHeight: 32 },
  gg: { label: '666', sound: 'emote-gg', group: 'joy', frames: 16, frameWidth: 32, frameHeight: 32 },
  sleep: { label: '等睡着', sound: 'emote-sleep', group: 'cute', frames: 16, frameWidth: 32, frameHeight: 32 },
  peek: { label: '偷瞄', sound: 'emote-bluff', group: 'table', frames: 16, frameWidth: 32, frameHeight: 32 },
  flip: { label: '掀桌', sound: 'emote-bonk', group: 'table', frames: 16, frameWidth: 32, frameHeight: 32 },
  pray: { label: '拜河牌', sound: 'emote-magic', group: 'table', frames: 16, frameWidth: 32, frameHeight: 32 },
  cook: { label: '炖了', sound: 'emote-sweat', group: 'cute', frames: 16, frameWidth: 32, frameHeight: 32 },
  ghost: { label: '出窍', sound: 'emote-sleep', group: 'chaos', frames: 16, frameWidth: 32, frameHeight: 32 },
  clown: { label: '小丑了', sound: 'emote-party', group: 'table', frames: 16, frameWidth: 32, frameHeight: 32 },
  bonk: { label: '敲敲', sound: 'emote-bonk', group: 'chaos', frames: 16, frameWidth: 32, frameHeight: 32 },
  rage: { label: '红温', sound: 'emote-panic', group: 'chaos', frames: 16, frameWidth: 32, frameHeight: 32 },
  run: { label: '溜了', sound: 'emote-panic', group: 'chaos', frames: 16, frameWidth: 32, frameHeight: 32 },
  dead: { label: '躺平', sound: 'emote-cry', group: 'chaos', frames: 16, frameWidth: 32, frameHeight: 32 },
  frozen: { label: '冻住了', sound: 'emote-sweat', group: 'chaos', frames: 16, frameWidth: 32, frameHeight: 32 },
  shock: { label: '吓飞', sound: 'emote-panic', group: 'chaos', frames: 16, frameWidth: 32, frameHeight: 32 },
  laugh: { label: '笑死', sound: 'emote-laugh', group: 'joy', frames: 16, frameWidth: 32, frameHeight: 32 },
  lucky: { label: '欧皇', sound: 'emote-magic', group: 'joy', frames: 16, frameWidth: 32, frameHeight: 32 },
  party: { label: '庆祝', sound: 'emote-party', group: 'joy', frames: 16, frameWidth: 32, frameHeight: 32 },
  flex: { label: '强啊', sound: 'emote-allin', group: 'joy', frames: 16, frameWidth: 32, frameHeight: 32 },
  king: { label: '稳了', sound: 'emote-rich', group: 'table', frames: 16, frameWidth: 32, frameHeight: 32 },
  kiss: { label: '么么哒', sound: 'emote-love', group: 'joy', frames: 16, frameWidth: 32, frameHeight: 32 },
  popcorn: { label: '吃瓜', sound: 'emote-laugh', group: 'cute', frames: 16, frameWidth: 32, frameHeight: 32 },
  tea: { label: '喝茶', sound: 'emote-sleep', group: 'cute', frames: 16, frameWidth: 32, frameHeight: 32 },
  question: { label: '啥情况', sound: 'emote-sweat', group: 'cute', frames: 16, frameWidth: 32, frameHeight: 32 },
  dizzy: { label: '晕了', sound: 'emote-bonk', group: 'cute', frames: 16, frameWidth: 32, frameHeight: 32 },
  shy: { label: '害羞', sound: 'emote-love', group: 'cute', frames: 16, frameWidth: 32, frameHeight: 32 },
  cheers: { label: '干杯', sound: 'emote-party', group: 'joy', frames: 16, frameWidth: 32, frameHeight: 32 },
  blue: { label: '蓝鸡', sound: 'emote-love', group: 'cute', frames: 16, frameWidth: 32, frameHeight: 32 },
  void: { label: '虚空鸡', sound: 'emote-spotlight', group: 'cute', frames: 16, frameWidth: 32, frameHeight: 32 },
  chick: { label: '小鸡仔', sound: 'emote-laugh', group: 'cute', frames: 16, frameWidth: 32, frameHeight: 32 },
  ufo: { label: '带走', sound: 'emote-magic', group: 'cute', frames: 16, frameWidth: 32, frameHeight: 32 },
  magic: { label: '魔术师', sound: 'emote-magic', group: 'joy', frames: 16, frameWidth: 32, frameHeight: 32 },
  money: { label: '撒钱', sound: 'emote-rich', group: 'joy', frames: 16, frameWidth: 32, frameHeight: 32 },
  'capy-chill': { label: '情绪稳定', sound: 'emote-sleep', group: 'capy', frames: 16, frameWidth: 32, frameHeight: 32 },
  'capy-stack': { label: '叠橘杂技', sound: 'emote-love', group: 'capy', frames: 16, frameWidth: 32, frameHeight: 32 },
  'capy-bath': { label: '泡汤毛巾', sound: 'emote-sleep', group: 'capy', frames: 16, frameWidth: 32, frameHeight: 32 },
  'capy-jester': { label: '小丑豚了', sound: 'emote-party', group: 'capy', frames: 16, frameWidth: 32, frameHeight: 32 },
  'capy-king': { label: '红袍豚王', sound: 'emote-rich', group: 'capy', frames: 16, frameWidth: 32, frameHeight: 32 },
  'capy-chef': { label: '下饭大厨', sound: 'emote-bonk', group: 'capy', frames: 16, frameWidth: 32, frameHeight: 32 },
  'capy-wizard': { label: '魔法改命', sound: 'emote-magic', group: 'capy', frames: 16, frameWidth: 32, frameHeight: 32 },
  'capy-sleep': { label: '睡帽打盹', sound: 'emote-sleep', group: 'capy', frames: 16, frameWidth: 32, frameHeight: 32 },
  'capy-frog': { label: '青蛙雨衣', sound: 'emote-laugh', group: 'capy', frames: 16, frameWidth: 32, frameHeight: 32 },
  'capy-rich': { label: '墨镜暴富', sound: 'emote-rich', group: 'capy', frames: 16, frameWidth: 32, frameHeight: 32 },
  'capy-rage': { label: '红温烧水', sound: 'emote-panic', group: 'capy', frames: 16, frameWidth: 32, frameHeight: 32 },
  'capy-cry': { label: '裹被泪崩', sound: 'emote-cry', group: 'capy', frames: 16, frameWidth: 32, frameHeight: 32 },
}

export const emoteIcon = (emote: Emote) => `/art/emote-${emote}.png`

export function EmoteSprite({ emote }: { emote: Emote }) {
  const { frames, frameWidth, frameHeight } = EMOTE_META[emote]
  return (
    <span
      className="emote-sprite"
      data-emote={emote}
      data-frames={frames}
      style={{ '--frame-w': `${frameWidth}px`, '--frame-h': `${frameHeight}px` } as CSSProperties}
      aria-hidden="true"
    >
      <img src={emoteIcon(emote)} width={frameWidth * frames} height={frameHeight} draggable={false} alt="" />
    </span>
  )
}

function useCooldown(start: number | undefined, durationMs: number) {
  const remaining = start !== undefined ? start + durationMs - performance.now() : 0
  const [cooling, setCooling] = useState(remaining > 0)
  useEffect(() => {
    if (start === undefined) {
      setCooling(false)
      return
    }
    const left = start + durationMs - performance.now()
    if (left <= 0) {
      setCooling(false)
      return
    }
    setCooling(true)
    const timer = window.setTimeout(() => setCooling(false), Math.ceil(left) + 10)
    return () => clearTimeout(timer)
  }, [start, durationMs])
  return cooling
}

function ChatCompose({
  v,
  send,
  onSent,
  placeholder = '发气泡说一句…',
  label = '发送消息',
}: {
  v: ClientSnapshot
  send: Send
  onSent?: () => void
  placeholder?: string
  label?: string
}) {
  const [draft, setDraft] = useState('')
  const self = v.players.find((p) => p.seat === v.me)
  const cooling = useCooldown(self ? v.localChatStarts?.[self.id] : undefined, CHAT_COOLDOWN_MS)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const text = draft.trim()
    if (!text || cooling) return
    setDraft('')
    send({ op: 'chat', text })
    onSent?.()
  }
  return (
    <form className="chat-compose" onSubmit={submit}>
      <input
        type="text"
        aria-label={label}
        placeholder={cooling ? '稍候…' : placeholder}
        maxLength={CHAT_MAX_LENGTH}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      <button
        className="block blue"
        type="submit"
        data-sound="none"
        disabled={cooling || !draft.trim()}
        aria-label="发送"
        title="发送"
      >
        <SendHorizontal size={16} aria-hidden />
      </button>
    </form>
  )
}

export function EmoteMenu({ v, send, close }: { v: ClientSnapshot; send: Send; close: () => void }) {
  const self = v.players.find((p) => p.seat === v.me)
  const cooling = useCooldown(self ? v.localEmoteStarts?.[self.id] : undefined, EMOTE_COOLDOWN_MS)
  const [group, setGroup] = useState<'all' | EmoteGroup>('all')
  const gridRef = useRef<HTMLDivElement>(null)
  const visible = group === 'all' ? EMOTES : EMOTES.filter((id) => EMOTE_META[id].group === group)
  return (
    <div className="emote-menu" role="group" aria-label="表情与快捷聊天">
      <div className="emote-heading">
        <span role="status">{cooling ? '稍候…' : '表情与聊天'}</span>
        <div className="emote-tabs" role="tablist" aria-label="表情分类">
          {EMOTE_GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={group === g.id}
              aria-pressed={group === g.id}
              onClick={() => {
                setGroup(g.id)
                if (gridRef.current) gridRef.current.scrollTop = 0
              }}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>
      <div className="emote-grid" ref={gridRef}>
        {visible.map((emote) => (
          <button
            className="block"
            type="button"
            key={emote}
            data-emote={emote}
            data-sound="none"
            disabled={cooling}
            title={'发送「' + EMOTE_META[emote].label + '」表情'}
            onClick={() => {
              close()
              send({ op: 'emote', emote })
            }}
          >
            <EmoteSprite emote={emote} />
            <span>{EMOTE_META[emote].label}</span>
          </button>
        ))}
      </div>
      <ChatCompose v={v} send={send} onSent={close} />
    </div>
  )
}

export function EmoteTool({ v, send }: { v: ClientSnapshot; send: Send }) {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (wrap.current && event.target instanceof Node && !wrap.current.contains(event.target)) {
        setOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])
  useEffect(() => {
    if (v.draft) setOpen(false)
  }, [Boolean(v.draft)])
  return (
    <div className="emote-tool" ref={wrap}>
      <button
        type="button"
        className={'tool block' + (open ? ' orange' : '')}
        aria-label="发送表情"
        title="表情与聊天"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((was) => !was)}
      >
        <Smile />
      </button>
      {open && (
        <div className="emote-popover">
          <EmoteMenu v={v} send={send} close={() => setOpen(false)} />
        </div>
      )}
    </div>
  )
}

export function ChatHistoryTool({ unread, open, pressed }: { unread: number; open: () => void; pressed: boolean }) {
  return (
    <button
      type="button"
      className="tool block chat-history-tool"
      aria-label="聊天记录"
      aria-pressed={pressed}
      title={unread > 0 ? `聊天记录（${unread} 条新消息）` : '聊天记录'}
      aria-haspopup="dialog"
      onClick={open}
    >
      <MessageSquareText />
      {unread > 0 && (
        <span className="chat-badge" aria-hidden="true">
          {unread > 9 ? '9+' : unread}
        </span>
      )}
    </button>
  )
}

function formatTime(sentAt: number) {
  const d = new Date(sentAt)
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
}

function ChatHistoryItem({ msg, own }: { msg: ChatMessage; own: boolean }) {
  return (
    <li className={'chat-row' + (own ? ' is-me' : '')}>
      <Avatar id={msg.joker} />
      <div className="chat-row-main">
        <div className="chat-row-meta">
          <strong>{msg.name}{own ? ' · 我' : ''}</strong>
          <time dateTime={new Date(msg.sentAt).toISOString()}>{formatTime(msg.sentAt)}</time>
        </div>
        {msg.kind === 'emote' && msg.emote ? (
          <div className="chat-row-pill is-emote">
            <EmoteSprite emote={msg.emote} />
            <span>{EMOTE_META[msg.emote].label}</span>
          </div>
        ) : (
          <div className="chat-row-pill">{msg.text}</div>
        )}
      </div>
    </li>
  )
}

export function ChatHistoryDialog({
  v,
  send,
  close,
}: {
  v: ClientSnapshot
  send: Send
  close: () => void
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const meId = v.players.find((p) => p.seat === v.me)?.id
  const latest = v.chat.at(-1)
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el && (follow.current || latest?.playerId === meId)) el.scrollTop = el.scrollHeight
  }, [latest?.id, latest?.playerId, meId])
  return (
    <ToolPanel title="牌桌聊天" className="records chat-dialog" close={close}>
      <div className="records-scroll chat-log-scroll" ref={scrollRef} role="log" aria-label="牌桌历史聊天记录"
        onScroll={({ currentTarget: el }) => {
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 8
        }}>
        {v.chat.length ? (
          <ol className="chat-log-list">
            {v.chat.map((msg) => (
              <ChatHistoryItem key={msg.id} msg={msg} own={msg.playerId === meId} />
            ))}
          </ol>
        ) : (
          <div className="records-empty">本桌暂无消息</div>
        )}
      </div>
      {!v.draft && <ChatCompose v={v} send={send} placeholder="在牌桌说点什么…" label="牌桌聊天输入" />}
    </ToolPanel>
  )
}

function SpeechTail() {
  return (
    /* Curved pixel-art comic speech tail using unified paths so rotated edges never crack */
    <svg
      className="emote-tail"
      viewBox="0 0 8 6"
      width={16}
      height={12}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <path d="M1,1 H7 V3 H6 V4 H5 V5 H4 V6 H1 V4 H2 V2 H1 Z" fill="#171329" />
      <path d="M2,0 H6 V3 H5 V4 H4 V5 H2 V4 H3 V2 H2 Z" fill="#fff9ec" />
      <rect x="2" y="4" width="2" height="1" fill="#ead7b7" />
    </svg>
  )
}

function SpeechBubbleShell({
  kind,
  emote,
  start,
  motion,
  children,
}: {
  kind: 'emote' | 'text'
  emote?: Emote
  start: number
  motion: boolean
  children: ReactNode
}) {
  const elapsed = motion ? Math.max(0, Math.round(performance.now() - start)) : 0
  return (
    <div
      className="emote-bubble"
      data-kind={kind}
      data-emote={emote}
      style={elapsed ? { animationDelay: `-${elapsed}ms` } : undefined}
      aria-hidden="true"
    >
      <div className="emote-bubble-float">
        <div className="emote-pop-sparks" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <div className="emote-bubble-body">{children}</div>
        <SpeechTail />
      </div>
    </div>
  )
}

export function EmoteBubble({
  event,
  start,
  motion,
}: {
  event: PlayerEmote
  start: number
  motion: boolean
}) {
  const heard = useRef<number>(undefined)
  useLayoutEffect(() => {
    if (heard.current === event.startedAt) return
    heard.current = event.startedAt
    if (performance.now() - start < 900) play(EMOTE_META[event.emote].sound)
  }, [event.startedAt, event.emote, start])
  return (
    <SpeechBubbleShell kind="emote" emote={event.emote} start={start} motion={motion}>
      <EmoteSprite emote={event.emote} />
    </SpeechBubbleShell>
  )
}

export function ChatBubble({
  event,
  start,
  motion,
}: {
  event: PlayerChat
  start: number
  motion: boolean
}) {
  const heard = useRef<number>(undefined)
  useLayoutEffect(() => {
    if (heard.current === event.id) return
    heard.current = event.id
    if (performance.now() - start < 900) play('chat')
  }, [event.id, start])
  return (
    <SpeechBubbleShell kind="text" start={start} motion={motion}>
      <span className="chat-bubble-text">{event.text}</span>
    </SpeechBubbleShell>
  )
}

export function PlayerSpeechBubble({
  p,
  v,
  motion,
}: {
  p: PlayerView
  v: ClientSnapshot
  motion: boolean
}) {
  if (p.emote && v.localEmoteStarts?.[p.id] !== undefined) {
    return (
      <EmoteBubble
        key={'e-' + p.emote.startedAt}
        event={p.emote}
        start={v.localEmoteStarts[p.id]}
        motion={motion}
      />
    )
  }
  if (p.chat && v.localChatStarts?.[p.id] !== undefined) {
    return (
      <ChatBubble
        key={'c-' + p.chat.id}
        event={p.chat}
        start={v.localChatStarts[p.id]}
        motion={motion}
      />
    )
  }
  return null
}
