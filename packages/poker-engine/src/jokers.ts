import {
  RANKS,
  SUITS,
  SUIT_GLYPH,
  rankLabel,
  type Card,
  type SkillJoker,
  type Snapshot,
} from '@deveek/protocol'

export const cardText = (card: Card) => rankLabel(card) + SUIT_GLYPH[card[1]]
const isRed = (card: Card) => card[1] === 'h' || card[1] === 'd'
const ranks = [...RANKS].map((value) => ({ value, label: rankLabel(value) }))
const suits = [...SUITS].map((value) => ({ value, label: SUIT_GLYPH[value] }))
const rank = (card: Card) => RANKS.indexOf(card[0])
export interface Read {
  viewer?: number
  target?: number
  street?: number
  matches: (cards: Card[]) => boolean
}

// Store only the announced fact. Candidate hands and future boards can be
// tested against it without giving the solver the original cards or deck.
function observed<T>(actual: Card[], measure: (hand: Card[]) => T) {
  const value = measure(actual)
  return (hand: Card[]) => measure(hand) === value
}

interface Participant {
  seat: number
  cards: Card[]
}

export function skillReads(
  id: SkillJoker,
  choice: string | undefined,
  p: Participant,
  opponents: Participant[],
  board: Card[],
  deck: Card[],
): Read[] {
  const [other] = opponents
  const street = board.length
  const viewer = p.seat
  const next = [deck[1], deck[3]]
  const read = (measure: (hand: Card[]) => boolean) => [
    { target: other.seat, matches: observed(other.cards, measure) },
  ]
  const forecast = (measure: (cards: Card[]) => string | boolean | number) => [
    { viewer, street, matches: observed(next, measure) },
  ]
  switch (id) {
    case 'gold':
      return [{ street, matches: observed(next, ([a]) => a[0]) }]
    case 'mint':
      return forecast(([a]) => a[1])
    case 'moon':
      return forecast(([a]) => isRed(a))
    case 'blaze':
      return forecast(([a]) => a)
    case 'orbit':
      return forecast(([a, b]) => Number(isRed(a)) + Number(isRed(b)))
    case 'clock': {
      const turn = rank(board[3])
      return forecast(([a]) => Math.sign(rank(a) - turn))
    }
    case 'sakura': {
      const ranks = board.map(rank)
      return forecast(([a]) => ranks.includes(rank(a)))
    }
    case 'arcade':
      return forecast(([a]) => {
        const high = rank(a) >= rank('9')
        return high === (choice === 'h') ? a[1] : false
      })
    case 'scarlet':
      return read(([a, b]) => isRed(a) === isRed(b))
    case 'glacier':
      return read(([a, b]) => a[1] === b[1])
    case 'spade':
      return read(([a, b]) => a[0] === b[0])
    case 'heart':
      return read((hand) => hand.some((c) => c[1] === choice))
    case 'diamond':
      return read((hand) => hand.some((c) => c[0] === choice))
    case 'mime': {
      const ranks = board.map(rank)
      return read((hand) => hand.some((c) => ranks.includes(rank(c))))
    }
    case 'pond': {
      const stone = rank(board[Number(choice)])
      return read((hand) => hand.some((c) => Math.abs(rank(c) - stone) === 1))
    }
    case 'mask': {
      const shown = p.cards[Number(choice)][0]
      return [{ target: viewer, matches: (hand) => hand.some((c) => c[0] === shown) }]
    }
    case 'prism':
    case 'sundae': {
      const compare = id === 'prism' ? Math.max : Math.min
      return [p, other].map((me, i) => {
        const mine = compare(...me.cards.map(rank))
        const rival = i ? p : other
        return {
          viewer: me.seat,
          target: rival.seat,
          matches: observed(rival.cards, (hand) => Math.sign(compare(...hand.map(rank)) - mine)),
        }
      })
    }
    case 'lion':
    case 'honey': {
      const count =
        id === 'lion'
          ? (hand: Card[]) => Number(hand.some((c) => c[0] === 'A'))
          : (hand: Card[]) => hand.filter((c) => c[1] === choice).length
      const group = id === 'lion' ? [p, ...opponents] : opponents
      const total = group.reduce((n, q) => n + count(q.cards), 0)
      // Only constrain individual hands when the aggregate and the viewer's
      // own cards actually imply an individual fact.
      return (id === 'lion' ? group : [p]).flatMap((me) => {
        const others = group.filter((q) => q !== me)
        const left = total - (id === 'lion' ? count(me.cards) : 0)
        if (left && others.length > 1 && !(id === 'lion' && left === others.length)) return []
        const expected = others.length === 1 ? left : Number(left > 0)
        return others.map((q) => ({
          viewer: me.seat,
          target: q.seat,
          matches: (hand: Card[]) => count(hand) === expected,
        }))
      })
    }
    default:
      return []
  }
}
const cardOptions = (cards: Card[]) => cards.map((card, i) => ({ value: String(i), label: cardText(card) }))
const sizes = [
  { value: 'l', label: '小 2–8' },
  { value: 'h', label: '大 9–A' },
]

interface SkillContext {
  phase: Snapshot['phase']
  cards: Card[]
  board: Card[]
  shown: Card[]
  other?: { cards: Card[]; chips: number; shown: Card[] }
  headsUp: boolean
  chips: number
  bet: number
  call: number
  minTo: number
  unacted: boolean
  swapped: boolean
  canContinue: boolean
}

export function skillFor(id: SkillJoker, c: SkillContext): Snapshot['skill'] {
  const postflop = c.phase === 'flop' || c.phase === 'turn'
  const open = c.headsUp && c.other && c.other.chips > 0 && c.bet === 0
  switch (id) {
    case 'lulu': {
      const betMax = open ? Math.min(c.chips, c.other!.chips) - 1 : 0
      return postflop && betMax >= c.minTo ? { betMax } : undefined
    }
    case 'glacier':
    case 'duo':
      return postflop && open && c.unacted ? { check: true } : undefined
    case 'negative':
      return postflop && open && c.unacted && !c.swapped ? {} : undefined
    case 'scarlet':
      return postflop && c.other ? {} : undefined
    case 'heart':
      return postflop && c.other ? { options: suits } : undefined
    case 'sundae':
    case 'prism':
      return c.phase === 'turn' && c.other ? {} : undefined
    case 'mime':
    case 'spade':
      return c.board.length && c.call ? {} : undefined
    case 'diamond':
      return c.board.length && c.call ? { options: ranks } : undefined
    case 'lion':
    case 'orbit':
    case 'gold':
      return c.phase === 'flop' && c.canContinue ? {} : undefined
    case 'clock':
    case 'moon':
      return c.phase === 'turn' && c.canContinue ? {} : undefined
    case 'sakura':
    case 'mint':
      return postflop && c.canContinue ? {} : undefined
    case 'mask':
      return postflop && c.canContinue ? { options: cardOptions(c.cards) } : undefined
    case 'captain':
      return c.phase === 'flop' && c.other && c.canContinue && !c.shown.length && !c.other.shown.length
        ? { options: cardOptions(c.cards) }
        : undefined
    case 'arcade':
      return postflop && c.canContinue ? { options: sizes } : undefined
    case 'blaze':
      return c.phase === 'turn' && c.call && c.canContinue && !c.shown.length ? {} : undefined
    case 'pond':
      return postflop && c.other ? { options: cardOptions(c.board) } : undefined
    case 'honey':
      return postflop && c.canContinue ? { options: suits } : undefined
  }
}

export function skillResult(
  id: Exclude<SkillJoker, 'lulu' | 'duo' | 'negative' | 'glacier' | 'captain' | 'blaze'>,
  choice: string | undefined,
  cards: Card[],
  opponents: { cards: Card[]; name: string }[],
  board: Card[],
  deck: Card[],
) {
  const [opponent] = opponents
  // Each remaining street starts with a burn card. Reading a hint never consumes the deck.
  const next = deck[1]
  switch (id) {
    case 'lion': {
      const count = [cards, ...opponents.map((p) => p.cards)].filter((hand) =>
        hand.some((c) => c[0] === 'A'),
      ).length
      return { public: '未弃牌玩家中有 ' + count + ' 人持有 A' }
    }
    case 'sakura':
      return {
        private: '下一张公共牌' + (board.some((c) => c[0] === next[0]) ? '会' : '不会') + '与公共牌同点',
      }
    case 'arcade': {
      const high = rank(next) >= rank('9')
      const size = high ? '大牌' : '小牌'
      return {
        private:
          (choice === 'h') === high ? '猜中！' + size + ' ' + SUIT_GLYPH[next[1]] : '猜错了，是' + size,
      }
    }
    case 'clock':
      return {
        private:
          '河牌点数' +
          (rank(next) === rank(board[3])
            ? '与转牌相同'
            : rank(next) > rank(board[3])
              ? '比转牌高'
              : '比转牌低'),
      }
    case 'pond': {
      const stone = board[Number(choice)]
      const adjacent = opponent.cards.some((c) => Math.abs(rank(c) - rank(stone)) === 1)
      return { public: opponent.name + (adjacent ? '有' : '没有') + '与 ' + rankLabel(stone) + ' 相邻的底牌' }
    }
    case 'mime': {
      const match = opponent.cards.some((c) => board.some((b) => b[0] === c[0]))
      return { public: opponent.name + (match ? '有' : '没有') + '底牌与公共牌同点' }
    }
    case 'honey': {
      const count = opponents.flatMap((p) => p.cards).filter((c) => c[1] === choice).length
      return { private: '对手共有 ' + count + ' 张' + SUIT_GLYPH[choice!] + '底牌' }
    }
    case 'orbit': {
      const reds = [next, deck[3]].filter(isRed).length
      return { private: '转牌与河牌' + ['都是黑色', '一红一黑', '都是红色'][reds] }
    }
    case 'sundae': {
      const low = (hand: Card[]) => Math.min(...hand.map(rank))
      const diff = low(cards) - low(opponent.cards)
      return {
        public: diff === 0 ? '双方最小底牌相同' : (diff > 0 ? '发动者' : opponent.name) + '的最小底牌更大',
      }
    }
    case 'scarlet': {
      const [a, b] = opponent!.cards
      return { public: opponent!.name + '的两张底牌' + (isRed(a) === isRed(b) ? '同色' : '异色') }
    }
    case 'heart':
      return {
        public:
          opponent!.name +
          (opponent!.cards.some((c) => c[1] === choice) ? '有' : '没有') +
          SUIT_GLYPH[choice!] +
          '底牌',
      }
    case 'spade':
      return {
        public:
          opponent!.name +
          (opponent!.cards[0][0] === opponent!.cards[1][0] ? '的底牌是一对' : '的底牌未成对'),
      }
    case 'gold':
      return { public: '转牌点数是 ' + rankLabel(next) }
    case 'prism': {
      const high = (hole: Card[]) => Math.max(...hole.map((c) => RANKS.indexOf(c[0])))
      const diff = high(cards) - high(opponent!.cards)
      return {
        public:
          diff === 0
            ? '双方最高底牌点数相同'
            : diff > 0
              ? '发动者的最高底牌更大'
              : opponent!.name + '的最高底牌更大',
      }
    }
    case 'mask':
      return { public: '亮出一张底牌的点数 ' + rankLabel(cards[Number(choice)]) }
    case 'mint':
      return { private: '下一张公共牌花色是 ' + SUIT_GLYPH[next[1]] }
    case 'moon':
      return { private: '河牌是' + (isRed(next) ? '红色' : '黑色') }
    case 'diamond':
      return {
        public:
          opponent!.name +
          (opponent!.cards.some((c) => c[0] === choice) ? '有' : '没有') +
          '点数 ' +
          rankLabel(choice!) +
          ' 的底牌',
      }
  }
}

export function jokerOffer(ids: SkillJoker[], seats: number): SkillJoker[] {
  const duel = ['lulu', 'duo', 'glacier', 'negative']
  let pool = [...ids]
  return Array.from({ length: 3 }, () => {
    const pick = pool.splice(Math.floor(Math.random() * pool.length), 1)[0]
    if (seats > 2 && duel.includes(pick)) pool = pool.filter((id) => !duel.includes(id))
    return pick
  })
}
