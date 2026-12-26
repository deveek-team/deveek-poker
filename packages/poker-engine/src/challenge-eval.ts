import {
  HAND_NAMES,
  RANKS,
  SUITS,
  isWildCard,
  type Card,
  type ChallengeCardTag,
  type ChallengeHandMods,
  type Pot,
} from '@deveek/protocol'

export interface EvaluatedHand {
  score: number
  rank: string
  best: Card[]
  modNote?: string
}

const rankIdx = (ch: string) => RANKS.indexOf(ch)
const suitIdx = (ch: string) => SUITS.indexOf(ch)

interface CardSlot {
  card: Card
  wild: boolean
  isHole: boolean
  ranks: number[] // possible 0..12 ranks
  suits: number[] // possible 0..3 suits
  baseRank: number
  baseSuit: number
}

function partnerSuit(s: number): number {
  // SUITS = 'shdc' -> 0:s, 1:h, 2:d, 3:c
  if (s === 0) return 3
  if (s === 3) return 0
  if (s === 1) return 2
  return 1
}

function buildSlots(hole: Card[], board: Card[], mods?: ChallengeHandMods): CardSlot[] {
  const tagsMap = mods?.cardTags
  const out: CardSlot[] = []
  const pushCard = (card: Card, isHole: boolean) => {
    if (isWildCard(card)) {
      out.push({
        card,
        wild: true,
        isHole,
        ranks: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        suits: [0, 1, 2, 3],
        baseRank: 12,
        baseSuit: 0,
      })
      return
    }
    const r = rankIdx(card[0])
    const s = suitIdx(card[1])
    if (r < 0 || s < 0) return
    const tags: ChallengeCardTag[] = tagsMap?.[card] ?? []
    const ranks = [r]
    if (tags.includes('float_rank')) {
      if (r > 0) ranks.push(r - 1)
      if (r < 12) ranks.push(r + 1)
    }
    const suitSet = new Set<number>([s])
    if (tags.includes('dual_suit')) suitSet.add(partnerSuit(s))
    if (mods?.redBlackFlush) suitSet.add(partnerSuit(s))
    if (isHole && mods?.heartsWildSuit && s === 1) {
      suitSet.add(0)
      suitSet.add(1)
      suitSet.add(2)
      suitSet.add(3)
    } else if (isHole && mods?.heartsDualRed && s === 1) {
      suitSet.add(2)
    }
    if (isHole && mods?.spadeMergeAllBlack && (s === 3 || s === 2)) {
      suitSet.add(0)
    }
    out.push({
      card,
      wild: false,
      isHole,
      ranks,
      suits: [...suitSet],
      baseRank: r,
      baseSuit: s,
    })
  }
  for (const c of hole) pushCard(c, true)
  for (const c of board) pushCard(c, false)
  if (mods?.exclusiveBoard?.length) {
    for (const c of mods.exclusiveBoard) pushCard(c, false)
  }
  return out
}

function bestRankOfSlot(slot: CardSlot): number {
  let m = slot.baseRank
  for (const r of slot.ranks) if (r > m) m = r
  return m
}

/** Picks up to `need` non-wild slots matching `pred`, then fills remaining with unused wilds. */
function pickMatching(
  slots: CardSlot[],
  used: Set<number>,
  pred: (s: CardSlot) => boolean,
  need: number,
): number[] | undefined {
  const picked: number[] = []
  // Prefer concrete matching cards sorted by highest rank; among those prefer less flexible ones first.
  const concrete: number[] = []
  const wilds: number[] = []
  for (let i = 0; i < slots.length; i++) {
    if (used.has(i)) continue
    const s = slots[i]
    if (s.wild) wilds.push(i)
    else if (pred(s)) concrete.push(i)
  }
  concrete.sort((a, b) => {
    const flexDiff = slots[a].ranks.length + slots[a].suits.length - (slots[b].ranks.length + slots[b].suits.length)
    if (flexDiff !== 0) return flexDiff
    return bestRankOfSlot(slots[b]) - bestRankOfSlot(slots[a])
  })
  for (const i of concrete) {
    if (picked.length < need) picked.push(i)
  }
  for (const i of wilds) {
    if (picked.length < need) picked.push(i)
  }
  return picked.length >= need ? picked : undefined
}

/** Exact assignment of two disjoint rank sets (e.g. Trips rA + Pair rB), handling flexible float cards & wilds. */
function pickTwoGroups(
  slots: CardSlot[],
  predA: (s: CardSlot) => boolean,
  needA: number,
  predB: (s: CardSlot) => boolean,
  needB: number,
): { a: number[]; b: number[] } | undefined {
  const onlyA: number[] = []
  const onlyB: number[] = []
  const both: number[] = []
  const wilds: number[] = []
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i]
    if (s.wild) {
      wilds.push(i)
      continue
    }
    const ma = predA(s)
    const mb = predB(s)
    if (ma && mb) both.push(i)
    else if (ma) onlyA.push(i)
    else if (mb) onlyB.push(i)
  }
  const a: number[] = []
  const b: number[] = []
  for (const i of onlyA) if (a.length < needA) a.push(i)
  for (const i of onlyB) if (b.length < needB) b.push(i)
  let bi = 0
  while (a.length < needA && bi < both.length) a.push(both[bi++])
  while (b.length < needB && bi < both.length) b.push(both[bi++])
  let wi = 0
  while (a.length < needA && wi < wilds.length) a.push(wilds[wi++])
  while (b.length < needB && wi < wilds.length) b.push(wilds[wi++])
  if (a.length < needA || b.length < needB) return undefined
  return { a, b }
}

function pickKickers(
  slots: CardSlot[],
  used: Set<number>,
  count: number,
  pred?: (s: CardSlot) => boolean,
): { idxs: number[]; ranks: number[] } | undefined {
  const cand: { idx: number; rank: number }[] = []
  for (let i = 0; i < slots.length; i++) {
    if (used.has(i)) continue
    const s = slots[i]
    if (!s.wild && pred && !pred(s)) continue
    cand.push({ idx: i, rank: s.wild ? 12 : bestRankOfSlot(s) })
  }
  cand.sort((a, b) => b.rank - a.rank)
  if (cand.length < count) return undefined
  const chosen = cand.slice(0, count)
  return {
    idxs: chosen.map((x) => x.idx),
    ranks: chosen.map((x) => x.rank),
  }
}

/** Finds distinct slots matching a sequence of required ranks (with optional suit filter), using wilds for gaps. */
function matchRankSequence(
  slots: CardSlot[],
  reqRanks: readonly number[],
  suitFilter?: (s: CardSlot) => boolean,
): number[] | undefined {
  // Bipartite matching on tiny sets (len 4..5 vs <=12 slots) — exact DFS!
  const wilds: number[] = []
  const candsPerReq: number[][] = reqRanks.map(() => [])
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i]
    if (s.wild) {
      wilds.push(i)
      continue
    }
    if (suitFilter && !suitFilter(s)) continue
    for (let k = 0; k < reqRanks.length; k++) {
      if (s.ranks.includes(reqRanks[k])) candsPerReq[k].push(i)
    }
  }
  const matchOfSlot = new Map<number, number>()
  const tryMatch = (reqIdx: number, visited: Set<number>): boolean => {
    for (const slotIdx of candsPerReq[reqIdx]) {
      if (visited.has(slotIdx)) continue
      visited.add(slotIdx)
      const prev = matchOfSlot.get(slotIdx)
      if (prev === undefined || tryMatch(prev, visited)) {
        matchOfSlot.set(slotIdx, reqIdx)
        return true
      }
    }
    return false
  }
  let matched = 0
  for (let k = 0; k < reqRanks.length; k++) {
    if (tryMatch(k, new Set())) matched++
  }
  const missing = reqRanks.length - matched
  if (missing > wilds.length) return undefined
  const picked = [...matchOfSlot.keys()]
  for (let w = 0; w < missing; w++) picked.push(wilds[w])
  return picked
}

const STANDARD_STRAIGHT_WINDOWS: readonly { high: number; ranks: readonly number[] }[] = [
  { high: 14, ranks: [12, 11, 10, 9, 8] }, // T-J-Q-K-A
  { high: 13, ranks: [11, 10, 9, 8, 7] },
  { high: 12, ranks: [10, 9, 8, 7, 6] },
  { high: 11, ranks: [9, 8, 7, 6, 5] },
  { high: 10, ranks: [8, 7, 6, 5, 4] },
  { high: 9, ranks: [7, 6, 5, 4, 3] },
  { high: 8, ranks: [6, 5, 4, 3, 2] },
  { high: 7, ranks: [5, 4, 3, 2, 1] },
  { high: 6, ranks: [4, 3, 2, 1, 0] },
  { high: 5, ranks: [3, 2, 1, 0, 12] }, // A-2-3-4-5 wheel
]

const WRAP_STRAIGHT_WINDOWS: readonly { scoreLow: number; ranks: readonly number[] }[] = [
  { scoreLow: 4, ranks: [11, 12, 0, 1, 2] }, // K-A-2-3-4
  { scoreLow: 4, ranks: [10, 11, 12, 0, 1] }, // Q-K-A-2-3
  { scoreLow: 4, ranks: [9, 10, 11, 12, 0] }, // J-Q-K-A-2
]

const FOUR_STRAIGHT_WINDOWS: readonly { high: number; ranks: readonly number[] }[] = [
  { high: 14, ranks: [12, 11, 10, 9] }, // J-Q-K-A
  { high: 13, ranks: [11, 10, 9, 8] },
  { high: 12, ranks: [10, 9, 8, 7] },
  { high: 11, ranks: [9, 8, 7, 6] },
  { high: 10, ranks: [8, 7, 6, 5] },
  { high: 9, ranks: [7, 6, 5, 4] },
  { high: 8, ranks: [6, 5, 4, 3] },
  { high: 7, ranks: [5, 4, 3, 2] },
  { high: 6, ranks: [4, 3, 2, 1] },
  { high: 5, ranks: [3, 2, 1, 0] },
  { high: 4, ranks: [2, 1, 0, 12] }, // A-2-3-4
]

function evaluateSlots(slots: CardSlot[], mods?: ChallengeHandMods): EvaluatedHand {
  const n = slots.length
  if (n === 0) return { score: 0, rank: HAND_NAMES[0], best: [] }
  const superEnabled = Boolean(mods?.superHands)
  const cardsOf = (idxs: number[]) => idxs.slice(0, 5).map((i) => slots[i].card)
  let best: EvaluatedHand | undefined
  const consider = (score: number, cat: number, idxs: number[], modNote?: string) => {
    if (!best || score > best.score) {
      // Fill up to 5 cards for display consistency
      const used = new Set(idxs)
      const full = idxs.slice()
      if (full.length < 5) {
        const extra = pickKickers(slots, used, Math.min(5 - full.length, n - full.length))
        if (extra) full.push(...extra.idxs)
      }
      best = {
        score,
        rank: HAND_NAMES[cat] ?? HAND_NAMES[0],
        best: cardsOf(full),
        modNote,
      }
    }
  }

  // --- Tier 13: Flush Five (同花五条: 5 cards same rank + same suit) ---
  if (superEnabled && n >= 5) {
    for (let r = 12; r >= 0; r--) {
      for (let s = 0; s < 4; s++) {
        const idxs = pickMatching(slots, new Set(), (sl) => sl.ranks.includes(r) && sl.suits.includes(s), 5)
        if (idxs) {
          consider((13 << 20) | (r << 16), 13, idxs)
          return best!
        }
      }
    }
  }

  // --- Tier 12: Flush Four (同花四条: 4 cards same rank+suit + 1 same-suit kicker) ---
  if (superEnabled && n >= 5) {
    for (let r = 12; r >= 0; r--) {
      for (let s = 0; s < 4; s++) {
        const quad = pickMatching(slots, new Set(), (sl) => sl.ranks.includes(r) && sl.suits.includes(s), 4)
        if (!quad) continue
        const k = pickKickers(slots, new Set(quad), 1, (sl) => sl.suits.includes(s))
        if (k) {
          consider((12 << 20) | (r << 16) | (k.ranks[0] << 12), 12, [...quad, ...k.idxs])
        }
      }
      if (best) return best
    }
  }

  // --- Tier 11: Flush House (同花葫芦: 3 of r3 + 2 of r2, all same suit) ---
  if (superEnabled && n >= 5) {
    for (let s = 0; s < 4; s++) {
      for (let r3 = 12; r3 >= 0; r3--) {
        for (let r2 = 12; r2 >= 0; r2--) {
          if (r2 === r3) continue
          const res = pickTwoGroups(
            slots,
            (sl) => sl.ranks.includes(r3) && sl.suits.includes(s),
            3,
            (sl) => sl.ranks.includes(r2) && sl.suits.includes(s),
            2,
          )
          if (res) {
            consider((11 << 20) | (r3 << 16) | (r2 << 12), 11, [...res.a, ...res.b])
          }
        }
      }
    }
    if (best) return best
  }

  // --- Tier 10: Five of a Kind (五条: 5 cards same rank) ---
  if (superEnabled && n >= 5) {
    for (let r = 12; r >= 0; r--) {
      const idxs = pickMatching(slots, new Set(), (sl) => sl.ranks.includes(r), 5)
      if (idxs) {
        consider((10 << 20) | (r << 16), 10, idxs)
        return best!
      }
    }
  }

  // --- Tier 8 / 9: Straight Flush & Royal Flush (5-card + 4-card combo!) ---
  if (n >= 5) {
    for (let s = 0; s < 4; s++) {
      const sfFilter = (sl: CardSlot) => sl.suits.includes(s)
      for (const win of STANDARD_STRAIGHT_WINDOWS) {
        const idxs = matchRankSequence(slots, win.ranks, sfFilter)
        if (idxs) {
          const cat = win.high === 14 ? 9 : 8
          consider((8 << 20) | win.high, cat, idxs)
          break
        }
      }
      if (mods?.wrapStraight) {
        for (const win of WRAP_STRAIGHT_WINDOWS) {
          const idxs = matchRankSequence(slots, win.ranks, sfFilter)
          if (idxs) {
            consider((8 << 20) | 4, 8, idxs, '环绕同花顺')
            break
          }
        }
      }
    }
    if (best) return best
  }
  if (n >= 4 && mods?.fourFlush && mods?.fourStraight) {
    for (let s = 0; s < 4; s++) {
      const sfFilter = (sl: CardSlot) => sl.suits.includes(s)
      for (const win of FOUR_STRAIGHT_WINDOWS) {
        const idxs = matchRankSequence(slots, win.ranks, sfFilter)
        if (idxs) {
          consider((8 << 20) | 2, 8, idxs, '四张同花顺')
          break
        }
      }
    }
    if (best) return best
  }

  // --- Tier 7: Four of a Kind (四条) ---
  if (n >= 4) {
    for (let r = 12; r >= 0; r--) {
      const quad = pickMatching(slots, new Set(), (sl) => sl.ranks.includes(r), 4)
      if (!quad) continue
      const k = n >= 5 ? pickKickers(slots, new Set(quad), 1) : undefined
      const kRank = k ? k.ranks[0] : 0
      consider((7 << 20) | (r << 16) | (kRank << 12), 7, k ? [...quad, ...k.idxs] : quad)
      return best!
    }
  }

  // --- Tier 6: Full House (葫芦) ---
  if (n >= 5) {
    for (let r3 = 12; r3 >= 0; r3--) {
      for (let r2 = 12; r2 >= 0; r2--) {
        if (r2 === r3) continue
        const res = pickTwoGroups(
          slots,
          (sl) => sl.ranks.includes(r3),
          3,
          (sl) => sl.ranks.includes(r2),
          2,
        )
        if (res) {
          consider((6 << 20) | (r3 << 16) | (r2 << 12), 6, [...res.a, ...res.b])
          return best!
        }
      }
    }
  }

  // --- Tier 5: Flush (True 5-card Flush + Four Flush + Spade 4-Flush + Red-Black Flush) ---
  if (n >= 5) {
    // 5a. True 5-card single-suit Flush
    for (let s = 0; s < 4; s++) {
      const k = pickKickers(slots, new Set(), 5, (sl) => sl.suits.includes(s))
      if (k) {
        const tie =
          (k.ranks[0] << 16) |
          (k.ranks[1] << 12) |
          (k.ranks[2] << 8) |
          (k.ranks[3] << 4) |
          k.ranks[4]
        consider((5 << 20) | tie, 5, k.idxs)
      }
    }
    if (best) return best

    // 5b. Red-Black Flush (5 same-color cards: ♥♦ or ♠♣)
    if (mods?.redBlackFlush) {
      for (const isRed of [true, false]) {
        const colorPred = (sl: CardSlot) =>
          isRed ? sl.suits.includes(1) || sl.suits.includes(2) : sl.suits.includes(0) || sl.suits.includes(3)
        const k = pickKickers(slots, new Set(), 5, colorPred)
        if (k) {
          const tie = (k.ranks[0] << 12) | (k.ranks[1] << 8) | (k.ranks[2] << 4) | k.ranks[3]
          consider((5 << 20) | tie, 5, k.idxs, '红黑同花')
        }
      }
    }

    // 5c. Four Flush (ANY 4 cards of the same suit!) or Spade 4-Flush (4 spades!)
    if (mods?.fourFlush || mods?.spadeFourFlush) {
      const suitsToTry = mods.fourFlush ? [0, 1, 2, 3] : [0]
      for (const s of suitsToTry) {
        const k = pickKickers(slots, new Set(), 4, (sl) => sl.suits.includes(s))
        if (k) {
          const tie = (k.ranks[0] << 12) | (k.ranks[1] << 8) | (k.ranks[2] << 4) | k.ranks[3]
          consider((5 << 20) | tie, 5, k.idxs, mods.fourFlush ? '浅水同花' : '黑桃魔术')
        }
      }
    }
    if (best) return best
  }
  if (n === 4 && (mods?.fourFlush || mods?.spadeFourFlush)) {
    const suitsToTry = mods.fourFlush ? [0, 1, 2, 3] : [0]
    for (const s of suitsToTry) {
      const k = pickKickers(slots, new Set(), 4, (sl) => sl.suits.includes(s))
      if (k) {
        const tie = (k.ranks[0] << 12) | (k.ranks[1] << 8) | (k.ranks[2] << 4) | k.ranks[3]
        consider((5 << 20) | tie, 5, k.idxs, mods.fourFlush ? '浅水同花' : '黑桃魔术')
      }
    }
    if (best) return best
  }

  // --- Tier 4: Straight (True 5-card + Wrap + Gap + Four Straight) ---
  if (n >= 5) {
    // 4a. Standard 5-card Straight
    for (const win of STANDARD_STRAIGHT_WINDOWS) {
      const idxs = matchRankSequence(slots, win.ranks)
      if (idxs) {
        consider((4 << 20) | win.high, 4, idxs)
        return best!
      }
    }
    // 4b. Wrap Straight (A wraps K-A-2)
    if (mods?.wrapStraight) {
      for (const win of WRAP_STRAIGHT_WINDOWS) {
        const idxs = matchRankSequence(slots, win.ranks)
        if (idxs) {
          consider((4 << 20) | win.scoreLow, 4, idxs, '环绕天顺')
          return best!
        }
      }
    }
    // 4c. Gap Straight (5 cards inside a 6-rank consecutive window)
    if (mods?.gapStraight) {
      for (let high = 12; high >= 4; high--) {
        // Test dropping each interior rank in [high-4..high-1] to form a 1-gap 5-card straight
        const full6 = [high, high - 1, high - 2, high - 3, high - 4, high - 5].map((v) => (v === -1 ? 12 : v))
        for (let skip = 1; skip <= 4; skip++) {
          const req = full6.filter((_, idx) => idx !== skip)
          const idxs = matchRankSequence(slots, req)
          if (idxs) {
            consider((4 << 20) | 3, 4, idxs, '断桥顺子')
            return best!
          }
        }
      }
    }
    // 4d. Four Straight (ANY 4 consecutive ranks!)
    if (mods?.fourStraight) {
      for (const win of FOUR_STRAIGHT_WINDOWS) {
        const idxs = matchRankSequence(slots, win.ranks)
        if (idxs) {
          consider((4 << 20) | 2, 4, idxs, '迷你顺子')
          return best!
        }
      }
    }
  }
  if (n === 4 && mods?.fourStraight) {
    for (const win of FOUR_STRAIGHT_WINDOWS) {
      const idxs = matchRankSequence(slots, win.ranks)
      if (idxs) {
        consider((4 << 20) | 2, 4, idxs, '迷你顺子')
        return best!
      }
    }
  }

  // --- Tier 3: Three of a Kind (三条) ---
  if (n >= 3) {
    for (let r = 12; r >= 0; r--) {
      const trips = pickMatching(slots, new Set(), (sl) => sl.ranks.includes(r), 3)
      if (!trips) continue
      const kNeed = Math.min(2, n - 3)
      const k = kNeed > 0 ? pickKickers(slots, new Set(trips), kNeed) : undefined
      const k1 = k?.ranks[0] ?? 0
      const k2 = k?.ranks[1] ?? 0
      consider((3 << 20) | (r << 16) | (k1 << 12) | (k2 << 8), 3, k ? [...trips, ...k.idxs] : trips)
      return best!
    }
  }

  // --- Tier 2: Two Pair (两对) ---
  if (n >= 4) {
    for (let hi = 12; hi >= 1; hi--) {
      for (let lo = hi - 1; lo >= 0; lo--) {
        const res = pickTwoGroups(
          slots,
          (sl) => sl.ranks.includes(hi),
          2,
          (sl) => sl.ranks.includes(lo),
          2,
        )
        if (!res) continue
        const pairIdxs = [...res.a, ...res.b]
        const k = n >= 5 ? pickKickers(slots, new Set(pairIdxs), 1) : undefined
        const k1 = k?.ranks[0] ?? 0
        consider((2 << 20) | (hi << 16) | (lo << 12) | (k1 << 8), 2, k ? [...pairIdxs, ...k.idxs] : pairIdxs)
        return best!
      }
    }
  }

  // --- Tier 1: One Pair (一对) ---
  if (n >= 2) {
    for (let r = 12; r >= 0; r--) {
      const pair = pickMatching(slots, new Set(), (sl) => sl.ranks.includes(r), 2)
      if (!pair) continue
      const kNeed = Math.min(3, n - 2)
      const k = kNeed > 0 ? pickKickers(slots, new Set(pair), kNeed) : undefined
      const k1 = k?.ranks[0] ?? 0
      const k2 = k?.ranks[1] ?? 0
      const k3 = k?.ranks[2] ?? 0
      consider(
        (1 << 20) | (r << 16) | (k1 << 12) | (k2 << 8) | (k3 << 4),
        1,
        k ? [...pair, ...k.idxs] : pair,
      )
      return best!
    }
  }

  // --- Tier 0: High Card (高牌) ---
  const k = pickKickers(slots, new Set(), Math.min(5, n))!
  const tie =
    ((k.ranks[0] ?? 0) << 16) |
    ((k.ranks[1] ?? 0) << 12) |
    ((k.ranks[2] ?? 0) << 8) |
    ((k.ranks[3] ?? 0) << 4) |
    (k.ranks[4] ?? 0)
  return {
    score: tie,
    rank: HAND_NAMES[0],
    best: cardsOf(k.idxs),
  }
}

export function hasActiveHandMods(mods?: ChallengeHandMods): boolean {
  return Boolean(
    mods &&
      (mods.fourFlush ||
        mods.fourStraight ||
        mods.redBlackFlush ||
        mods.gapStraight ||
        mods.wrapStraight ||
        mods.heartsWildSuit ||
        mods.heartsDualRed ||
        mods.spadeFourFlush ||
        mods.spadeMergeAllBlack ||
        mods.pocketBoost ||
        mods.sevenTwoAsAces ||
        mods.invertShowdown ||
        mods.superHands ||
        (mods.exclusiveBoard && mods.exclusiveBoard.length > 0) ||
        (mods.cardTags && Object.keys(mods.cardTags).length > 0)),
  )
}

function mapVirtualBest(realHole: Card[], virtualHole: Card[], best: Card[]): Card[] {
  const mapped: Card[] = []
  const usedVirtual = new Set<number>()
  for (const c of best) {
    const vIdx = virtualHole.findIndex((vc, i) => vc === c && !usedVirtual.has(i))
    if (vIdx >= 0) {
      usedVirtual.add(vIdx)
      mapped.push(realHole[vIdx])
    } else {
      mapped.push(c)
    }
  }
  return mapped
}

export function evaluateChallengeHand(
  hole: Card[],
  board: Card[],
  mods?: ChallengeHandMods,
): EvaluatedHand {
  // In Lowball (`invertShowdown`), a Wild Joker acts optimally for the player as the lowest non-pairing, offsuit card
  // instead of building a huge pair/flush/five-of-a-kind that would lose a lowball showdown!
  if (mods?.invertShowdown && (hole.some(isWildCard) || board.some(isWildCard))) {
    const presentRanks = new Set<number>()
    const suitCounts = [0, 0, 0, 0]
    for (const c of [...hole, ...board, ...(mods.exclusiveBoard ?? [])]) {
      if (isWildCard(c)) continue
      const r = rankIdx(c[0])
      const s = suitIdx(c[1])
      if (r >= 0) presentRanks.add(r)
      if (s >= 0) suitCounts[s]++
    }
    const pickLowCard = (): Card => {
      let chosenRank = 0
      for (let r = 0; r < 13; r++) {
        if (!presentRanks.has(r)) {
          chosenRank = r
          break
        }
      }
      presentRanks.add(chosenRank)
      let chosenSuit = 0
      for (let s = 1; s < 4; s++) {
        if (suitCounts[s] < suitCounts[chosenSuit]) chosenSuit = s
      }
      suitCounts[chosenSuit]++
      return (RANKS[chosenRank] + SUITS[chosenSuit]) as Card
    }
    const resolvedHole = hole.map((c) => (isWildCard(c) ? pickLowCard() : c))
    const resolvedBoard = board.map((c) => (isWildCard(c) ? pickLowCard() : c))
    const ev = evaluateSlots(buildSlots(resolvedHole, resolvedBoard, mods), mods)
    return {
      score: ev.score,
      rank: ev.rank,
      best: mapVirtualBest([...hole, ...board], [...resolvedHole, ...resolvedBoard], ev.best),
      modNote: ev.modNote,
    }
  }
  const slots = buildSlots(hole, board, mods)
  if (!slots.length) return { score: 0, rank: HAND_NAMES[0], best: [] }
  let best = evaluateSlots(slots, mods)

  // 7-2 Reaper: if hole contains both a '7' and a '2', also test replacing them with 'As'/'Ah' (preserving suits).
  if (mods?.sevenTwoAsAces && hole.length >= 2) {
    const i7 = hole.findIndex((c) => !isWildCard(c) && c[0] === '7')
    const i2 = hole.findIndex((c, idx) => idx !== i7 && !isWildCard(c) && c[0] === '2')
    if (i7 >= 0 && i2 >= 0) {
      const virtualHole = hole.slice()
      virtualHole[i7] = 'A' + hole[i7][1]
      virtualHole[i2] = 'A' + hole[i2][1]
      const ev = evaluateSlots(buildSlots(virtualHole, board, mods), mods)
      if (ev.score > best.score) {
        best = {
          score: ev.score,
          rank: ev.rank,
          best: mapVirtualBest(hole, virtualHole, ev.best),
          modNote: '7-2 死神',
        }
      }
    }
  }

  // Pocket Boost: pocket pairs 22–88 evaluate as +4 ranks higher (e.g. 22->66, 88->QQ).
  if (mods?.pocketBoost && hole.length >= 2) {
    const rankBuckets = new Map<number, number[]>()
    for (let i = 0; i < hole.length; i++) {
      if (isWildCard(hole[i])) continue
      const r = rankIdx(hole[i][0])
      if (r >= 0 && r <= 6) {
        const list = rankBuckets.get(r) ?? []
        list.push(i)
        rankBuckets.set(r, list)
      }
    }
    for (const [r, idxs] of rankBuckets) {
      if (idxs.length < 2) continue
      const boostedChar = RANKS[Math.min(12, r + 4)]
      const virtualHole = hole.slice()
      for (const idx of idxs) virtualHole[idx] = boostedChar + hole[idx][1]
      const ev = evaluateSlots(buildSlots(virtualHole, board, mods), mods)
      if (ev.score > best.score) {
        best = {
          score: ev.score,
          rank: ev.rank,
          best: mapVirtualBest(hole, virtualHole, ev.best),
          modNote: '阶梯升格',
        }
      }
    }
  }

  return best
}

interface Contestant {
  seat: number
  cards: Card[]
  invested: number
  folded: boolean
}

/**
 * Drop-in replacement for `distribute()` in Solo Challenge Mode:
 * Supports variable hole/board counts, Wild Jokers, duplicates, super hands (Five of a Kind .. Flush Five),
 * exclusive board cards, card tags, 4-card flush/straight, and inverted Lowball showdown!
 */
export function distributeWithMods(
  order: Contestant[],
  board: Card[],
  potLayersFn: <T extends { invested: number; folded: boolean }>(
    list: T[],
  ) => { amount: number; eligible: T[] }[],
  humanSeat: number,
  humanMods?: ChallengeHandMods,
): Pot[] {
  const layers = potLayersFn(order)
  if (layers.length === 1 && order.filter((p) => !p.folded).length === 1) {
    const { amount, eligible } = layers[0]
    return [{ amount, winners: [eligible[0].seat], rank: '其余玩家弃牌' }]
  }
  // Bots do NOT inherit player's paid cardTags or redBlackFlush — enchantments belong strictly to the player!
  const botMods: ChallengeHandMods = {
    superHands: Boolean(humanMods?.superHands),
  }
  const evals = new Map<number, EvaluatedHand>()
  for (const p of order) {
    if (p.folded) continue
    evals.set(
      p.seat,
      evaluateChallengeHand(p.cards, board, p.seat === humanSeat ? humanMods : botMods),
    )
  }
  const invert = Boolean(humanMods?.invertShowdown)
  return layers.map(({ amount, eligible }) => {
    let bestScore = invert ? Number.POSITIVE_INFINITY : -1
    for (const p of eligible) {
      const s = evals.get(p.seat)!.score
      if (invert ? s < bestScore : s > bestScore) bestScore = s
    }
    const winners = eligible
      .filter((p) => evals.get(p.seat)!.score === bestScore)
      .map((p) => p.seat)
    const winnerEval = evals.get(winners[0])!
    return {
      amount,
      winners,
      rank: invert ? `倒置·${winnerEval.rank}` : winnerEval.rank,
    }
  })
}

/**
 * Per-seat evaluator for Multiplayer Super Mode:
 * Each seat can carry its own rule mods (exclusive board, 4-card flush/straight, superHands, wilds, 3 hole cards),
 * while `invert` flips showdown comparison table-wide for Lowball!
 */
export function distributeBySeatMods(
  order: Contestant[],
  board: Card[],
  potLayersFn: <T extends { invested: number; folded: boolean }>(
    list: T[],
  ) => { amount: number; eligible: T[] }[],
  modsForSeat: (seat: number) => ChallengeHandMods | undefined,
  invert = false,
): Pot[] {
  const layers = potLayersFn(order)
  if (layers.length === 1 && order.filter((p) => !p.folded).length === 1) {
    const { amount, eligible } = layers[0]
    return [{ amount, winners: [eligible[0].seat], rank: '其余玩家弃牌' }]
  }
  const evals = new Map<number, EvaluatedHand>()
  for (const p of order) {
    if (p.folded) continue
    const base = modsForSeat(p.seat)
    const mods: ChallengeHandMods = { ...base, superHands: true, invertShowdown: invert }
    evals.set(p.seat, evaluateChallengeHand(p.cards, board, mods))
  }
  return layers.map(({ amount, eligible }) => {
    let bestScore = invert ? Number.POSITIVE_INFINITY : -1
    for (const p of eligible) {
      const s = evals.get(p.seat)!.score
      if (invert ? s < bestScore : s > bestScore) bestScore = s
    }
    const winners = eligible
      .filter((p) => evals.get(p.seat)!.score === bestScore)
      .map((p) => p.seat)
    const winnerEval = evals.get(winners[0])!
    return {
      amount,
      winners,
      rank: invert ? `倒置·${winnerEval.rank}` : winnerEval.rank,
    }
  })
}
