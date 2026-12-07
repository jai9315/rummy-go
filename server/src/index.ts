import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import cors from "cors";
import express from "express";
import http from "http";
import { Server } from "socket.io";
import { config, validateEnv } from "./config";
import {
  getDatabaseDriver,
  isNeonUrl,
  isPooledNeonUrl,
  isPostgresUrl,
  prisma,
} from "./db/prisma";
import {
  apiRateLimiter,
  authRateLimiter,
  livekitRateLimiter,
  createSecurityHeaders,
  globalErrorHandler,
} from "./middleware/security";
import { authRouter } from "./routes/auth";
import { createFriendsRouter } from "./routes/friends";
import { createLiveKitRouter } from "./routes/livekit";
import { createRoomsRouter } from "./routes/rooms";
import { leaderboardRouter, statsRouter } from "./routes/stats";
import { socketAuthMiddleware } from "./socket/authMiddleware";
import { RoomManager } from "./socket/roomManager";

// Load .env.local first (where `neon deploy` / `neon env pull` writes when no .env exists),
// then fall back to .env in the working directory (matching `dotenv/config` semantics without
// overriding already-set process.env values).
const envSearchDirs = [process.cwd()];
const repoRoot = path.resolve(__dirname, "../..");
if (repoRoot !== process.cwd() && !fs.existsSync(path.join(process.cwd(), ".env")) && !fs.existsSync(path.join(process.cwd(), ".env.local"))) {
  envSearchDirs.push(repoRoot);
}
for (const dir of envSearchDirs) {
  for (const fileName of [".env.local", ".env"]) {
    const envFile = path.join(dir, fileName);
    if (fs.existsSync(envFile)) {
      dotenv.config({ path: envFile });
    }
  }
}

validateEnv();

const app = express();
const server = http.createServer(app);

const PORT = config.port;
const allowedOrigins = config.allowedOrigins;

// Socket.IO Setup (initialized early so RoomManager can be shared with REST routes)
const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    methods: ["GET", "POST"],
    credentials: true,
  },
  pingTimeout: 30000,
  pingInterval: 10000,
});

io.use(socketAuthMiddleware);

const roomManager = new RoomManager(io);
io.on("connection", (socket) => {
  roomManager.handleConnection(socket);
});

// Trust Render / reverse-proxy headers for accurate client IP rate limiting
app.set("trust proxy", 1);

// Middleware
app.use(createSecurityHeaders());
app.use(
  cors({
    origin: allowedOrigins,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    credentials: true,
  })
);
app.use(express.json({ limit: "256kb" }));

// Rate Limiting (bypassed automatically when NODE_ENV === "test")
app.use("/api/auth/login", authRateLimiter);
app.use("/api/auth/signup", authRateLimiter);
app.use("/api/auth/register", authRateLimiter);
app.use("/api/auth/guest", authRateLimiter);
// LiveKit token endpoint has its own dedicated limiter (see below); keep it out of the general API limiter
app.use("/api", (req, res, next) => {
  if (req.path.startsWith("/livekit")) return next();
  return apiRateLimiter(req, res, next);
});

// REST Routes
app.use("/api/auth", authRouter);
app.use("/api/rooms", createRoomsRouter(roomManager));
app.use("/api/livekit", livekitRateLimiter, createLiveKitRouter(roomManager));
app.use("/api/friends", createFriendsRouter(roomManager));
app.use("/api/stats", statsRouter);
app.use("/api/leaderboard", leaderboardRouter);

// Health Check
app.get("/api/health", (_req, res) => {
  const driver = getDatabaseDriver();
  const neonEnabled = isNeonUrl(config.databaseUrl);
  res.json({
    status: "ok",
    service: "Dekko Server",
    database: driver,
    neon: {
      enabled: neonEnabled,
      pooled: isPooledNeonUrl(config.databaseUrl),
      unpooledConfigured: isPostgresUrl(config.databaseUrlUnpooled),
      branch: config.neonBranch ?? null,
    },
    timestamp: new Date().toISOString(),
  });
});

// Global Express error handler (clean JSON, never leaks stack traces in production)
app.use(globalErrorHandler);

// Start Server when run directly
if (require.main === module) {
  prisma
    .$connect()
    .then((driver) => {
      const neonEnabled = isNeonUrl(config.databaseUrl);
      const dbLabel =
        driver === "postgresql"
          ? neonEnabled
            ? `PostgreSQL (Neon Lakebase Postgres${config.neonBranch ? ` / branch: ${config.neonBranch}` : ""}${isPooledNeonUrl(config.databaseUrl) ? " / pooled" : ""})`
            : "PostgreSQL"
          : "SQLite";
      console.log(`Database connected: ${dbLabel}`);
      server.listen(PORT, "0.0.0.0", () => {
        console.log(`Dekko Server is running on 0.0.0.0:${PORT}`);
        console.log(`Allowed CORS origins: ${allowedOrigins.join(", ")}`);
        console.log(`LiveKit Video Token endpoint: http://localhost:${PORT}/api/livekit/token`);
        console.log(`Socket.IO endpoint ready`);
      });
    })
    .catch((err) => {
      console.error("FATAL: Database initialization failed:", err);
      process.exit(1);
    });
}

export { app, io, roomManager, server };
