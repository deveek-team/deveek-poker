import { useId, useLayoutEffect, useRef, useState } from 'react'
import { ChartNoAxesColumn, ChevronDown, Flame, Layers, Trophy } from 'lucide-react'
import { DEFAULT_JOKER, HAND_NAMES, usernameKey, type Ranking } from '@deveek/protocol'
import { Avatar, delta, fmt } from './common'
import './ranking.css'

const tiers = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
const tone = (net: number) => net > 0 ? 'up' : net < 0 ? 'down' : ''

function RankingDetails({ row }: { row: Ranking }) {
  const { stats: s, hands } = row
  if (!s) return <div className="records-empty">暂无详细战绩</div>
  const rate = (count: number) => (100 * count / hands).toFixed(1) + '%'
  const play = [
    ['翻前入池率', rate(s.entered)], ['翻前加注率', rate(s.raised)],
    ['独赢主池', fmt(s.mainWins)], ['平分主池', fmt(s.splits)],
    ['不摊牌获胜', fmt(s.uncontested)], ['全下次数', fmt(s.allIns)],
    ['全下净赢次数', fmt(s.allInWins)], ['摊牌次数', fmt(s.showdowns)],
    ['摊牌口袋对', fmt(s.pocketPairs)], ['摊牌 AA / KK', fmt(s.aces) + ' / ' + fmt(s.kings)],
  ]
  const highlights = [
    ['河牌逆转', s.riverKills], ['冤家对撞获胜', s.coolers],
    ['7-2 领赏', s.bounties], ['赏金收入', s.bountyChips],
    ['鱿鱼落单', s.squidLosses], ['外围押中', s.sideBetWins],
  ] as const
  return (
    <section className="ranking-details" aria-label={row.name + '的战绩'}>
      <div>
        <h3><Layers aria-hidden />摊牌牌型</h3>
        <dl>
          {tiers.map(rank => (
            <div key={rank} data-tier={rank} className={s.showdownRanks[rank] ? '' : 'unseen'}>
              <dt>{HAND_NAMES[rank]}</dt><dd>{fmt(s.showdownRanks[rank])}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div>
        <h3><ChartNoAxesColumn aria-hidden />牌风与胜负</h3>
        <dl>
          {play.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </div>
      <div>
        <h3><Flame aria-hidden />个人纪录</h3>
        <dl>
          <div><dt>单手最大净赢</dt><dd className={tone(s.bestNet)}>{delta(s.bestNet)}</dd></div>
          <div><dt>单手最大净亏</dt><dd className={tone(s.worstNet)}>{delta(s.worstNet)}</dd></div>
          <div><dt>独赢最大主池</dt><dd>{fmt(s.biggestPot)}</dd></div>
          <div><dt>最长连胜</dt><dd>{fmt(s.longestStreak)}</dd></div>
          {highlights.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{fmt(value)}</dd></div>)}
        </dl>
      </div>
    </section>
  )
}

export function RankingTable({ rows, name }: { rows: Ranking[]; name: string }) {
  const [selected, select] = useState<string>()
  const detailsId = useId()
  const scroller = useRef<HTMLDivElement>(null)
  const expanded = useRef<HTMLTableSectionElement>(null)
  const me = usernameKey(name)
  // Reveal the selected row below the sticky header, without stealing scroll on polling.
  useLayoutEffect(() => {
    const list = scroller.current, group = expanded.current
    if (!list || !group) return
    const header = list.querySelector('thead')!.offsetHeight
    const top = group.offsetTop - list.scrollTop
    const room = Math.max(header, list.clientHeight - group.offsetHeight)
    list.scrollTop += top - Math.max(header, Math.min(room, top))
  }, [selected])

  return (
    <div className="records-scroll" ref={scroller}>
      <table className="ranking-table" aria-label="历史盈亏榜">
        <thead>
          <tr><th>排名</th><th>玩家</th><th>最强摊牌</th><th>参局手数</th><th>累计盈亏</th></tr>
        </thead>
        {rows.map(row => {
          const key = usernameKey(row.name)
          const own = key === me, open = key === selected
          const best = tiers.find(rank => row.stats?.showdownRanks[rank])
          return (
            <tbody key={key} ref={open ? expanded : undefined}>
              <tr className={['ranking-row', own && 'is-me', open && 'is-open'].filter(Boolean).join(' ')}
                onClick={() => select(open ? undefined : key)}>
                <td data-rank={row.rank}>
                  {row.rank <= 3 && <Trophy aria-hidden size={17} />}
                  <span>{row.rank}</span>
                </td>
                <th scope="row">
                  <button type="button" aria-expanded={open} aria-controls={open ? detailsId : undefined}>
                    <Avatar id={row.joker ?? DEFAULT_JOKER} />
                    <span>{row.name}</span>
                    {own && <span className="record-self">我</span>}
                    <ChevronDown aria-hidden className="ranking-chevron" size={17} />
                  </button>
                </th>
                <td data-tier={best}>{best === undefined ? '—' : HAND_NAMES[best]}</td>
                <td>{fmt(row.hands)}</td>
                <td className={tone(row.net)}>{delta(row.net)}</td>
              </tr>
              {open && (
                <tr><td colSpan={5} id={detailsId}><RankingDetails row={row} /></td></tr>
              )}
            </tbody>
          )
        })}
      </table>
    </div>
  )
}
