/**
 * Shared deck-scaling rules for all Dekko modes (server-authoritative).
 *
 * Capacity ladder (auto default):
 *   2P -> 1 deck (53),  3-4P -> 2 decks (106),  5-6P -> 3 decks (159),
 *   7-8P -> 4 decks (212),  9-10P -> 5 decks (265),  11-12P -> 6 decks (318)
 *
 * Hosts can pin ANY exact deck count from 1 to 5. A pinned count is always
 * respected as long as it is mathematically possible to deal the opening
 * round: every seat's hand plus the 2 table cards (joker cut + open card).
 * A count below that strict bound is rejected with a clear error; no small
 * buffer or padding is added on top of the requirement.
 *   - 13-card modes (POOL_RUMMY, CLOSED_JOKER): cardsPerPlayer = 13
 *   - LEAST_COUNT: cardsPerPlayer = 7
 *   Examples: 11P 13-card -> ceil(145/53) = 3, 12P 13-card -> ceil(158/53) = 3,
 *   12P Least Count -> ceil(86/53) = 2. A host may still pin up to 6 decks.
 */

export const MIN_DECK_COUNT = 1;
export const MAX_DECK_COUNT = 6;
export const MAX_TABLE_PLAYERS = 12;
export const CARDS_PER_STANDARD_DECK = 53;
/** Cards dealt face-up at the table beyond every seat's hand (joker cut + open card). */
export const TABLE_CARDS = 2;

export function clampDeckCount(raw: number): number {
  if (!Number.isFinite(raw)) return MIN_DECK_COUNT;
  return Math.max(MIN_DECK_COUNT, Math.min(MAX_DECK_COUNT, Math.floor(raw)));
}

/** Auto default deck count for a table capacity. */
export function autoDeckCount(playerCount: number): number {
  const n = Math.max(2, Math.min(MAX_TABLE_PLAYERS, Math.floor(playerCount)));
  if (n <= 2) return 1;
  if (n <= 4) return 2;
  if (n <= 6) return 3;
  if (n <= 8) return 4;
  if (n <= 10) return 5;
  return 6;
}

/** Strict minimum decks required to deal the opening round (seats*hand + 2 table cards). */
export function minimumDeckCount(playerCount: number, cardsPerPlayer: number): number {
  const n = Math.max(2, Math.min(MAX_TABLE_PLAYERS, Math.floor(playerCount)));
  const cards = Math.max(1, Math.floor(cardsPerPlayer));
  return Math.max(
    MIN_DECK_COUNT,
    Math.ceil((n * cards + TABLE_CARDS) / CARDS_PER_STANDARD_DECK)
  );
}

/** True iff the chosen deck count can deal the opening round (seats*hand + 2 table cards). */
export function isDeckCountFeasible(
  deckCount: number,
  playerCount: number,
  cardsPerPlayer: number
): boolean {
  if (!Number.isFinite(deckCount)) return false;
  const n = Math.max(2, Math.min(MAX_TABLE_PLAYERS, Math.floor(playerCount)));
  const cards = Math.max(1, Math.floor(cardsPerPlayer));
  return (
    Math.floor(deckCount) * CARDS_PER_STANDARD_DECK >= n * cards + TABLE_CARDS
  );
}

/**
 * Resolves the deck count for a round:
 * - An explicit host-pinned count is respected EXACTLY, provided it can deal
 *   the opening round; otherwise this throws so the caller can reject the deal.
 * - With no pinned count the capacity auto-default is used.
 */
export function resolveDeckCount(
  configured: number | undefined,
  playerCount: number,
  cardsPerPlayer: number
): number {
  const n = Math.max(2, Math.min(MAX_TABLE_PLAYERS, Math.floor(playerCount)));
  const minRequired = minimumDeckCount(n, cardsPerPlayer);
  if (configured !== undefined) {
    const chosen = clampDeckCount(configured);
    if (!isDeckCountFeasible(chosen, n, cardsPerPlayer)) {
      throw new Error(
        `${chosen} deck${chosen === 1 ? "" : "s"} cannot deal ${n} players (${cardsPerPlayer} cards each + 2 table cards). Need at least ${minRequired} deck${minRequired === 1 ? "" : "s"}.`
      );
    }
    return chosen;
  }
  return Math.max(autoDeckCount(n), minRequired);
}
