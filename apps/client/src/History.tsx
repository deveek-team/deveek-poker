import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChartNoAxesColumn, Dices, Flame, History as Clock, ListOrdered, Play, RefreshCw, Sparkles, Trophy, Undo2 } from 'lucide-react'
import type { Send } from './Seats'
import { HISTORY_LIMIT, rankLabel, STREETS, usernameKey, type Ranking, type Snapshot, type Summary } from '@deveek/protocol'
import { Avatar, delta, fmt, Modal, Suit, ToolPanel } from './common'
import { endpoint, parseEndpoint } from './network'
import './history.css'

const tabs = [
  ['live', '实时盈亏', ChartNoAxesColumn],
  ['actions', '行动记录', ListOrdered],
  ['hands', '最近 ' + HISTORY_LIMIT + ' 手', Clock],
] as const

function Net({ value }: { value: number }) {
  return <b className={value > 0 ? 'up' : value < 0 ? 'down' : ''}>{value == null ? '—' : delta(value)}</b>
}

export function Leaderboard({ name, close }: { name: string; close: () => void }) {
  const [rows, setRows] = useState<Ranking[]>()
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  const me = usernameKey(name)
  useEffect(() => {
    let active = true
    let request: AbortController | undefined
    async function refresh() {
      if (document.hidden || request) return
      request = new AbortController()
      const timer = setTimeout(() => request?.abort(), 6000)
      try {
        const response = await fetch(parseEndpoint(endpoint()) + '/leaderboard', { signal: request.signal })
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!Array.isArray(data)) throw new Error()
        if (active) {
          setRows(data)
          setFailed(false)
        }
      } catch {
        if (active) setFailed(true)
      } finally {
        clearTimeout(timer)
        request = undefined
      }
    }
    void refresh()
    document.addEventListener('visibilitychange', refresh)
    const interval = setInterval(refresh, 10000)
    return () => {
      active = false
      request?.abort()
      document.removeEventListener('visibilitychange', refresh)
      clearInterval(interval)
    }
  }, [attempt])
  return (
    <Modal title="历史盈亏榜" className="records leaderboard" close={close}>
      <small>仅统计联机房间的纯真人对局</small>
      {failed && (endpoint() ? (
        <button className="warning" onClick={() => { setFailed(false); retry(attempt + 1) }}>
          <RefreshCw size={16} />榜单更新失败，点击重试
        </button>
      ) : <div className="records-empty">请先在游戏设置中填写服务器地址</div>)}
      {rows?.length ? (
        <div className="records-scroll">
          <table className="records-table" aria-label="历史盈亏榜">
            <thead><tr><th>排名</th><th>玩家</th><th>参局手数</th><th>累计盈亏</th></tr></thead>
            <tbody>
              {rows.map((row) => {
                const own = usernameKey(row.name) === me
                return (
                  <tr key={row.name} className={own ? 'is-me' : ''}>
                    <td data-rank={row.rank}>{row.rank <= 3 && <Trophy aria-hidden size={17} />}{row.rank}</td>
                    <th scope="row">{row.name}{own && ' · 我'}</th>
                    <td>{fmt(row.hands)}</td>
                    <td><Net value={row.net} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : !failed && <div className="records-empty">{rows ? '暂无符合条件的牌局' : '正在加载榜单…'}</div>}
    </Modal>
  )
}

function Standings({ v, final = false }: { v: Snapshot; final?: boolean }) {
  const settled = v.phase === 'result'
  const rows = [
    ...v.players.map((p) => ({
      id: p.id,
      seat: p.seat,
      name: p.name,
      joker: p.joker,
      handsPlayed: p.handsPlayed,
      chips: p.chips,
      sessionNet: p.sessionNet,
      invested: p.invested,
      net: p.net,
      status: p.status,
      badge: p.eliminated ? '已淘汰' : p.left ? '已离桌' : !p.online ? '离线' : p.away ? '暂离' : undefined,
      isMe: p.seat === v.me,
      removed: false,
    })),
    ...[
      ...(v.eliminatedPlayers ?? []).map((p) => ({ ...p, chips: 0, badge: '已淘汰' })),
      ...(v.departedPlayers ?? []).map((p) => ({ ...p, seat: -1, badge: '已离桌' })),
    ].map((p) => ({
      ...p,
      invested: 0,
      net: 0,
      status: 'waiting' as const,
      isMe: false,
      removed: true,
    })),
  ].sort((a, b) => (!final && Number(a.removed) - Number(b.removed)) || b.sessionNet - a.sessionNet || a.seat - b.seat)
  return (
    <>
      <div className="records-scroll standings">
        <table className="records-table" aria-label={final ? '总盈亏' : '实时盈亏'}>
          <thead>
            <tr>
              <th>玩家</th>
              <th>手数</th>
              <th>筹码</th>
              {!final && <th>{settled ? '本手盈亏' : '本手投入'}</th>}
              <th>累计盈亏</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className={p.isMe ? 'is-me' : ''}>
                <th scope="row">
                  <span className="bet-identity">
                    <Avatar id={p.joker} />
                    <span>{p.name}{p.isMe && <span className="record-self">我</span>}</span>
                    {p.badge && <small>{p.badge}</small>}
                  </span>
                </th>
                <td>{p.handsPlayed ?? '—'}</td>
                <td>{fmt(p.chips)}</td>
                {!final && <td>{p.removed || p.status === 'waiting' ? '—' : settled ? <Net value={p.net} /> : fmt(p.invested)}</td>}
                <td><Net value={p.sessionNet} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!final && <small>累计盈亏只计本房间已结算的手牌，不含补码和赠送。</small>}
    </>
  )
}

export function SessionSummary({ v, send, close, pending }: {
  v: Snapshot
  send: Send
  close: () => void
  pending: boolean
}) {
  const me = v.players.find((p) => p.seat === v.me)!
  return (
    <Modal title="本局结算" className="records session-summary" close={close}>
      <div className="session-score">
        <span><Trophy aria-hidden size={20} />{v.code ? '房间 ' + v.code : '单人练习'} · 共 {v.hand} 手</span>
        <span>我的盈亏 <Net value={me.sessionNet} /></span>
      </div>
      <Standings v={v} final />
      <div className="session-controls">
        {v.canClaimSevenTwo && (
          <button className="block orange" onClick={() => send({ op: 'showHand', hand: v.hand })}>
            <Sparkles />亮 7-2 领赏
          </button>
        )}
        <button className="block slate" onClick={close}><Undo2 />返回牌桌</button>
        {v.me === v.host && !v.practiceOutcome && (
          <button className="block green" disabled={pending}
            onClick={() => send({ op: 'settleAfterHand', hand: v.hand, enabled: false })}>
            <Play />继续游戏
          </button>
        )}
      </div>
    </Modal>
  )
}

function ActionLog({ log }: { log: string[] }) {
  if (!log.length) return <div className="records-empty">等待开局</div>
  return (
    <ol className="records-log">
      {log.map((line, i) => {
        const street = line.match(/^(?:第 \d+ 手 · |· )(.+?)(?: ·)?$/)
        if (street) return <li key={i} className="street-label">{street[1]}</li>
        const move = line.match(/^(.+) · (大盲|小盲|过牌|弃牌|跟注|加注至|下注|全下|退回|赢得)(?: (\d+))?(?: · (.+))?$/)
        if (!move) return <li key={i} className="log-note">{line}</li>
        const [, name, action, amount, rank] = move
        return (
          <li key={i} className="log-move" data-move={action}>
            <span>{name}</span>
            <span>{action}</span>
            <b>{amount && ' ' + fmt(Number(amount))}</b>
            {rank && <small>{rank}</small>}
          </li>
        )
      })}
    </ol>
  )
}

function LiveActions({ v }: { v: Snapshot }) {
  const list = useRef<HTMLDivElement>(null)
  // Keep the visible hand in place while reading, even when a new hand starts.
  const [paused, pause] = useState<Pick<Snapshot, 'hand' | 'amount' | 'phase' | 'log'>>()
  const { hand, amount, phase, log } = paused ?? v
  useLayoutEffect(() => {
    const el = list.current
    if (!el || paused) return
    const follow = () => { el.scrollTop = el.scrollHeight }
    const resize = new ResizeObserver(follow)
    resize.observe(el)
    follow()
    return () => resize.disconnect()
  }, [paused, hand, log.length, log.at(-1)])
  return (
    <>
      <div className="log-heading">
        <span>第 {hand} 手</span>
        {paused ? <button onClick={() => pause(undefined)}>回到最新</button> :
          <span>{phase in STREETS ? STREETS[phase as keyof typeof STREETS] : phase === 'result' ? '已结算' : '等待开局'}</span>}
        <span>底池 <b>{fmt(amount)}</b></span>
      </div>
      <div className="records-scroll live-actions" ref={list} onScroll={({ currentTarget: el }) => {
        if (el.scrollHeight - el.scrollTop - el.clientHeight < 8) pause(undefined)
        else if (!paused) pause({ hand, amount, phase, log })
      }}>
        <ActionLog log={log} />
      </div>
    </>
  )
}

function HandResult({ hand, me }: { hand: Summary; me?: number }) {
  return (
    <section className="records-scroll hand-result" aria-label={'第 ' + hand.hand + ' 手详情'}>
      <div className="record-board">
        第 {hand.hand} 手
        {hand.board.length ? (
          <div className="ranks" aria-label="公共牌">
            <div>
              {hand.board.map((card, i) => (
                <span className={card[1]} key={i}>{rankLabel(card)}<Suit s={card[1]} /></span>
              ))}
            </div>
          </div>
        ) : <small>翻牌前结束</small>}
      </div>
      {hand.pots.map((pot, i) => (
        <div key={i} className="record-pot">
          <Trophy aria-hidden size={17} />
          <span>{i ? '边池 ' + i : '主池'} {fmt(pot.amount)}</span>
          <span>{pot.winners.map((seat) => hand.players.find((p) => p.seat === seat)?.name).join('、')} · {pot.rank}</span>
        </div>
      ))}
      {hand.bounty && (
        <div className="record-pot record-bounty">
          <Sparkles aria-hidden size={17} />
          <span>7-2 赏金 +{fmt(hand.bounty.total)}</span>
          <span>{hand.bounty.winnerName} · 每人 {fmt(hand.bounty.perPlayer)}</span>
        </div>
      )}
      {hand.squidSettlement && (
        <div className="record-pot record-squid">
          <Sparkles aria-hidden size={17} />
          <span>鱿鱼结算 · {hand.squidSettlement.loserName} 落单</span>
          <span>
            实付 {fmt(hand.squidSettlement.totalPaid)}
            {hand.squidSettlement.unpaid > 0 ? ` · 暂欠 ${fmt(hand.squidSettlement.unpaid)}` : ''}
          </span>
        </div>
      )}
      {hand.sideBetResult && (
        <div className="record-pot record-sidebet">
          <Dices aria-hidden size={17} />
          <span>外围对赌 · 池 {fmt(hand.sideBetResult.totalPool)}</span>
          <span>
            {hand.sideBetResult.status === 'refunded'
              ? hand.sideBetResult.reason
              : hand.sideBetResult.payouts
                  .filter((p) => p.net > 0)
                  .map((p) => `${p.name} +${fmt(p.net)}`)
                  .join('、') || '平手分池'}
          </span>
        </div>
      )}
      {hand.highlight && (
        <div className="record-pot record-highlight">
          <Flame aria-hidden size={17} />
          <span>{hand.highlight.label}</span>
          <span>{hand.highlight.detail}</span>
        </div>
      )}
      <table className="records-table" aria-label="本手结算">
        <thead><tr><th>玩家</th><th>投入</th><th>赢得</th><th>盈亏</th></tr></thead>
        <tbody>
          {hand.players.map((p) => (
            <tr key={p.seat} className={p.id === me ? 'is-me' : ''}>
              <th scope="row">{p.name}{p.id === me && <span className="record-self">我</span>}</th>
              <td>{fmt(p.won - p.net + (p.bountyNet ?? 0) + (p.squidNet ?? 0) + (p.sideBetNet ?? 0))}</td>
              <td>{fmt(p.won)}</td>
              <td><Net value={p.net} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {hand.log?.length > 0 && (
        <details>
          <summary>行动回顾</summary>
          <ActionLog log={hand.log} />
        </details>
      )}
    </section>
  )
}

export function History({ v, close }: { v: Snapshot; close: () => void }) {
  const [tab, setTab] = useState<(typeof tabs)[number][0]>(v.phase === 'result' ? 'hands' : 'live')
  const [selected, select] = useState<Summary | undefined>(tab === 'hands' ? v.history[0] : undefined)
  const hand = v.history.find((h) => h.hand === selected?.hand) ?? selected ?? v.history[0]
  useEffect(() => {
    if (tab === 'hands' && !selected && hand) select(hand)
  }, [tab, selected, hand])
  const me = v.players.find((p) => p.seat === v.me)?.id
  return (
    <ToolPanel title="牌局记录" className="records" close={close}>
      <div className="choices records-tabs">
        {tabs.map(([id, label, Icon]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
            <Icon size={18} aria-hidden />{label}
          </button>
        ))}
      </div>
      {tab === 'live' && <Standings v={v} />}
      {tab === 'actions' && <LiveActions v={v} />}
      {tab === 'hands' && (!hand ? (
        <div className="records-empty">还没有已结束的手牌</div>
      ) : (
        <div className="hand-browser">
          <div className="records-scroll hand-index" aria-label="手牌列表">
            {v.history.map((h) => {
              const own = h.players.find((p) => p.id === me)
              return (
                <button key={h.hand} aria-pressed={hand.hand === h.hand} onClick={() => select(h)}>
                  <span>第 {h.hand} 手</span>
                  {own ? <Net value={own.net} /> : <small>未参与</small>}
                  <small>底池 {fmt(h.amount)}</small>
                </button>
              )
            })}
          </div>
          <HandResult key={hand.hand} hand={hand} me={me} />
        </div>
      ))}
    </ToolPanel>
  )
}
