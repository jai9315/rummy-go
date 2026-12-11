# Dekko: Real-Time Multiplayer Rummy & Live Video Table

**Dekko** is a full-stack, server-authoritative real-time multiplayer card platform supporting **13-Card Pool Rummy (101 / 201)**, **Closed Joker Rummy**, and **Least Count** for **2–12 players** on **1–6 decks**, paired with **LiveKit WebRTC video/audio**, **on-device Poker Face Meter**, **Showdown Polaroid**, **Friends & Live Presence**, **Match History**, **Player Analytics**, and **Global & Friends Leaderboards**.

---

## Feature Highlights

- **Three Server-Authoritative Game Modes**
  - **13-Card Pool Rummy (101 / 201):** Dynamic deck scaling — 53-card single deck (2 players), 106-card double deck (3–4 players), 159-card triple deck (5–6 players), 212-card 4-deck shoe (7–8 players), 265-card 5-deck shoe (9–10 players), 318-card 6-deck shoe (11–12 players) — crypto-shuffle with automatic discard-pile reshuffle when the closed deck runs dry, priority-toss seating, Pure/Impure Sequence & Set evaluator, Show-phase opponent meld submission (unsubmitted hands are auto-scored on their synced arrangement, capped at 80 only for real 80+ deadwood), First/Middle Drop penalties, and automatic multi-round elimination.
  - **Closed Joker Rummy:** Face-down Wild Joker hidden per player until the server auto-verifies their Pure Sequence at 13 cards (initial deal or after discarding down) and unlocks it — no rival approval step.
  - **Least Count:** 7-card fast mode with auto-grouped rank clusters, multi-card same-rank drag-to-discard, `SHOW <= 5 pts` rule, and Wrong/False Show scoring.
- **Design System (v2):** Self-hosted **Fraunces** (display) and **Public Sans** (body); a restrained dark "academy" palette (deep felt green `#143222`, warm ink `#EAE6D9`, single brass accent `#C8A24E`) on near-black canvas `#101512`; bespoke filled-glyph icon set (`client/src/components/icons.tsx`); flat felt table chrome with inset-shadow depth (no gradients, no glassmorphism, no pure white); skeleton loaders for all async views; suit glyphs (♠♥♦♣) are card data only.
- **Zero-Leak Card Privacy:** Cryptographic Fisher-Yates shuffling (`crypto.randomInt`), private hands sent strictly per-socket via `PRIVATE_HAND_UPDATE`, and sanitized public state broadcasts.
- **LiveKit WebRTC Video & Audio:** Room-scoped LiveKit JWT minting (6h TTL, deterministic userId identity), adaptiveStream + dynacast enabled for 8–12 player rooms, exponential-backoff auto-retry with manual Retry Video, dynamic perimeter video seats (top row + flanking columns for 5–12 players, full-bleed adaptive grid) on a `100dvh` zero-scroll dark-emerald & gold table, mobile headerless fullscreen mode, and graceful audio/avatar fallbacks with explicit failure reasons (Token error / LiveKit unreachable / Camera-mic denied / Disconnected).
- **Poker Face Meter & Showdown Polaroid:** 100% client-side MediaPipe Face Landmarker WASM expression vibe badges (`STONE_COLD`, `SMIRK`, `SWEATING`, `SHOCKED`) broadcast at max 1/sec, plus client-side Showdown Polaroid snapshots on `ROUND_END` / `GAME_OVER`.
- **Match History, Analytics & Leaderboards:** Automatic match persistence on `GAME_OVER`, `/profile` Player Analytics KPIs & per-mode breakdown, and `/leaderboard` Global & Friends rankings.
- **Production Persistence & Hardening:** Dual **PostgreSQL (Neon / `pg.Pool` with pooled runtime + direct unpooled DDL migrations & scale-to-zero resilience)** with seamless local **SQLite (`node:sqlite`)** fallback, `helmet` security headers, `express-rate-limit` (`draft-8`), Zod REST & Socket.IO validation, and Next.js error boundaries.

---

## System Architecture

```mermaid
flowchart LR
    subgraph Browser["Client Browser (Next.js 16 on Vercel)"]
        UI["Dekko Table, Profile & Leaderboard UI\n(React 18, Zustand, Framer Motion)"]
        WASM["MediaPipe Face Landmarker WASM\n(100% On-Device Poker Face Meter\n& Showdown Polaroid)"]
        LKClient["LiveKit WebRTC SDK"]
        UI <--> WASM
        UI <--> LKClient
    end

    subgraph Backend["Realtime Game Server (Node.js 22 on Render)"]
        Express["Express 4 REST API\n(Helmet, Rate Limit, Zod, JWT)"]
        SocketIO["Socket.IO 4 RoomManager\n(Authoritative Game Engines,\nPresence, Invites, Chat)"]
        DBLayer["Dual DB Adapter (server/src/db/prisma.ts)\npg.Pool (Pooled) + Direct DDL Client\n+ Local node:sqlite Fallback"]
        Express --> DBLayer
        SocketIO --> DBLayer
    end

    subgraph Cloud["Managed Cloud Services"]
        Neon[("Neon Lakebase Postgres\n(Pooled DATABASE_URL &\nDirect DATABASE_URL_UNPOOLED)")]
        LiveKit["LiveKit Cloud\n(SFU Audio/Video Rooms)"]
    end

    UI <-->|"HTTPS REST + WSS Socket.IO"| Express
    UI <-->|"WSS Game Events & Private Hands"| SocketIO
    DBLayer <-->|"TLS Pooled Queries & Direct Migrations"| Neon
    Express -->|"Mint Room-Scoped JWT"| LiveKit
    LKClient <-->|"WebRTC Media Streams"| LiveKit
```

---

## Quick Start

### Option A — Local Development (Node.js 22+, zero DB setup)
SQLite (`node:sqlite`) is used automatically when `DATABASE_URL` is a local path or unset.

```bash
cp .env.example .env
# Edit .env with your JWT_SECRET and LiveKit credentials (or Neon DATABASE_URL)
npm install
npm run dev
```

- **Web App:** `http://localhost:3000`
- **API & Socket.IO Server:** `http://localhost:4000` (`GET /api/health`)

### Option B — Full Stack with PostgreSQL 16 via Docker Compose

```bash
cp .env.example .env
docker compose up --build
```

Spins up:
- `postgres` — PostgreSQL 16 Alpine with healthcheck & persistent volume (`dekko_pgdata`)
- `server` — Multi-stage Node 22 Express + Socket.IO backend on `:4000` connected to `postgres`
- `client` — Next.js 16 production frontend on `:3000`

### Testing & Verification

```bash
npx tsc -p server/tsconfig.json --noEmit
cd client && ../node_modules/.bin/tsc --noEmit
npm test          # Unit + integration suites (engine, rules, security, stats, poker face)
npm run test:e2e  # Full end-to-end multiplayer HTTP + Socket.IO suite
npm run build     # Production server + Next.js client build
```

---

## Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `4000` | Backend HTTP & Socket.IO listening port |
| `NODE_ENV` | No | `development` | `development` \| `production` \| `test` |
| `DATABASE_URL` | No | `./prisma/dev.db` | PostgreSQL connection URL (Neon `-pooler` URL in prod) or local SQLite path |
| `DATABASE_URL_UNPOOLED` | No | — | Direct (non-pooled) PostgreSQL URL used for startup DDL migrations on Neon |
| `NEON_BRANCH` | No | — | Optional Neon branch identifier surfaced in startup logs & `/api/health` |
| `CLIENT_URL` | No | `http://localhost:3000` | Comma-separated allowed CORS origins; first entry used for room invite links |
| `NEXT_PUBLIC_SERVER_URL` | No | `http://localhost:4000` | Backend base URL baked into the Next.js client bundle |
| `JWT_SECRET` | **Yes** | — | Secret key for signing 30-day auth JWTs (server fails fast if unset) |
| `LIVEKIT_API_KEY` | **Yes** | — | LiveKit server API key for minting room-scoped video tokens |
| `LIVEKIT_API_SECRET` | **Yes** | — | LiveKit server API secret |
| `LIVEKIT_URL` | **Yes** | — | LiveKit WebSocket URL (`wss://...`) |

---

## REST API Summary

| Method & Path | Auth | Validation / Rate Limit | Description |
| --- | --- | --- | --- |
| `GET /api/health` | Public | General API limiter | Server status, active DB driver (`postgresql` \| `sqlite`), and Neon metadata |
| `POST /api/auth/register` & `/signup` | Public | Zod + Auth limiter (`30/15m`) | Create account (`username`, `email`, `password`) and return JWT |
| `POST /api/auth/login` | Public | Zod + Auth limiter (`30/15m`) | Authenticate via username/email + password |
| `POST /api/auth/guest` | Public | Zod + Auth limiter (`30/15m`) | Instant guest session with optional `displayName` |
| `GET /api/auth/me` | Bearer JWT | General API limiter | Verify session and auto-restore user row if needed |
| `PATCH /api/auth/me` | Bearer JWT | Zod + General API limiter | Update display name and/or DiceBear avatar seed |
| `POST /api/rooms/create` | Bearer JWT | Zod + General API limiter | Create private table (`gameMode`, `targetPoints`, `maxPlayers`, `turnTimerSeconds`, optional `password`) |
| `POST /api/rooms/join` | Bearer JWT | Zod + General API limiter | Validate room code & password before joining via Socket.IO |
| `GET /api/rooms/:code` | Public | General API limiter | Fetch room metadata, seats, invite URL, and QR code |
| `POST /api/livekit/token` | Bearer JWT | Room membership guard | Mint LiveKit WebRTC token strictly for active table members |
| `GET /api/friends` | Bearer JWT | General API limiter | Accepted friends with live `isOnline` & `inRoomCode`, plus incoming/outgoing requests |
| `POST /api/friends/request` | Bearer JWT | Zod + General API limiter | Send friend request by `username` or `targetUserId` |
| `POST /api/friends/respond` | Bearer JWT | Zod + General API limiter | `ACCEPT` or `DECLINE` a pending friend request |
| `DELETE /api/friends/:friendId` | Bearer JWT | General API limiter | Remove an existing friend |
| `GET /api/stats/me` | Bearer JWT | General API limiter | Player analytics KPIs, per-mode breakdown, and last 20 completed matches |
| `GET /api/leaderboard` | Public (`global`) / JWT (`friends`) | General API limiter | Top 50 rankings filtered by `scope=global\|friends` and `mode=ALL\|POOL_RUMMY\|CLOSED_JOKER\|LEAST_COUNT` |

---

## Socket.IO Events Summary

| Direction | Event | Description |
| --- | --- | --- |
| Client → Server | `JOIN_ROOM`, `LEAVE_ROOM`, `TOGGLE_READY`, `KICK_PLAYER` | Lobby seat management, password enforcement, and host transfer |
| Client → Server | `UPDATE_ROOM_SETTINGS`, `START_GAME`, `NEXT_ROUND`, `RESTART_MATCH` | Host-controlled mode/pool settings and match lifecycle |
| Client → Server | `DRAW_CARD`, `DISCARD_CARD`, `DISCARD_CARDS`, `SORT_HAND`, `DROP` | Core turn actions (single or multi-card rank cluster discards in Least Count) |
| Client → Server | `DECLARE`, `SUBMIT_MELDS`, `CALL_SHOW` / `LEAST_COUNT_SHOW` | Winning declaration, opponent show melds, and Least Count show calls |
| Client → Server | `CHAT_MESSAGE` / `SEND_CHAT`, `SEND_REACTION`, `POKER_FACE_UPDATE` | Room-scoped chat, quick emoji reactions, and rate-limited Poker Face vibes |
| Client → Server | `INVITE_FRIEND`, `ACCEPT_ROOM_INVITE`, `DECLINE_ROOM_INVITE` | Real-time direct table invites with instant pass validation |
| Server → Client | `ROOM_PLAYERS_UPDATE`, `ROOM_SETTINGS_UPDATE`, `GAME_STATE_UPDATE` | Authoritative public room & game state broadcasts |
| Server → Client | `PRIVATE_HAND_UPDATE` | Strictly single-socket private hand delivery |
| Server → Client | `PLAYER_POKER_FACE`, `FRIEND_STATUS_UPDATE`, `ROOM_INVITE_RECEIVED`, `ERROR` | Live vibe telemetry, presence updates, invite toasts, and structured validation errors |
