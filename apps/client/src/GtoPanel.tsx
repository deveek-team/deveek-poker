import { useEffect, useState } from 'react'
import { CheckCircle2, Pause, Sparkles } from 'lucide-react'
import { SUIT_GLYPH, rankLabel, type Card, type Move } from '@deveek/protocol'
import type { GtoActionAdvice, GtoAdvice } from '@deveek/poker-engine/gto'
import { Modal } from './common'
import { cachedGtoAdvice, requestGtoAdvice } from './gto-client'
import type { PracticeCoach } from './network'

function formatEv(evBB: number) {
  const rounded = Math.round(evBB * 10) / 10
  if (Math.abs(rounded) < 0.05) return '0.0 BB'
  return (rounded > 0 ? '+' : '') + rounded.toFixed(1) + ' BB'
}

function actionTone(move: Move): 'raise' | 'call' | 'fold' {
  if (move.type === 'raise') return 'raise'
  if (move.type === 'fold') return 'fold'
  return 'call'
}

function cardTone(card: Card) {
  return card[1] === 'h' || card[1] === 'd' ? 'red' : 'dark'
}

export function GtoModal({
  cacheKey,
  cards,
  coach,
  close,
  onApply,
}: {
  cacheKey: string
  cards: readonly Card[]
  coach: PracticeCoach
  close: () => void
  onApply: (move: Move) => void
}) {
  const [advice, setAdvice] = useState<GtoAdvice | undefined>(() => cachedGtoAdvice(cacheKey))
  const [error, setError] = useState<string>()

  useEffect(() => {
    coach.setPaused(true)
    return () => coach.setPaused(false)
  }, [coach])

  useEffect(() => {
    const cached = cachedGtoAdvice(cacheKey)
    if (cached) {
      setAdvice(cached)
      setError(undefined)
      return
    }
    const position = coach.gtoPosition()
    if (!position) {
      setError('当前不在你的行动回合')
      return
    }
    let cancelled = false
    setAdvice(undefined)
    setError(undefined)
    void requestGtoAdvice(cacheKey, position)
      .then((result) => {
        if (!cancelled) setAdvice(result)
      })
      .catch(() => {
        if (!cancelled) setError('暂时无法生成建议，请稍后再试')
      })
    return () => {
      cancelled = true
    }
  }, [cacheKey, coach])

  const applyLabel = (best: GtoActionAdvice) =>
    best.move.type === 'raise' ? `填入推荐 · ${best.label}` : `采用推荐 · ${best.label}`

  return (
    <Modal title="GTO 建议" close={close} className="gto-dialog">
      <div className="gto-topbar">
        <div className="gto-hand-info">
          <span className="gto-cards" aria-label="你的底牌">
            {cards.map((c) => (
              <span key={c} className={'gto-card-pill ' + cardTone(c)}>
                {rankLabel(c)}
                {SUIT_GLYPH[c[1]]}
              </span>
            ))}
          </span>
          {advice && <strong className="gto-hand-code">{advice.handCode}</strong>}
          {advice && <span className="gto-pos">{advice.positionLabel}</span>}
        </div>
        <div className="gto-badges">
          {advice && (
            <span className={'gto-mode-badge ' + advice.mode}>{advice.modeLabel}</span>
          )}
          <span className="gto-paused" role="status">
            <Pause aria-hidden="true" />
            已暂停计时
          </span>
        </div>
      </div>

      {error ? (
        <p className="gto-loading">{error}</p>
      ) : !advice ? (
        <p className="gto-loading">正在计算当前局面…</p>
      ) : (
        <div className="gto-body">
          <div className="gto-main">
            <div className="gto-spot">{advice.spotLabel}</div>
            <ul className="gto-lines" aria-label="GTO 策略分布">
              {advice.actions.map((item) => {
                const pct = Math.round(item.frequency * 100)
                const isBest = item === advice.best
                const isZero = pct === 0
                const tone = actionTone(item.move)
                const key = item.move.type + (item.move.type === 'raise' ? '-' + item.move.to : '')
                return (
                  <li
                    key={key}
                    className={[
                      'gto-line',
                      tone,
                      isBest && 'is-best',
                      isZero && 'is-zero',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <div className="gto-line-head">
                      <span className="gto-line-label">
                        {isBest && <Sparkles className="gto-star" aria-hidden="true" />}
                        <strong>{item.label}</strong>
                        {item.sizeTag && <span className="gto-size-tag">{item.sizeTag}</span>}
                      </span>
                      <span className="gto-line-nums">
                        {item.evBB !== undefined && (
                          <span
                            className={
                              'gto-ev ' +
                              (item.evBB > 0.05 ? 'pos' : item.evBB < -0.05 ? 'neg' : 'flat')
                            }
                          >
                            {formatEv(item.evBB)}
                          </span>
                        )}
                        <b className="gto-pct">{pct}%</b>
                      </span>
                    </div>
                    <div className="gto-bar" aria-hidden="true">
                      <span className="gto-bar-fill" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>

          <div className="gto-side">
            <div className="gto-stats">
              <div className="gto-stat">
                <span>估算胜率</span>
                <b>{Math.round(advice.equity * 100)}%</b>
              </div>
              {advice.potOdds !== undefined ? (
                <div className="gto-stat">
                  <span>底池赔率</span>
                  <b className={advice.equity >= advice.potOdds ? 'good' : 'warn'}>
                    {Math.round(advice.potOdds * 100)}%
                  </b>
                </div>
              ) : (
                <div className="gto-stat">
                  <span>有效筹码</span>
                  <b>{Math.round(advice.effectiveBB)} BB</b>
                </div>
              )}
            </div>
            <p className="gto-summary">{advice.summary}</p>
            <button
              type="button"
              className={
                'block gto-apply ' +
                (advice.best.move.type === 'raise'
                  ? 'red'
                  : advice.best.move.type === 'fold'
                    ? ''
                    : 'blue')
              }
              onClick={() => onApply(advice.best.move)}
            >
              <CheckCircle2 aria-hidden="true" />
              {applyLabel(advice.best)}
            </button>
          </div>
        </div>
      )}
    </Modal>
  )
}
