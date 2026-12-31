import type { Card, EffectLogEntry, Snapshot, TableCue } from '@deveek/protocol'

export type Trigger = EffectLogEntry & { cue: TableCue }
export type CueFrame = {
  triggers: Trigger[]
  portraits: Map<number, Trigger>
  board: Map<number, Trigger>
  holes: Map<number, Trigger>
  previousBoard: readonly Card[]
  previousHand: readonly Card[]
}

// The engine compacts its array after a burn. Preserve physical positions, including
// repeated burns of the same logical index, without relying on unique card values.
export function boardSlots(v: Pick<Snapshot, 'board' | 'hand' | 'effectLog'>) {
  const burns = (v.effectLog ?? []).filter(e =>
    e.hand === v.hand && e.cue?.kind === 'burn' && e.cue.board !== undefined)
  const slots: Array<number | EffectLogEntry> = Array.from(
    { length: Math.max(5, v.board.length + burns.length) }, (_, i) => i,
  )
  for (const burn of burns) {
    let remaining = burn.cue!.board!
    const index = slots.findIndex(slot => typeof slot === 'number' && remaining-- === 0)
    if (index >= 0) slots[index] = burn
  }
  let next = 0
  return slots.map(slot => typeof slot === 'number' ? next++ : slot)
}

export function newTriggers(v: Snapshot, lastId: number): Trigger[] {
  return (v.effectLog ?? []).filter((e): e is Trigger =>
    e.hand === v.hand && e.id > lastId && !!e.cue)
}

export function cueFrame(v: Snapshot, previous: Snapshot | undefined, triggers: Trigger[]): CueFrame {
  const sameHand = previous?.hand === v.hand && previous.me === v.me
  const previousHand = sameHand ? previous.players.find(p => p.seat === v.me)?.cards ?? [] : []
  const previousBoard = sameHand ? previous.board : []
  const hand = v.players.find(p => p.seat === v.me)?.cards ?? []
  const portraits = new Map<number, Trigger>()
  const board = new Map<number, Trigger>()
  const holes = new Map<number, Trigger>()
  for (const event of triggers) {
    const { kind, target, hole, board: slot } = event.cue
    const actor = event.actor ? v.players.find(p => p.name === event.actor)?.seat
      : event.source === 'boss' ? v.players.find(p => v.challenge?.enemyPersonas[p.seat]?.isBoss)?.seat
      : v.challenge && event.source !== 'mutator' ? v.me : undefined
    if (actor !== undefined) portraits.set(actor, event)
    if (target !== undefined) portraits.set(target, event)
    if (slot !== undefined && kind !== 'burn') board.set(slot, event)
    if (kind === 'paint') {
      previousBoard.forEach((old, i) => {
        if (v.board[i] && old !== v.board[i]) board.set(i, event)
      })
    }
    if (hole !== undefined) holes.set(hole, event)
    else if (['draw', 'redraw', 'swap', 'paint', 'copy', 'cut', 'wild', 'reverse', 'stash', 'stamp'].includes(kind)) {
      hand.forEach((card, i) => {
        const added = i >= previousHand.length
        const changed = sameHand && card !== previousHand[i]
        const tagged = kind === 'stamp' && v.challenge?.cardTags?.[card]?.length !== previous?.challenge?.cardTags?.[card]?.length
        if (tagged || (changed && !added) || (added && (sameHand || kind === 'draw' && i >= 2))) holes.set(i, event)
      })
    }
  }
  return { triggers, portraits, board, holes, previousBoard, previousHand }
}
