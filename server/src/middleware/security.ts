import { ErrorRequestHandler, Request, RequestHandler, Response } from "express";
import rateLimit, { RateLimitRequestHandler } from "express-rate-limit";
import helmet from "helmet";
import { config } from "../config";

/**
 * Helmet security headers tuned for JSON REST APIs & cross-origin Next.js / LiveKit clients.
 * Leaves CSP to the Next.js frontend while setting HSTS, X-Content-Type-Options,
 * X-Frame-Options, Referrer-Policy, X-DNS-Prefetch-Control, and CORP cross-origin.
 */
export function createSecurityHeaders(): RequestHandler {
  return helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
    crossOriginEmbedderPolicy: false,
  });
}

export interface RateLimiterFactoryOptions {
  windowMs: number;
  limit: number;
  message: string;
  /**
   * By default rate limiting is bypassed when NODE_ENV === "test" so automated
   * unit and E2E suites never hit 429s. Set `enforceInTest: true` when
   * explicitly testing rate-limit behavior.
   */
  enforceInTest?: boolean;
}

export function createRateLimiter(
  options: RateLimiterFactoryOptions
): RateLimitRequestHandler {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: () => !options.enforceInTest && process.env.NODE_ENV === "test",
    handler: (_req: Request, res: Response) => {
      res.status(429).json({
        error: options.message,
        retryAfterSeconds: Math.ceil(options.windowMs / 1000),
      });
    },
  });
}

/** Strict auth limiter: max 30 requests per 15 minutes per IP */
export const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  message: "Too many authentication attempts. Please try again later.",
});

/** LiveKit token limiter: max 120 requests per 5 minutes per IP (video reconnects are chatty) */
export const livekitRateLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  limit: 120,
  message: "Too many video token requests. Please retry shortly.",
});

/** General API limiter: max 200 requests per 15 minutes per IP */
export const apiRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 200,
  message: "Too many API requests. Please slow down and try again shortly.",
});

interface HttpError extends Error {
  status?: number;
  statusCode?: number;
  type?: string;
}

/**
 * Global Express error handler returning clean JSON `{ error }` responses
 * without leaking stack traces in production.
 */
export const globalErrorHandler: ErrorRequestHandler = (
  err: HttpError,
  _req: Request,
  res: Response,
  next
): void => {
  if (res.headersSent) {
    next(err);
    return;
  }

  // Handle malformed JSON request bodies cleanly
  if (
    err instanceof SyntaxError &&
    (err.status === 400 || err.statusCode === 400 || err.type === "entity.parse.failed")
  ) {
    res.status(400).json({ error: "Invalid JSON payload" });
    return;
  }

  const statusCode =
    typeof err?.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 600
      ? err.statusCode
      : typeof err?.status === "number" && err.status >= 400 && err.status < 600
      ? err.status
      : 500;

  if (statusCode >= 500) {
    console.error("[Express Error]", config.nodeEnv === "production" ? err?.message : err);
  }

  const safeMessage =
    statusCode >= 500 && config.nodeEnv === "production"
      ? "Internal server error"
      : err?.message || "Internal server error";

  res.status(statusCode).json({ error: safeMessage });
};
