import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { Table } from '@deveek/poker-engine'
import { DEFAULT_RULES, MAX_SEATS, JOKERS, HAND_NAMES, type Move, type Rules } from '@deveek/protocol'
import { category, pack, strength } from './oracle'
const hands = Number(process.env.HANDS ?? 100_000)
const seed = Number(process.env.SEED ?? 241222)
const allowBoardPeek = process.env.BOARD_PEEK === '1'
assert(Number.isSafeInteger(hands) && hands > 0 && Number.isSafeInteger(seed))
let state = seed
function roll(bound: number) {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0
  return Math.floor((state / 4294967296) * bound)
}
function deal() {
  const d = pack.slice()
  for (let i = d.length - 1; i > 0; i--) {
    const j = roll(i + 1)
    ;[d[i], d[j]] = [d[j], d[i]]
  }
  return d
}
const started = Date.now()
const summary = {
  seed,
  hands,
  allowBoardPeek,
  boardPeeks: 0,
  actions: 0,
  bySize: Array(MAX_SEATS - 1).fill(0),
  showdowns: 0,
  sidePotHands: 0,
  splitPots: 0,
  oddChips: 0,
  allInActions: 0,
  timeouts: 0,
  droppedSeats: 0,
  shortBlinds: 0,
  elapsedMs: 0,
}
function checkResult(t: Table, opening: number[]) {
  const people = t.active
  assert.equal(t.phase, 'result')
  assert.equal(t.actor, -1)
  const live = people.filter((p) => !p.folded)
  assert(live.length)
  const cards = [...people.flatMap((p) => p.cards), ...t.board]
  assert.equal(cards.length, new Set(cards).size)
  if (live.length > 1) {
    summary.showdowns++
    assert.equal(t.board.length, 5)
  }
  if (t.pots.length > 1) summary.sidePotHands++
  const scores = new Map(live.map((p) => [p.seat, live.length > 1 ? strength([...p.cards, ...t.board]) : 0]))
  const gains = opening.map(() => 0)
  // Build layers from all contributions, including folded players. Adjacent
  // layers with identical eligibility share the same odd-chip decision.
  const layers = new Map<string, { can: number[]; amount: number }>()
  let prev = 0
  for (const upper of [...new Set(people.map((p) => p.invested))].sort((a, b) => a - b)) {
    if (!upper) continue
    let can = live.filter((p) => p.invested >= upper).map((p) => p.seat)
    if (!can.length)
      can = live.filter((p) => p.invested === Math.max(...live.map((q) => q.invested))).map((p) => p.seat)
    const key = can.join(',')
    const layer = layers.get(key) ?? { can, amount: 0 }
    layer.amount += (upper - prev) * people.filter((p) => p.invested >= upper).length
    layers.set(key, layer)
    prev = upper
  }
  const expected = [...layers.values()].map(({ amount, can }) => {
    const best = Math.max(...can.map((s) => scores.get(s)!))
    const dist = (s: number) => (s - t.dealer + MAX_SEATS - 1) % MAX_SEATS
    const winners = can.filter((s) => scores.get(s) === best).sort((a, b) => dist(a) - dist(b))
    if (winners.length > 1) summary.splitPots++
    const odd = amount % winners.length
    summary.oddChips += odd
    winners.forEach((s, i) => (gains[s] += Math.floor(amount / winners.length) + Number(i < odd)))
    return { amount, winners, rank: live.length > 1 ? HAND_NAMES[category(best)] : '其余玩家弃牌' }
  })
  assert.deepEqual(t.pots, expected)
  assert.equal(
    t.amount,
    expected.reduce((s, v) => s + v.amount, 0),
  )
  for (const p of people) {
    assert.equal(p.won, gains[p.seat])
    assert.equal(p.chips, opening[p.seat] - p.invested + p.won + p.bountyNet + p.squidNet + p.sideBetNet)
  }
  assert.equal(
    t.history[0].players.reduce((s, p) => s + p.net, 0),
    0,
  )
  assert.equal(t.history[0].amount, t.amount)
}
for (let h = 0; h < hands; h++) {
  const rng = state
  const count = 2 + (h % (MAX_SEATS - 1))
  const rules: Rules = { ...DEFAULT_RULES, allowBoardPeek, big: ([10, 20, 50, 100] as const)[roll(4)] }
  const t = new Table(rules)
  try {
    const group = h % 4
    summary.bySize[count - 2]++
    for (let i = 0; i < count; i++) {
      const p = t.add({ name: 'P' + i, joker: JOKERS[i].id })
      p.chips = group === 0 ? 1 + roll(125) : group === 1 ? 1000 : 1 + roll(9999)
    }
    const opening = t.players.map((p) => p.chips)
    const money = opening.reduce((s, v) => s + v, 0)
    t.start(deal())
    if (opening[t.small] < t.rules.big / 2 || opening[t.big] < t.rules.big) summary.shortBlinds++
    let moves = 0
    while (!t.idle) {
      assert(++moves < 512)
      assert.equal(t.players.reduce((s, p) => s + p.chips, 0) + t.amount, money)
      const p = t.current!
      assert(p && !p.folded && p.chips > 0 && !p.left)
      const { call, canRaise, minTo, maxTo } = t.choices()
      assert(call >= 0 && call <= p.chips)
      assert(!canRaise || (minTo > t.bet && minTo <= maxTo))
      if (moves === 1 || summary.actions % 67 === 0) {
        const view = t.view(p.seat)
        for (const q of view.players) assert.equal(q.cards.length, q.seat === p.seat ? 2 : 0)
      }
      const step = t.turn
      const r = roll(1000)
      if (r < 7) {
        t.leave(p)
        summary.droppedSeats++
      } else if (r < 28) {
        t.timeout()
        summary.timeouts++
      } else {
        let move: Move
        if (r < (call ? 218 : 48)) move = { type: 'fold' }
        else if (canRaise && r >= (group === 3 ? 580 : 845)) {
          const to = [minTo, minTo + roll(maxTo - minTo + 1), maxTo][roll(3)]
          move = { type: 'raise', to }
        } else move = { type: call ? 'call' : 'check' }
        t.move(p.seat, move)
      }
      assert(t.turn > step)
      if (p.folded && p.online && !p.left && t.board.length < 5) {
        assert.equal(Boolean(t.view(p.seat).canPeekBoard), allowBoardPeek)
        if (allowBoardPeek) {
          const card = t.peekBoard(p, 4)
          assert.equal(t.view(p.seat).boardPeeks?.[0]?.card, card)
          const other = t.players.find((q) => q.seat !== p.seat && !q.folded)!
          assert.equal(t.view(other.seat).boardPeeks, undefined)
          summary.boardPeeks++
        }
      }
      if (p.chips === 0) summary.allInActions++
      summary.actions++
    }
    checkResult(t, opening)
  } catch (e) {
    console.error({ h, seed, rng, group: h % 4, table: t.log, board: t.board, players: t.players })
    throw e
  }
}
summary.elapsedMs = Date.now() - started
mkdirSync('release/verification', { recursive: true })
writeFileSync('release/verification/simulation.json', JSON.stringify(summary, null, 2))
console.log(summary)
