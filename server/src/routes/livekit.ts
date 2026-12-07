import { Request, Response, Router } from "express";
import jwt from "jsonwebtoken";
import { AccessToken } from "livekit-server-sdk";
import { config } from "../config";
import { prisma } from "../db/prisma";
import { AuthTokenPayload, ensureUserExistsFromToken } from "../middleware/auth";

export interface RoomMembershipChecker {
  isActiveMember(roomCode: string, userId: string): boolean;
}

/** Explicit TTL for LiveKit access tokens (generous for long sessions + reconnects). */
const LIVEKIT_TOKEN_TTL = "6h";

interface LiveKitEnvStatus {
  configured: boolean;
  missing: string[];
}

function checkLiveKitEnv(): LiveKitEnvStatus {
  const missing: string[] = [];
  if (!process.env.LIVEKIT_API_KEY?.trim()) missing.push("LIVEKIT_API_KEY");
  if (!process.env.LIVEKIT_API_SECRET?.trim()) missing.push("LIVEKIT_API_SECRET");
  if (!process.env.LIVEKIT_URL?.trim()) missing.push("LIVEKIT_URL");
  return { configured: missing.length === 0, missing };
}

/**
 * Creates the LiveKit router with optional live RoomManager membership checks.
 * API secrets are NEVER exposed to the frontend.
 *
 * Error contract (always structured JSON):
 *   503 { error, reason: "missing_livekit_configuration", missing[] } — env not configured
 *   500 { error, reason: string }                                     — token signing failed
 *   400/401/403/404                                                  — auth / membership
 */
export function createLiveKitRouter(roomManager?: RoomMembershipChecker): Router {
  const router = Router();

  router.post("/token", async (req: Request, res: Response): Promise<void> => {
    // 0. Fail fast with a structured error when LiveKit is not configured.
    //    (Checked before auth so health probes see the truth too.)
    const envStatus = checkLiveKitEnv();
    if (!envStatus.configured) {
      res.status(503).json({
        error: "Video provider not configured",
        reason: "missing_livekit_configuration",
        missing: envStatus.missing,
      });
      return;
    }

    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({ error: "Authentication token required" });
      return;
    }

    let user: AuthTokenPayload;
    try {
      const authToken = authHeader.split(" ")[1];
      const decoded = jwt.verify(authToken, config.jwtSecret) as AuthTokenPayload;
      const ensured = await ensureUserExistsFromToken(decoded);
      if (!ensured) {
        res.status(401).json({ error: "Session expired — please sign in again" });
        return;
      }
      user = {
        id: ensured.id,
        userId: ensured.id,
        username: ensured.username,
        isGuest: ensured.isGuest,
      };
    } catch {
      res.status(401).json({ error: "Invalid or expired token" });
      return;
    }

    try {
      const body = req.body as { roomCode?: unknown };
      const rawRoomCode = typeof body?.roomCode === "string" ? body.roomCode.trim() : "";
      if (!rawRoomCode) {
        res.status(400).json({ error: "roomCode is required" });
        return;
      }

      const normalizedCode = rawRoomCode.toUpperCase();

      // 1. Verify the room exists
      const room = await prisma.room.findUnique({
        where: { roomCode: normalizedCode },
      });

      if (!room) {
        res.status(404).json({ error: "Room not found" });
        return;
      }

      // 2. Verify the authenticated user is an active member of this room
      const isActiveInMemory = roomManager
        ? roomManager.isActiveMember(normalizedCode, user.userId)
        : false;
      const dbMember = await prisma.roomPlayer.findFirst({
        where: { roomId: room.id, userId: user.userId },
      });
      const isActiveInDb = Boolean(dbMember && dbMember.connectionStatus === "CONNECTED");
      const isHostInWaitingRoom =
        room.hostId === user.userId && !dbMember && room.status === "WAITING";

      if (!isActiveInMemory && !isActiveInDb && !isHostInWaitingRoom) {
        res.status(403).json({ error: "Forbidden: not an active member of this room" });
        return;
      }

      // 3. Mint LiveKit access token scoped strictly to this room.
      //    Deterministic identity (userId) so rapid reloads reuse the same
      //    participant instead of triggering duplicate-identity kicks.
      let token: string;
      try {
        const at = new AccessToken(config.livekitApiKey, config.livekitApiSecret, {
          identity: user.userId,
          name: user.username,
          ttl: LIVEKIT_TOKEN_TTL,
        });

        at.addGrant({
          roomJoin: true,
          room: `rummy_${normalizedCode}`,
          canPublish: true,
          canSubscribe: true,
          canPublishData: true,
        });

        token = await at.toJwt();
      } catch (signError) {
        const reason =
          signError instanceof Error ? signError.message : "token signing failed";
        console.error("LiveKit token signing failed:", reason);
        res.status(500).json({
          error: "Failed to generate video token",
          reason: `token_sign_failure: ${reason}`,
        });
        return;
      }

      res.json({
        token,
        serverUrl: config.livekitUrl,
        identity: user.userId,
        username: user.username,
        ttlSeconds: 6 * 60 * 60,
      });
    } catch (error) {
      console.error("LiveKit token generation error:", error);
      res.status(500).json({
        error: "Failed to generate video token",
        reason: error instanceof Error ? error.message : "unknown_error",
      });
    }
  });

  return router;
}

export const livekitRouter = createLiveKitRouter();
