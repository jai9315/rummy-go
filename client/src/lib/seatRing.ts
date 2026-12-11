/**
 * Pure seat-ring geometry for the Dekko Dynamic Video Ring.
 *
 * The local player sits at the bottom of the table. Seat numbers increase
 * seated clockwise, so the visual turn order starting from the local player
 * is strictly: (myIndex + 1) % N, (myIndex + 2) % N, ... (myIndex + N - 1) % N.
 *
 * That clockwise sequence maps onto the visible ring slots in this exact order:
 *   Left column (bottom → top) → Top row (left → right) → Right column (top → bottom)
 * and then wraps back to the Local Player at the bottom.
 *
 * As `currentTurnIndex` advances 0 → 1 → ... → N-1 → 0, the turn highlight
 * therefore travels smoothly clockwise around the felt for every 2–12 player table.
 */

export interface SeatRingLayout<T> {
  /** Top row, rendered left → right (clockwise). */
  top: T[];
  /**
   * Left column entries in clockwise order (bottom → top). The slot container
   * uses `flex-direction: column-reverse`, so appending children in this order
   * paints `left[0]` at the bottom, immediately above the local player.
   */
  left: T[];
  /** Right column, rendered top → bottom (clockwise continues downward). */
  right: T[];
}

/**
 * Returns the opponents strictly in clockwise turn order starting from the
 * seat after `selfIndex`: seats (selfIndex + 1) % N ... (selfIndex + N - 1) % N.
 */
export function clockwiseOpponentOrder<T>(
  seats: readonly T[],
  selfIndex: number
): T[] {
  const n = seats.length;
  if (n === 0) return [];
  const start = selfIndex >= 0 && selfIndex < n ? selfIndex : -1;
  const result: T[] = [];
  for (let k = 1; k < n; k++) {
    result.push(seats[(start + k) % n]);
  }
  return result;
}

/**
 * Maps a clockwise-ordered opponent list onto the 3 visual ring slots.
 * Exact slot table for 2–12 players (opponent index = position in the
 * clockwise order after the local player's seat):
 *   2P:  top [0]
 *   3P:  top [0, 1]
 *   4P:  top [0, 1, 2]
 *   5P:  left [0] · top [1, 2] · right [3]
 *   6P:  left [0] · top [1, 2, 3] · right [4]
 *   7P:  left [0, 1] · top [2, 3] · right [4, 5]
 *   8P:  left [0, 1] · top [2, 3, 4] · right [5, 6]
 *   9P:  left [0, 1] · top [2, 3, 4, 5] · right [6, 7]
 *   10P: left [0, 1, 2] · top [3, 4, 5] · right [6, 7, 8]
 *   11P: left [0, 1, 2] · top [3, 4, 5, 6] · right [7, 8, 9]
 *   12P: left [0, 1, 2] · top [3, 4, 5, 6, 7] · right [8, 9, 10]
 *
 * `#leftSlot` paints with `flex-direction: column-reverse`, so the natural
 * order of the `left` array flows bottom → top (clockwise), starting directly
 * above the local player.
 */
export function sliceRing<T>(opponentsClockwise: readonly T[]): SeatRingLayout<T> {
  const list = opponentsClockwise.slice(0, 11);
  const n = list.length;
  const at = (i: number) => list[i];

  if (n <= 3) {
    return { top: [...list], left: [], right: [] };
  }
  if (n === 4) {
    return { top: [at(1), at(2)], left: [at(0)], right: [at(3)] };
  }
  if (n === 5) {
    return { top: [at(1), at(2), at(3)], left: [at(0)], right: [at(4)] };
  }
  if (n === 6) {
    return { top: [at(2), at(3)], left: [at(0), at(1)], right: [at(4), at(5)] };
  }
  if (n === 7) {
    return { top: [at(2), at(3), at(4)], left: [at(0), at(1)], right: [at(5), at(6)] };
  }
  if (n === 8) {
    return { top: [at(2), at(3), at(4), at(5)], left: [at(0), at(1)], right: [at(6), at(7)] };
  }
  if (n === 9) {
    return { top: [at(3), at(4), at(5)], left: [at(0), at(1), at(2)], right: [at(6), at(7), at(8)] };
  }
  if (n === 10) {
    return { top: [at(3), at(4), at(5), at(6)], left: [at(0), at(1), at(2)], right: [at(7), at(8), at(9)] };
  }
  // 11 opponents (12 players): 5 top + 3 per flank
  return { top: [at(3), at(4), at(5), at(6), at(7)], left: [at(0), at(1), at(2)], right: [at(8), at(9), at(10)] };
}

/**
 * Convenience: full seat list → on-screen ring layout for the viewer at
 * `selfIndex` (which must already be sorted by seatNumber).
 */
export function buildSeatRing<T>(
  seats: readonly T[],
  selfIndex: number
): SeatRingLayout<T> {
  return sliceRing(clockwiseOpponentOrder(seats, selfIndex));
}
