declare module 'pokersolver' {
  export class Hand {
    rank: number
    descr: string
    cards: { value: string; suit: string }[]
    compare(other: Hand): number
    static solve(cards: string[]): Hand
    static winners(hands: Hand[]): Hand[]
  }
}
