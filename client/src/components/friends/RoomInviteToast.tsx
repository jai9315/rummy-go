"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  BellRing,
  Check,
  Users,
  X
} from "@/components/icons";
import { useRouter } from "next/navigation";
import React, { useEffect, useState } from "react";
import { formatTableModeSubtitle } from "../../lib/gameModes";
import { getActiveSocket } from "../../lib/socketRegistry";
import { useGameStore } from "../../store/useGameStore";

const AUTO_DISMISS_SECONDS = 30;

export const RoomInviteToast: React.FC = () => {
  const router = useRouter();
  const pendingInvite = useGameStore((s) => s.pendingInvite);
  const clearPendingInvite = useGameStore((s) => s.clearPendingInvite);
  const [secondsLeft, setSecondsLeft] = useState<number>(AUTO_DISMISS_SECONDS);

  // Auto-dismiss after 30 seconds with live countdown
  useEffect(() => {
    if (!pendingInvite) {
      setSecondsLeft(AUTO_DISMISS_SECONDS);
      return;
    }

    const startedAt = pendingInvite.timestamp || Date.now();
    const updateRemaining = () => {
      const elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
      const remaining = Math.max(0, AUTO_DISMISS_SECONDS - elapsedSec);
      setSecondsLeft(remaining);
      if (remaining <= 0) {
        clearPendingInvite();
      }
    };

    updateRemaining();
    const interval = setInterval(updateRemaining, 500);
    return () => clearInterval(interval);
  }, [pendingInvite, clearPendingInvite]);

  const handleJoinTable = () => {
    if (!pendingInvite) return;
    const { inviteId, roomCode } = pendingInvite;
    const activeSocket = getActiveSocket();
    if (activeSocket && activeSocket.connected) {
      activeSocket.emit("ACCEPT_ROOM_INVITE", {
        inviteId,
        roomCode,
      });
    }
    clearPendingInvite();
    router.push(`/room/${roomCode}?invited=1`);
  };

  const fromName =
    pendingInvite?.fromUser?.name || pendingInvite?.fromUsername || "A friend";
  const poolTarget = pendingInvite?.targetPoints ?? 101;
  const inviteModeLabel = formatTableModeSubtitle(
    pendingInvite?.gameMode,
    poolTarget
  );
  const progressPct = Math.max(
    0,
    Math.min(100, (secondsLeft / AUTO_DISMISS_SECONDS) * 100)
  );

  return (
    <AnimatePresence>
      {pendingInvite && (
        <motion.div
          initial={{ opacity: 0, y: -28, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -18, scale: 0.95 }}
          transition={{ type: "spring", stiffness: 360, damping: 28 }}
          role="dialog"
          aria-label="Direct Room Invitation"
          className="fixed top-4 right-4 z-[85] w-[360px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-brass-deep/60 bg-surface-2 text-ink shadow-[0_20px_50px_rgba(0,0,0,0.75),0_0_24px_rgba(212,175,55,0.22)]"
        >
          {/* Top Gold Shimmer Progress Bar (30s auto-dismiss) */}
          <div className="h-1 w-full bg-ink/10">
            <div
              className="h-full bg-sage transition-[width] duration-500 ease-linear"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="p-4">
            <div className="flex items-start gap-3">
              <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brass/15 text-brass-bright border border-brass-deep/45 shadow-inner">
                <BellRing className="h-5 w-5" />
                <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                  
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-sage" />
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-[0.18em] text-brass-bright">
                    Dekko Table Invite
                  </span>
                  <span className="text-[10px] font-mono text-ink-muted">
                    {secondsLeft}s
                  </span>
                </div>

                <p className="mt-1 text-sm font-semibold leading-snug text-ink">
                  <span className="font-extrabold text-brass-bright">
                    {fromName}
                  </span>{" "}
                  invited you to a{" "}
                  <span className="font-bold text-sage-bright">
                    Dekko {inviteModeLabel}
                  </span>{" "}
                  table!
                </p>

                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-sage-bright/80">
                  <span className="truncate font-semibold text-ink/90">
                    {pendingInvite.roomName || `Table ${pendingInvite.roomCode}`}
                  </span>
                  {typeof pendingInvite.playerCount === "number" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-sage/15 border border-sage/30 px-2 py-0.5 text-[10px] font-bold text-sage-bright">
                      <Users className="h-2.5 w-2.5" />
                      {pendingInvite.playerCount}/{pendingInvite.maxPlayers ?? 12}
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={clearPendingInvite}
                aria-label="Decline invitation"
                className="rounded-lg p-1 text-ink/50 hover:bg-ink/10 hover:text-ink transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3.5 flex items-center gap-2">
              <button
                type="button"
                onClick={handleJoinTable}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-brass px-3.5 py-2 text-xs font-black uppercase tracking-wider text-canvas shadow-lg shadow-black/45 hover:opacity-90 transition"
              >
                <Check className="h-3.5 w-3.5 stroke-[3]" />
                <span>Join Table</span>
              </button>
              <button
                type="button"
                onClick={clearPendingInvite}
                className="rounded-xl border border-ink/15 bg-ink/5 px-3.5 py-2 text-xs font-semibold text-ink/80 hover:bg-ink/10 hover:text-ink transition"
              >
                Decline
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
