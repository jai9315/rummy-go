import { NextFunction, Request, RequestHandler, Response } from "express";
import { z } from "zod";

export const GAME_MODES = ["POOL_RUMMY", "CLOSED_JOKER", "LEAST_COUNT"] as const;
export const POKER_FACE_VIBES = [
  "STONE_COLD",
  "SMIRK",
  "SWEATING",
  "SHOCKED",
] as const;

export const gameModeSchema = z.preprocess(
  (val) => (typeof val === "string" ? val.trim().toUpperCase() : val),
  z.enum(GAME_MODES, {
    message: `gameMode must be one of: ${GAME_MODES.join(", ")}`,
  })
);

// ---------------------------------------------------------------------------
// REST Validation Schemas — Auth
// ---------------------------------------------------------------------------

export const signupSchema = z.object({
  username: z
    .string({ message: "Username is required" })
    .trim()
    .min(3, "Username must be between 3 and 20 characters")
    .max(20, "Username must be between 3 and 20 characters"),
  email: z
    .string({ message: "Email is required" })
    .trim()
    .email("Please provide a valid email address")
    .max(254, "Email is too long"),
  password: z
    .string({ message: "Password is required" })
    .min(6, "Password must be at least 6 characters")
    .max(128, "Password must be at most 128 characters"),
});

export const loginSchema = z
  .object({
    login: z.string().trim().min(1).max(254).optional(),
    email: z.string().trim().min(1).max(254).optional(),
    username: z.string().trim().min(1).max(254).optional(),
    password: z
      .string({ message: "Password is required" })
      .min(1, "Password is required")
      .max(128, "Password is too long"),
  })
  .refine((data) => Boolean(data.login || data.email || data.username), {
    message: "Login identifier and password are required",
    path: ["login"],
  })
  .transform((data) => ({
    login: (data.login || data.email || data.username || "").trim(),
    password: data.password,
  }));

export const guestSchema = z.object({
  displayName: z
    .string()
    .trim()
    .max(40, "Display name must be at most 40 characters")
    .optional(),
});

export const updateProfileSchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(3, "Username must be between 3 and 20 characters")
      .max(20, "Username must be between 3 and 20 characters")
      .optional(),
    avatarSeed: z
      .string()
      .trim()
      .min(1, "Avatar seed must be between 1 and 40 characters")
      .max(40, "Avatar seed must be between 1 and 40 characters")
      .optional(),
    profileImage: z
      .string()
      .trim()
      .refine((v) => v.startsWith("https://api.dicebear.com/"), {
        message: "Only DiceBear avatar URLs are supported",
      })
      .optional(),
  })
  .refine(
    (data) =>
      data.username !== undefined ||
      data.avatarSeed !== undefined ||
      data.profileImage !== undefined,
    {
      message: "Provide at least one field (username or avatarSeed) to update",
    }
  );

// ---------------------------------------------------------------------------
// REST Validation Schemas — Rooms
// ---------------------------------------------------------------------------

const optionalFiniteInt = (min: number, max: number, label: string) =>
  z.preprocess(
    (val) => {
      if (val === undefined || val === null || val === "") return undefined;
      if (typeof val === "string" && /^-?\d+$/.test(val.trim())) {
        return Number(val.trim());
      }
      return val;
    },
    z
      .number({ message: `${label} must be an integer` })
      .int(`${label} must be an integer`)
      .min(min, `${label} must be at least ${min}`)
      .max(max, `${label} must be at most ${max}`)
      .optional()
  );

export const createRoomSchema = z.object({
  roomName: z
    .string({ message: "roomName must be a string" })
    .trim()
    .max(60, "roomName must be at most 60 characters")
    .optional(),
  gameMode: gameModeSchema.optional(),
  targetPoints: optionalFiniteInt(20, 500, "targetPoints"),
  maxPlayers: optionalFiniteInt(2, 12, "maxPlayers"),
  roundCount: optionalFiniteInt(1, 20, "roundCount"),
  entryPoints: optionalFiniteInt(40, 500, "entryPoints"),
  deckCount: optionalFiniteInt(1, 6, "deckCount"),
  turnTimerSeconds: optionalFiniteInt(15, 120, "turnTimerSeconds"),
  turnTimeLimitSeconds: optionalFiniteInt(15, 120, "turnTimeLimitSeconds"),
  password: z
    .string({ message: "password must be a string" })
    .max(64, "password must be at most 64 characters")
    .optional(),
});

export const joinRoomSchema = z.object({
  roomCode: z
    .string({ message: "roomCode is required" })
    .trim()
    .min(4, "roomCode must be at least 4 characters")
    .max(12, "roomCode must be at most 12 characters")
    .transform((v) => v.toUpperCase()),
  password: z.string().max(64).optional(),
});

// ---------------------------------------------------------------------------
// REST Validation Schemas — Friends
// ---------------------------------------------------------------------------

export const sendFriendRequestSchema = z
  .object({
    targetUserId: z.string().trim().min(1).max(128).optional(),
    username: z.string().trim().min(1).max(40).optional(),
  })
  .refine((data) => Boolean(data.targetUserId || data.username), {
    message: "targetUserId or username is required",
  });

export const respondFriendRequestSchema = z.object({
  requestId: z
    .string({ message: "requestId is required" })
    .trim()
    .min(1, "requestId is required")
    .max(128),
  action: z.preprocess(
    (val) => (typeof val === "string" ? val.trim().toUpperCase() : val),
    z.enum(["ACCEPT", "DECLINE", "REJECT"], {
      message: 'action must be "ACCEPT" or "DECLINE"',
    })
  ),
});

// ---------------------------------------------------------------------------
// Socket.IO Validation Schemas
// ---------------------------------------------------------------------------

export const socketJoinRoomSchema = z.object({
  roomCode: z
    .string({ message: "Valid roomCode is required" })
    .trim()
    .min(1, "roomCode is required")
    .max(16, "roomCode is too long"),
  password: z.string().max(64).optional(),
});

export const socketUpdateRoomSettingsSchema = z
  .object({
    gameMode: gameModeSchema.optional(),
    targetPoints: optionalFiniteInt(20, 500, "targetPoints"),
    deckCount: z
      .number({ message: "deckCount must be a number" })
      .int("deckCount must be a whole number")
      .min(1, "deckCount must be at least 1")
      .max(6, "deckCount must be at most 6")
      .optional(),
  })
  .refine(
    (data) =>
      data.gameMode !== undefined ||
      data.targetPoints !== undefined ||
      data.deckCount !== undefined,
    {
      message: "Provide gameMode, targetPoints or deckCount to update",
    }
  );

export const socketDiscardCardsSchema = z
  .object({
    cardId: z.string().trim().min(1).max(64).optional(),
    cardIds: z.array(z.string().trim().min(1).max(64)).min(1).max(14).optional(),
  })
  .refine(
    (data) =>
      Boolean(data.cardId) || (Array.isArray(data.cardIds) && data.cardIds.length > 0),
    {
      message: "Provide cardId or cardIds to discard",
    }
  );

export const socketPokerFaceUpdateSchema = z.object({
  roomCode: z.string().trim().max(16).optional(),
  vibe: z.preprocess(
    (val) => (typeof val === "string" ? val.trim().toUpperCase() : val),
    z.union([z.enum(POKER_FACE_VIBES), z.null()], {
      message: "Invalid poker face vibe",
    })
  ),
  confidence: z
    .number()
    .refine((n) => Number.isFinite(n), { message: "confidence must be finite" })
    .min(0)
    .max(1)
    .optional()
    .default(0),
});

export const socketSendChatSchema = z
  .object({
    text: z.string().trim().max(500).optional(),
    message: z.string().trim().max(500).optional(),
  })
  .transform((data) => ({
    text: (data.text ?? data.message ?? "").trim(),
  }))
  .refine((data) => data.text.length > 0, {
    message: "Chat message cannot be empty",
  });

// ---------------------------------------------------------------------------
// Express Body Validation Middleware
// ---------------------------------------------------------------------------

export interface ValidationIssueDetail {
  field: string;
  message: string;
}

export function formatZodIssues(error: z.ZodError): ValidationIssueDetail[] {
  return error.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join(".") : "body",
    message: issue.message,
  }));
}

export function validateBody<T>(schema: z.ZodType<T>): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      const details = formatZodIssues(result.error);
      res.status(400).json({
        error: details[0]?.message || "Invalid request payload",
        details,
      });
      return;
    }
    req.body = result.data;
    next();
  };
}
