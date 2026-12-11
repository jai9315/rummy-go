import { Card, GameMode, Rank } from "../types";

export const GAME_MODE_OPTIONS: Array<{
  id: GameMode;
  label: string;
  shortLabel: string;
  subtitle: string;
  handSize: number;
}> = [
  {
    id: "POOL_RUMMY",
    label: "13-Card Rummy",
    shortLabel: "13-Card Rummy",
    subtitle: "Classic Pool 101 / 201 with open wild joker",
    handSize: 13,
  },
  {
    id: "CLOSED_JOKER",
    label: "Closed Joker Rummy",
    shortLabel: "Closed Joker",
    subtitle: "Wild joker hidden until you verify a Pure Sequence",
    handSize: 13,
  },
  {
    id: "LEAST_COUNT",
    label: "Least Count",
    shortLabel: "Least Count",
    subtitle: "7-card fast show. Match open rank or call lowest score.",
    handSize: 7,
  },
];

/**
 * Deck scaling for all Dekko modes (server-authoritative):
 * - 2 players -> 1 deck (53 cards)
 * - 3-4 players -> 2 decks (106 cards)
 * - 5-6 players -> 3 decks (159 cards)
 * - 7-8 players -> 4 decks (212 cards)
 * - 9-10 players -> 5 decks (265 cards)
 * - 11-12 players -> 6 decks (318 cards)
 */
export function getDeckCountForPlayerCount(playerCount: number): number {
  if (playerCount <= 2) return 1;
  if (playerCount <= 4) return 2;
  if (playerCount <= 6) return 3;
  if (playerCount <= 8) return 4;
  if (playerCount <= 10) return 5;
  return 6;
}

export const DECK_CARD_COUNTS: Record<number, number> = {
  1: 53,
  2: 106,
  3: 159,
  4: 212,
  5: 265,
  6: 318,
};

export const MAX_PLAYERS_CAP = 12;
export const MIN_DECKS = 1;
export const MAX_DECKS = 6;

/**
 * Strict feasibility minimum for a mode + seats
 * (ceil((seats*handSize + 2 table cards) / 53)).
 * Hosts may pin any count at or above this; the server rejects only picks
 * that cannot deal the opening round.
 * - 13-card modes (POOL_RUMMY, CLOSED_JOKER): 2-3P->1, 4-8P->2, 9-12P->3
 * - LEAST_COUNT (7 cards): 2-7P->1, 8-12P->2
 */
export function getMinDeckCount(
  mode: GameMode | undefined,
  playerCount: number
): number {
  const seats = Math.max(2, Math.min(MAX_PLAYERS_CAP, Math.floor(playerCount)));
  const handSize = mode === "LEAST_COUNT" ? 7 : 13;
  return Math.max(1, Math.ceil((seats * handSize + 2) / 53));
}

export function formatDeckCountLabel(deckCount?: number): string {
  const count = Math.max(1, Math.min(6, Math.floor(deckCount ?? 2) || 2));
  return `${count} Deck${count === 1 ? "" : "s"}`;
}

export function formatModeLabel(mode?: GameMode): string {
  switch (mode) {
    case "CLOSED_JOKER":
      return "Closed Joker Rummy";
    case "LEAST_COUNT":
      return "Least Count";
    case "POOL_RUMMY":
    default:
      return "13-Card Rummy";
  }
}

export function formatModeShortLabel(mode?: GameMode): string {
  switch (mode) {
    case "CLOSED_JOKER":
      return "Closed Joker";
    case "LEAST_COUNT":
      return "Least Count";
    case "POOL_RUMMY":
    default:
      return "13-Card Rummy";
  }
}

export function formatTableModeSubtitle(
  mode: GameMode | undefined,
  targetPoints: number = 101
): string {
  if (mode === "CLOSED_JOKER") {
    return `Closed Joker • Pool ${targetPoints}`;
  }
  if (mode === "LEAST_COUNT") {
    return `Least Count • Pool ${targetPoints}`;
  }
  return `Pool ${targetPoints} Rummy`;
}

/**
 * Exact Least Count card point values (mirrors server LeastCountGame.getCardPoints):
 * - Printed Joker & Wildcard Joker = 0
 * - Ace (A) = 1 (unless wild rank -> 0)
 * - 2-10 = face value
 * - J, Q, K = 10
 */
export function getLeastCountCardPoints(card: Card, wildRank?: Rank): number {
  if (
    card.isPrintedJoker ||
    card.rank === "PRINTED_JOKER" ||
    card.isWildJoker ||
    (wildRank && card.rank === wildRank)
  ) {
    return 0;
  }
  if (card.rank === "A") return 1;
  if (card.rank === "J" || card.rank === "Q" || card.rank === "K") return 10;
  const n = parseInt(card.rank, 10);
  return Number.isNaN(n) ? 10 : n;
}

export function calculateLeastCountHandScore(
  cards: Card[],
  wildRank?: Rank
): number {
  return cards.reduce(
    (sum, c) => sum + getLeastCountCardPoints(c, wildRank),
    0
  );
}
