import { RANKS } from '@deveek/protocol'
import { chooseMove } from './bot-strategy'
import { BOT_PROFILES } from './bot-styles'
import type { Table } from './index'

export const BOT_THINK_MS = 1375

export function playBot(table: Table) {
  const p = table.current!
  const view = table.view(p.seat)
  const profile = BOT_PROFILES.find(({ name }) => name === p.name)
  let move = chooseMove(table.botPosition(), profile)
  const lower = RANKS.indexOf(p.cards[0][0]) <= RANKS.indexOf(p.cards[1][0]) ? 0 : 1
  if (view.showOnCall && move.type === 'call') move = { ...move, show: lower }
  const skill = view.skill
  if (skill && Math.random() < 0.5) {
    if (skill.betMax) {
      if (move.type === 'raise' && move.to <= skill.betMax) move = { ...move, show: lower }
    } else if (skill.check) {
      if (move.type === 'check') move = { ...move, joker: true }
    } else {
      const choice = skill.options?.[Math.floor(Math.random() * skill.options.length)]?.value
      table.activateSkill(p, choice)
      if (table.current !== p) return
    }
  }
  table.move(p.seat, move)
}
