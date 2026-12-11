import bcrypt from "bcryptjs";
import crypto from "crypto";
import { Request, Response, Router } from "express";
import QRCode from "qrcode";
import { config } from "../config";
import { autoDeckCount, minimumDeckCount, clampDeckCount, isDeckCountFeasible } from "../engine/deckScaling";
import { prisma, RoomPlayerRecord } from "../db/prisma";
import { GameMode } from "../engine/types";
import { AuthenticatedRequest, authMiddleware } from "../middleware/auth";
import { RoomManager } from "../socket/roomManager";
import {
  createRoomSchema,
  joinRoomSchema,
  validateBody,
} from "../validation/schemas";

const VALID_GAME_MODES = new Set<GameMode>([
  "POOL_RUMMY",
  "CLOSED_JOKER",
  "LEAST_COUNT",
]);

function normalizeGameMode(input: unknown): GameMode {
  if (typeof input === "string") {
    const upper = input.trim().toUpperCase() as GameMode;
    if (VALID_GAME_MODES.has(upper)) {
      return upper;
    }
  }
  return "POOL_RUMMY";
}

// Helper to generate cryptographically secure 6-character room code (e.g. "AB12CD")
function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Removed ambiguous I, O, 0, 1
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(crypto.randomInt(0, chars.length));
  }
  return code;
}

export function createRoomsRouter(roomManager?: RoomManager): Router {
  const router = Router();

  // POST /api/rooms/create - Create private room
  router.post(
    "/create",
    authMiddleware,
    validateBody(createRoomSchema),
    async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      try {
        const user = req.user;
        if (!user) {
          res.status(401).json({ error: "Authentication token required" });
          return;
        }

        const body = req.body as {
          roomName?: string;
          maxPlayers?: number;
          roundCount?: number;
          targetPoints?: number;
          gameMode?: GameMode;
          entryPoints?: number;
          deckCount?: number;
          turnTimerSeconds?: number;
          turnTimeLimitSeconds?: number;
          password?: string;
        };

        const gameMode = normalizeGameMode(body.gameMode);
        const roomNameInput = body.roomName?.trim() || "";
        const rawPassword = body.password?.trim() || "";
        const passwordHash =
          rawPassword.length > 0 ? await bcrypt.hash(rawPassword, 10) : null;
        const turnTimeLimitSeconds =
          body.turnTimeLimitSeconds ?? body.turnTimerSeconds ?? 30;
        const targetPoints = body.targetPoints ?? 101;
        const maxPlayers = Math.max(2, Math.min(12, Math.floor(body.maxPlayers ?? 6) || 6));
        const roundCount = body.roundCount ?? 1;
        const entryPoints = body.entryPoints ?? 80;
        // Deck count: a host-pinned count is respected exactly as long as the deal
        // is mathematically possible (seats * handSize + 2 table cards <= decks * 53).
        // Only an impossible pick is rejected (HTTP 400). With no pinned count the
        // capacity auto-default is used (2P->1 / 3-4P->2 / 5-6P->3 / 7-8P->4 / 9-10P->5 / 11-12P->6).
        const cardsPerPlayer = gameMode === "LEAST_COUNT" ? 7 : 13;
        const minFeasible = minimumDeckCount(maxPlayers, cardsPerPlayer);
        let deckCount: number;
        if (body.deckCount !== undefined) {
          deckCount = clampDeckCount(body.deckCount);
          if (!isDeckCountFeasible(deckCount, maxPlayers, cardsPerPlayer)) {
            res.status(400).json({
              error: `${deckCount} deck${deckCount === 1 ? "" : "s"} cannot deal ${maxPlayers} players (${cardsPerPlayer} cards each + 2 table cards). Minimum ${minFeasible} deck${minFeasible === 1 ? "" : "s"} required.`,
            });
            return;
          }
        } else {
          deckCount = Math.max(autoDeckCount(maxPlayers), minFeasible);
        }

        let roomCode = generateRoomCode();
        // Ensure uniqueness
        let existing = await prisma.room.findUnique({ where: { roomCode } });
        while (existing) {
          roomCode = generateRoomCode();
          existing = await prisma.room.findUnique({ where: { roomCode } });
        }

        const room = await prisma.room.create({
          data: {
            roomCode,
            roomName: roomNameInput || `${user.username}'s Table`,
            maxPlayers,
            roundCount,
            targetPoints,
            gameMode,
            entryPoints,
            passwordHash,
            hostId: user.userId,
            status: "WAITING",
          },
        });

        if (roomManager) {
          roomManager.setRoomTurnTimeLimit(room.roomCode, turnTimeLimitSeconds);
          roomManager.setRoomDeckCount(room.roomCode, deckCount);
        }

        const inviteUrl = `${config.clientUrl}/room/${roomCode}`;
        const qrCodeDataUrl = await QRCode.toDataURL(inviteUrl);

        res.status(201).json({
          room: {
            id: room.id,
            roomCode: room.roomCode,
            roomName: room.roomName,
            maxPlayers: room.maxPlayers,
            roundCount: room.roundCount,
            targetPoints: room.targetPoints ?? targetPoints,
            gameMode: normalizeGameMode(room.gameMode ?? gameMode),
            entryPoints: room.entryPoints,
            deckCount,
            turnTimeLimitSeconds,
            hasPassword: Boolean(room.passwordHash),
            hostId: room.hostId,
            status: room.status,
            inviteUrl,
            qrCode: qrCodeDataUrl,
          },
        });
      } catch (error) {
        console.error("Create room error:", error);
        res.status(500).json({ error: "Failed to create room" });
      }
    }
  );

  // POST /api/rooms/join - Validate room code & optional password before socket join
  router.post(
    "/join",
    authMiddleware,
    validateBody(joinRoomSchema),
    async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      try {
        const { roomCode, password } = req.body as {
          roomCode: string;
          password?: string;
        };

        const room = await prisma.room.findUnique({
          where: { roomCode: roomCode.toUpperCase() },
        });
        if (!room) {
          res.status(404).json({ error: "Room not found or code is invalid" });
          return;
        }

        if (room.passwordHash) {
          const validPassword =
            typeof password === "string" &&
            (await bcrypt.compare(password, room.passwordHash));
          if (!validPassword) {
            res.status(403).json({ error: "Incorrect room password" });
            return;
          }
        }

        res.json({
          room: {
            id: room.id,
            roomCode: room.roomCode,
            roomName: room.roomName,
            maxPlayers: room.maxPlayers,
            targetPoints: room.targetPoints ?? 101,
            gameMode: normalizeGameMode(room.gameMode),
            hasPassword: Boolean(room.passwordHash),
            status: room.status,
          },
        });
      } catch (error) {
        console.error("Join room validation error:", error);
        res.status(500).json({ error: "Failed to join room" });
      }
    }
  );

  // GET /api/rooms/:code - Get room info & verify valid room
  router.get("/:code", async (req: Request, res: Response): Promise<void> => {
    try {
      const { code } = req.params;
      const room = await prisma.room.findUnique({
        where: { roomCode: code.toUpperCase() },
        include: {
          host: {
            select: { id: true, username: true, profileImage: true },
          },
          players: {
            include: {
              user: {
                select: { id: true, username: true, profileImage: true, isGuest: true },
              },
            },
          },
        },
      });

      if (!room) {
        res.status(404).json({ error: "Room not found or code is invalid" });
        return;
      }

      const inviteUrl = `${config.clientUrl}/room/${room.roomCode}`;
      const qrCodeDataUrl = await QRCode.toDataURL(inviteUrl);
      const players: RoomPlayerRecord[] = room.players ?? [];
      const turnTimeLimitSeconds = roomManager
        ? roomManager.getRoomTurnTimeLimit(room.roomCode)
        : 30;
      const deckCount = roomManager
        ? roomManager.getRoomDeckCount(room.roomCode)
        : undefined;

      res.json({
        room: {
          id: room.id,
          roomCode: room.roomCode,
          roomName: room.roomName,
          deckCount,
          maxPlayers: room.maxPlayers,
          roundCount: room.roundCount,
          targetPoints: room.targetPoints ?? 101,
          gameMode: normalizeGameMode(room.gameMode),
          entryPoints: room.entryPoints,
          turnTimeLimitSeconds,
          hasPassword: Boolean(room.passwordHash),
          status: room.status,
          host: room.host,
          players: players.map((rp) => ({
            userId: rp.userId,
            username: rp.user?.username ?? "",
            profileImage: rp.user?.profileImage ?? null,
            seatNumber: rp.seatNumber,
            isReady: rp.isReady,
            connectionStatus: rp.connectionStatus,
          })),
          inviteUrl,
          qrCode: qrCodeDataUrl,
        },
      });
    } catch (error) {
      console.error("Get room error:", error);
      res.status(500).json({ error: "Failed to fetch room" });
    }
  });

  return router;
}

export const roomsRouter = createRoomsRouter();
