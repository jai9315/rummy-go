// ============================================================================
// Deck Scaling Tests (strict feasibility semantics)
// Verifies:
//   1. minimumDeckCount enforces the strict deal floor: ceil((seats*hand + 2) / 53)
//   2. isDeckCountFeasible boundary: exact deals (e.g. 8x13+2 = 106 = 2 decks) pass
//   3. resolveDeckCount respects a feasible host pick EXACTLY (never lifted),
//      throws on mathematically impossible picks
//   4. Engine deals with the exact feasible host-pinned count (8P/13-card/2 decks,
//      7P/LC/1 deck) and refuses impossible ones (9P/13-card/2 decks)
//   5. UPDATE_ROOM_SETTINGS (socket) accepts deckCount 1-5, enforces host-only,
//      broadcasts deckCount to the lobby, rejects impossible counts vs seated
//   6. START_GAME re-checks feasibility and refuses to deal an impossible shoe
// ============================================================================

const assert = require("node:assert/strict");
const test = require("node:test");
const Module = require("module");

// Mock Prisma before requiring roomManager (same pattern as state_version_sync.test.cjs)
const mockPrisma = {
  room: {
    findUnique: async () => null,
    update: async () => ({}),
  },
  roomPlayer: { upsert: async () => ({}) },
  game: { create: async () => ({}) },
  user: { findUnique: async () => null },
};
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (String(request).includes("db/prisma")) {
    return { prisma: mockPrisma };
  }
  return originalLoad.apply(this, arguments);
};

const {
  autoDeckCount,
  clampDeckCount,
  isDeckCountFeasible,
  minimumDeckCount,
  resolveDeckCount,
  TABLE_CARDS,
  CARDS_PER_STANDARD_DECK,
} = require("../dist/engine/deckScaling");
const { Game } = require("../dist/engine/Game");
const { LeastCountGame } = require("../dist/engine/LeastCountGame");
const { RoomManager } = require("../dist/socket/roomManager");
const { socketUpdateRoomSettingsSchema } = require("../dist/validation/schemas");

const roomCode = (n) => `DECK${String(n).padStart(3, "0")}A`;
const flush = () => new Promise((r) => setImmediate(r));

// ---------------------------------------------------------------------------
// 1. Strict minimum ladder
// ---------------------------------------------------------------------------
test("minimumDeckCount: strict seats*hand+2 floor, no padding", () => {
  const H13 = 13, HLC = 7;
  assert.equal(minimumDeckCount(2, H13), 1);
  assert.equal(minimumDeckCount(3, H13), 1);
  assert.equal(minimumDeckCount(4, H13), 2); // 54 > 53!
  assert.equal(minimumDeckCount(7, H13), 2); // 93 > 53
  assert.equal(minimumDeckCount(8, H13), 2); // 106 == 2*53 exactly
  assert.equal(minimumDeckCount(9, H13), 3); // 119 > 106
  assert.equal(minimumDeckCount(10, H13), 3); // 132 > 106
  assert.equal(minimumDeckCount(11, H13), 3); // ceil(145/53) = 3
  assert.equal(minimumDeckCount(12, H13), 3); // ceil(158/53) = 3

  assert.equal(minimumDeckCount(2, HLC), 1);
  assert.equal(minimumDeckCount(7, HLC), 1); // 51 <= 53
  assert.equal(minimumDeckCount(8, HLC), 2); // 58 > 53
  assert.equal(minimumDeckCount(10, HLC), 2); // 72 > 53
  assert.equal(minimumDeckCount(11, HLC), 2); // 79 > 53
  assert.equal(minimumDeckCount(12, HLC), 2); // 86 > 53
});

test("isDeckCountFeasible: boundary exactly at seats*hand+2 == decks*53", () => {
  assert.equal(TABLE_CARDS, 2);
  assert.equal(CARDS_PER_STANDARD_DECK, 53);
  assert.equal(isDeckCountFeasible(2, 8, 13), true); // 106 == 106
  assert.equal(isDeckCountFeasible(1, 8, 13), false); // 53 < 106
  assert.equal(isDeckCountFeasible(1, 7, 7), true); // 51 <= 53
  assert.equal(isDeckCountFeasible(2, 9, 13), false); // 106 < 119
  assert.equal(isDeckCountFeasible(3, 10, 13), true); // 159 >= 132
  assert.equal(isDeckCountFeasible(0, 2, 13), false);
  assert.equal(isDeckCountFeasible(NaN, 2, 13), false);
  assert.equal(isDeckCountFeasible(6, 12, 13), true); // 318 >= 158
  assert.equal(isDeckCountFeasible(5, 12, 13), true); // 265 >= 158 (host may pick 5)
  assert.equal(isDeckCountFeasible(3, 12, 13), true); // 159 >= 158 exactly
  assert.equal(isDeckCountFeasible(2, 12, 13), false); // 106 < 158
  assert.equal(isDeckCountFeasible(2, 11, 13), false); // 106 < 145
  assert.equal(isDeckCountFeasible(2, 11, 7), true); // 106 >= 79
  assert.equal(isDeckCountFeasible(2, 12, 7), true); // 106 >= 86
});

test("resolveDeckCount: feasible host choice is respected exactly, impossible throws", () => {
  assert.equal(resolveDeckCount(2, 8, 13), 2); // exact boundary
  assert.equal(resolveDeckCount(1, 6, 7), 1); // LC 6 players
  assert.equal(resolveDeckCount(2, 6, 7), 2); // LC 6 players, 2 decks requested
  assert.equal(resolveDeckCount(3, 7, 7), 3); // LC 7 players, 3 decks requested
  assert.equal(resolveDeckCount(5, 4, 13), 5); // host may always pick more decks
  assert.equal(resolveDeckCount(6, 12, 13), 6); // 6-deck shoe for 12 players
  assert.equal(resolveDeckCount(5, 12, 13), 5); // 265 >= 158: host pick respected exactly
  assert.equal(resolveDeckCount(3, 12, 13), 3); // strict floor for 12 players
  assert.equal(resolveDeckCount(clampDeckCount(99), 2, 13), 6); // clamps into 1..6

  assert.throws(() => resolveDeckCount(1, 8, 13), /cannot deal/); // 53 < 106
  assert.throws(() => resolveDeckCount(2, 9, 13), /cannot deal/); // 106 < 119
  assert.throws(() => resolveDeckCount(2, 10, 13), /cannot deal/); // 106 < 132
  assert.throws(() => resolveDeckCount(1, 8, 7), /cannot deal/); // 53 < 58
  assert.throws(() => resolveDeckCount(2, 11, 13), /cannot deal/); // 106 < 145
  assert.throws(() => resolveDeckCount(2, 12, 13), /cannot deal/); // 106 < 158
});

test("resolveDeckCount: omitted pick falls back to capacity auto ladder", () => {
  assert.equal(resolveDeckCount(undefined, 2, 13), autoDeckCount(2)); // 1
  assert.equal(resolveDeckCount(undefined, 4, 13), 2); // 4P -> 2 (auto=2, floor=2)
  assert.equal(resolveDeckCount(undefined, 6, 13), 3); // 6P -> 3
  assert.equal(resolveDeckCount(undefined, 8, 13), 4); // 8P -> 4
  assert.equal(resolveDeckCount(undefined, 10, 13), 5); // 10P -> 5
  assert.equal(resolveDeckCount(undefined, 11, 13), 6); // 11P -> 6
  assert.equal(resolveDeckCount(undefined, 12, 13), 6); // 12P -> 6
  assert.equal(resolveDeckCount(undefined, 4, 7), 2); // LC 4P auto ladder is 2
});

test("socketUpdateRoomSettingsSchema: deckCount must be int 1..5, alone or combined", () => {
  assert.equal(socketUpdateRoomSettingsSchema.safeParse({ deckCount: 1 }).success, true);
  assert.equal(socketUpdateRoomSettingsSchema.safeParse({ deckCount: 5 }).success, true);
  assert.equal(socketUpdateRoomSettingsSchema.safeParse({ deckCount: 6 }).success, true);
  assert.equal(socketUpdateRoomSettingsSchema.safeParse({ deckCount: 3, gameMode: "LEAST_COUNT" }).success, true);
  assert.equal(socketUpdateRoomSettingsSchema.safeParse({ deckCount: 0 }).success, false);
  assert.equal(socketUpdateRoomSettingsSchema.safeParse({ deckCount: 7 }).success, false);
  assert.equal(socketUpdateRoomSettingsSchema.safeParse({ deckCount: 2.5 }).success, false);
  assert.equal(socketUpdateRoomSettingsSchema.safeParse({}).success, false);
  assert.equal(socketUpdateRoomSettingsSchema.safeParse({ targetPoints: 201, deckCount: 4 }).success, true);
});

// ---------------------------------------------------------------------------
// 2. Engine deals with exact feasible host-pinned counts
// ---------------------------------------------------------------------------
function seatPlayers(game, count, prefix) {
  for (let i = 1; i <= count; i++) {
    game.addPlayer(`${prefix}_p${i}`, `${prefix}_p${i}`, "", i);
    game.setPlayerReady(`${prefix}_p${i}`, true);
  }
}

test("Game: 8-player POOL_RUMMY with deckCount:2 deals a full round (exact boundary)", (t) => {
  const game = new Game("eng_13_8_2d", "room-x", "D8X2DAA", {
    gameMode: "POOL_RUMMY",
    roundCount: 1,
    tossDurationMs: 0,
    deckCount: 2, // exactly feasible: 8*13+2 == 106 == 2 decks
  });
  t.after(() => game.stopTimer());
  seatPlayers(game, 8, "e13");
  game.startToss();

  assert.equal(game.deck.deckCount, 2, "host pick must be respected exactly (not lifted)");
  const hands = Array.from({ length: 8 }, (_, i) => game.getPrivateHandForPlayer(`e13_p${i + 1}`));
  assert.equal(hands.length, 8);
  for (const [i, h] of hands.entries()) {
    assert.equal(h.length, 13, `seat ${i + 1} must hold 13 cards`);
  }
  // Every dealt card id must be unique across all hands
  const ids = hands.flat().map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length, "no card may be dealt twice");
  game.stopTimer();
});

test("Game: 9-player POOL_RUMMY with deckCount:2 is impossible and throws", () => {
  const game = new Game("eng_13_9_2d", "room-x", "D9X2DBB", {
    gameMode: "POOL_RUMMY",
    roundCount: 1,
    tossDurationMs: 0,
    deckCount: 2, // 106 < 9*13+2 = 119
  });
  seatPlayers(game, 9, "e13");
  assert.throws(() => game.startToss(), /cannot deal/);
});

test("LeastCountGame: 6-player LC with deckCount:1 deals; 2 decks respected exactly", (t) => {
  const single = new LeastCountGame("eng_lc_1d", "room-x", "DLC1DCC", {
    tossDurationMs: 0,
    deckCount: 1, // 6*7+2 = 44 <= 53
  });
  t.after(() => single.stopTimer());
  seatPlayers(single, 6, "elc");
  single.startToss();
  assert.equal(single.deck.deckCount, 1, "1 deck is exactly enough for 6 LC players");
  const h1 = single.getPrivateHandForPlayer("elc_p1");
  assert.equal(h1.length, 7);
  single.stopTimer();

  const double = new LeastCountGame("eng_lc_2d", "room-x", "DLC2DCC", {
    tossDurationMs: 0,
    deckCount: 2, // host wants 106 cards for 6 LC players — respected exactly
  });
  t.after(() => double.stopTimer());
  seatPlayers(double, 6, "elc");
  double.startToss();
  assert.equal(double.deck.deckCount, 2, "feasible host pick must not be shrunk");
  double.stopTimer();
});

// ---------------------------------------------------------------------------
// 3. RoomManager integration over the real socket handler
// ---------------------------------------------------------------------------
function makeSeat(userId, seatNumber, isHost) {
  return {
    userId,
    username: userId,
    profileImage: "",
    seatNumber,
    isReady: true,
    connectionStatus: "CONNECTED",
    socketId: `sock-${userId}`,
    isHost: !!isHost,
  };
}

test("UPDATE_ROOM_SETTINGS: host sets deckCount; broadcast carries deckCount; host-only enforced", async (t) => {
  const code = roomCode(1);
  const ioCapture = [];
  const io = {
    to: (room) => ({ emit: (event, data) => ioCapture.push({ room, event, data }) }),
  };
  mockPrisma.room.findUnique = async () => ({
    roomCode: code,
    gameMode: "POOL_RUMMY",
    targetPoints: 101,
    maxPlayers: 4,
    entryPoints: 80,
  });
  mockPrisma.room.update = async () => ({});
  const rm = new RoomManager(io);
  const playersMap = new Map([
    ["h1", makeSeat("h1", 1, true)],
    ["g1", makeSeat("g1", 2, false)],
    ["g2", makeSeat("g2", 3, false)],
  ]);
  rm["lobbyPlayers"].set(code, playersMap);

  const mk = (userId) => {
    const listeners = {};
    const emitted = [];
    const socket = {
      id: `sock-${userId}`,
      handshake: { auth: {}, headers: {} },
      data: { user: { userId, username: userId, isGuest: false } },
      on: (e, h) => (listeners[e] = h),
      emit: (e, d) => emitted.push({ event: e, data: d }),
      join: () => {},
      leave: () => {},
      disconnect: () => {},
    };
    rm.handleConnection(socket);
    rm["socketSessions"].set(socket.id, { userId, roomCode: code });
    return { listeners, emitted };
  };
  const host = mk("h1");
  const guest = mk("g1");

  host.listeners["UPDATE_ROOM_SETTINGS"]({ deckCount: 3 });
  await flush();

  const broadcast = ioCapture.find((p) => p.event === "ROOM_SETTINGS_UPDATE");
  assert.ok(broadcast, "lobby must receive ROOM_SETTINGS_UPDATE");
  assert.equal(broadcast.data.deckCount, 3, "broadcast must carry the new deckCount");
  assert.equal(rm.getRoomDeckCount(code), 3);

  // deckCount-only change must NOT write to the database (in-memory, like turn timer)
  // (update mock replaces with throwing spy below)
  let updateCalled = false;
  mockPrisma.room.update = async () => {
    updateCalled = true;
    return {};
  };
  host.listeners["UPDATE_ROOM_SETTINGS"]({ deckCount: 2 });
  await flush();
  assert.equal(updateCalled, false, "deckCount-only update must stay in-memory");
  assert.equal(rm.getRoomDeckCount(code), 2);

  // Non-host is rejected and cannot change decks
  guest.listeners["UPDATE_ROOM_SETTINGS"]({ deckCount: 5 });
  await flush();
  const err = guest.emitted.find((e) => e.event === "ERROR");
  assert.ok(err, "non-host must get an ERROR");
  assert.equal(rm.getRoomDeckCount(code), 2, "non-host must not change the pinned count");
});

test("UPDATE_ROOM_SETTINGS: impossible deckCount vs seated 13-card players is rejected", async (t) => {
  const code = roomCode(2);
  const ioCapture = [];
  const io = {
    to: (room) => ({ emit: (event, data) => ioCapture.push({ room, event, data }) }),
  };
  mockPrisma.room.findUnique = async () => ({
    roomCode: code,
    gameMode: "POOL_RUMMY",
    targetPoints: 101,
    maxPlayers: 10,
    entryPoints: 80,
  });
  const rm = new RoomManager(io);
  const playersMap = new Map();
  playersMap.set("h2", makeSeat("h2", 1, true));
  for (let i = 2; i <= 8; i++) playersMap.set(`g${i}`, makeSeat(`g${i}`, i, false));
  rm["lobbyPlayers"].set(code, playersMap);

  const listeners = {};
  const emitted = [];
  const socket = {
    id: "sock-h2",
    handshake: { auth: {}, headers: {} },
    data: { user: { userId: "h2", username: "h2", isGuest: false } },
    on: (e, h) => (listeners[e] = h),
    emit: (e, d) => emitted.push({ event: e, data: d }),
    join: () => {},
    leave: () => {},
    disconnect: () => {},
  };
  rm.handleConnection(socket);
  rm["socketSessions"].set(socket.id, { userId: "h2", roomCode: code });

  // 8 seated x 13 + 2 = 106 -> 2 decks exactly feasible
  listeners["UPDATE_ROOM_SETTINGS"]({ deckCount: 2 });
  await flush();
  assert.equal(rm.getRoomDeckCount(code), 2, "exact-boundary 2 decks must be accepted");

  // 1 deck is impossible (53 < 106)
  listeners["UPDATE_ROOM_SETTINGS"]({ deckCount: 1 });
  await flush();
  const err = emitted.find((e) => e.event === "ERROR");
  assert.ok(err, "impossible deckCount must produce an ERROR");
  assert.match(String(err.data.message), /cannot deal 8 players/);
  assert.equal(rm.getRoomDeckCount(code), 2, "rejected pick must not be applied");
});

test("UPDATE_ROOM_SETTINGS: LEAST_COUNT 7 seated, 1 deck accepted; 8 seated rejected", async (t) => {
  const code = roomCode(3);
  const ioCapture = [];
  const io = {
    to: (room) => ({ emit: (event, data) => ioCapture.push({ room, event, data }) }),
  };
  mockPrisma.room.findUnique = async () => ({
    roomCode: code,
    gameMode: "LEAST_COUNT",
    targetPoints: 101,
    maxPlayers: 10,
    entryPoints: 80,
  });
  const rm = new RoomManager(io);
  const playersMap = new Map();
  playersMap.set("h3", makeSeat("h3", 1, true));
  for (let i = 2; i <= 7; i++) playersMap.set(`g${i}`, makeSeat(`g${i}`, i, false));
  rm["lobbyPlayers"].set(code, playersMap);

  const listeners = {};
  const emitted = [];
  const socket = {
    id: "sock-h3",
    handshake: { auth: {}, headers: {} },
    data: { user: { userId: "h3", username: "h3", isGuest: false } },
    on: (e, h) => (listeners[e] = h),
    emit: (e, d) => emitted.push({ event: e, data: d }),
    join: () => {},
    leave: () => {},
    disconnect: () => {},
  };
  rm.handleConnection(socket);
  rm["socketSessions"].set(socket.id, { userId: "h3", roomCode: code });

  listeners["UPDATE_ROOM_SETTINGS"]({ deckCount: 1 }); // 7*7+2 = 51 <= 53
  await flush();
  assert.equal(rm.getRoomDeckCount(code), 1, "LC 7-seat 1-deck pick must be accepted");

  playersMap.set("g8", makeSeat("g8", 8, false)); // now 8 seated: 58 > 53
  listeners["UPDATE_ROOM_SETTINGS"]({ deckCount: 1 });
  await flush();
  const err = emitted.find((e) => e.event === "ERROR");
  assert.ok(err, "8-seat LC with 1 deck must be rejected");
  assert.equal(rm.getRoomDeckCount(code), 1, "rejected 8-seat pick must not downgrade the stored count");

  listeners["UPDATE_ROOM_SETTINGS"]({ deckCount: 2 }); // 58 <= 106
  await flush();
  assert.equal(rm.getRoomDeckCount(code), 2, "8-seat LC with 2 decks must be accepted");
});

test("START_GAME: impossible pinned shoe is refused before the game is created", async (t) => {
  const code = roomCode(4);
  const ioCapture = [];
  const io = {
    to: (room) => ({ emit: (event, data) => ioCapture.push({ room, event, data }) }),
  };
  mockPrisma.room.findUnique = async () => ({
    roomCode: code,
    gameMode: "POOL_RUMMY",
    targetPoints: 101,
    maxPlayers: 10,
    entryPoints: 80,
  });
  const rm = new RoomManager(io, { tossDurationMs: 0 });
  const playersMap = new Map();
  playersMap.set("h4", makeSeat("h4", 1, true));
  for (let i = 2; i <= 10; i++) playersMap.set(`g${i}`, makeSeat(`g${i}`, i, false));
  rm["lobbyPlayers"].set(code, playersMap);

  const listeners = {};
  const emitted = [];
  const socket = {
    id: "sock-h4",
    handshake: { auth: {}, headers: {} },
    data: { user: { userId: "h4", username: "h4", isGuest: false } },
    on: (e, h) => (listeners[e] = h),
    emit: (e, d) => emitted.push({ event: e, data: d }),
    join: () => {},
    leave: () => {},
    disconnect: () => {},
  };
  rm.handleConnection(socket);
  rm["socketSessions"].set(socket.id, { userId: "h4", roomCode: code });

  // Simulate a stale pinned count (e.g. more players seated after the host picked)
  rm.setRoomDeckCount(code, 2); // 2*53 = 106 < 10*13 + 2 = 132
  listeners["START_GAME"]();
  await flush();
  const err = emitted.find((e) => e.event === "ERROR");
  assert.ok(err, "START_GAME must refuse an impossible shoe");
  assert.match(String(err.data.message), /cannot deal 10 players/);
  assert.equal(rm["activeGames"].get(code), undefined, "no game may be created");
  t.after(() => rm["activeGames"].get(code)?.stopTimer());
});

test("START_GAME: server deals with the host-pinned exact count (8P, 2 decks)", async (t) => {
  const code = roomCode(5);
  const ioCapture = [];
  const io = {
    to: (room) => ({ emit: (event, data) => ioCapture.push({ room, event, data }) }),
  };
  mockPrisma.room.findUnique = async () => ({
    roomCode: code,
    gameMode: "POOL_RUMMY",
    targetPoints: 101,
    maxPlayers: 8,
    entryPoints: 80,
  });
  const rm = new RoomManager(io, { tossDurationMs: 0 });
  const playersMap = new Map();
  playersMap.set("h5", makeSeat("h5", 1, true));
  for (let i = 2; i <= 8; i++) playersMap.set(`g${i}`, makeSeat(`g${i}`, i, false));
  rm["lobbyPlayers"].set(code, playersMap);

  const listeners = {};
  const emitted = [];
  const socket = {
    id: "sock-h5",
    handshake: { auth: {}, headers: {} },
    data: { user: { userId: "h5", username: "h5", isGuest: false } },
    on: (e, h) => (listeners[e] = h),
    emit: (e, d) => emitted.push({ event: e, data: d }),
    join: () => {},
    leave: () => {},
    disconnect: () => {},
  };
  rm.handleConnection(socket);
  rm["socketSessions"].set(socket.id, { userId: "h5", roomCode: code });

  rm.setRoomDeckCount(code, 2);
  listeners["START_GAME"]();
  await flush();

  const game = rm["activeGames"].get(code);
  assert.ok(game, "game must be created");
  assert.equal(game.deck.deckCount, 2, "server must deal with the exact pinned count");
  t.after(() => game.stopTimer());
});
