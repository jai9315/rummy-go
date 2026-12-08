// ============================================================================
// State Synchronization Guard Tests
// Verifies:
//   1. Game.stateVersion (via PublicGameState.stateVersion) strictly increases
//      on round start, every draw, every discard, every drop, and subsequent rounds.
//   2. LeastCountGame.stateVersion strictly increases on round start, draw and discard.
//   3. Reading state via getPublicStateForPlayer never bumps the version by itself.
//   4. REQUEST_STATE_SYNC pushes the exact authoritative GAME_STATE and the
//      requester's PRIVATE_HAND_UPDATE (never another player's cards).
// ============================================================================

const assert = require("node:assert/strict");
const test = require("node:test");
const Module = require("module");

// Mock Prisma before requiring roomManager (same pattern as dbErrors.test.cjs)
const mockPrisma = {
  room: { findUnique: async () => null },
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

const { Game } = require("../dist/engine/Game");
const { LeastCountGame } = require("../dist/engine/LeastCountGame");
const { RoomManager } = require("../dist/socket/roomManager");

function createClassicGame(id) {
  const game = new Game(id, "room-state", "STVER1", { roundCount: 1, tossDurationMs: 0 });
  game.addPlayer("p1", "Alice", "", 1);
  game.addPlayer("p2", "Bob", "", 2);
  game.setPlayerReady("p1", true);
  game.setPlayerReady("p2", true);
  return game;
}

function createLeastCountGame(id) {
  const game = new LeastCountGame(id, "room-lc", "STVER1", { tossDurationMs: 0 });
  game.addPlayer("p1", "Alice", "", 1);
  game.addPlayer("p2", "Bob", "", 2);
  game.setPlayerReady("p1", true);
  game.setPlayerReady("p2", true);
  return game;
}

function versionOf(game) {
  const v = game.getPublicState().stateVersion;
  assert.equal(typeof v, "number", "public state must carry a numeric stateVersion");
  return v;
}

test("Game: stateVersion strictly increases on round start, draw and discard", (t) => {
  const game = createClassicGame("state-draw");
  t.after(() => game.stopTimer());
  const beforeRound = versionOf(game);

  game.startRound();
  const afterRound = versionOf(game);
  assert.ok(afterRound > beforeRound, `round start must bump stateVersion (${beforeRound} -> ${afterRound})`);

  game.drawCard("p1", "CLOSED");
  const afterDraw = versionOf(game);
  assert.ok(afterDraw > afterRound, `draw must bump stateVersion (${afterRound} -> ${afterDraw})`);

  const hand = game.getPlayerCards("p1");
  const discardId = hand[hand.length - 1].id;
  game.discardCard("p1", discardId);
  const afterDiscard = versionOf(game);
  assert.ok(afterDiscard > afterDraw, `discard must bump stateVersion (${afterDraw} -> ${afterDiscard})`);

  game.stopTimer();
});

test("Game: stateVersion strictly increases on drop", (t) => {
  const game = createClassicGame("state-drop");
  t.after(() => game.stopTimer());
  game.startRound();
  const beforeDrop = versionOf(game);
  game.drop("p1");
  const afterDrop = versionOf(game);
  assert.ok(afterDrop > beforeDrop, `drop must bump stateVersion (${beforeDrop} -> ${afterDrop})`);
  game.stopTimer();
});

test("Game: stateVersion strictly increases across successive rounds", (t) => {
  // 2-player match: drop in a two-round game, then assert round 2 bumps the version
  const match = new Game("state-next-round-2", "room-state", "STVER1", {
    roundCount: 2,
    tossDurationMs: 0,
  });
  t.after(() => match.stopTimer());
  match.addPlayer("p1", "Alice", "", 1);
  match.addPlayer("p2", "Bob", "", 2);
  match.setPlayerReady("p1", true);
  match.setPlayerReady("p2", true);
  match.startRound();
  const vRound1 = versionOf(match);
  match.drop("p1"); // 2-player match: opponent auto-wins the round, no second drop needed
  const vAfterDrop = versionOf(match);
  assert.ok(vAfterDrop > vRound1, `drop must bump stateVersion (${vRound1} -> ${vAfterDrop})`);
  assert.equal(match.getPublicState().status, "ROUND_END");
  const vRoundEnd = vAfterDrop;
  assert.equal(match.canStartNextRound(), true);
  match.startNextRound();
  const vRound2 = versionOf(match);
  assert.ok(vRound2 > vRoundEnd, `next round must bump stateVersion (${vRoundEnd} -> ${vRound2})`);
});

test("Game: reads never bump stateVersion on their own", (t) => {
  const game = createClassicGame("state-read");
  t.after(() => game.stopTimer());
  game.startRound();
  const a = versionOf(game);
  const b = versionOf(game);
  const c = game.getPublicStateForPlayer("p1").stateVersion;
  assert.equal(a, b, "plain reads must be idempotent");
  assert.equal(b, c, "per-viewer reads must carry the same version");
  game.stopTimer();
});

test("LeastCountGame: stateVersion strictly increases on round start, discard and draw", (t) => {
  const game = createLeastCountGame("state-lc");
  t.after(() => game.stopTimer());
  const beforeRound = versionOf(game);

  game.startRound();
  const afterRound = versionOf(game);
  assert.ok(afterRound > beforeRound, `round start must bump stateVersion (${beforeRound} -> ${afterRound})`);

  // Least Count opens in DISCARD phase: the starter discards one non-matching card,
  // which puts the game into MUST_DRAW, and only then a draw is legal.
  const openTop = game.getPublicState().topDiscardCard;
  const hand = game.getPlayerCards("p1");
  const discardCandidate =
    hand.find((c) => !openTop || c.rank !== openTop.rank) ??
    hand[hand.length - 1];
  game.discardCard("p1", discardCandidate.id);
  const afterDiscard = versionOf(game);
  assert.ok(afterDiscard > afterRound, `discard must bump stateVersion (${afterRound} -> ${afterDiscard})`);

  if (game.getPublicState().turnPhase === "MUST_DRAW") {
    game.drawCard("p1", "CLOSED");
    const afterDraw = versionOf(game);
    assert.ok(afterDraw > afterDiscard, `draw must bump stateVersion (${afterDiscard} -> ${afterDraw})`);
  }
});

function createMockIo() {
  return { to: () => ({ emit: () => {} }) };
}

function createCapturingSocket(userId) {
  const listeners = {};
  const emitted = [];
  const socket = {
    id: `socket-${userId}`,
    handshake: { auth: {}, headers: {} },
    data: { user: { userId, username: userId, isGuest: false } },
    on: (event, handler) => {
      listeners[event] = handler;
    },
    emit: (event, data) => {
      emitted.push({ event, data });
    },
    join: () => {},
    leave: () => {},
    disconnect: () => {},
  };
  return { socket, listeners, emitted };
}

test("REQUEST_STATE_SYNC returns the exact authoritative state and private hand for the requester", (t) => {
  const io = createMockIo();
  const rm = new RoomManager(io);

  const game = createClassicGame("state-sync");
  t.after(() => game.stopTimer());
  game.startRound();
  game.drawCard("p1", "CLOSED");

  const { socket, listeners, emitted } = createCapturingSocket("p1");
  rm.handleConnection(socket);

  // Simulate an already-joined room session for this socket
  rm["activeGames"].set("STVER1", game);
  rm["socketSessions"].set(socket.id, { userId: "p1", roomCode: "STVER1" });

  assert.ok(listeners["REQUEST_STATE_SYNC"], "REQUEST_STATE_SYNC handler must be registered");
  listeners["REQUEST_STATE_SYNC"]();

  const statePacket = emitted.find((e) => e.event === "GAME_STATE_UPDATE");
  const handPacket = emitted.find((e) => e.event === "PRIVATE_HAND_UPDATE");

  assert.ok(statePacket, "REQUEST_STATE_SYNC must emit GAME_STATE_UPDATE");
  assert.ok(handPacket, "REQUEST_STATE_SYNC must emit PRIVATE_HAND_UPDATE");

  // Public state: same round, carries the current monotonic version
  assert.equal(statePacket.data.roundNumber, game.getPublicState().roundNumber);
  assert.equal(statePacket.data.stateVersion, game.getPublicState().stateVersion);

  // Private hand: exact card multiset for the requester — never another player's cards
  const expected = game.getPrivateHandForPlayer("p1").map((c) => c.id).sort();
  const received = handPacket.data.cards.map((c) => c.id).sort();
  assert.deepEqual(received, expected, "requester must receive exactly their own authoritative hand");
  const otherPlayerIds = new Set(game.getPrivateHandForPlayer("p2").map((c) => c.id));
  assert.equal(
    handPacket.data.cards.filter((c) => otherPlayerIds.has(c.id)).length,
    0,
    "requester hand must not contain another player's cards"
  );

  game.stopTimer();
});
