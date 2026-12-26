import { useEffect, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { STREETS, type PlayerView, type Snapshot } from '@deveek/protocol'
import { Avatar, fmt, Modal } from './common'
import { chipIcons } from './chips'
import './wagers.css'

function CheckMark() {
  return (
    <svg className="check-mark" viewBox="0 0 12 10" aria-hidden="true" shapeRendering="crispEdges">
      <rect x="10" y="1" width="2" height="2" fill="currentColor" />
      <rect x="9" y="2" width="2" height="2" fill="currentColor" />
      <rect x="8" y="3" width="2" height="2" fill="currentColor" />
      <rect x="7" y="4" width="2" height="2" fill="currentColor" />
      <rect x="6" y="5" width="2" height="2" fill="currentColor" />
      <rect x="5" y="6" width="2" height="2" fill="currentColor" />
      <rect x="4" y="7" width="2" height="2" fill="currentColor" />
      <rect x="3" y="6" width="2" height="2" fill="currentColor" />
      <rect x="2" y="5" width="2" height="2" fill="currentColor" />
      <rect x="1" y="4" width="2" height="2" fill="currentColor" />
    </svg>
  )
}

export function Wager({ player, showCheck = false }: { player: PlayerView; showCheck?: boolean }) {
  if (showCheck && player.bet === 0 && player.status === 'playing' && player.last === '过牌') {
    return (
      <span className="wager checked" data-bet={0}>
        <CheckMark />
        过牌
      </span>
    )
  }
  const value = fmt(player.bet)
  const state = player.bet > 0 ? 'posted' : 'empty'
  return (
    <span
      className={'wager ' + state + (value.length > 5 ? ' long' : '')}
      data-bet={player.bet}
      title={player.name + ' · 本轮已押 ' + value}
      aria-label={'本轮已押 ' + value}
    >
      <img className="bet-chips" src={chipIcons.red} alt="" />
      <b key={player.bet}>{value}</b>
    </span>
  )
}

export function RoundBets({ v }: { v: Snapshot }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (v.actor === v.me) setOpen(false)
  }, [v.actor, v.me])
  if (v.phase === 'waiting' || v.phase === 'draft' || v.phase === 'result') return null
  const players = v.players.filter((p) => p.status !== 'waiting')
  const total = players.reduce((sum, p) => sum + p.bet, 0)
  return (
    <>
      <button
        type="button"
        className="info-pill bets-open"
        aria-label="查看本轮下注"
        title="查看本轮下注"
        onClick={() => setOpen(true)}
      >
        <img className="bet-chips" src={chipIcons.red} alt="" />
        本轮下注
        <ChevronRight aria-hidden />
      </button>
      {open && (
        <Modal title="本轮下注" close={() => setOpen(false)}>
          <div className="bets-summary">
            <span>{STREETS[v.phase]}</span>
            <span>
              本轮合计 <b>{fmt(total)}</b>
            </span>
          </div>
          <div className="bets-scroll">
            <table className="bets-list">
              <thead>
                <tr>
                  <th>玩家</th>
                  <th>本轮已押</th>
                  <th>本手投入</th>
                  <th>剩余筹码</th>
                </tr>
              </thead>
              <tbody>
                {players.map((p) => (
                  <tr key={p.seat} className={p.seat === v.me ? 'is-me' : ''}>
                    <th scope="row">
                      <span className="bet-identity">
                        <Avatar id={p.joker} />
                        <span>
                          {p.name}
                          {p.seat === v.me ? ' · 我' : ''}
                        </span>
                      </span>
                    </th>
                    <td>{fmt(p.bet)}</td>
                    <td>{fmt(p.invested)}</td>
                    <td>{fmt(p.chips)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Modal>
      )}
    </>
  )
}
