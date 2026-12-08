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
 * therefore travels smoothly clockwise around the felt for every 2–10 player table.
 */

export interface SeatRingLayout<T> {
  /** Top row, rendered left → right (clockwise). */
  top: T[];
  /**
   * Left column, rendered top → bottom for DOM paint order.
   * Clockwise order passes bottom → top, so `left[left.length - 1]` is the
   * player immediately after the local player (bottom-most left tile).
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
 * Layouts per opponent count:
 *   1–3: all top tiles (left → right)
 *   4:   left-bottom, top centre-left, top centre-right, right-top
 *   5:   left, 3 top, right
 *   6–9: 2 left (rendered top→bottom = reverse order), (n-4) top, 2 right
 */
export function sliceRing<T>(opponentsClockwise: readonly T[]): SeatRingLayout<T> {
  const list = opponentsClockwise.slice(0, 9);
  const n = list.length;

  // 1-3 opponents: every opponent sits on the top row, left → right.
  if (n <= 3) {
    return { top: [...list], left: [], right: [] };
  }

  // 4 opponents (5 players): left-bottom flank + 2 top + right-top flank.
  if (n === 4) {
    return { top: [list[1], list[2]], left: [list[0]], right: [list[3]] };
  }

  // 5 opponents (6 players): left flank + 3 top + right flank.
  if (n === 5) {
    return {
      top: [list[1], list[2], list[3]],
      left: [list[0]],
      right: [list[4]],
    };
  }

  // 6-9 opponents (7-10 players): 2 flanks each side + centered 2-5 top tiles.
  // Left column is rendered top→bottom, which means reversed relative to the
  // clockwise sequence — clockwise passes bottom→top through the left column.
  const topCount = n - 4;
  return {
    left: [list[1], list[0]],
    top: list.slice(2, 2 + topCount),
    right: list.slice(2 + topCount),
  };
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
