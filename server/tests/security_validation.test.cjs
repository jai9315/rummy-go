// ============================================================================
// P2 Production Security & Validation Tests
// Verifies:
//   1. Helmet security headers on GET /api/health
//   2. Zod validation rejects invalid POST /api/auth/signup, POST /api/rooms/create,
//      and POST /api/friends/request payloads with 400 + structured details
//   3. Global Express error handler (clean JSON, no stack traces in production)
//   4. Socket.IO Zod validation emits clean ERROR on malformed payloads
//   5. Rate limiter returns 429 Too Many Requests with draft-8 headers when exceeded
// ============================================================================

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const express = require("express");
const { Server: SocketIOServer } = require("socket.io");
const { io: ClientIO } = require("socket.io-client");

const tempDbDir = fs.mkdtempSync(path.join(os.tmpdir(), "dekko-sec-test-"));
process.env.DATABASE_URL = path.join(tempDbDir, "security_validation.db");
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-sec-jwt-secret";
process.env.LIVEKIT_API_KEY = process.env.LIVEKIT_API_KEY || "lk-test-key";
process.env.LIVEKIT_API_SECRET = process.env.LIVEKIT_API_SECRET || "lk-test-secret";
process.env.LIVEKIT_URL = process.env.LIVEKIT_URL || "wss://test.livekit.invalid";

const { prisma } = require("../dist/db/prisma");
const {
  createSecurityHeaders,
  createRateLimiter,
  globalErrorHandler,
} = require("../dist/middleware/security");
const { authRouter } = require("../dist/routes/auth");
const { createRoomsRouter } = require("../dist/routes/rooms");
const { createFriendsRouter } = require("../dist/routes/friends");
const { RoomManager } = require("../dist/socket/roomManager");
const { socketAuthMiddleware } = require("../dist/socket/authMiddleware");

async function httpRequest(port, method, urlPath, body, token, rawBody) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, {
    method,
    headers,
    body: rawBody !== undefined ? rawBody : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-json
  }
  return { status: res.status, headers: res.headers, body: json, raw: text };
}

test("1. Helmet security headers, Zod REST validation, global error handler, and Socket.IO Zod guards", async () => {
  const app = express();
  app.set("trust proxy", 1);
  app.use(createSecurityHeaders());
  app.use(express.json({ limit: "256kb" }));

  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, { cors: { origin: "*" } });
  io.use(socketAuthMiddleware);
  const roomManager = new RoomManager(io, { tossDurationMs: 0 });
  io.on("connection", (socket) => roomManager.handleConnection(socket));

  app.use("/api/auth", authRouter);
  app.use("/api/rooms", createRoomsRouter(roomManager));
  app.use("/api/friends", createFriendsRouter(roomManager));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", service: "Dekko Server" });
  });

  app.get("/api/test-boom", (_req, _res, next) => {
    next(new Error("Sensitive internal DB detail"));
  });

  app.use(globalErrorHandler);

  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const port = httpServer.address().port;
  const openSockets = [];

  try {
    // 1a. Helmet security headers on /api/health
    const health = await httpRequest(port, "GET", "/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.headers.get("x-content-type-options"), "nosniff");
    assert.equal(health.headers.get("x-frame-options"), "SAMEORIGIN");
    assert.equal(
      health.headers.get("cross-origin-resource-policy"),
      "cross-origin"
    );
    assert.equal(health.headers.get("x-dns-prefetch-control"), "off");
    assert.equal(health.headers.get("referrer-policy"), "no-referrer");

    // 1b. Zod rejects invalid POST /api/auth/signup with 400 + structured details
    const badSignup = await httpRequest(port, "POST", "/api/auth/signup", {
      username: "ab",
      email: "not-an-email",
      password: "123",
    });
    assert.equal(badSignup.status, 400);
    assert.equal(typeof badSignup.body.error, "string");
    assert.ok(
      Array.isArray(badSignup.body.details) && badSignup.body.details.length >= 3,
      `Expected structured Zod details, got: ${JSON.stringify(badSignup.body)}`
    );
    const signupFields = new Set(badSignup.body.details.map((d) => d.field));
    assert.ok(signupFields.has("username"));
    assert.ok(signupFields.has("email"));
    assert.ok(signupFields.has("password"));

    // 1c. Valid POST /api/auth/signup succeeds with 201
    const goodSignup = await httpRequest(port, "POST", "/api/auth/signup", {
      username: "SecPlayer1",
      email: "sec1@dekko.dev",
      password: "StrongPassword123!",
    });
    assert.equal(goodSignup.status, 201);
    const token = goodSignup.body.token;
    assert.ok(token, "Signup must return a JWT token");

    // 1d. Zod rejects invalid POST /api/rooms/create with 400 + structured details
    const badRoom = await httpRequest(
      port,
      "POST",
      "/api/rooms/create",
      {
        roomName: "A".repeat(80),
        gameMode: "BOGUS_MODE",
        targetPoints: 5,
        maxPlayers: 13, // 12 is legal now; 13 must be rejected
        turnTimerSeconds: 3,
      },
      token
    );
    assert.equal(badRoom.status, 400);
    assert.ok(
      Array.isArray(badRoom.body.details) && badRoom.body.details.length >= 4,
      `Expected structured Zod room details, got: ${JSON.stringify(badRoom.body)}`
    );
    const roomFields = new Set(badRoom.body.details.map((d) => d.field));
    assert.ok(roomFields.has("gameMode"));
    assert.ok(roomFields.has("targetPoints"));
    assert.ok(roomFields.has("maxPlayers"));
    assert.ok(roomFields.has("turnTimerSeconds"));

    // 1e. Valid POST /api/rooms/create with turnTimerSeconds succeeds with 201
    const goodRoom = await httpRequest(
      port,
      "POST",
      "/api/rooms/create",
      {
        roomName: "Hardened Table",
        gameMode: "LEAST_COUNT",
        targetPoints: 201,
        maxPlayers: 4,
        turnTimerSeconds: 45,
      },
      token
    );
    assert.equal(goodRoom.status, 201);
    assert.equal(goodRoom.body.room.gameMode, "LEAST_COUNT");
    assert.equal(goodRoom.body.room.targetPoints, 201);
    assert.equal(goodRoom.body.room.turnTimeLimitSeconds, 45);

    // 1f. Zod rejects empty POST /api/friends/request with 400 + details
    const badFriend = await httpRequest(
      port,
      "POST",
      "/api/friends/request",
      {},
      token
    );
    assert.equal(badFriend.status, 400);
    assert.ok(Array.isArray(badFriend.body.details));

    // 1g. Global error handler returns clean JSON for malformed JSON & hides stacks in production
    const badJson = await httpRequest(
      port,
      "POST",
      "/api/auth/login",
      undefined,
      undefined,
      "{ invalid json"
    );
    assert.equal(badJson.status, 400);
    assert.equal(badJson.body.error, "Invalid JSON payload");

    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const boom = await httpRequest(port, "GET", "/api/test-boom");
      assert.equal(boom.status, 500);
      assert.equal(boom.body.error, "Internal server error");
      assert.equal(boom.body.stack, undefined);
      assert.equal(boom.raw.includes("Sensitive internal DB detail"), false);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }

    // 1h. Socket.IO Zod validation emits clean ERROR on malformed payloads
    const socket = ClientIO(`http://127.0.0.1:${port}`, {
      auth: { token },
      transports: ["websocket"],
      reconnection: false,
    });
    const errors = [];
    socket.on("ERROR", (e) => errors.push(e));
    await new Promise((resolve, reject) => {
      socket.on("connect", resolve);
      socket.on("connect_error", reject);
    });
    openSockets.push(socket);

    socket.emit("JOIN_ROOM", { roomCode: "" });
    socket.emit("JOIN_ROOM", { roomCode: goodRoom.body.room.roomCode });
    await new Promise((r) => setTimeout(r, 150));

    const errorsBeforeBadEvents = errors.length;
    assert.ok(errorsBeforeBadEvents >= 1, "Invalid JOIN_ROOM must emit ERROR");

    socket.emit("SEND_CHAT", { text: "   " });
    socket.emit("POKER_FACE_UPDATE", { vibe: "INVALID_VIBE", confidence: 0.9 });
    socket.emit("UPDATE_ROOM_SETTINGS", { gameMode: "INVALID_MODE" });
    await new Promise((r) => setTimeout(r, 150));

    assert.ok(
      errors.length >= errorsBeforeBadEvents + 3,
      `Expected ERROR events for malformed SEND_CHAT, POKER_FACE_UPDATE, and UPDATE_ROOM_SETTINGS; got ${JSON.stringify(errors)}`
    );
  } finally {
    for (const s of openSockets) {
      try {
        s.disconnect();
      } catch {
        // ignore
      }
    }
    roomManager.dispose();
    await new Promise((resolve) => io.close(() => resolve()));
    await prisma.$disconnect();
  }
});

test("2. Rate limiter returns 429 Too Many Requests with draft-8 headers when limit exceeded", async () => {
  const app = express();
  app.set("trust proxy", 1);

  const tightLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    limit: 3,
    message: "Rate limit exceeded for test endpoint",
    enforceInTest: true,
  });

  app.get("/api/limited", tightLimiter, (_req, res) => {
    res.json({ ok: true });
  });

  const httpServer = http.createServer(app);
  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const port = httpServer.address().port;

  try {
    for (let i = 1; i <= 3; i += 1) {
      const res = await httpRequest(port, "GET", "/api/limited");
      assert.equal(res.status, 200, `Request #${i} should pass`);
      assert.ok(
        res.headers.get("ratelimit") || res.headers.get("ratelimit-policy"),
        "draft-8 RateLimit headers must be present"
      );
      assert.equal(
        res.headers.get("x-ratelimit-limit"),
        null,
        "Legacy X-RateLimit-* headers must be disabled"
      );
    }

    const blocked = await httpRequest(port, "GET", "/api/limited");
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.error, "Rate limit exceeded for test endpoint");
    assert.equal(blocked.body.retryAfterSeconds, 60);
  } finally {
    await new Promise((resolve) => httpServer.close(resolve));
    fs.rmSync(tempDbDir, { recursive: true, force: true });
  }
});
