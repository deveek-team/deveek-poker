import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { ArrowLeftRight, Clock, Layers, Sparkles } from 'lucide-react'
import { HAND_NAMES, rankLabel, type Card } from '@deveek/protocol'
import { Face, Modal, Suit } from './common'
import { handEffects, madeCards, preloadHandEffects, type MadeHand } from './hand-effects'
import { playHandCue } from './sound'
import './rules.css'

interface CardGroup {
  label: string
  start: number
  span: number
  made: boolean
}

interface HandGuideEntry {
  rank: number
  order: number
  odds: string
  cards: Card[]
  groups: CardGroup[]
  rule: string
  tiebreak: string
  alt?: {
    label: string
    defaultLabel: string
    cards: Card[]
    groups: CardGroup[]
    note: string
  }
  theme: {
    accent: string
    ink: string
    deep: string
    mid: string
    light: string
  }
}

// Ordered strongest (#1 Royal Flush, rank 9) to weakest (#10 High Card, rank 0).
// Probabilities are exact 7-card Texas Hold'em frequencies out of C(52, 7) = 133,784,560.
const HAND_GUIDE: readonly HandGuideEntry[] = [
  {
    rank: 9,
    order: 1,
    odds: '0.003%',
    cards: ['As', 'Ks', 'Qs', 'Js', 'Ts'],
    groups: [{ label: '同花 A-K-Q-J-10', start: 1, span: 5, made: true }],
    rule: '同花色 A、K、Q、J、10，最强牌型。',
    tiebreak: '同为最大牌型，多人同持平分底池。',
    theme: { accent: '#ffda54', ink: '#1f1606', deep: '#2e2618', mid: '#635133', light: '#a68c56' },
  },
  {
    rank: 8,
    order: 2,
    odds: '0.028%',
    cards: ['9h', '8h', '7h', '6h', '5h'],
    groups: [{ label: '五张同花连张', start: 1, span: 5, made: true }],
    rule: '五张花色相同且点数连续的牌。',
    tiebreak: '比最大一张点数；5-4-3-2-A 以 5 计为最小同花顺。',
    alt: {
      label: '看 5-A 最小顺',
      defaultLabel: '看常规同花顺',
      cards: ['5d', '4d', '3d', '2d', 'Ad'],
      groups: [{ label: '最小同花顺 · 以 5 计大', start: 1, span: 5, made: true }],
      note: 'A 可作 1 组成 5-4-3-2-A 最小同花顺，但不可绕连 K-A-2。',
    },
    theme: { accent: '#a0a9ff', ink: '#101433', deep: '#1e2147', mid: '#3e447a', light: '#6e78b8' },
  },
  {
    rank: 7,
    order: 3,
    odds: '0.17%',
    cards: ['Kc', 'Kh', 'Ks', 'Kd', '7s'],
    groups: [
      { label: '四条', start: 1, span: 4, made: true },
      { label: '踢脚', start: 5, span: 1, made: false },
    ],
    rule: '四张同点数牌，外加任意一张单牌。',
    tiebreak: '先比四条点数，相同时比第 5 张踢脚大小。',
    theme: { accent: '#ff7d61', ink: '#240b06', deep: '#331d20', mid: '#663a38', light: '#a35d52' },
  },
  {
    rank: 6,
    order: 4,
    odds: '2.60%',
    cards: ['Td', 'Ts', 'Th', '6s', '6d'],
    groups: [
      { label: '三条', start: 1, span: 3, made: true },
      { label: '一对', start: 4, span: 2, made: true },
    ],
    rule: '三张同点数牌加一对同点数牌（3 + 2）。',
    tiebreak: '先比三条点数，再比对子点数。',
    theme: { accent: '#f7a1c4', ink: '#260d18', deep: '#311f2a', mid: '#613f52', light: '#996c85' },
  },
  {
    rank: 5,
    order: 5,
    odds: '3.03%',
    cards: ['Ac', 'Jc', '8c', '5c', '3c'],
    groups: [{ label: '五张同花色', start: 1, span: 5, made: true }],
    rule: '五张同一花色的牌，点数不必连续。',
    tiebreak: '从最大张起逐张比较；四种花色不分大小。',
    theme: { accent: '#78beff', ink: '#091a2e', deep: '#1b2740', mid: '#364d75', light: '#5e7fb8' },
  },
  {
    rank: 4,
    order: 6,
    odds: '4.62%',
    cards: ['9s', '8h', '7c', '6s', '5d'],
    groups: [{ label: '五张连续点数', start: 1, span: 5, made: true }],
    rule: '五张点数连续的牌，花色不限。',
    tiebreak: '比最大一张点数；A 可连 10 或 2，不可绕连 K-A-2。',
    alt: {
      label: '看 5-A 最小顺',
      defaultLabel: '看常规顺子',
      cards: ['5s', '4h', '3d', '2c', 'As'],
      groups: [{ label: '最小顺子 · 以 5 计大', start: 1, span: 5, made: true }],
      note: 'A 可作 1 组成 5-4-3-2-A 最小顺子，以 5 为最大牌。',
    },
    theme: { accent: '#5ee8be', ink: '#08241d', deep: '#132e2c', mid: '#265c55', light: '#4b968a' },
  },
  {
    rank: 3,
    order: 7,
    odds: '4.83%',
    cards: ['5d', '5c', '5s', '3d', '2s'],
    groups: [
      { label: '三条', start: 1, span: 3, made: true },
      { label: '踢脚', start: 4, span: 2, made: false },
    ],
    rule: '三张同点数牌，外加两张不同单牌。',
    tiebreak: '先比三条点数，再由大到小依次比两张踢脚。',
    theme: { accent: '#e29be4', ink: '#240e26', deep: '#2b1d30', mid: '#573a5e', light: '#8d6494' },
  },
  {
    rank: 2,
    order: 8,
    odds: '23.5%',
    cards: ['Ah', 'As', 'Qc', 'Qh', '2d'],
    groups: [
      { label: '大对', start: 1, span: 2, made: true },
      { label: '小对', start: 3, span: 2, made: true },
      { label: '踢脚', start: 5, span: 1, made: false },
    ],
    rule: '两组不同点数的对子，外加一张踢脚。',
    tiebreak: '先比大对，再比小对，最后比第 5 张踢脚。',
    theme: { accent: '#adb4f5', ink: '#141736', deep: '#1f213b', mid: '#3f436e', light: '#6f74ad' },
  },
  {
    rank: 1,
    order: 9,
    odds: '43.8%',
    cards: ['Jh', 'Jd', '8c', '6h', '4s'],
    groups: [
      { label: '一对', start: 1, span: 2, made: true },
      { label: '踢脚', start: 3, span: 3, made: false },
    ],
    rule: '两张同点数牌，外加三张不同单牌。',
    tiebreak: '先比对子点数，再由大到小依次比三张踢脚。',
    theme: { accent: '#7cd7f7', ink: '#0a202b', deep: '#152a3b', mid: '#2b526e', light: '#5587ab' },
  },
  {
    rank: 0,
    order: 10,
    odds: '17.4%',
    cards: ['Ad', 'Kc', '9s', '5h', '3s'],
    groups: [
      { label: '最高张', start: 1, span: 1, made: true },
      { label: '踢脚', start: 2, span: 4, made: false },
    ],
    rule: '未组成任何牌型时，以最大单牌计力。',
    tiebreak: '从最高张起由大到小逐张比较。',
    theme: { accent: '#9fc0cc', ink: '#0d1e24', deep: '#102430', mid: '#1f4657', light: '#3e778c' },
  },
]

const guideByRank = new Map(HAND_GUIDE.map((entry) => [entry.rank, entry]))

function themeVars(theme: HandGuideEntry['theme']): CSSProperties {
  return {
    '--tier-accent': theme.accent,
    '--tier-ink': theme.ink,
    '--stage-deep': theme.deep,
    '--stage-mid': theme.mid,
    '--stage-light': theme.light,
  } as CSSProperties
}

export function Rules({
  close,
  motion = true,
  currentRank = -1,
}: {
  close: () => void
  motion?: boolean
  currentRank?: number
}) {
  const validCurrent = currentRank >= 0 && currentRank <= 9 ? currentRank : -1
  const [selected, setSelected] = useState<number>(() => (validCurrent >= 0 ? validCurrent : 9))
  const [useAlt, setUseAlt] = useState(false)
  const [replay, setReplay] = useState(0)
  const rowRefs = useRef<Record<number, HTMLButtonElement | null>>({})

  useEffect(() => {
    preloadHandEffects()
  }, [])

  const active = guideByRank.get(selected) ?? HAND_GUIDE[0]
  const altActive = Boolean(active.alt && useAlt)
  const stageCards = altActive ? active.alt!.cards : active.cards
  const stageGroups = altActive ? active.alt!.groups : active.groups
  const stageMade = madeCards(active.rank, stageCards)
  const stageHit: MadeHand | undefined = handEffects[active.rank]
    ? {
        rank: active.rank,
        cards: stageMade,
        owner: replay,
        phase: motion ? 'loop' : 'static',
      }
    : undefined

  function pick(rank: number) {
    if (rank !== selected) {
      setSelected(rank)
      setUseAlt(false)
    }
    setReplay((n) => n + 1)
    playHandCue(rank)
  }

  function handleLadderKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const idx = HAND_GUIDE.findIndex((entry) => entry.rank === selected)
    let nextIdx = -1
    if (event.key === 'ArrowDown') nextIdx = Math.min(HAND_GUIDE.length - 1, idx + 1)
    else if (event.key === 'ArrowUp') nextIdx = Math.max(0, idx - 1)
    else if (event.key === 'Home') nextIdx = 0
    else if (event.key === 'End') nextIdx = HAND_GUIDE.length - 1
    if (nextIdx < 0 || nextIdx === idx) return
    event.preventDefault()
    const nextRank = HAND_GUIDE[nextIdx].rank
    pick(nextRank)
    const button = rowRefs.current[nextRank]
    button?.focus()
    button?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <Modal title="牌型速查" close={close} className="rules-dialog">
      <div className="rules-body">
        <section className="rules-ladder" aria-label="牌力阶梯">
          <div className="rules-ladder-head">
            <span className="ladder-order">最强 → 最弱</span>
            <span className="ladder-legend" aria-hidden="true">
              <i className="legend-dot made" />成牌
              <i className="legend-dot kicker" />踢脚
            </span>
          </div>
          <div className="ranks" onKeyDown={handleLadderKeyDown}>
            {HAND_GUIDE.map((entry) => {
              const isSelected = entry.rank === selected
              const isCurrent = entry.rank === validCurrent
              const madeSet = new Set(madeCards(entry.rank, entry.cards))
              const name = HAND_NAMES[entry.rank]
              return (
                <button
                  key={entry.rank}
                  ref={(node) => {
                    rowRefs.current[entry.rank] = node
                  }}
                  type="button"
                  className={['rank-row', isSelected && 'is-selected', isCurrent && 'is-current']
                    .filter(Boolean)
                    .join(' ')}
                  style={themeVars(entry.theme)}
                  aria-pressed={isSelected}
                  aria-label={`第 ${entry.order} 强 ${name}${isCurrent ? '，当前牌型' : ''}`}
                  data-sound="none"
                  onClick={() => pick(entry.rank)}
                >
                  <span className="rank-no" aria-hidden="true">
                    {entry.order}
                  </span>
                  <span className="rank-name">
                    <b>{name}</b>
                    {isCurrent && (
                      <em className="rank-now">
                        <Sparkles aria-hidden="true" />
                        当前
                      </em>
                    )}
                  </span>
                  <span className="rank-cards" aria-hidden="true">
                    {entry.cards.map((card) => {
                      const suit = card[1]
                      const made = madeSet.has(card)
                      return (
                        <span
                          key={card}
                          className={`rank-card ${suit} ${made ? 'is-made' : 'is-kicker'}`}
                        >
                          {rankLabel(card)}
                          <Suit s={suit} />
                        </span>
                      )
                    })}
                  </span>
                </button>
              )
            })}
          </div>
        </section>

        <div className="rules-detail">
          <section
            className="rules-stage"
            style={themeVars(active.theme)}
            aria-label={`${HAND_NAMES[active.rank]}详情`}
          >
            <div className="stage-head">
              <div className="stage-title">
                <span className="stage-rank-pill">#{active.order}</span>
                <h3>{HAND_NAMES[active.rank]}</h3>
                {active.rank === validCurrent && <span className="stage-now-pill">当前牌型</span>}
              </div>
              <div className="stage-odds" title="7 张牌凑出该牌型的理论概率">
                <span>7张成牌率</span>
                <b>{active.odds}</b>
              </div>
            </div>

            <div className="stage-felt">
              <div className="stage-cards" key={`${active.rank}-${altActive ? 'alt' : 'base'}-${replay}`}>
                {stageCards.map((card, index) => {
                  const isMade = stageMade.includes(card)
                  return (
                    <div
                      key={card}
                      className={`stage-card-slot ${isMade ? 'is-made' : 'is-kicker'}`}
                      style={{ '--card-i': index } as CSSProperties}
                    >
                      <Face card={card} hit={isMade ? stageHit : undefined} />
                    </div>
                  )
                })}
                {stageGroups.map((group) => (
                  <div
                    key={`${group.start}-${group.label}`}
                    className={`stage-group ${group.made ? 'is-made' : 'is-kicker'}`}
                    style={{ gridColumn: `${group.start} / span ${group.span}` }}
                  >
                    <span>{group.label}</span>
                  </div>
                ))}
              </div>
              <div className="stage-felt-actions">
                {active.alt && (
                  <button
                    type="button"
                    className="stage-alt-btn"
                    aria-pressed={altActive}
                    onClick={() => {
                      setUseAlt((prev) => !prev)
                      setReplay((n) => n + 1)
                    }}
                  >
                    <ArrowLeftRight aria-hidden="true" />
                    {altActive ? active.alt.defaultLabel : active.alt.label}
                  </button>
                )}
              </div>
            </div>

            <dl className="stage-guide">
              <div>
                <dt>构成</dt>
                <dd>{altActive ? active.alt!.note : active.rule}</dd>
              </div>
              <div>
                <dt>比大小</dt>
                <dd>{active.tiebreak}</dd>
              </div>
            </dl>
          </section>

          <div className="rules-notes" role="note" aria-label="德州通用规则">
            <div>
              <Layers aria-hidden="true" />
              <span>从两张底牌和五张公共牌中选出最强的五张。牌力相同则平分底池，花色不分大小。</span>
            </div>
            <div>
              <Clock aria-hidden="true" />
              <span>行动超时自动过牌，无法过牌时自动弃牌。筹码仅供本房间娱乐。</span>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  )
}
