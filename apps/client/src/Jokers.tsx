import { JOKER_RECOVERY, JOKER_SKILLS, jokerOf, type Card } from '@deveek/protocol'
import { Avatar, Face, Modal, Timer } from './common'
import { useCountdownWarning } from './countdown'
import type { Send } from './Seats'
import type { ClientSnapshot } from './network'

export function JokerDraft({ v, send }: { v: ClientSnapshot; send: Send }) {
  useCountdownWarning(v.turn, v.localDeadline)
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
          return (
            <button
              key={id}
              data-sound="tick"
              type="button"
              aria-label={'选择 ' + card.name}
              aria-description={`${skill.name}。${skill.text}`}
              onClick={() => send({ op: 'selectJoker', turn: v.turn, joker: id })}
            >
              <Avatar id={id} />
              <span>
                <b>{card.name}</b>
                <strong>{skill.name}</strong>
                <span>{skill.text}</span>
              </span>
            </button>
          )
        })}
        <p className="joker-draft-note">在本房间沿用所选小丑。技能在使用后的第 {JOKER_RECOVERY} 手恢复。</p>
      </div>
    </Modal>
  )
}

export function ChooseHole({ cards, select }: { cards: Card[]; select: (index: 0 | 1) => void }) {
  return (
    <div className="joker-hole-options">
      {cards.map((card, i) => (
        <button key={card} type="button" data-sound="flip" onClick={() => select(i === 0 ? 0 : 1)}>
          <Face card={card} />
        </button>
      ))}
    </div>
  )
}
