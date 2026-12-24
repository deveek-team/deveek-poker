import { RANKS, type Card, type JokerId } from '@deveek/protocol'
import { chooseMove } from './bot-strategy'
import { BOT_PROFILES } from './bot-styles'
import type { Table } from './index'

export const BOT_THINK_MS = 1375

function skillChoice(id: JokerId, board: Card[], cards: Card[], show: number) {
  const rank = (c: Card) => RANKS.indexOf(c[0])
  const high = board.reduce((a, b) => (rank(a) > rank(b) ? a : b))
  switch (id) {
    case 'heart':
    case 'honey': {
      const count = (s: string) => board.filter((c) => c[1] === s).length
      return board.map((c) => c[1]).sort((a, b) => count(b) - count(a))[0]
    }
    case 'diamond':
      return high[0]
    case 'pond': {
      const neighbors = (a: Card) => board.filter((b) => Math.abs(rank(a) - rank(b)) <= 2).length
      return String(board.indexOf(board.reduce((a, b) => (neighbors(a) > neighbors(b) ? a : b))))
    }
    case 'mask':
      return String(1 - show)
    case 'captain':
      return String(show)
    case 'arcade':
      return [...board, ...cards].filter((c) => rank(c) >= rank('9')).length >= 4 ? 'l' : 'h'
  }
}

export function playBot(table: Table, rolls?: Uint32Array<ArrayBuffer>) {
  const p = table.current!
  const view = table.view(p.seat)
  const profile = BOT_PROFILES.find(({ name }) => name === p.name)
  const importance = (c: Card) => RANKS.indexOf(c[0]) + (view.board.some((b) => b[0] === c[0]) ? 13 : 0)
  const show = importance(p.cards[0]) <= importance(p.cards[1]) ? 0 : 1
  const skill = view.skill
  if (skill && !skill.betMax && !skill.check) {
    const pressure = view.choices!.call > 0 || view.amount >= 6 * view.rules.big
    const use = p.joker === 'mask' ? 0.45 : pressure || view.phase !== 'flop' ? 0.95 : 0.72
    if (Math.random() < use) {
      table.activateSkill(p, skillChoice(p.joker, view.board, p.cards, show))
      if (table.current !== p) return
    }
  }
  let move = chooseMove(table.botPosition(), profile, rolls)
  if (view.showOnCall && move.type === 'call') move = { ...move, show }
  if (skill?.betMax && move.type === 'raise' && move.to <= skill.betMax) move = { ...move, show }
  if (skill?.check && move.type === 'check') move = { ...move, joker: true }
  table.move(p.seat, move)
}
