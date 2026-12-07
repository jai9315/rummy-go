import { ApiError } from "./api";

export type VideoFailureKind =
  | "token"
  | "unreachable"
  | "permission"
  | "disconnected"
  | "forbidden"
  | "not_found"
  | "unknown";

export interface VideoFailure {
  kind: VideoFailureKind;
  /** Concise sub-label shown in HUD pills / tooltips (e.g. "Token error"). */
  label: string;
  /** Fuller detail for console.warn + title tooltips. */
  detail: string;
  /** Whether an automatic backoff retry makes sense. */
  retryable: boolean;
}

function isPermissionMessage(name: string, message: string): boolean {
  return (
    name === "NotAllowedError" ||
    name === "PermissionDeniedError" ||
    name === "NotFoundError" ||
    name === "DevicesNotFoundError" ||
    name === "NotReadableError" ||
    /permission|camera|microphone|not allowed|device/i.test(message)
  );
}

/** Categorize a failure from the /api/livekit/token request. */
export function categorizeTokenError(err: unknown): VideoFailure {
  if (err instanceof ApiError) {
    const msg = err.message || "token request failed";
    if (err.status === 401) {
      return { kind: "forbidden", label: "Session expired", detail: `Token error (401): ${msg}`, retryable: false };
    }
    if (err.status === 403) {
      return { kind: "forbidden", label: "Not a room member", detail: `Token error (403): ${msg}`, retryable: false };
    }
    if (err.status === 404) {
      return { kind: "not_found", label: "Room not found", detail: `Token error (404): ${msg}`, retryable: false };
    }
    if (err.status === 503) {
      return { kind: "token", label: "Video unconfigured", detail: `Token error (503): ${msg}`, retryable: true };
    }
    if (err.status >= 500) {
      return { kind: "token", label: "Token error", detail: `Token error (${err.status}): ${msg}`, retryable: true };
    }
    return { kind: "token", label: "Token error", detail: `Token error (${err.status}): ${msg}`, retryable: true };
  }
  // Network-level failure (fetch threw): server or LiveKit unreachable
  const detail = err instanceof Error ? err.message : String(err);
  if (/fetch|network|ECONNREFUSED|Failed to fetch|Load failed/i.test(detail)) {
    return { kind: "unreachable", label: "LiveKit unreachable", detail: `Network error: ${detail}`, retryable: true };
  }
  return { kind: "unknown", label: "Token error", detail: `Token error: ${detail}`, retryable: true };
}

/** Categorize a failure from the LiveKit Room itself (onError / watchdog). */
export function categorizeRoomError(err: unknown): VideoFailure {
  if (!err) {
    return { kind: "unknown", label: "Video error", detail: "Unknown LiveKit error", retryable: true };
  }
  const name = typeof err === "object" && err !== null && "name" in err
    ? String((err as { name?: unknown }).name)
    : "";
  const message = err instanceof Error ? err.message : String((err as { message?: unknown })?.message ?? err);

  if (isPermissionMessage(name, message)) {
    // Native device failure shape from LiveKit (`MediaDeviceFailure`)
    const device = /video|camera/i.test(message) ? "camera" : /audio|mic/i.test(message) ? "mic" : "media";
    return { kind: "permission", label: "Camera/mic denied", detail: `Media device failure (${device}): ${message}`, retryable: false };
  }
  if (/disconnect|connection (lost|closed)|closed unexpectedly|timed out|timeout/i.test(message)) {
    return { kind: "disconnected", label: "Disconnected — tap to retry", detail: `LiveKit disconnected: ${message}`, retryable: true };
  }
  if (/ws|websocket|unreachable|refused|ice|econn/i.test(message)) {
    return { kind: "unreachable", label: "LiveKit unreachable", detail: `LiveKit unreachable: ${message}`, retryable: true };
  }
  return { kind: "unknown", label: "Video connection lost", detail: `LiveKit room error: ${message}`, retryable: true };
}

export const DISCONNECTED_FAILURE: VideoFailure = {
  kind: "disconnected",
  label: "Disconnected — tap to retry",
  detail: "LiveKit connection dropped (Disconnected state)",
  retryable: true,
};

export const UNREACHABLE_FAILURE: VideoFailure = {
  kind: "unreachable",
  label: "LiveKit unreachable",
  detail: "LiveKit room did not connect within the allotted time",
  retryable: true,
};
