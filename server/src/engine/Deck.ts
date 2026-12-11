import crypto from "crypto";
import { Card, Rank, Suit } from "./types";

const STANDARD_SUITS: Suit[] = ["HEARTS", "SPADES", "DIAMONDS", "CLUBS"];
const STANDARD_RANKS: Rank[] = [
  "A",
  "2" as Rank,
  "3" as Rank,
  "4" as Rank,
  "5" as Rank,
  "6" as Rank,
  "7" as Rank,
  "8" as Rank,
  "9" as Rank,
  "10" as Rank,
  "J",
  "Q",
  "K",
];

export class Deck {
  private cards: Card[] = [];
  public deckCount: number = 2;

  constructor(deckCount: number = 2) {
    this.reset(deckCount);
  }

  /**
   * Resets deck to Indian Rummy shoe configuration:
   * - 1 deck (53 cards: 52 + 1 Printed Joker) for 2 players
   * - 2 decks (106 cards: 104 + 2 Printed Jokers) for 3–4 players
   * - 3 decks (159 cards) for 5–6 players
   * - 4 decks (212 cards) for 7–8 players
   * - 5 decks (265 cards) for 9–10 players
   * - 6 decks (318 cards) for 11–12 players
   * Supported range: 1–6 decks (clamped).
   */
  public reset(deckCount: number = 2): void {
    const clamped = Number.isFinite(deckCount) ? Math.floor(deckCount) : 1;
    const normalizedCount = Math.max(1, Math.min(6, clamped));
    this.deckCount = normalizedCount;
    this.cards = [];
    let idCounter = 1;

    for (let deckIdx = 1; deckIdx <= normalizedCount; deckIdx++) {
      for (const suit of STANDARD_SUITS) {
        for (const rank of STANDARD_RANKS) {
          this.cards.push({
            id: `${suit[0]}_${rank}_d${deckIdx}_${idCounter++}`,
            suit,
            rank,
            isWildJoker: false,
            isPrintedJoker: false,
            deckIndex: deckIdx,
          });
        }
      }

      // 1 Printed Joker per deck (53 cards per deck)
      this.cards.push({
        id: `PJ_d${deckIdx}_1_${idCounter++}`,
        suit: "JOKER",
        rank: "PRINTED_JOKER",
        isWildJoker: false,
        isPrintedJoker: true,
        deckIndex: deckIdx,
      });
    }
  }

  /**
   * Cryptographically secure Fisher-Yates shuffle using crypto.randomInt
   */
  public shuffle(): void {
    for (let i = this.cards.length - 1; i > 0; i--) {
      // crypto.randomInt(min, max) returns random integer where min <= n < max
      const j = crypto.randomInt(0, i + 1);
      const temp = this.cards[i];
      this.cards[i] = this.cards[j];
      this.cards[j] = temp;
    }
  }

  /**
   * Deals 13 cards to each player
   */
  public deal(playerCount: number, cardsPerPlayer: number = 13): { hands: Card[][]; remainingDeck: Card[] } {
    if (this.cards.length < playerCount * cardsPerPlayer + 2) {
      throw new Error("Not enough cards in deck to deal");
    }

    const hands: Card[][] = Array.from({ length: playerCount }, () => []);

    for (let round = 0; round < cardsPerPlayer; round++) {
      for (let p = 0; p < playerCount; p++) {
        const card = this.cards.pop();
        if (card) hands[p].push(card);
      }
    }

    return { hands, remainingDeck: [...this.cards] };
  }

  /**
   * Selects and configures the Wild Joker from the remaining deck.
   * If cut card is a printed joker, Ace of all suits becomes the wild joker.
   */
  public static markWildJokers(cutCard: Card, allCards: Card[]): { cutCard: Card; wildRank: Rank } {
    let wildRank: Rank = cutCard.rank;
    if (cutCard.isPrintedJoker) {
      // Tournament standard: if printed joker is cut, Ace is the wild joker
      wildRank = "A";
    }

    for (const card of allCards) {
      if (card.isPrintedJoker) {
        card.isWildJoker = false; // It is already a printed joker
      } else if (card.rank === wildRank) {
        card.isWildJoker = true;
      } else {
        card.isWildJoker = false;
      }
    }

    const markedCutCard: Card = {
      ...cutCard,
      isWildJoker: !cutCard.isPrintedJoker && cutCard.rank === wildRank,
    };

    return { cutCard: markedCutCard, wildRank };
  }

  public draw(): Card | undefined {
    return this.cards.pop();
  }

  public getRemainingCards(): Card[] {
    return this.cards;
  }

  public pushCards(cards: Card[]): void {
    this.cards.push(...cards);
  }

  public get count(): number {
    return this.cards.length;
  }
}
