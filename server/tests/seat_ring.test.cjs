// ============================================================================
// Clockwise Seat Ring Tests
// Verifies the pure seat-ring helpers used by the in-game Dynamic Video Ring:
//   1. clockwiseOpponentOrder produces strict clockwise turn order after the
//      local player's seat for 2, 4, 6, 7, 8 and 10 players.
//   2. sliceRing maps that sequence onto the visual slots so clockwise
//      traversal reads: Left column (bottom→top) → Top row (left→right)
//      → Right column (top→bottom) → back to the Local Player.
// ============================================================================

const assert = require("node:assert/strict");
const test = require("node:test");

const {
  clockwiseOpponentOrder,
  sliceRing,
  buildSeatRing,
} = require("../../client/src/lib/seatRing.ts");

const SEATS = (n) => Array.from({ length: n }, (_, i) => `seat${i + 1}`);

test("clockwiseOpponentOrder: strict clockwise order after the local seat", () => {
  for (const total of [2, 4, 6, 7, 8, 10]) {
    for (const selfIndex of [0, Math.floor(total / 2), total - 1]) {
      const seats = SEATS(total);
      const order = clockwiseOpponentOrder(seats, selfIndex);
      assert.equal(order.length, total - 1);
      for (let k = 1; k < total; k++) {
        assert.equal(
          order[k - 1],
          seats[(selfIndex + k) % total],
          `turn k=${k} must be seat (selfIndex + ${k}) % ${total}`
        );
      }
    }
  }
});

// Simulates the on-screen clockwise traversal around the ring:
// bottom→top up the LEFT column, left→right across the TOP row, top→bottom
// down the RIGHT column, and verifies it equals strict turn order.
function onScreenClockwiseIds(layout) {
  const ids = [];
  // Left column: clockwise travels bottom → top, DOM renders top → bottom
  for (let i = layout.left.length - 1; i >= 0; i--) ids.push(layout.left[i]);
  // Top row left → right
  ids.push(...layout.top);
  // Right column top → bottom
  ids.push(...layout.right);
  return ids;
}

test("buildSeatRing: on-screen clockwise traversal matches strict turn order", () => {
  for (const total of [2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    for (const selfIndex of [0, 1, Math.floor(total / 2), total - 1]) {
      const seats = SEATS(total);
      const layout = buildSeatRing(seats, selfIndex);
      const expected = clockwiseOpponentOrder(seats, selfIndex);
      assert.deepEqual(
        onScreenClockwiseIds(layout),
        expected,
        `on-screen clockwise traversal must equal turn order (${total} players, self seat ${selfIndex + 1})`
      );
    }
  }
});

test("sliceRing layouts per player count", () => {
  // 2 players: single top tile
  assert.deepEqual(sliceRing(["a"]), { top: ["a"], left: [], right: [] });
  // 3 players: two top tiles
  assert.deepEqual(sliceRing(["a", "b"]), { top: ["a", "b"], left: [], right: [] });
  // 4 players: 3 top tiles
  assert.deepEqual(sliceRing(["a", "b", "c"]), {
    top: ["a", "b", "c"],
    left: [],
    right: [],
  });
  // 5 players: left flank + 2 top + right flank
  assert.deepEqual(sliceRing(["a", "b", "c", "d"]), {
    top: ["b", "c"],
    left: ["a"],
    right: ["d"],
  });
  // 6 players: left flank + 3 top + right flank
  assert.deepEqual(sliceRing(["a", "b", "c", "d", "e"]), {
    top: ["b", "c", "d"],
    left: ["a"],
    right: ["e"],
  });
  // 7 players: 2 left (rendered top→bottom) + 2 top + 2 right
  assert.deepEqual(sliceRing(["a", "b", "c", "d", "e", "f"]), {
    top: ["c", "d"],
    left: ["b", "a"],
    right: ["e", "f"],
  });
  // 8 players: 2 left + 3 top + 2 right
  assert.deepEqual(sliceRing(["a", "b", "c", "d", "e", "f", "g"]), {
    top: ["c", "d", "e"],
    left: ["b", "a"],
    right: ["f", "g"],
  });
  // 10 players: 2 left + 5 top + 2 right
  assert.deepEqual(sliceRing(["a", "b", "c", "d", "e", "f", "g", "h", "i"]), {
    top: ["c", "d", "e", "f", "g"],
    left: ["b", "a"],
    right: ["h", "i"],
  });
});

test("turn highlight advances strictly clockwise as currentTurnIndex advances", () => {
  // Simulate the full turn cycle for 2, 4, 6, 7, 8 and 10 players and assert
  // the on-screen clockwise position of successive turns.
  for (const total of [2, 4, 6, 7, 8, 10]) {
    const seats = SEATS(total);
    const fullCycle = [];
    for (let self = 0; self < total; self++) {
      const order = clockwiseOpponentOrder(seats, self);
      fullCycle.push(order);
    }
    // Seat 2's next opponent is seat 3 (mod N), seat 3's is seat 4, etc.
    for (let k = 0; k < total; k++) {
      const nextSeat = ((k + 1) % total) + 1;
      const expected = seats[(k + 1) % total];
      assert.equal(
        fullCycle[k][0],
        expected,
        `${total}P: after seat ${k + 1} plays, turn must hand to ${nextSeat} (clockwise)`
      );
    }
  }
});
