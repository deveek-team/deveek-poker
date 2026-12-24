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
  const headsUp = c.other !== undefined
  const open = c.other && c.other.chips > 0 && c.bet === 0
  switch (id) {
    case 'lulu': {
      const betMax = open ? Math.min(c.chips, c.other!.chips) - 1 : 0
      return postflop && betMax >= c.minTo ? { betMax } : undefined
    }
    case 'glacier':
    case 'duo':
      return postflop && open && c.unacted ? { check: true } : undefined
    case 'negative':
      return c.phase === 'flop' && open && c.unacted && !c.swapped ? {} : undefined
    case 'scarlet':
      return postflop && headsUp ? {} : undefined
    case 'heart':
      return postflop && headsUp ? { options: suits } : undefined
    case 'sundae':
    case 'prism':
      return c.phase === 'turn' && headsUp ? {} : undefined
    case 'mime':
    case 'spade':
      return c.phase === 'river' && headsUp && c.call ? {} : undefined
    case 'diamond':
      return c.phase === 'river' && headsUp && c.call ? { options: ranks } : undefined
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
      return c.phase === 'turn' && headsUp && c.call && c.canContinue && !c.shown.length ? {} : undefined
    case 'pond':
      return postflop && headsUp ? { options: cardOptions(c.board) } : undefined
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
  burn: Card,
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
      const total = (hand: Card[]) => rank(hand[0]) + rank(hand[1]) + 4
      const diff = total(cards) - total(opponent.cards)
      return {
        public:
          diff === 0 ? '双方底牌点数之和相同' : (diff > 0 ? '发动者' : opponent.name) + '的底牌点数之和更大',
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
      return { private: '本轮烧牌是 ' + cardText(burn) }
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

export function jokerOffer(ids: SkillJoker[]): SkillJoker[] {
  const pool = [...ids]
  return Array.from({ length: 3 }, () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0])
}
