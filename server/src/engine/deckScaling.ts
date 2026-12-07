/**
 * Shared deck-scaling rules for all Dekko modes (server-authoritative).
 *
 * Capacity ladder (auto default):
 *   2P -> 1 deck (53),  3-4P -> 2 decks (106),  5-6P -> 3 decks (159),
 *   7-8P -> 4 decks (212),  9-10P -> 5 decks (265)
 *
 * Hard server minimums are enforced at deal time so the shoe can never run
 * short, regardless of host configuration:
 *   required >= ceil((playerCount * cardsPerPlayer + 15) / 53)
 * where +15 is the safety buffer for the closed pile / joker / top card.
 *   - 13-card modes (POOL_RUMMY, CLOSED_JOKER): cardsPerPlayer = 13
 *   - LEAST_COUNT: cardsPerPlayer = 7
 */

export const MIN_DECK_COUNT = 1;
export const MAX_DECK_COUNT = 5;
export const MAX_TABLE_PLAYERS = 10;
export const CARDS_PER_STANDARD_DECK = 53;
/** Safety buffer: cards reserved before dealing (wild joker cut + closed pile headroom). */
export const DEAL_SAFETY_BUFFER = 15;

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
  return 5;
}

/** Unsafe-dealing floor for the given capacity & hand size. */
export function minimumDeckCount(playerCount: number, cardsPerPlayer: number): number {
  const n = Math.max(2, Math.min(MAX_TABLE_PLAYERS, Math.floor(playerCount)));
  const cards = Math.max(1, Math.floor(cardsPerPlayer));
  return Math.max(
    MIN_DECK_COUNT,
    Math.ceil((n * cards + DEAL_SAFETY_BUFFER) / CARDS_PER_STANDARD_DECK)
  );
}

/**
 * Resolves the deck count for a round:
 * host-configured count (if any) wins but is lifted to the safety floor;
 * otherwise the capacity auto-default is used (also lifted to the floor).
 */
export function resolveDeckCount(
  configured: number | undefined,
  playerCount: number,
  cardsPerPlayer: number
): number {
  const floor = minimumDeckCount(playerCount, cardsPerPlayer);
  if (configured !== undefined) {
    return Math.max(clampDeckCount(configured), floor);
  }
  return Math.max(autoDeckCount(playerCount), floor);
}
