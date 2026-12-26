import { JOKER_SKILLS, jokerOf, type Card, type ChallengeCardTag } from '@deveek/protocol'
import { Avatar, Face, Modal, Timer } from './common'
import { useCountdownWarning } from './countdown'
import type { Send } from './Seats'
import { emptyPending, type ClientSnapshot, type PendingTracker } from './network'
import { tipEvents } from './Tooltip'
import { buildSkillJokerSupplementTip } from './tooltip-builders'

export function JokerDraft({ v, send, pending = emptyPending }: {
  v: ClientSnapshot
  send: Send
  pending?: PendingTracker
}) {
  const draftPending = pending.has('draft')
  useCountdownWarning(v.turn, draftPending ? undefined : v.localDeadline)
  return (
    <Modal title="选择本局小丑" className="joker-draft-dialog">
      <div className="joker-draft-note">
        <span>三选一 · 超时选第一张</span>
        <Timer deadline={v.localDeadline} />
      </div>
      <div className="joker-draft">
        {v.draft!.options.map((id) => {
          const card = jokerOf(id)
          const skill = JOKER_SKILLS[id]
          const chosen = pending.is('draft', id)
          return (
            <button
              key={id}
              data-sound="tick"
              type="button"
              disabled={draftPending}
              data-pending={chosen || undefined}
              data-slow={(chosen && pending.slow('draft', id)) || undefined}
              aria-label={'选择 ' + card.name}
              aria-description={`${skill.name}（${skill.tag}，${skill.cooldown}手恢复）。${skill.text}`}
              onClick={() => send({ op: 'selectJoker', turn: v.turn, joker: id })}
              {...tipEvents(() => buildSkillJokerSupplementTip(id), 'right')}
            >
              <Avatar id={id} />
              <span>
                <b>{card.name}</b>
                <strong>
                  {skill.name} · {skill.tag} · {skill.cooldown}手
                </strong>
                <span>{skill.text}</span>
              </span>
            </button>
          )
        })}
        <p className="joker-draft-note">{v.code ? '本房间沿用' : '本局沿用'} · 快技 2 手 / 绝技 3 手恢复</p>
      </div>
    </Modal>
  )
}

export function ChooseHole({
  cards,
  select,
  gildedCards,
  cardTags,
}: {
  cards: Card[]
  select: (index: number) => void
  gildedCards?: readonly Card[]
  cardTags?: Record<Card, ChallengeCardTag[]>
}) {
  return (
    <div className="joker-hole-options">
      {cards.map((card, i) => (
        <button key={`${card}-${i}`} type="button" data-sound="flip" onClick={() => select(i)}>
          <Face card={card} gilded={Boolean(gildedCards?.includes(card))} tags={cardTags?.[card]} />
        </button>
      ))}
    </div>
  )
}
