import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowRight,
  Backpack,
  Coins,
  Crown,
  Flame,
  Heart,
  Layers,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Skull,
  Sparkles,
  Swords,
  Trash2,
  Trophy,
  Undo2,
  Wand2,
} from 'lucide-react'
import {
  RANKS,
  SUITS,
  SUIT_GLYPH,
  isWildCard,
  rankLabel,
  type Card,
  type ChallengeCardTag,
  type ChallengeItemId,
  type ChallengeJokerId,
  type ChallengeRelicId,
  type ChallengeTableView,
} from '@deveek/protocol'
import {
  CHALLENGE_ASCENSIONS,
  CHALLENGE_BOT_PERSONAS,
  CHALLENGE_ITEMS,
  CHALLENGE_MUTATORS,
  CHALLENGE_RELICS,
  MAX_BANNED_RANKS,
  MAX_BANNED_SUITS,
  MAX_ITEM_SLOTS,
  MAX_RELICS,
  MAX_SQUAD_JOKERS,
  MAX_WILD_CARDS,
  MIN_DECK_SIZE,
  MYSTERY_EVENTS,
  STARTING_BLESSINGS,
  computeEffectiveStartStack,
  computeStageMaxHands,
  detectActiveCombos,
  fullStandardDeck,
  getAscensionSpec,
  getChallengeJokerSpec,
  getEffectiveStageSpec,
  isBlankChallengeJoker,
  shopUpgradeCost,
  stageBlindForHand,
  starterOffer,
  type ChallengeMetaProgress,
  type ChallengeRunState,
  type StartingBlessing,
} from '@deveek/poker-engine/challenge'
import { Avatar, Modal, Suit, fmt } from './common'
import { tipEvents } from './Tooltip'
import {
  buildAscensionTip,
  buildChallengeBlessingTip,
  buildChallengeBuffTip,
  buildChallengeComboTip,
  buildChallengeEnemyTip,
  buildChallengeEventChoiceTip,
  buildChallengeItemTip,
  buildChallengeJokerTip,
  buildChallengeMutatorTip,
  buildChallengeRelicTip,
  buildChallengeSquadSummaryTip,
  buildChallengeStartStackTip,
  buildConceptTip,
  buildGildedCardTip,
} from './tooltip-builders'
import './challenge.css'

const RARITY_LABEL = { common: '普通', rare: '稀有', legendary: '传说' } as const
const ACT_TITLES = ['', '第一幕 · 暗巷赌桌', '第二幕 · 霓虹金库', '第三幕 · 午夜王座'] as const
const ALL_52 = fullStandardDeck()

/**
 * Renders either a formal pixel-art Joker Avatar (when `spec.art` exists)
 * or a cohesive Blank Joker Card placeholder (`白板小丑`) displaying rarity border,
 * archetype band, sigil glyph, and title.
 */
export function ChallengeJokerPortrait({
  id,
  level = 1,
}: {
  id: ChallengeJokerId
  level?: 1 | 2
}) {
  const spec = getChallengeJokerSpec(id)
  if (!isBlankChallengeJoker(spec) && spec.art) {
    return (
      <span className={'ch-joker-art-wrap' + (level >= 2 ? ' is-gold' : '')}>
        <Avatar id={spec.art} />
      </span>
    )
  }
  return (
    <span
      className={`ch-blank-joker is-${spec.rarity}${level >= 2 ? ' is-gold' : ''}`}
      style={{ '--joker-accent': spec.accent } as CSSProperties}
      role="img"
      aria-label={`${spec.name}（${spec.archetype}·${RARITY_LABEL[spec.rarity]}白板小丑）`}
    >
      <span className="ch-blank-top">{spec.archetype}</span>
      <span className="ch-blank-sigil" aria-hidden="true">
        {spec.sigil}
      </span>
      <span className="ch-blank-foot">{level >= 2 ? '★鎏金' : '白板'}</span>
    </span>
  )
}

type DeckForgeMode = 'view' | 'trim' | 'gild' | 'print' | 'tag_dual' | 'tag_float'

function DeckMatrix({
  deck,
  gildedCards,
  cardTags,
  bannedRanks = [],
  bannedSuits = [],
  relics,
  squad,
  mode = 'view',
  onSelectCard,
}: {
  deck: readonly Card[]
  gildedCards: readonly Card[]
  cardTags?: Record<Card, ChallengeCardTag[]>
  bannedRanks?: readonly string[]
  bannedSuits?: readonly string[]
  relics?: readonly ChallengeRelicId[]
  squad?: readonly { id: ChallengeJokerId }[]
  mode?: DeckForgeMode
  onSelectCard?: (card: Card) => void
}) {
  const counts = useMemo(() => {
    const map = new Map<Card, number>()
    for (const c of deck) map.set(c, (map.get(c) ?? 0) + 1)
    return map
  }, [deck])
  const gilded = useMemo(() => new Set(gildedCards), [gildedCards])
  const wildCount = counts.get('W*') ?? 0
  return (
    <div className="ch-deck-wrap">
      {(wildCount > 0 || bannedRanks.length > 0 || bannedSuits.length > 0) && (
        <div className="ch-shoe-pills">
          {wildCount > 0 && (
            <span
              className="ch-tag is-gold"
              {...tipEvents(() => buildConceptTip('wild_card'))}
            >
              ★ 鬼牌 ×{wildCount}
            </span>
          )}
          {bannedRanks.length > 0 && (
            <span
              className="ch-tag is-danger"
              {...tipEvents(() => buildConceptTip('ban_draw'))}
            >
              禁抽点数：{bannedRanks.map((r) => (r === 'T' ? '10' : r)).join(' ')}
            </span>
          )}
          {bannedSuits.length > 0 && (
            <span
              className="ch-tag is-danger"
              {...tipEvents(() => buildConceptTip('ban_draw'))}
            >
              禁抽花色：{bannedSuits.map((s) => SUIT_GLYPH[s]).join(' ')}
            </span>
          )}
        </div>
      )}
      <div className="ch-deck-grid" role="group" aria-label="牌库卡牌一览">
        {[...SUITS].map((s) =>
          [...RANKS].map((r) => {
            const card = r + s
            const count = counts.get(card) ?? 0
            const has = count > 0
            const isGold = has && gilded.has(card)
            const tags = cardTags?.[card] ?? []
            const isBanned = bannedRanks.includes(r) || bannedSuits.includes(s)
            const clickable =
              Boolean(onSelectCard) &&
              has &&
              ((mode === 'trim' && deck.length > MIN_DECK_SIZE) ||
                (mode === 'gild' && !isGold) ||
                mode === 'print' ||
                (mode === 'tag_dual' && !tags.includes('dual_suit')) ||
                (mode === 'tag_float' && !tags.includes('float_rank')))
            const tagLabel =
              tags.includes('dual_suit') && tags.includes('float_rank')
                ? '双±'
                : tags.includes('dual_suit')
                  ? '双'
                  : tags.includes('float_rank')
                    ? '±'
                    : ''
            return (
              <button
                type="button"
                key={card}
                aria-disabled={!clickable || undefined}
                tabIndex={clickable ? 0 : -1}
                className={[
                  'ch-mini-card',
                  s,
                  !has && 'is-missing',
                  isGold && 'is-gilded',
                  tags.length > 0 && 'is-tagged',
                  isBanned && 'is-banned',
                  !clickable && 'is-static',
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-label={
                  rankLabel(card) +
                  SUIT_GLYPH[s] +
                  (count > 1 ? `×${count}` : '') +
                  (!has ? '（已删）' : isGold ? '（镀金）' : '') +
                  (isBanned ? '（己方禁抽）' : '')
                }
                onClick={() => clickable && onSelectCard?.(card)}
                {...tipEvents(() =>
                  buildGildedCardTip(card, {
                    isGilded: isGold,
                    isMissing: !has,
                    mode,
                    count,
                    tags,
                    relics,
                    squad,
                    gildedCount: gildedCards.length,
                  }),
                )}
              >
                <span>{rankLabel(card)}</span>
                <span>{SUIT_GLYPH[s]}</span>
                {count > 1 && <em className="ch-mini-count">×{count}</em>}
                {tagLabel && <i className="ch-mini-tag">{tagLabel}</i>}
              </button>
            )
          }),
        )}
      </div>
    </div>
  )
}

export function ChallengeEntryDialog({
  meta,
  savedRun,
  close,
  onStartNew,
  onResume,
  onAbandonSaved,
}: {
  meta: ChallengeMetaProgress
  savedRun?: ChallengeRunState
  close: () => void
  onStartNew: (ascension: number, joker: ChallengeJokerId, blessing: StartingBlessing['id'], seed: number) => void
  onResume: () => void
  onAbandonSaved: () => void
}) {
  const [seed, setSeed] = useState(() => (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0)
  const offer = useMemo(() => starterOffer(seed), [seed])
  const [ascension, setAscension] = useState(() => Math.min(meta.maxUnlockedAscension, 1))
  const [selectedJoker, setSelectedJoker] = useState<ChallengeJokerId>(offer[0])
  const [blessing, setBlessing] = useState<StartingBlessing['id']>('gold_vault')

  const effectiveJoker = offer.includes(selectedJoker) ? selectedJoker : offer[0]
  const ascSpec = getAscensionSpec(ascension)

  return (
    <Modal title="肉鸽爬塔 · 午夜赌局" className="challenge-entry-dialog" close={close}>
      {savedRun && (
        <div className="ch-resume-card">
          <div className="ch-resume-info">
            <strong>检测到未完成的挑战存档</strong>
            <span>
              {savedRun.ascension} 阶 · 第 {savedRun.act}-{savedRun.stage} 关 · 火漆命{' '}
              {savedRun.lives}/{savedRun.maxLives} · 黑金 {fmt(savedRun.gold)} ·{' '}
              {savedRun.squad.map((j) => getChallengeJokerSpec(j.id).name).join(' / ')}
            </span>
          </div>
          <div className="ch-resume-actions">
            <button type="button" className="block green" onClick={onResume}>
              <ArrowRight />
              继续挑战
            </button>
            <button type="button" className="block slate" onClick={onAbandonSaved}>
              <Trash2 />
              清除旧档
            </button>
          </div>
        </div>
      )}

      <div className="ch-meta-strip">
        <div className="ch-meta-tile">
          <span>已解锁阶位</span>
          <b>{meta.maxUnlockedAscension} / 5 阶</b>
        </div>
        <div className="ch-meta-tile">
          <span>通关 / 总局数</span>
          <b>
            {meta.totalWins} / {meta.totalRuns}
          </b>
        </div>
        <div className="ch-meta-tile">
          <span>最高通关</span>
          <b className="ch-meta-text">
            {meta.bestClearedAscension > 0 ? `通关 · ${meta.bestClearedAscension}阶` : '尚未通关'}
          </b>
        </div>
      </div>

      <div className="ch-section-head">
        <strong className="has-tip-hint" {...tipEvents(() => buildConceptTip('ascension'))}>
          1. 选择赌注阶位
        </strong>
        <span>通关当前最高阶位解锁下一阶</span>
      </div>
      <div className="ch-asc-grid" role="group" aria-label="选择赌注阶位">
        {CHALLENGE_ASCENSIONS.map((a) => {
          const locked = a.level > meta.maxUnlockedAscension
          return (
            <button
              type="button"
              key={a.level}
              className={'ch-asc-btn' + (locked ? ' is-locked' : '')}
              aria-disabled={locked || undefined}
              aria-pressed={ascension === a.level}
              onClick={() => !locked && setAscension(a.level)}
              {...tipEvents(() => buildAscensionTip(a, locked))}
            >
              <b>{locked ? <Lock size={14} /> : `${a.level} 阶`}</b>
              <span>{a.name.split(' · ')[1]}</span>
            </button>
          )
        })}
      </div>
      <div className="ch-asc-desc">
        <strong>{ascSpec.name}</strong>：{ascSpec.summary}
      </div>

      <div className="ch-section-head">
        <strong>2. 初始小丑（三选一）</strong>
        <button
          type="button"
          className="ch-hud-inspect"
          onClick={() => {
            const nextSeed = (seed + 0x9e3779b9) >>> 0
            setSeed(nextSeed)
            setSelectedJoker(starterOffer(nextSeed)[0])
          }}
        >
          <RefreshCw size={13} />
          换一批
        </button>
      </div>
      <div className="ch-pick-grid" role="group" aria-label="选择初始小丑">
        {offer.map((id) => {
          const spec = getChallengeJokerSpec(id)
          return (
            <button
              type="button"
              key={id}
              className={`ch-joker-pick is-${spec.rarity}`}
              aria-pressed={effectiveJoker === id}
              onClick={() => setSelectedJoker(id)}
              {...tipEvents(() => buildChallengeJokerTip(id, { level: 1, showUpgradeHint: true }))}
            >
              <div className="ch-joker-pick-head">
                <ChallengeJokerPortrait id={id} />
                <div className="ch-joker-pick-meta">
                  <strong>{spec.name}</strong>
                  <div className="ch-tag-row">
                    <span className={`ch-tag is-${spec.rarity}`}>
                      {RARITY_LABEL[spec.rarity]} · {spec.archetype}
                    </span>
                    <span className="ch-tag">
                      {spec.kind === 'active' ? '主动' : '被动'}
                    </span>
                  </div>
                </div>
              </div>
              <div className="ch-passive-line">{spec.text}</div>
              <div className="ch-skill-line">
                <b>★鎏金</b>：{spec.goldText}
              </div>
            </button>
          )
        })}
      </div>

      <div className="ch-section-head">
        <strong>3. 开局赐福（六选一）</strong>
      </div>
      <div className="ch-pick-grid" role="group" aria-label="选择开局赐福">
        {STARTING_BLESSINGS.map((b) => (
          <button
            type="button"
            key={b.id}
            className="ch-blessing-card"
            aria-pressed={blessing === b.id}
            onClick={() => setBlessing(b.id)}
            {...tipEvents(() => buildChallengeBlessingTip(b))}
          >
            <strong>{b.name}</strong>
            <span>{b.text}</span>
          </button>
        ))}
      </div>

      <button
        type="button"
        className="block primary red"
        onClick={() => onStartNew(ascension, effectiveJoker, blessing, seed)}
      >
        <Swords />
        踏入午夜赌局（{ascension} 阶）
      </button>
    </Modal>
  )
}

export function ChallengeBuildModal({
  squad,
  relics,
  items,
  deck,
  gildedCards,
  cardTags = {},
  bannedRanks = [],
  bannedSuits = [],
  mutators,
  bossTitle,
  bossPowerText,
  bossActiveRule,
  enemyPersonas,
  close,
}: {
  squad: ChallengeRunState['squad']
  relics: readonly ChallengeRelicId[]
  items: readonly ChallengeItemId[]
  deck: readonly Card[]
  gildedCards: readonly Card[]
  cardTags?: Record<Card, ChallengeCardTag[]>
  bannedRanks?: readonly string[]
  bannedSuits?: readonly string[]
  mutators?: readonly ChallengeTableView['mutators'][number][]
  bossTitle?: string
  bossPowerText?: string
  bossActiveRule?: string
  enemyPersonas?: ChallengeTableView['enemyPersonas']
  close: () => void
}) {
  const personaList = enemyPersonas ? Object.values(enemyPersonas) : []
  const wildCount = useMemo(() => deck.filter(isWildCard).length, [deck])
  const taggedCount = Object.keys(cardTags).length
  const activeCombos = useMemo(
    () =>
      detectActiveCombos({
        squad,
        relics,
        items,
        deckSize: deck.length,
        wildCount,
        bannedCount: bannedRanks.length + bannedSuits.length,
        taggedCount,
      }),
    [squad, relics, items, deck.length, wildCount, bannedRanks.length, bannedSuits.length, taggedCount],
  )
  return (
    <Modal title="当前构筑与牌库" className="challenge-build-dialog" close={close}>
      {bossTitle && bossPowerText && (
        <div
          className="ch-boss-power"
          {...tipEvents(() =>
            buildChallengeEnemyTip({
              name: bossTitle,
              persona: 'balanced_pro',
              isBoss: true,
              bossTitle,
              bossPowerText,
              bossActiveRule,
            }),
          )}
        >
          <strong>{bossTitle}</strong>
          {bossPowerText}
          {bossActiveRule && <div className="ch-boss-active-rule">本手生效：{bossActiveRule}</div>}
        </div>
      )}
      {activeCombos.length > 0 && (
        <>
          <div className="ch-section-head">
            <strong className="has-tip-hint" {...tipEvents(() => buildConceptTip('combo_synergy'))}>
              已激活连携组合（{activeCombos.length} 套）
            </strong>
            <span>对局打法指引</span>
          </div>
          <div className="ch-combo-list">
            {activeCombos.map((c) => (
              <div className="ch-combo-card" key={c.id} {...tipEvents(() => buildChallengeComboTip(c))}>
                <div className="ch-combo-head">
                  <strong>⚡ {c.name}</strong>
                  <span className="ch-tag is-gold">{c.pieces.join(' + ')}</span>
                </div>
                <span>{c.tip}</span>
              </div>
            ))}
          </div>
        </>
      )}
      {personaList.length > 0 && (
        <>
          <div className="ch-section-head">
            <strong>本桌对手牌风</strong>
          </div>
          <div className="ch-mutator-list">
            {personaList.map((ep, i) => (
              <div
                className={'ch-mutator-row' + (ep.isBoss ? ' is-danger' : '')}
                key={`${ep.persona}-${i}`}
                {...tipEvents(() =>
                  buildChallengeEnemyTip({
                    name: ep.label,
                    persona: ep.persona,
                    isBoss: ep.isBoss,
                    bossTitle: ep.isBoss ? bossTitle : undefined,
                    bossPowerText: ep.isBoss ? bossPowerText : undefined,
                    bossActiveRule: ep.isBoss ? bossActiveRule : undefined,
                  }),
                )}
              >
                <strong>{ep.isBoss ? `BOSS · ${ep.label}` : ep.label}</strong>
                <span>{ep.tip}</span>
              </div>
            ))}
          </div>
        </>
      )}
      {mutators && mutators.length > 0 && (
        <>
          <div className="ch-section-head">
            <strong>本桌环境规则</strong>
          </div>
          <div className="ch-mutator-list">
            {mutators.map((id) => {
              const m = CHALLENGE_MUTATORS[id]
              if (!m) return null
              return (
                <div
                  className={'ch-mutator-row' + (m.severity === 'danger' ? ' is-danger' : '')}
                  key={id}
                  {...tipEvents(() => buildChallengeMutatorTip(id))}
                >
                  <strong>{m.name}</strong>
                  <span>{m.text}</span>
                </div>
              )
            })}
          </div>
        </>
      )}

      <div className="ch-section-head">
        <strong>
          小丑队列（{squad.length}/{MAX_SQUAD_JOKERS}）
        </strong>
      </div>
      <div className="ch-enemy-list">
        {squad.map((j) => {
          const spec = getChallengeJokerSpec(j.id)
          return (
            <div
              className={'ch-squad-row' + (j.level >= 2 ? ' is-gold' : '')}
              key={j.id}
              {...tipEvents(() =>
                buildChallengeJokerTip(j.id, {
                  level: j.level,
                  wait: j.wait,
                  owned: { squad, relics, items },
                }),
              )}
            >
              <ChallengeJokerPortrait id={j.id} level={j.level} />
              <div className="ch-squad-info">
                <strong>
                  {spec.name} {j.level >= 2 ? '★鎏金 Lv.2' : 'Lv.1'}
                </strong>
                <span>
                  [{spec.archetype} · {spec.kind === 'active' ? (j.wait > 0 ? `冷却 ${j.wait} 手` : '主动就绪') : '常驻被动'}]{' '}
                  {j.level >= 2 ? spec.goldText : spec.text}
                </span>
              </div>
            </div>
          )
        })}
      </div>

      <div className="ch-section-head">
        <strong>
          秘技护符（{relics.length}/{MAX_RELICS} 件）
        </strong>
      </div>
      {relics.length ? (
        <div className="ch-shelf">
          {relics.map((id) => {
            const r = CHALLENGE_RELICS[id]
            return (
              <div
                className={`ch-goods-card is-${r.rarity}`}
                key={id}
                {...tipEvents(() => buildChallengeRelicTip(id, { owned: { squad, relics, items } }))}
              >
                <span className={`ch-tag is-${r.rarity}`}>
                  {RARITY_LABEL[r.rarity]} · {r.archetype}
                </span>
                <strong>{r.name}</strong>
                <p>{r.text}</p>
              </div>
            )
          })}
        </div>
      ) : (
        <p>暂未获得秘技护符，过关战利品与午夜黑市均可获取。</p>
      )}

      <div className="ch-section-head">
        <strong>
          老千道具袋（{items.length}/{MAX_ITEM_SLOTS}）
        </strong>
      </div>
      {items.length ? (
        <div className="ch-shelf">
          {items.map((id, i) => {
            const it = CHALLENGE_ITEMS[id]
            return (
              <div
                className="ch-goods-card"
                key={`${id}-${i}`}
                {...tipEvents(() => buildChallengeItemTip(id, { owned: { squad, relics, items } }))}
              >
                <strong>{it.name}</strong>
                <p>{it.text}</p>
              </div>
            )
          })}
        </div>
      ) : (
        <p>道具袋为空。</p>
      )}

      <div className="ch-section-head">
        <strong>
          当前牌库（{deck.length} 张 ·{' '}
          <span className="has-tip-hint" {...tipEvents(() => buildConceptTip('wild_card'))}>
            ★{wildCount}鬼牌
          </span>{' '}
          ·{' '}
          <span className="has-tip-hint" {...tipEvents(() => buildConceptTip('gilded'))}>
            {gildedCards.length}镀金
          </span>
          {taggedCount > 0 ? ` · ${taggedCount}贴标` : ''}）
        </strong>
        <span>
          {[...SUITS].map((s) => `${SUIT_GLYPH[s]}${deck.filter((c) => c[1] === s).length}`).join(' ')}
        </span>
      </div>
      <DeckMatrix
        deck={deck}
        gildedCards={gildedCards}
        cardTags={cardTags}
        bannedRanks={bannedRanks}
        bannedSuits={bannedSuits}
        relics={relics}
        squad={squad}
        mode="view"
      />
    </Modal>
  )
}

function TopStatusBar({
  run,
  onInspect,
  onLeave,
}: {
  run: ChallengeRunState
  onInspect: () => void
  onLeave: () => void
}) {
  const effectiveStack = computeEffectiveStartStack(run)
  const ascSpec = getAscensionSpec(run.ascension)
  return (
    <div className="ch-topbar">
      <div className="ch-topbar-stats">
        <span className="ch-stat-pill is-asc" {...tipEvents(() => buildAscensionTip(ascSpec, false))}>
          <Crown size={15} />
          <b>{run.ascension} 阶</b>
        </span>
        <span
          className="ch-stat-pill is-lives"
          {...tipEvents(() =>
            buildConceptTip('wax_lives', { title: `♥ 火漆命（${run.lives}/${run.maxLives}）` }),
          )}
        >
          <Heart size={15} />
          火漆命 <b>{run.lives}/{run.maxLives}</b>
        </span>
        <span
          className="ch-stat-pill is-gold"
          {...tipEvents(() =>
            buildConceptTip('black_gold', { title: `🪙 黑金币（${fmt(run.gold)}）` }),
          )}
        >
          <Coins size={15} />
          黑金 <b>{fmt(run.gold)}</b>
        </span>
        <span
          className="ch-stat-pill"
          {...tipEvents(() => buildChallengeStartStackTip(run, effectiveStack))}
        >
          本金 <b>{fmt(effectiveStack)}</b>
        </span>
        <span
          className="ch-stat-pill"
          {...tipEvents(() =>
            buildConceptTip('deck_trim', {
              title: `牌库 ${run.deck.length}/${ALL_52.length} 张 · ★ ${run.gildedCards.length} 镀金`,
              extraConcepts: run.gildedCards.length > 0 ? ['gilded'] : undefined,
            }),
          )}
        >
          <Layers size={15} />
          牌库 <b>{run.deck.length}</b>
        </span>
      </div>
      <div className="ch-topbar-actions">
        <button type="button" className="block purple" onClick={onInspect}>
          <Backpack size={16} />
          构筑与牌库
        </button>
        <button type="button" className="block slate" onClick={onLeave}>
          <Undo2 size={16} />
          暂存返回
        </button>
      </div>
    </div>
  )
}

export function ChallengeMapScreen({
  run,
  onChooseRoute,
  onEnterStage,
  onLeave,
}: {
  run: ChallengeRunState
  onChooseRoute: (idx: number) => void
  onEnterStage: () => void
  onLeave: () => void
}) {
  const [inspectOpen, setInspectOpen] = useState(false)
  const needsFork = run.stage === 2 && !run.selectedStage
  const stage = needsFork ? undefined : getEffectiveStageSpec(run)
  const maxHands = stage ? computeStageMaxHands(run, stage) : 0
  const blind1 = stage ? stageBlindForHand(stage, 1) : undefined
  const ante1 =
    stage && blind1
      ? Math.max(5, Math.round((blind1.big * (stage.mutators.includes('heavy_ante') ? 0.5 : 0.2)) / 5) * 5)
      : 0
  const routes = run.routeForks[run.act] ?? []

  return (
    <main className="ch-screen">
      <div className="ch-container">
        <TopStatusBar run={run} onInspect={() => setInspectOpen(true)} onLeave={onLeave} />

        <div className="ch-map-track" role="region" aria-label="三幕挑战路线图">
          {([1, 2, 3] as const).map((act) => (
            <div className={'ch-act-box' + (run.act === act ? ' is-current' : '')} key={act}>
              <div className="ch-act-head">
                <strong>{ACT_TITLES[act]}</strong>
                <span>{run.act > act ? '已通关' : run.act === act ? '进行中' : '未解锁'}</span>
              </div>
              <div className="ch-act-nodes">
                {([1, 2, 3] as const).map((st) => {
                  const done = act < run.act || (act === run.act && st < run.stage)
                  const now = act === run.act && st === run.stage
                  const label = st === 1 ? '试炼桌' : st === 2 ? '精英/奇遇' : 'BOSS'
                  return (
                    <div
                      key={st}
                      className={[
                        'ch-node',
                        done && 'is-done',
                        now && 'is-now',
                        st === 3 && 'is-boss',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      <strong>
                        {act}-{st}
                      </strong>
                      <span>{label}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>

        {needsFork ? (
          <div className="ch-panel">
            <div className="ch-stage-header">
              <h2>第 {run.act}-2 关 · 路线抉择</h2>
              <span className="ch-tag is-rare">二选一</span>
            </div>
            <div className="ch-route-grid">
              {routes.map((opt, idx) => (
                <div
                  key={opt.title}
                  className={'ch-route-card ' + (opt.kind === 'stage' ? 'is-elite' : 'is-event')}
                >
                  <span className={'ch-tag ' + (opt.kind === 'stage' ? 'is-danger' : 'is-rare')}>
                    {opt.badge}
                  </span>
                  <h3>{opt.title}</h3>
                  <p>{opt.subtitle}</p>
                  <button
                    type="button"
                    className={'block ' + (opt.kind === 'stage' ? 'red' : 'purple')}
                    onClick={() => onChooseRoute(idx)}
                  >
                    <ArrowRight />
                    {opt.kind === 'stage' ? '迎战精英桌' : '进入神秘奇遇'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : stage ? (
          <div className="ch-panel">
            <div className="ch-stage-header">
              <h2>
                第 {stage.act}-{stage.stage} 关 · {stage.name}
              </h2>
              <span
                className={
                  'ch-tag ' +
                  (stage.kind === 'boss'
                    ? 'is-danger'
                    : stage.kind === 'elite'
                      ? 'is-warn'
                      : 'is-rare')
                }
              >
                {stage.subtitle}
              </span>
            </div>

            {stage.bossTitle && stage.bossPowerText && (
              <div
                className="ch-boss-power"
                {...tipEvents(() =>
                  buildChallengeEnemyTip({
                    name: stage.bossName ?? stage.bossTitle!,
                    persona: stage.bots.find((b) => b.isBoss)?.persona ?? 'balanced_pro',
                    isBoss: true,
                    bossTitle: stage.bossTitle,
                    bossPowerText: stage.bossPowerText,
                  }),
                )}
              >
                <strong>
                  <Flame size={15} /> {stage.bossTitle}
                </strong>
                {stage.bossPowerText}
              </div>
            )}

            <div className="ch-table-hint">
              <strong>牌桌情报</strong>：{stage.tableHint}
            </div>

            <div className="ch-intel-grid">
              <div className="ch-mutator-list">
                <div className="ch-intel-metrics">
                  <div
                    className="ch-metric"
                    {...tipEvents(() =>
                      buildConceptTip('ko_clear', {
                        title: `目标筹码 · ${fmt(stage.targetChips)}`,
                      }),
                    )}
                  >
                    <span>目标筹码</span>
                    <b>{fmt(stage.targetChips)}</b>
                  </div>
                  <div className="ch-metric">
                    <span>手数上限</span>
                    <b>{maxHands} 手</b>
                  </div>
                  <div
                    className="ch-metric"
                    {...tipEvents(() =>
                      buildConceptTip('ante', {
                        title: blind1
                          ? `起始盲注 ${blind1.big / 2}/${blind1.big} · 底注 ${ante1}`
                          : '盲注与底注',
                        extraConcepts: ['bb_unit'],
                      }),
                    )}
                  >
                    <span>起始盲注 / 底注</span>
                    <b>
                      {blind1 ? `${blind1.big / 2}/${blind1.big} · ${ante1}` : ''}
                    </b>
                  </div>
                </div>

                <div className="ch-section-head">
                  <strong>本桌环境词条</strong>
                  <span>清台淘汰全部对手也可直接过关</span>
                </div>
                {stage.mutators.length ? (
                  stage.mutators.map((id) => {
                    const m = CHALLENGE_MUTATORS[id]
                    if (!m) return null
                    return (
                      <div
                        className={'ch-mutator-row' + (m.severity === 'danger' ? ' is-danger' : '')}
                        key={id}
                        {...tipEvents(() => buildChallengeMutatorTip(id))}
                      >
                        <strong>{m.name}</strong>
                        <span>{m.text}</span>
                      </div>
                    )
                  })
                ) : (
                  <div className="ch-mutator-row">
                    <strong>常规暗巷</strong>
                    <span>无额外环境诅咒，专注读牌与积累黑金币。</span>
                  </div>
                )}
              </div>

              <div className="ch-enemy-list">
                <div className="ch-section-head">
                  <strong>本桌对手（{stage.bots.length} 人）</strong>
                  <span>按牌风针对克制</span>
                </div>
                {stage.bots.map((b, i) => {
                  const pSpec = CHALLENGE_BOT_PERSONAS[b.persona]
                  return (
                    <div
                      className={'ch-enemy-row' + (b.isBoss ? ' is-boss' : '')}
                      key={`${b.name}-${i}`}
                      {...tipEvents(() =>
                        buildChallengeEnemyTip({
                          name: b.name,
                          persona: b.persona,
                          isBoss: b.isBoss,
                          bossTitle: b.isBoss ? stage.bossTitle : undefined,
                          bossPowerText: b.isBoss ? stage.bossPowerText : undefined,
                        }),
                      )}
                    >
                      <Avatar id={b.joker} />
                      <div className="ch-enemy-info">
                        <strong>
                          {b.name} {b.isBoss ? '· BOSS' : ''}
                          <span className="ch-tag ch-persona-tag">{pSpec.label}</span>
                        </strong>
                        <span>{pSpec.tip}</span>
                      </div>
                      <span className="ch-enemy-stack">
                        {fmt(Math.round((computeEffectiveStartStack(run) * b.stackMult) / 10) * 10)}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>

            <button type="button" className="block primary red" onClick={onEnterStage}>
              <Swords />
              入座开战（目标 {fmt(stage.targetChips)}）
            </button>
          </div>
        ) : null}
      </div>

      {inspectOpen && (
        <ChallengeBuildModal
          squad={run.squad}
          relics={run.relics}
          items={run.items}
          deck={run.deck}
          gildedCards={run.gildedCards}
          cardTags={run.cardTags}
          bannedRanks={run.bannedRanks}
          bannedSuits={run.bannedSuits}
          mutators={stage?.mutators}
          bossTitle={stage?.bossTitle}
          bossPowerText={stage?.bossPowerText}
          close={() => setInspectOpen(false)}
        />
      )}
    </main>
  )
}

export function ChallengeRewardScreen({
  run,
  onPickReward,
  onLeave,
}: {
  run: ChallengeRunState
  onPickReward: (idx: number) => void
  onLeave: () => void
}) {
  const [inspectOpen, setInspectOpen] = useState(false)
  const report = run.lastClearReport
  const options = run.rewardOptions ?? []

  return (
    <main className="ch-screen">
      <div className="ch-container">
        <TopStatusBar run={run} onInspect={() => setInspectOpen(true)} onLeave={onLeave} />

        <div className="ch-panel">
          <div className="ch-stage-header">
            <h2>
              <Trophy size={22} /> 破关大捷 · {report?.stageName}
            </h2>
            <span className="ch-tag is-gold">
              {report?.clearedByKo ? '清台完胜' : `达标过关（${report?.handsUsed}/${report?.maxHands} 手）`}
            </span>
          </div>

          {report && (
            <div className="ch-report-strip">
              <div className="ch-metric">
                <span>基础赏金</span>
                <b>+{report.baseGold}</b>
              </div>
              <div className="ch-metric">
                <span>盈余折算</span>
                <b>+{report.surplusGold}</b>
              </div>
              <div className="ch-metric">
                <span>速通 / 清台</span>
                <b>+{report.speedGold}</b>
              </div>
              <div className="ch-metric">
                <span>本关总获黑金</span>
                <b>+{report.totalGold}</b>
              </div>
            </div>
          )}

          <div className="ch-section-head">
            <strong>战利品三选一</strong>
            <span>领取后进入午夜黑市自由构筑</span>
          </div>
          <div className="ch-reward-grid">
            {options.map((opt, idx) => {
              const owned = { squad: run.squad, relics: run.relics, items: run.items }
              const cardTip =
                opt.kind === 'relic' && opt.id
                  ? () => buildChallengeRelicTip(opt.id as ChallengeRelicId, { owned })
                  : (opt.kind === 'joker' || opt.kind === 'upgrade') && opt.id
                    ? () =>
                        buildChallengeJokerTip(opt.id as ChallengeJokerId, {
                          level: opt.kind === 'upgrade' ? 2 : 1,
                          showUpgradeHint: opt.kind !== 'upgrade',
                          owned,
                        })
                    : opt.kind === 'item' && opt.id
                      ? () => buildChallengeItemTip(opt.id as ChallengeItemId, { owned })
                      : opt.kind === 'ban_rank'
                        ? () => buildConceptTip('ban_draw', { title: opt.title, body: opt.subtitle })
                        : opt.kind === 'print_tag'
                          ? () => buildConceptTip('card_tags', { title: opt.title, body: opt.subtitle })
                          : () => buildConceptTip('black_gold', { title: opt.title, body: opt.subtitle })
              return (
                <div
                  key={`${opt.kind}-${opt.id ?? idx}`}
                  className={'ch-reward-card' + (opt.rarity ? ` is-${opt.rarity}` : '')}
                  {...tipEvents(cardTip)}
                >
                  <span className={'ch-tag' + (opt.rarity ? ` is-${opt.rarity}` : '')}>
                    {opt.kind === 'relic'
                      ? `${RARITY_LABEL[opt.rarity ?? 'common']}秘技`
                      : opt.kind === 'joker'
                        ? '小丑招募'
                        : opt.kind === 'upgrade'
                          ? '★ 鎏金觉醒'
                          : opt.kind === 'ban_rank'
                            ? '单向禁抽'
                            : opt.kind === 'print_tag'
                              ? '印牌贴标'
                              : opt.kind === 'extra_stack'
                                ? '本金扩容'
                                : opt.kind === 'item'
                                  ? '老千道具'
                                  : '黑金赏袋'}
                  </span>
                  {(opt.kind === 'joker' || opt.kind === 'upgrade') && opt.id && (
                    <ChallengeJokerPortrait
                      id={opt.id as ChallengeJokerId}
                      level={opt.kind === 'upgrade' ? 2 : 1}
                    />
                  )}
                  <strong>{opt.title}</strong>
                  <p>{opt.subtitle}</p>
                  <button
                    type="button"
                    className={'block ' + (opt.rarity === 'legendary' ? 'orange' : 'green')}
                    onClick={() => onPickReward(idx)}
                  >
                    <Sparkles size={16} />
                    选择此战利品
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {inspectOpen && (
        <ChallengeBuildModal
          squad={run.squad}
          relics={run.relics}
          items={run.items}
          deck={run.deck}
          gildedCards={run.gildedCards}
          cardTags={run.cardTags}
          bannedRanks={run.bannedRanks}
          bannedSuits={run.bannedSuits}
          close={() => setInspectOpen(false)}
        />
      )}
    </main>
  )
}

export function ChallengeShopScreen({
  run,
  onBuyJoker,
  onUpgradeJoker,
  onDismissJoker,
  onBuyRelic,
  onSellRelic,
  onBuyItem,
  onReroll,
  onBanRank,
  onBanSuit,
  onPrintCard,
  onAddWild,
  onTagCard,
  onTrimCard,
  onPurgeSuit,
  onGildCard,
  onBuyLife,
  onNextStage,
  onLeave,
}: {
  run: ChallengeRunState
  onBuyJoker: (idx: number) => void
  onUpgradeJoker: (squadIdx: number) => void
  onDismissJoker: (squadIdx: number) => void
  onBuyRelic: (idx: number) => void
  onSellRelic: (relicIdx: number) => void
  onBuyItem: (idx: number) => void
  onReroll: () => void
  onBanRank: (rank: string) => void
  onBanSuit: (suit: string) => void
  onPrintCard: (card: Card) => void
  onAddWild: () => void
  onTagCard: (card: Card, tag: ChallengeCardTag) => void
  onTrimCard: (card: Card) => void
  onPurgeSuit: (suit: string) => void
  onGildCard: (card: Card) => void
  onBuyLife: () => void
  onNextStage: () => void
  onLeave: () => void
}) {
  const [inspectOpen, setInspectOpen] = useState(false)
  const [forgeMode, setForgeMode] = useState<Exclude<DeckForgeMode, 'view'>>('trim')
  const shop = run.shop
  if (!shop) return null

  const rerollPrice = shop.rerollCost
  const upgradeCost = shopUpgradeCost(run)
  const trimPrice = shop.trimPrice
  const suitPrice = shop.suitPrice
  const gildPrice = shop.gildPrice
  const printPrice = shop.printPrice
  const tagPrice = shop.tagPrice
  const wildCount = run.deck.filter(isWildCard).length
  const activeCombos = detectActiveCombos({
    squad: run.squad,
    relics: run.relics,
    items: run.items,
    deckSize: run.deck.length,
    wildCount,
    bannedCount: run.bannedRanks.length + run.bannedSuits.length,
    taggedCount: Object.keys(run.cardTags).length,
  })

  return (
    <main className="ch-screen">
      <div className="ch-container">
        <TopStatusBar run={run} onInspect={() => setInspectOpen(true)} onLeave={onLeave} />

        {run.lastEventResult && (
          <div className="ch-asc-desc">
            <strong>奇遇结果</strong>：{run.lastEventResult}
          </div>
        )}

        <div className="ch-panel">
          <div className="ch-stage-header">
            <h2>午夜黑市 · 强化构筑</h2>
            <div className="ch-shop-tabs">
              <button
                type="button"
                className="block blue"
                disabled={run.gold < rerollPrice}
                onClick={onReroll}
              >
                <RefreshCw size={15} />
                {rerollPrice === 0 ? '免费刷新 (VIP)' : `刷新黑市 (${rerollPrice}金)`}
              </button>
              <button
                type="button"
                className="block orange"
                disabled={shop.healBought || run.lives >= run.maxLives || run.gold < shop.healPrice}
                onClick={onBuyLife}
                {...tipEvents(() =>
                  buildConceptTip('wax_lives', {
                    title: `重铸火漆命（${run.lives}/${run.maxLives}）`,
                    subtitle: `花费 ${shop.healPrice} 黑金币恢复 1 枚火漆命（每店限 1 次）`,
                  }),
                )}
              >
                <Heart size={15} />
                {run.lives >= run.maxLives
                  ? '火漆已满'
                  : shop.healBought
                    ? '已重铸'
                    : `重铸 +1 命 (${shop.healPrice}金)`}
              </button>
              <button type="button" className="block green" onClick={onNextStage}>
                <ArrowRight size={16} />
                前往下一关
              </button>
            </div>
          </div>

          {activeCombos.length > 0 && (
            <div className="ch-combo-list">
              {activeCombos.map((c) => (
                <div className="ch-combo-card" key={c.id} {...tipEvents(() => buildChallengeComboTip(c))}>
                  <div className="ch-combo-head">
                    <strong>⚡ 已激活 · {c.name}</strong>
                    <span className="ch-tag is-gold">{c.pieces.join(' + ')}</span>
                  </div>
                  <span>{c.tip}</span>
                </div>
              ))}
            </div>
          )}

          <div className="ch-shop-layout">
            {/* Left column: Shop Shelves */}
            <div className="ch-mutator-list">
              <div className="ch-section-head">
                <strong>
                  秘技护符（已装备 {run.relics.length}/{MAX_RELICS}）
                </strong>
              </div>
              <div className="ch-shelf is-two">
                {shop.relics.map((entry, idx) => {
                  const r = CHALLENGE_RELICS[entry.id]
                  const full = run.relics.length >= MAX_RELICS
                  const canBuy = !entry.sold && !full && run.gold >= entry.price
                  return (
                    <div
                      key={entry.id}
                      className={`ch-goods-card is-${r.rarity}${entry.sold ? ' is-sold' : ''}`}
                      {...tipEvents(() =>
                        buildChallengeRelicTip(entry.id, {
                          owned: { squad: run.squad, relics: run.relics, items: run.items },
                        }),
                      )}
                    >
                      <div>
                        <span className={`ch-tag is-${r.rarity}`}>
                          {RARITY_LABEL[r.rarity]} · {r.archetype}
                        </span>
                        <div>
                          <strong>{r.name}</strong>
                        </div>
                        <p>{r.text}</p>
                      </div>
                      <button
                        type="button"
                        className="block orange"
                        disabled={!canBuy}
                        onClick={() => onBuyRelic(idx)}
                      >
                        {entry.sold ? '已售出' : full ? '秘技栏满' : `${entry.price} 金`}
                      </button>
                    </div>
                  )
                })}
              </div>

              <div className="ch-section-head">
                <strong>小丑招募（最多同时携带 {MAX_SQUAD_JOKERS} 张）</strong>
              </div>
              <div className="ch-shelf is-two">
                {shop.jokers.map((entry, idx) => {
                  const spec = getChallengeJokerSpec(entry.id)
                  const canBuy = !entry.sold && run.squad.length < MAX_SQUAD_JOKERS && run.gold >= entry.price
                  return (
                    <div
                      key={entry.id}
                      className={`ch-goods-card is-${spec.rarity}${entry.sold ? ' is-sold' : ''}`}
                      {...tipEvents(() =>
                        buildChallengeJokerTip(entry.id, {
                          level: 1,
                          showUpgradeHint: true,
                          upgradeCost,
                          owned: { squad: run.squad, relics: run.relics, items: run.items },
                        }),
                      )}
                    >
                      <div className="ch-joker-pick-head">
                        <ChallengeJokerPortrait id={entry.id} />
                        <div className="ch-joker-pick-meta">
                          <strong>{spec.name}</strong>
                          <span className={`ch-tag is-${spec.rarity}`}>
                            {spec.archetype} · {spec.kind === 'active' ? '主动' : '被动'}
                          </span>
                        </div>
                      </div>
                      <p>{spec.text}</p>
                      <button
                        type="button"
                        className="block purple"
                        disabled={!canBuy}
                        onClick={() => onBuyJoker(idx)}
                      >
                        {entry.sold
                          ? '已招募'
                          : run.squad.length >= MAX_SQUAD_JOKERS
                            ? '队列已满'
                            : `${entry.price} 金`}
                      </button>
                    </div>
                  )
                })}
              </div>

              <div className="ch-section-head">
                <strong>
                  老千道具（袋内 {run.items.length}/{MAX_ITEM_SLOTS}）
                </strong>
              </div>
              <div className="ch-shelf">
                {shop.items.map((entry, idx) => {
                  const it = CHALLENGE_ITEMS[entry.id]
                  const canBuy = !entry.sold && run.items.length < MAX_ITEM_SLOTS && run.gold >= entry.price
                  return (
                    <div
                      key={`${entry.id}-${idx}`}
                      className={'ch-goods-card' + (entry.sold ? ' is-sold' : '')}
                      {...tipEvents(() =>
                        buildChallengeItemTip(entry.id, {
                          owned: { squad: run.squad, relics: run.relics, items: run.items },
                        }),
                      )}
                    >
                      <div>
                        <strong>{it.name}</strong>
                        <p>{it.text}</p>
                      </div>
                      <button
                        type="button"
                        className="block blue"
                        disabled={!canBuy}
                        onClick={() => onBuyItem(idx)}
                      >
                        {entry.sold
                          ? '已售出'
                          : run.items.length >= MAX_ITEM_SLOTS
                            ? '道具袋满'
                            : `${entry.price} 金`}
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Right column: Squad Upgrades + Owned Relics + Interactive Deck Forge */}
            <div className="ch-mutator-list">
              <div className="ch-section-head">
                <strong>
                  我的小丑队列（{run.squad.length}/{MAX_SQUAD_JOKERS}）
                </strong>
                <span className="has-tip-hint" {...tipEvents(() => buildConceptTip('gold_upgrade'))}>
                  鎏金觉醒强化数值或降冷却
                </span>
              </div>
              <div className="ch-enemy-list">
                {run.squad.map((j, idx) => {
                  const spec = getChallengeJokerSpec(j.id)
                  return (
                    <div
                      className={'ch-squad-row' + (j.level >= 2 ? ' is-gold' : '')}
                      key={j.id}
                      {...tipEvents(() =>
                        buildChallengeJokerTip(j.id, {
                          level: j.level,
                          wait: j.wait,
                          showUpgradeHint: j.level < 2,
                          upgradeCost,
                          owned: { squad: run.squad, relics: run.relics, items: run.items },
                        }),
                      )}
                    >
                      <ChallengeJokerPortrait id={j.id} level={j.level} />
                      <div className="ch-squad-info">
                        <strong>
                          {spec.name} {j.level >= 2 ? '★鎏金' : 'Lv.1'}
                        </strong>
                        <span>{j.level >= 2 ? spec.goldText : spec.text}</span>
                        {j.level < 2 && (
                          <span className="ch-squad-upgrade-preview">★觉醒：{spec.goldText}</span>
                        )}
                      </div>
                      <div className="ch-squad-btns">
                        {j.level < 2 && (
                          <button
                            type="button"
                            className="block orange"
                            disabled={run.gold < upgradeCost}
                            onClick={() => onUpgradeJoker(idx)}
                          >
                            觉醒 {upgradeCost}
                          </button>
                        )}
                        {run.squad.length > 1 && (
                          <button
                            type="button"
                            className="block slate"
                            onClick={() => onDismissJoker(idx)}
                          >
                            解雇
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              {run.relics.length > 0 && (
                <>
                  <div className="ch-section-head">
                    <strong>
                      已持秘技（{run.relics.length}/{MAX_RELICS}）
                    </strong>
                    <span>悬浮查效果 · 满格可卖旧换新</span>
                  </div>
                  <div className="ch-owned-relics">
                    {run.relics.map((id, idx) => {
                      const r = CHALLENGE_RELICS[id]
                      const refund = Math.round(r.price * 0.5)
                      return (
                        <div
                          className={`ch-owned-relic-pill is-${r.rarity}`}
                          key={id}
                          {...tipEvents(() =>
                            buildChallengeRelicTip(id, {
                              sellRefund: refund,
                              owned: { squad: run.squad, relics: run.relics, items: run.items },
                            }),
                          )}
                        >
                          <span>{r.name}</span>
                          <button
                            type="button"
                            className="ch-mini-sell"
                            onClick={() => onSellRelic(idx)}
                          >
                            卖 +{refund}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </>
              )}

              <div className="ch-section-head">
                <strong className="has-tip-hint" {...tipEvents(() => buildConceptTip('ban_draw'))}>
                  单向禁抽（仅你永不摸到）
                </strong>
                <span>
                  点数 {run.bannedRanks.length}/{MAX_BANNED_RANKS} · 花色 {run.bannedSuits.length}/
                  {MAX_BANNED_SUITS}
                </span>
              </div>
              <div className="ch-ban-ranks" role="group" aria-label="单向禁抽点数">
                {[...RANKS].map((r) => {
                  const banned = run.bannedRanks.includes(r)
                  const disabled =
                    banned ||
                    run.bannedRanks.length >= MAX_BANNED_RANKS ||
                    run.gold < shop.banRankPrice
                  return (
                    <button
                      type="button"
                      key={r}
                      className={'ch-ban-btn' + (banned ? ' is-banned' : '')}
                      disabled={disabled}
                      onClick={() => onBanRank(r)}
                      {...tipEvents(() =>
                        buildConceptTip('ban_draw', {
                          title: banned
                            ? `已禁抽点数 ${r === 'T' ? '10' : r}`
                            : `禁抽点数 ${r === 'T' ? '10' : r}（${shop.banRankPrice} 金）`,
                          body: '设置后你发底牌和重抽永远跳过该点数，但对手与公共牌仍会照常摸出。',
                        }),
                      )}
                    >
                      {r === 'T' ? '10' : r}
                    </button>
                  )
                })}
              </div>
              <div className="ch-suit-bar ch-ban-suits" role="group" aria-label="单向禁抽花色">
                {[...SUITS].map((s) => {
                  const banned = run.bannedSuits.includes(s)
                  const disabled =
                    banned ||
                    run.bannedSuits.length >= MAX_BANNED_SUITS ||
                    run.gold < shop.banSuitPrice
                  return (
                    <button
                      type="button"
                      key={s}
                      className={'ch-suit-btn' + (banned ? ' is-banned' : '')}
                      disabled={disabled}
                      onClick={() => onBanSuit(s)}
                      {...tipEvents(() =>
                        buildConceptTip('ban_draw', {
                          title: banned
                            ? `已禁抽 ${SUIT_GLYPH[s]}`
                            : `禁抽 ${SUIT_GLYPH[s]}（${shop.banSuitPrice} 金）`,
                          body: '设置后你发底牌和重抽永远跳过该花色，极速提纯你想要的花色！',
                        }),
                      )}
                    >
                      <Suit s={s} />
                      <span>{banned ? '已禁' : `禁抽 ${shop.banSuitPrice}`}</span>
                    </button>
                  )
                })}
              </div>

              <div className="ch-section-head">
                <strong>
                  牌靴工坊（{run.deck.length} 张 · ★{wildCount}鬼牌 ·{' '}
                  <span className="has-tip-hint" {...tipEvents(() => buildConceptTip('gilded'))}>
                    {run.gildedCards.length}镀金
                  </span>
                  ）
                </strong>
                <button
                  type="button"
                  className="ch-hud-inspect"
                  disabled={shop.wildBought || wildCount >= MAX_WILD_CARDS || run.gold < shop.wildPrice}
                  onClick={onAddWild}
                  {...tipEvents(() =>
                    buildConceptTip('wild_card', {
                      title: `塞入万能鬼牌 W★（${shop.wildPrice} 金）`,
                      subtitle: `当前 ${wildCount}/${MAX_WILD_CARDS} 张 · 每店限 1 张`,
                    }),
                  )}
                >
                  {shop.wildBought
                    ? '鬼牌已购'
                    : wildCount >= MAX_WILD_CARDS
                      ? '鬼牌已满'
                      : `+1 鬼牌 (${shop.wildPrice}金)`}
                </button>
              </div>
              <div className="ch-shop-tabs">
                <button
                  type="button"
                  className={'block ' + (forgeMode === 'trim' ? 'red' : 'slate')}
                  onClick={() => setForgeMode('trim')}
                  {...tipEvents(() =>
                    buildConceptTip('deck_trim', {
                      title: `点牌删除（当前 ${trimPrice} 金）`,
                      subtitle: '每次删除后本次黑市涨价 +10 金',
                    }),
                  )}
                >
                  点牌删除 ({trimPrice}金)
                </button>
                <button
                  type="button"
                  className={'block ' + (forgeMode === 'print' ? 'blue' : 'slate')}
                  onClick={() => setForgeMode('print')}
                  {...tipEvents(() =>
                    buildConceptTip('print_card', {
                      title: `点牌印牌（当前 ${printPrice} 金）`,
                      subtitle: '永久复印 1 张进牌库（保留贴标），每次 +15 金',
                    }),
                  )}
                >
                  点牌印牌 ({printPrice}金)
                </button>
                <button
                  type="button"
                  className={'block ' + (forgeMode === 'tag_dual' ? 'purple' : 'slate')}
                  onClick={() => setForgeMode('tag_dual')}
                  {...tipEvents(() =>
                    buildConceptTip('card_tags', {
                      title: `贴双花标（当前 ${tagPrice} 金）`,
                      subtitle: '红牌互认/黑牌互认，每次 +10 金',
                    }),
                  )}
                >
                  贴双花 ({tagPrice}金)
                </button>
                <button
                  type="button"
                  className={'block ' + (forgeMode === 'tag_float' ? 'purple' : 'slate')}
                  onClick={() => setForgeMode('tag_float')}
                  {...tipEvents(() =>
                    buildConceptTip('card_tags', {
                      title: `贴 ±1 标（当前 ${tagPrice} 金）`,
                      subtitle: '点数可浮动 ±1 凑顺/五条，每次 +10 金',
                    }),
                  )}
                >
                  贴±1 ({tagPrice}金)
                </button>
                <button
                  type="button"
                  className={'block ' + (forgeMode === 'gild' ? 'orange' : 'slate')}
                  onClick={() => setForgeMode('gild')}
                  {...tipEvents(() =>
                    buildConceptTip('gilded', {
                      title: `点牌镀金（当前 ${gildPrice} 金）`,
                      subtitle: '每次镀金后本次黑市涨价 +10 金',
                    }),
                  )}
                >
                  点牌镀金 ({gildPrice}金)
                </button>
              </div>
              <div className="ch-suit-bar">
                {[...SUITS].map((s) => (
                  <button
                    type="button"
                    key={s}
                    className="ch-suit-btn"
                    disabled={run.gold < suitPrice || run.deck.length <= MIN_DECK_SIZE}
                    onClick={() => onPurgeSuit(s)}
                    {...tipEvents(() =>
                      buildConceptTip('suit_purge', {
                        title: `${SUIT_GLYPH[s]} 花色提纯（${suitPrice} 金）`,
                        body: `随机献祭 3 张非 ${SUIT_GLYPH[s]} 牌（牌库下限 ${MIN_DECK_SIZE} 张），显著拉高 ${SUIT_GLYPH[s]} 浓度与同花概率。`,
                      }),
                    )}
                  >
                    <Suit s={s} />
                    <span>提纯 {suitPrice}</span>
                  </button>
                ))}
              </div>
              <DeckMatrix
                deck={run.deck}
                gildedCards={run.gildedCards}
                cardTags={run.cardTags}
                bannedRanks={run.bannedRanks}
                bannedSuits={run.bannedSuits}
                relics={run.relics}
                squad={run.squad}
                mode={forgeMode}
                onSelectCard={(card) => {
                  if (forgeMode === 'trim') onTrimCard(card)
                  else if (forgeMode === 'gild') onGildCard(card)
                  else if (forgeMode === 'print') onPrintCard(card)
                  else if (forgeMode === 'tag_dual') onTagCard(card, 'dual_suit')
                  else if (forgeMode === 'tag_float') onTagCard(card, 'float_rank')
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {inspectOpen && (
        <ChallengeBuildModal
          squad={run.squad}
          relics={run.relics}
          items={run.items}
          deck={run.deck}
          gildedCards={run.gildedCards}
          cardTags={run.cardTags}
          bannedRanks={run.bannedRanks}
          bannedSuits={run.bannedSuits}
          close={() => setInspectOpen(false)}
        />
      )}
    </main>
  )
}

export function ChallengeEventScreen({
  run,
  onChoose,
  onLeave,
}: {
  run: ChallengeRunState
  onChoose: (choiceId: string) => void
  onLeave: () => void
}) {
  const [inspectOpen, setInspectOpen] = useState(false)
  const ev = run.activeEventId ? MYSTERY_EVENTS[run.activeEventId] : undefined
  if (!ev) return null
  const choices = ev.choices(run)

  return (
    <main className="ch-screen">
      <div className="ch-container">
        <TopStatusBar run={run} onInspect={() => setInspectOpen(true)} onLeave={onLeave} />

        <div className="ch-panel">
          <div className="ch-stage-header">
            <h2>
              <Wand2 size={22} /> 神秘奇遇 · {ev.title}
            </h2>
            <span className="ch-tag is-rare">命运抉择</span>
          </div>

          <div className="ch-event-card">
            <Avatar id={ev.joker} />
            <p className="ch-event-story">{ev.story}</p>
          </div>

          <div className="ch-event-choices">
            {choices.map((c) => (
              <div
                className="ch-event-choice"
                key={c.id}
                {...tipEvents(() => buildChallengeEventChoiceTip(c.label, c.detail))}
              >
                <div className="ch-event-choice-info">
                  <strong>{c.label}</strong>
                  <span>{c.detail}</span>
                  {c.disabledReason && <small>{c.disabledReason}</small>}
                </div>
                <button
                  type="button"
                  className={'block ' + c.tone}
                  disabled={Boolean(c.disabledReason)}
                  onClick={() => onChoose(c.id)}
                >
                  <ArrowRight size={16} />
                  确认选择
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {inspectOpen && (
        <ChallengeBuildModal
          squad={run.squad}
          relics={run.relics}
          items={run.items}
          deck={run.deck}
          gildedCards={run.gildedCards}
          cardTags={run.cardTags}
          bannedRanks={run.bannedRanks}
          bannedSuits={run.bannedSuits}
          close={() => setInspectOpen(false)}
        />
      )}
    </main>
  )
}

export function ChallengeSummaryScreen({
  run,
  meta,
  onPlayAgain,
  onLeave,
}: {
  run: ChallengeRunState
  meta: ChallengeMetaProgress
  onPlayAgain: () => void
  onLeave: () => void
}) {
  const won = run.phase === 'victory'
  const winRate = run.stats.handsPlayed
    ? Math.round((run.stats.handsWon / run.stats.handsPlayed) * 100)
    : 0
  return (
    <main className="ch-screen">
      <div className="ch-container">
        <div className="ch-panel">
          <div className="ch-stage-header">
            <h2>
              {won ? <Trophy size={24} /> : <Skull size={24} />}{' '}
              {won ? `午夜登顶 · ${run.ascension} 阶通关！` : `挑战终结 · 止步第 ${run.act}-${run.stage} 关`}
            </h2>
            <span className={'ch-tag ' + (won ? 'is-gold' : 'is-danger')}>
              {won ? '赌神加冕' : '火漆燃尽'}
            </span>
          </div>

          {won && run.ascension < 5 && meta.maxUnlockedAscension > run.ascension && (
            <div className="ch-asc-desc">
              <strong>新阶位解锁！</strong>你已解锁更高难度「{run.ascension + 1} 阶」，迎接更残酷的午夜赌局！
            </div>
          )}

          <div className="ch-report-strip">
            <div className="ch-metric">
              <span>通过关卡</span>
              <b>{run.stats.stagesCleared} 关</b>
            </div>
            <div className="ch-metric">
              <span>出战 / 胜率</span>
              <b>
                {run.stats.handsPlayed} 手 · {winRate}%
              </b>
            </div>
            <div className="ch-metric">
              <span>淘汰对手</span>
              <b>{run.stats.opponentsKo} 人</b>
            </div>
            <div className="ch-metric">
              <span>最大底池</span>
              <b>{fmt(run.stats.biggestPot)}</b>
            </div>
            <div className="ch-metric">
              <span>最强牌型</span>
              <b>{run.stats.bestHandName}</b>
            </div>
            <div className="ch-metric">
              <span>发动技能 / 道具</span>
              <b>
                {run.stats.skillsUsed} / {run.stats.itemsUsed}
              </b>
            </div>
            <div className="ch-metric">
              <span>累计黑金币</span>
              <b>{fmt(run.stats.goldEarned)}</b>
            </div>
            <div className="ch-metric">
              <span>秘技数量</span>
              <b>{run.relics.length} 件</b>
            </div>
          </div>

          <div className="ch-section-head">
            <strong>终局阵容</strong>
          </div>
          <div className="ch-enemy-list">
            {run.squad.map((j) => {
              const spec = getChallengeJokerSpec(j.id)
              return (
                <div
                  className={'ch-squad-row' + (j.level >= 2 ? ' is-gold' : '')}
                  key={j.id}
                  {...tipEvents(() =>
                    buildChallengeJokerTip(j.id, {
                      level: j.level,
                      owned: { squad: run.squad, relics: run.relics, items: run.items },
                    }),
                  )}
                >
                  <ChallengeJokerPortrait id={j.id} level={j.level} />
                  <div className="ch-squad-info">
                    <strong>
                      {spec.name} {j.level >= 2 ? '★鎏金' : 'Lv.1'}
                    </strong>
                    <span>{j.level >= 2 ? spec.goldText : spec.text}</span>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="ch-topbar-actions">
            <button type="button" className="block red" onClick={onPlayAgain}>
              <RotateCcw size={16} />
              再来一局
            </button>
            <button type="button" className="block slate" onClick={onLeave}>
              <Undo2 size={16} />
              返回大厅
            </button>
          </div>
        </div>
      </div>
    </main>
  )
}

export function ChallengeTableHud({
  hud,
  myChips,
  bigBlind,
  deck,
  openSignal = 0,
  onPauseChange,
}: {
  hud: ChallengeTableView
  myChips: number
  bigBlind: number
  deck: readonly Card[]
  openSignal?: number
  onPauseChange: (paused: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const lastSignal = useRef(openSignal)
  useEffect(() => {
    if (openSignal && openSignal !== lastSignal.current) {
      lastSignal.current = openSignal
      setOpen(true)
      onPauseChange(true)
    }
  }, [openSignal, onPauseChange])
  const pct = Math.min(100, Math.round((myChips / Math.max(1, hud.targetChips)) * 100))
  const handsLeft = Math.max(0, hud.maxHands - hud.hand)

  const toggle = (next: boolean) => {
    setOpen(next)
    onPauseChange(next)
  }

  return (
    <>
      <div className="ch-table-hud-lane">
        <div
          className={'ch-table-hud' + (hud.stageKind === 'boss' ? ' is-boss' : '')}
          role="region"
          aria-label="挑战关卡进度"
        >
          <div
            className="ch-hud-stage"
            {...tipEvents(() =>
              hud.stageKind === 'boss' && hud.bossTitle && hud.bossPowerText
                ? buildChallengeEnemyTip({
                    name: hud.bossName ?? hud.bossTitle,
                    persona: Object.values(hud.enemyPersonas).find((e) => e.isBoss)?.persona ?? 'balanced_pro',
                    isBoss: true,
                    bossTitle: hud.bossTitle,
                    bossPowerText: hud.bossPowerText,
                    bossActiveRule: hud.bossActiveRule,
                  })
                : buildConceptTip('ko_clear', {
                    title: `第 ${hud.act}-${hud.stage} 关 · ${hud.stageName}`,
                    subtitle: `${hud.ascension} 阶挑战 · 无玩家行动倒计时`,
                  }),
              'bottom',
            )}
          >
            {hud.stageKind === 'boss' ? <Flame size={14} /> : <Swords size={14} />}
            <strong>
              {hud.act}-{hud.stage}
            </strong>
            <span>{hud.stageKind === 'boss' ? 'BOSS' : hud.stageName}</span>
          </div>

          <div
            className="ch-hud-progress"
            {...tipEvents(
              () =>
                buildConceptTip('ko_clear', {
                  title: `筹码进度 · ${fmt(myChips)} / ${fmt(hud.targetChips)}`,
                  subtitle: `当前达成 ${pct}% · 达标或清台均立即过关`,
                }),
              'bottom',
            )}
          >
            <div className="ch-hud-progress-text">
              <b>{fmt(myChips)}</b>
              <span>/{fmt(hud.targetChips)}</span>
            </div>
            <div className="ch-hud-bar" aria-hidden="true">
              <i style={{ width: `${pct}%` }} />
            </div>
          </div>

          <span
            className={'ch-hud-chip ch-hud-hands' + (handsLeft <= 2 ? ' is-urgent' : '')}
            {...tipEvents(
              () =>
                buildConceptTip('ante', {
                  title: `第 ${hud.hand}/${hud.maxHands} 手 · 盲注 ${bigBlind / 2}/${bigBlind}`,
                  subtitle: `当前每手底注 ${hud.ante} · 剩余 ${handsLeft} 手`,
                  body: hud.nextBlindHand
                    ? `第 ${hud.nextBlindHand} 手盲注将升至 ${(hud.nextBig ?? bigBlind) / 2}/${hud.nextBig}。每手开局每人强制投 ${hud.ante} 底注。`
                    : `已达本关最高盲注级别。每手开局每人强制投 ${hud.ante} 底注。`,
                  extraConcepts: ['bb_unit'],
                }),
              'bottom',
            )}
          >
            手 <b>{hud.hand}/{hud.maxHands}</b>
            <span className="ch-hud-blind"> · 盲 <b>{bigBlind / 2}/{bigBlind}</b></span>
          </span>

          <span
            className="ch-hud-chip is-lives"
            {...tipEvents(
              () =>
                buildConceptTip('wax_lives', {
                  title: `♥ 火漆命 · ${hud.lives}/${hud.maxLives}`,
                }),
              'bottom',
            )}
          >
            ♥ <b>{hud.lives}</b>
          </span>

          <span
            className="ch-hud-chip is-gold"
            {...tipEvents(
              () =>
                buildConceptTip('black_gold', {
                  title: `🪙 黑金币 · ${fmt(hud.gold)}`,
                }),
              'bottom',
            )}
          >
            <b>{fmt(hud.gold)}</b>金
          </span>

          <button
            type="button"
            className="ch-hud-inspect"
            aria-label="查看当前构筑与词条"
            onClick={() => toggle(true)}
            {...tipEvents(() => buildChallengeSquadSummaryTip(hud), 'bottom')}
          >
            <ShieldAlert size={13} />
            构筑
          </button>
        </div>
      </div>

      {open && (
        <ChallengeBuildModal
          squad={hud.squad}
          relics={hud.relics}
          items={hud.items.map((x) => x.id)}
          deck={deck}
          gildedCards={hud.gildedCards}
          cardTags={hud.cardTags}
          bannedRanks={hud.bannedRanks}
          bannedSuits={hud.bannedSuits}
          mutators={hud.mutators}
          bossTitle={hud.bossTitle}
          bossPowerText={hud.bossPowerText}
          bossActiveRule={hud.bossActiveRule}
          enemyPersonas={hud.enemyPersonas}
          close={() => toggle(false)}
        />
      )}
    </>
  )
}

/**
 * Out-of-flow live Challenge Mode loadout trays (top-left: Squad Jokers & Relics,
 * top-right: Cheat Items, Active Combos & Buffs). Completely decoupled from `.rail`
 * so hovering/clicking never shifts seats or cards, and auto-hidden on compact phone screens.
 */
/**
 * Out-of-flow live Challenge Mode left loadout tray (Squad Jokers, Relics, Active Combos & Buffs).
 * Cheat Items are accessed solely from the bottom action bar (`道具 (N)`) to avoid duplicate entry points
 * and keep the top-right corner clean for the floating Effect Trigger Log Panel.
 */
export function ChallengeTableLeftTray({
  hud,
  canAct,
  onTriggerSkill,
  onOpenBuild,
}: {
  hud: ChallengeTableView
  canAct: boolean
  onTriggerSkill: (jokerId: ChallengeJokerId) => void
  onOpenBuild: () => void
}) {
  const owned = {
    squad: hud.squad,
    relics: hud.relics,
    items: hud.items.map((i) => i.id),
  }

  return (
    <aside className="ch-table-tray is-left" aria-label="小丑阵容与秘技栏">
      <div className="ch-tray-jokers">
        {hud.squad.map((j) => {
          const spec = getChallengeJokerSpec(j.id)
          const activeOpt = hud.activeSkills.find((a) => a.jokerId === j.id)
          const canTrigger = Boolean(canAct && activeOpt?.ready)
          return (
            <button
              type="button"
              key={j.id}
              className={[
                'ch-tray-joker',
                j.level >= 2 && 'is-gold',
                canTrigger && 'is-ready',
              ]
                .filter(Boolean)
                .join(' ')}
              aria-label={`${spec.name}${j.level >= 2 ? '（鎏金）' : ''}${canTrigger ? '，点击发动技能' : ''}`}
              onClick={() => (canTrigger ? onTriggerSkill(j.id) : onOpenBuild())}
              {...tipEvents(
                () =>
                  buildChallengeJokerTip(j.id, {
                    level: j.level,
                    wait: j.wait,
                    ready: canTrigger,
                    disabledReason: activeOpt?.disabledReason,
                    inTable: true,
                    owned,
                  }),
                'right',
              )}
            >
              <ChallengeJokerPortrait id={j.id} level={j.level} />
              {spec.active && (
                <span
                  className={'ch-tray-cd' + (canTrigger ? ' is-ready' : '')}
                  aria-hidden="true"
                >
                  {canTrigger ? '技' : j.wait > 0 ? `${j.wait}` : '技'}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {hud.relics.length > 0 && (
        <div className="ch-tray-chips" aria-label="已装备秘技">
          {hud.relics.map((id) => {
            const r = CHALLENGE_RELICS[id]
            return (
              <button
                type="button"
                key={id}
                className={`ch-tray-chip is-relic is-${r.rarity}`}
                onClick={onOpenBuild}
                {...tipEvents(() => buildChallengeRelicTip(id, { owned }), 'right')}
              >
                {r.name}
              </button>
            )
          })}
        </div>
      )}

      {(hud.activeCombos.length > 0 ||
        hud.activeBuffs.length > 0 ||
        hud.radarSummary ||
        hud.oracleCards.length > 0) && (
        <div className="ch-tray-chips" aria-label="已激活连携与本手增益">
          {hud.activeCombos.map((c) => (
            <button
              type="button"
              key={c.id}
              className="ch-tray-chip is-combo"
              onClick={onOpenBuild}
              {...tipEvents(() => buildChallengeComboTip(c), 'right')}
            >
              ⚡{c.name}
            </button>
          ))}
          {hud.activeBuffs.map((buff) => (
            <span
              key={buff}
              className={'ch-tray-chip is-buff' + (buff.includes('倒置') ? ' is-lowball' : '')}
              {...tipEvents(() => buildChallengeBuffTip(buff), 'right')}
            >
              {buff}
            </span>
          ))}
          {hud.radarSummary && (
            <span className="ch-tray-chip is-radar">{hud.radarSummary}</span>
          )}
          {hud.oracleCards.length > 0 && (
            <span className="ch-tray-chip is-oracle">
              牌顶 {hud.oracleCards.map((c) => (isWildCard(c) ? 'W★' : rankLabel(c) + SUIT_GLYPH[c[1]])).join(' ')}
            </span>
          )}
        </div>
      )}
    </aside>
  )
}

export function ChallengeStageOverlay({
  hud,
  myChips,
  onProceed,
  onRetry,
  onLeave,
}: {
  hud: ChallengeTableView
  myChips: number
  onProceed: () => void
  onRetry: () => void
  onLeave: () => void
}) {
  const outcome = hud.stageOutcome
  if (!outcome) return null
  const isWin = outcome === 'cleared' || outcome === 'run_won'
  const title =
    outcome === 'run_won'
      ? '午夜登顶 · 挑战通关！'
      : outcome === 'cleared'
        ? `第 ${hud.act}-${hud.stage} 关 · 破关大捷！`
        : outcome === 'life_lost'
          ? '火漆碎裂 · 本关失利'
          : '筹码燃尽 · 挑战结束'
  const desc =
    outcome === 'run_won'
      ? '你击溃了觉醒狗尾巴噜噜，登顶午夜牌桌！'
      : outcome === 'cleared'
        ? '目标达成！领取战利品并前往午夜黑市继续强化构筑。'
        : outcome === 'life_lost'
          ? `扣除 1 枚火漆命（剩余 ${hud.lives}/${hud.maxLives} 命），系统已为你塞入 1 件应急道具，立刻重战本关！`
          : '最后一枚火漆命已燃尽，本轮挑战就此落幕。'

  return (
    <div className="ch-stage-overlay" role="dialog" aria-modal="true" aria-label={title}>
      <div className={'ch-stage-card ' + (isWin ? 'is-win' : 'is-loss')}>
        <h2>{title}</h2>
        <p>{desc}</p>
        <div className="ch-stage-card-stats">
          <div className="ch-metric">
            <span>结算筹码</span>
            <b>{fmt(myChips)}</b>
          </div>
          <div className="ch-metric">
            <span>关卡目标</span>
            <b>{fmt(hud.targetChips)}</b>
          </div>
        </div>
        {outcome === 'life_lost' ? (
          <div className="pair">
            <button type="button" className="block slate" onClick={onLeave}>
              暂存返回
            </button>
            <button type="button" className="block red" onClick={onRetry}>
              <RotateCcw size={16} />
              重战本关
            </button>
          </div>
        ) : (
          <button
            type="button"
            className={'block ' + (isWin ? 'green' : 'red')}
            onClick={onProceed}
          >
            <ArrowRight size={16} />
            {outcome === 'cleared' ? '领取战利品' : '查看完整战报'}
          </button>
        )}
      </div>
    </div>
  )
}
