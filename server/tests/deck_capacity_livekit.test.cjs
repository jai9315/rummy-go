// ============================================================================
// 2-12 Player Capacity + 1-6 Deck Scaling + LiveKit Token Endpoint Tests
// Verifies:
//   1. Exact shoe sizes for 4 decks (212), 5 decks (265) and 6 decks (318)
//   2. Full 10-player deal succeeds in POOL_RUMMY / CLOSED_JOKER / LEAST_COUNT
//      with distinct cards in every hand and a non-empty closed deck
//   3. Host-configured impossible shoe is rejected (never silently lifted)
//   4. PRIORITY_TOSS_RESULT draws 10 distinct cards and orders all 10 seats
//   5. Zod createRoomSchema accepts maxPlayers:12 + deckCount:6, rejects 13 / 7
//   6. POST /api/livekit/token mints a valid 6h JWT when configured (503 otherwise)
// ============================================================================

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");

const tempDbDir = fs.mkdtempSync(path.join(os.tmpdir(), "dekko-capacity-"));
process.env.DATABASE_URL = path.join(tempDbDir, "capacity.db");
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-capacity-jwt-secret";

// LiveKit env is managed explicitly by the token tests below
const savedLivekitEnv = {
  LIVEKIT_API_KEY: process.env.LIVEKIT_API_KEY,
  LIVEKIT_API_SECRET: process.env.LIVEKIT_API_SECRET,
  LIVEKIT_URL: process.env.LIVEKIT_URL,
};
function setLivekitEnv(configured) {
  if (configured) {
    process.env.LIVEKIT_API_KEY = "lk-capacity-test-key";
    process.env.LIVEKIT_API_SECRET = "lk-capacity-test-secret-at-least-32-chars";
    process.env.LIVEKIT_URL = "wss://capacity-test.livekit.example";
  } else {
    delete process.env.LIVEKIT_API_KEY;
    delete process.env.LIVEKIT_API_SECRET;
    delete process.env.LIVEKIT_URL;
  }
}
function restoreLivekitEnv() {
  for (const [key, value] of Object.entries(savedLivekitEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

const { prisma } = require("../dist/db/prisma");
const { Deck } = require("../dist/engine/Deck");
const { Game } = require("../dist/engine/Game");
const { LeastCountGame } = require("../dist/engine/LeastCountGame");
const { createRoomSchema } = require("../dist/validation/schemas");
const { createLiveKitRouter } = require("../dist/routes/livekit");

const PLAYER_IDS = Array.from({ length: 10 }, (_, i) => `cap_p${i + 1}`);

function addTenPlayers(game) {
  PLAYER_IDS.forEach((id, idx) => {
    game.addPlayer(id, `Capacity${idx + 1}`, "", idx + 1);
  });
}

function assertDistinctDeal(hands, expectedHandSize) {
  const all = [];
  for (const hand of hands) {
    assert.equal(hand.length, expectedHandSize, `each hand must hold ${expectedHandSize} cards`);
    all.push(...hand);
  }
  const ids = all.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length, "every dealt card must be distinct");
}

// ---------------------------------------------------------------------------
// 1. Exact shoe sizes: 4 decks = 212 cards, 5 decks = 265 cards, 6 decks = 318 cards
// ---------------------------------------------------------------------------
test("Deck shoe sizes: 4 decks = 212 (4 PJ), 5 decks = 265 (5 PJ), 6 decks = 318 (6 PJ)", () => {
  const deck4 = new Deck(4);
  assert.equal(deck4.count, 212, "4 decks must contain exactly 212 cards");
  assert.equal(deck4.getRemainingCards().filter((c) => c.isPrintedJoker).length, 4);

  const deck5 = new Deck(5);
  assert.equal(deck5.count, 265, "5 decks must contain exactly 265 cards");
  assert.equal(deck5.getRemainingCards().filter((c) => c.isPrintedJoker).length, 5);

  const deck6 = new Deck(6);
  assert.equal(deck6.count, 318, "6 decks must contain exactly 318 cards");
  assert.equal(deck6.getRemainingCards().filter((c) => c.isPrintedJoker).length, 6);

  // Overflow clamps to 6 decks
  const clamped = new Deck(9);
  assert.equal(clamped.count, 318, "deck count must clamp to 6 decks (318 cards)");

  // All 212 / 265 / 318 ids are unique (guaranteeing fair multi-shoe composition)
  assert.equal(new Set(deck4.getRemainingCards().map((c) => c.id)).size, 212);
  assert.equal(new Set(deck5.getRemainingCards().map((c) => c.id)).size, 265);
  assert.equal(new Set(deck6.getRemainingCards().map((c) => c.id)).size, 318);
});

// ---------------------------------------------------------------------------
// 2. 10-player deals in all three modes
// ---------------------------------------------------------------------------
test("POOL_RUMMY: 10-player deal deals 13 distinct cards each; closed deck non-empty", () => {
  const game = new Game("cap_pool_10", "cap_room_pool", "CAPPL1", {
    gameMode: "POOL_RUMMY",
    roundCount: 1,
    tossDurationMs: 0,
    deckCount: 5,
  });
  addTenPlayers(game);
  game.startToss();

  const hands = PLAYER_IDS.map((id) => game.getPrivateHandForPlayer(id));
  assertDistinctDeal(hands, 13);
  assert.ok(game.deck.count > 0, "closed deck must be non-empty after a 10-player deal");
  game.stopTimer();
});

test("CLOSED_JOKER: 10-player deal deals 13 distinct cards each; closed deck non-empty", () => {
  const game = new Game("cap_cj_10", "cap_room_cj", "CAPCJ1", {
    gameMode: "CLOSED_JOKER",
    roundCount: 1,
    tossDurationMs: 0,
    deckCount: 5,
  });
  addTenPlayers(game);
  game.startToss();

  const hands = PLAYER_IDS.map((id) => game.getPrivateHandForPlayer(id));
  assertDistinctDeal(hands, 13);
  assert.ok(game.deck.count > 0, "closed deck must be non-empty after a 10-player deal");
  game.stopTimer();
});

const PLAYER_IDS_12 = Array.from({ length: 12 }, (_, i) => `cap12_p${i + 1}`);
function addTwelvePlayers(game) {
  PLAYER_IDS_12.forEach((id, idx) => {
    game.addPlayer(id, `Capacity12_${idx + 1}`, "", idx + 1);
  });
}

test("POOL_RUMMY: 12-player deal deals 13 distinct cards each; closed deck non-empty", () => {
  const game = new Game("cap_pool_12", "cap_room_pool12", "CAPPL2", {
    gameMode: "POOL_RUMMY",
    roundCount: 1,
    tossDurationMs: 0,
    deckCount: 6,
  });
  addTwelvePlayers(game);
  game.startToss();

  assert.equal(game.deck.deckCount, 6, "12-player POOL_RUMMY must deal from a 6-deck shoe (318 cards)");
  const hands = PLAYER_IDS_12.map((id) => game.getPrivateHandForPlayer(id));
  assertDistinctDeal(hands, 13);
  assert.ok(game.deck.count > 0, "closed deck must be non-empty after a 12-player deal");
  game.stopTimer();
});

test("CLOSED_JOKER: 12-player deal deals 13 distinct cards each; closed deck non-empty", () => {
  const game = new Game("cap_cj_12", "cap_room_cj12", "CAPCJ2", {
    gameMode: "CLOSED_JOKER",
    roundCount: 1,
    tossDurationMs: 0,
    deckCount: 6,
  });
  addTwelvePlayers(game);
  game.startToss();

  assert.equal(game.deck.deckCount, 6, "12-player CLOSED_JOKER must deal from a 6-deck shoe (318 cards)");
  const hands = PLAYER_IDS_12.map((id) => game.getPrivateHandForPlayer(id));
  assertDistinctDeal(hands, 13);
  assert.ok(game.deck.count > 0, "closed deck must be non-empty after a 12-player deal");
  game.stopTimer();
});

test("LEAST_COUNT: 12-player deal deals 7 distinct cards each; closed deck non-empty", () => {
  const game = new LeastCountGame("cap_lc_12", "cap_room_lc12", "CAPLC2", {
    tossDurationMs: 0,
    deckCount: 6,
  });
  addTwelvePlayers(game);
  game.startToss();

  assert.equal(game.deck.deckCount, 6, "12-player LEAST_COUNT must deal from the pinned 6-deck shoe");
  const hands = PLAYER_IDS_12.map((id) => game.getPrivateHandForPlayer(id));
  assertDistinctDeal(hands, 7);
  assert.ok(game.deck.count > 0, "closed deck must be non-empty after a 12-player deal");
  game.stopTimer();
});

test("LEAST_COUNT: 10-player deal deals 7 distinct cards each; closed deck non-empty", () => {
  const game = new LeastCountGame("cap_lc_10", "cap_room_lc", "CAPLC1", {
    tossDurationMs: 0,
    deckCount: 5,
  });
  addTenPlayers(game);
  game.startToss();

  const hands = PLAYER_IDS.map((id) => game.getPrivateHandForPlayer(id));
  assertDistinctDeal(hands, 7);
  assert.ok(game.deck.count > 0, "closed deck must be non-empty after a 10-player deal");
  game.stopTimer();
});

test("Host-configured impossible shoe is rejected (10P, 13-card, 2 decks)", () => {
  const game = new Game("cap_floor_10", "cap_room_floor", "CAPFL1", {
    gameMode: "POOL_RUMMY",
    roundCount: 1,
    tossDurationMs: 0,
    deckCount: 2, // cannot deal 10 x 13 + 2 table cards (132 > 106)
  });
  addTenPlayers(game);
  assert.throws(
    () => game.startToss(),
    /cannot deal|minimum/i,
    "impossible deck count must be rejected, never silently lifted"
  );
  try {
    game.stopTimer();
  } catch {
    /* game may not have spun up timers */
  }
});

test("Capacity auto-default deals a full 10-player round when deckCount is omitted", () => {
  const game = new Game("cap_auto_10", "cap_room_auto", "CAPAU1", {
    gameMode: "POOL_RUMMY",
    roundCount: 1,
    tossDurationMs: 0,
  });
  addTenPlayers(game);
  game.startToss();

  assert.equal(game.deck.deckCount, 5, "10 players must auto-default to a 5-deck shoe");
  const hands = PLAYER_IDS.map((id) => game.getPrivateHandForPlayer(id));
  assertDistinctDeal(hands, 13);
  assert.ok(game.deck.count > 0);
  game.stopTimer();
});

// ---------------------------------------------------------------------------
// 3. PRIORITY_TOSS_RESULT with 10 players
// ---------------------------------------------------------------------------
test("PRIORITY_TOSS_RESULT: 10 distinct toss draws, seats 1..10 in priority order", () => {
  let tossResult = null;
  const game = new Game("cap_toss_10", "cap_room_toss", "CAPTS1", {
    roundCount: 1,
    tossDurationMs: 0,
    deckCount: 5,
    onPriorityTossResult: (result) => {
      tossResult = result;
    },
  });
  addTenPlayers(game);
  game.startToss();

  assert.ok(tossResult, "PRIORITY_TOSS_RESULT must be emitted");
  assert.equal(tossResult.fcfsOrder.length, 10, "all 10 seats appear in FCFS order");
  assert.equal(tossResult.tossDraws.length, 10, "all 10 seats draw a toss card");
  assert.equal(tossResult.priorityOrder.length, 10, "all 10 seats appear in priority order");

  const keys = tossResult.tossDraws.map((d) => `${d.card.suit}:${d.card.rank}`);
  assert.equal(new Set(keys).size, 10, "all 10 toss draws must be distinct cards");

  const prioritySeats = tossResult.priorityOrder.map((p) => p.seatNumber);
  assert.deepEqual(prioritySeats, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

  // Priority order is strictly descending by toss-card priority
  const priorities = tossResult.priorityOrder.map((p) => {
    const draw = tossResult.tossDraws.find((d) => d.userId === p.userId);
    return Game.getTossCardPriority(draw.card);
  });
  for (let i = 1; i < priorities.length; i++) {
    assert.ok(priorities[i - 1] > priorities[i], "priority order must be strictly descending");
  }
  game.stopTimer();
});

// ---------------------------------------------------------------------------
// 3b. PRIORITY_TOSS_RESULT with 12 players
// ---------------------------------------------------------------------------
test("PRIORITY_TOSS_RESULT with 12 players: 12 distinct toss draws, all 12 seats ordered", () => {
  let tossResult = null;
  const game = new Game("cap_toss_12", "cap_room_toss12", "CAPT12A", {
    roundCount: 1,
    tossDurationMs: 0,
    deckCount: 6,
    onPriorityTossResult: (result) => {
      tossResult = result;
    },
  });
  addTwelvePlayers(game);
  game.startToss();

  assert.ok(tossResult, "PRIORITY_TOSS_RESULT must be emitted");
  assert.equal(tossResult.fcfsOrder.length, 12, "all 12 seats appear in FCFS order");
  assert.equal(tossResult.tossDraws.length, 12, "all 12 seats draw a toss card");
  assert.equal(tossResult.priorityOrder.length, 12, "all 12 seats appear in priority order");

  const keys = tossResult.tossDraws.map((d) => `${d.card.suit}:${d.card.rank}`);
  assert.equal(new Set(keys).size, 12, "all 12 toss draws must be distinct cards");

  const prioritySeats = tossResult.priorityOrder.map((p) => p.seatNumber);
  assert.deepEqual(prioritySeats, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

  const priorities = tossResult.priorityOrder.map((p) => {
    const draw = tossResult.tossDraws.find((d) => d.userId === p.userId);
    return Game.getTossCardPriority(draw.card);
  });
  for (let i = 1; i < priorities.length; i++) {
    assert.ok(priorities[i - 1] > priorities[i], "priority order must be strictly descending");
  }
  game.stopTimer();
});

// ---------------------------------------------------------------------------
// 4. Zod validation: accepts 12 players / 6 decks, rejects 13 / 7
// ---------------------------------------------------------------------------
test("createRoomSchema accepts maxPlayers:12 + deckCount:6; rejects 13 players and 7 decks", () => {
  const ok = createRoomSchema.safeParse({ maxPlayers: 12, deckCount: 6 });
  assert.equal(ok.success, true, `expected success, got ${JSON.stringify(!ok.success && ok.error.issues)}`);

  const thirteen = createRoomSchema.safeParse({ maxPlayers: 13 });
  assert.equal(thirteen.success, false, "maxPlayers:13 must be rejected");

  const sevenDecks = createRoomSchema.safeParse({ deckCount: 7 });
  assert.equal(sevenDecks.success, false, "deckCount:7 must be rejected");

  const min = createRoomSchema.safeParse({ maxPlayers: 1 });
  assert.equal(min.success, false, "maxPlayers:1 must be rejected");
});

// ---------------------------------------------------------------------------
// 5. LiveKit token endpoint: valid JWT when configured; structured 503 otherwise
// ---------------------------------------------------------------------------
test("POST /api/livekit/token: valid 6h JWT with correct grant when configured; clean 503 when not", async (t) => {
  const port = await getFreePort();
  const app = express();
  app.use(express.json());
  const membershipStub = { isActiveMember: () => true };
  app.use("/api/livekit", createLiveKitRouter(membershipStub));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  t.after(async () => {
    // Force-close undici keep-alive sockets so close() completes deterministically
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  });

  const userId = "cap_host_user";
  await prisma.user.create({
    data: { id: userId, username: "CapHost", isGuest: true },
  });
  const roomCode = "CAPLK1";
  await prisma.room.create({
    data: {
      roomCode,
      roomName: "Capacity LiveKit Test",
      hostId: userId,
      maxPlayers: 10,
      status: "WAITING",
      gameMode: "POOL_RUMMY",
      targetPoints: 101,
      roundCount: 1,
      entryPoints: 80,
    },
  });

  const token = jwt.sign(
    { userId, username: "CapHost", isGuest: true },
    process.env.JWT_SECRET
  );

  // --- Unconfigured: structured 503 with reason + missing[] ---
  setLivekitEnv(false);
  const res503 = await fetch(`http://127.0.0.1:${port}/api/livekit/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, Connection: "close" },
    body: JSON.stringify({ roomCode }),
  });
  const body503 = await res503.json();
  assert.equal(res503.status, 503, "missing LiveKit env must produce 503");
  assert.equal(body503.reason, "missing_livekit_configuration");
  assert.ok(Array.isArray(body503.missing) && body503.missing.includes("LIVEKIT_API_KEY"));

  // --- Configured: 200 + decodable JWT with video grant + 6h TTL ---
  setLivekitEnv(true);
  const res200 = await fetch(`http://127.0.0.1:${port}/api/livekit/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, Connection: "close" },
    body: JSON.stringify({ roomCode }),
  });
  const body200 = await res200.json();
  assert.equal(res200.status, 200, `expected 200, got ${res200.status}: ${JSON.stringify(body200)}`);
  assert.equal(body200.serverUrl, "wss://capacity-test.livekit.example");
  assert.equal(body200.identity, userId);

  const decoded = jwt.decode(body200.token);
  assert.ok(decoded, "token must decode");
  assert.equal(decoded.sub, userId, "deterministic identity (userId)");
  assert.equal(decoded.iss, "lk-capacity-test-key", "issuer is the configured API key");
  // LiveKit JWTs carry nbf/exp (no iat); TTL = exp - nbf must be 6h
  assert.equal(decoded.exp - decoded.nbf, 6 * 60 * 60, "TTL must be 6h");
  assert.equal(decoded.video.room, `rummy_${roomCode}`);
  assert.equal(decoded.video.roomJoin, true);
  assert.equal(decoded.video.canPublish, true);
  assert.equal(decoded.video.canSubscribe, true);
  assert.equal(decoded.video.canPublishData, true);

  restoreLivekitEnv();
});

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = http.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const address = srv.address();
      const port = typeof address === "object" && address ? address.port : 0;
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}
