"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpDown,
  Crown,
  Layers
} from "@/components/icons";
import React, { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/game/Card";
import { useGameStore } from "@/store/useGameStore";
import type { PriorityTossPlayer, PriorityTossResult } from "@/types";

type TossPhase = "fcfs" | "draw" | "priority";

const FCFS_PHASE_MS = 1150;
const DRAW_PHASE_MS = 1400;

const PHASE_STEPS: Array<{ id: TossPhase; label: string }> = [
  { id: "fcfs", label: "1 · FCFS Lineup" },
  { id: "draw", label: "2 · Card Draw" },
  { id: "priority", label: "3 · Priority Seats" },
];

function avatarColor(userId: string): string {
  const palette = [
    "bg-[#5A4632]",
    "bg-[#2E4B3F]",
    "bg-[#31435A]",
    "bg-[#54393A]",
    "bg-[#3F3A55]",
    "bg-[#41503A]",
  ];
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) >>> 0;
  }
  return palette[hash % palette.length];
}

function initials(name: string): string {
  const parts = (name || "?").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0] ?? "?";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

const seatBadgeClass = (index: number): string => {
  if (index === 0) return "bg-brass-bright text-[#171207] ring-1 ring-brass-deep";
  if (index === 1) return "bg-[#B7BBB6] text-[#1F2421] ring-1 ring-black/30";
  if (index === 2) return "bg-[#7D5A36] text-[#F4E3C8] ring-1 ring-black/30";
  return "bg-surface-3 text-ink border border-line";
};

export const PriorityTossOverlay: React.FC = () => {
  const priorityToss = useGameStore((s) => s.priorityToss);
  const gameState = useGameStore((s) => s.gameState);
  const [phase, setPhase] = useState<TossPhase>("fcfs");
  const [mountAt] = useState<number>(() => Date.now());

  // Drive the 3-phase sequence from mount time (syncs with the ~3.5s server toss window)
  useEffect(() => {
    const tick = () => {
      const elapsed = Date.now() - mountAt;
      if (elapsed < FCFS_PHASE_MS) {
        setPhase("fcfs");
      } else if (elapsed < FCFS_PHASE_MS + DRAW_PHASE_MS) {
        setPhase("draw");
      } else {
        setPhase("priority");
      }
    };
    tick();
    const interval = window.setInterval(tick, 80);
    return () => window.clearInterval(interval);
  }, [mountAt]);

  // Derive a resilient fallback from the broadcast state when the socket payload
  // hasn't arrived (e.g. late join / reconnect during the toss)
  const derived: PriorityTossResult | null = useMemo(() => {
    if (priorityToss && priorityToss.tossDraws.length > 0) {
      return priorityToss;
    }
    if (!gameState?.tossResults || gameState.tossResults.length === 0) {
      return null;
    }
    const playersById = new Map((gameState.players ?? []).map((p) => [p.id, p]));
    const priorityOrder: PriorityTossPlayer[] = gameState.tossResults.map((tr, idx) => {
      const pub = playersById.get(tr.playerId);
      return {
        userId: tr.playerId,
        username: tr.username,
        seatNumber: idx + 1,
        profileImage: pub?.profileImage,
      };
    });
    return {
      fcfsOrder: [...priorityOrder].sort((a, b) => a.userId.localeCompare(b.userId)),
      tossDraws: gameState.tossResults.map((tr) => ({
        userId: tr.playerId,
        username: tr.username,
        card: tr.card,
        rankValue: 0,
      })),
      priorityOrder,
    };
  }, [priorityToss, gameState]);

  const fcfsOrder = derived?.fcfsOrder ?? [];
  const priorityOrder = derived?.priorityOrder ?? [];
  const drawsByUser = useMemo(() => {
    const map = new Map<string, { card: PriorityTossResult["tossDraws"][number]["card"] }>();
    for (const draw of derived?.tossDraws ?? []) {
      map.set(draw.userId, { card: draw.card });
    }
    return map;
  }, [derived]);

  const visibleOrder = phase === "priority" ? priorityOrder : fcfsOrder;
  const fcfsSeatByUser = useMemo(() => {
    const map = new Map<string, number>();
    fcfsOrder.forEach((p, idx) => map.set(p.userId, idx + 1));
    return map;
  }, [fcfsOrder]);

  if (gameState?.status !== "TOSS") return null;

  return (
    <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 sm:gap-3 mobile-landscape:gap-1 px-2 sm:px-4 overflow-hidden select-none bg-black/60">
      {/* Header */}
      <div className="flex flex-col items-center gap-0.5">
        <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-brass/15 border border-brass/45">
          <span className="text-[10px] sm:text-[11px] mobile-landscape:text-[9px] font-black uppercase tracking-[0.32em] text-brass-bright">
            Priority Toss
          </span>
        </div>
        <p className="text-[9px] sm:text-[10px] mobile-landscape:text-[8px] text-ink/90 font-medium">
          Highest draw takes Seat 1 &amp; plays first
        </p>
      </div>

      {/* Phase 1: Riffle-shuffling deck in the center */}
      <AnimatePresence>
        {phase === "fcfs" && (
          <motion.div
            key="riffle-deck"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.6, transition: { duration: 0.22 } }}
            className="relative flex items-center justify-center h-16 sm:h-20 mobile-landscape:h-12"
          >
            <motion.div
              className="absolute w-10 h-14 sm:w-12 sm:h-16 mobile-landscape:w-8 mobile-landscape:h-12 rounded-lg border border-brass-bright/60 bg-[#1A2438] shadow-[0_0_18px_rgba(0,0,0,0.45)] flex items-center justify-center"
              animate={{ x: [-16, 0, -16], rotate: [-8, 0, -8] }}
              transition={{ duration: 0.62, repeat: Infinity, ease: "easeInOut" }}
            >
              <span className="text-brass-bright/80 text-lg sm:text-xl mobile-landscape:text-base">◆</span>
            </motion.div>
            <motion.div
              className="absolute w-10 h-14 sm:w-12 sm:h-16 mobile-landscape:w-8 mobile-landscape:h-12 rounded-lg border border-brass-bright/60 bg-[#1A2438] shadow-[0_0_18px_rgba(0,0,0,0.45)] flex items-center justify-center"
              animate={{ x: [16, 0, 16], rotate: [8, 0, 8] }}
              transition={{ duration: 0.62, repeat: Infinity, ease: "easeInOut" }}
            >
              <span className="text-brass-bright/80 text-lg sm:text-xl mobile-landscape:text-base">◆</span>
            </motion.div>
            <div className="absolute -bottom-4 flex items-center gap-1 text-[8px] sm:text-[9px] font-bold uppercase tracking-widest text-brass-bright/80">
              <Layers className="w-3 h-3" />
              Riffle Shuffle
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Players lineup (FCFS order); animates into priority order in Phase 3.
          7+ players: responsive rows of up to 6 seats (desktop), 4 on mobile. */}
      <div
        className={
          visibleOrder.length > 6
            ? "grid grid-cols-4 sm:grid-cols-6 gap-x-2 gap-y-2 sm:gap-x-4 sm:gap-y-3 items-end justify-items-center max-w-full pb-1 px-1"
            : "flex items-end justify-center gap-2 sm:gap-4 mobile-landscape:gap-1.5 max-w-full pb-1 px-1"
        }
      >
        {visibleOrder.map((player) => {
          const isPriorityPhase = phase === "priority";
          const priorityIndex = priorityOrder.findIndex((p) => p.userId === player.userId);
          const displayIndex = isPriorityPhase ? priorityIndex : fcfsSeatByUser.get(player.userId)! - 1;
          const draw = drawsByUser.get(player.userId);
          const showCard = phase !== "fcfs" && Boolean(draw);
          const cardFlipDelay =
            phase === "draw"
              ? fcfsOrder.findIndex((p) => p.userId === player.userId) * 0.16
              : 0;

          return (
            <motion.div
              key={player.userId}
              layout
              transition={{ type: "spring", stiffness: 260, damping: 26 }}
              className="flex flex-col items-center gap-1 sm:gap-1.5 mobile-landscape:gap-0.5 shrink-0"
            >
              {/* Toss card slot (fixed height to avoid layout jump) */}
              <div className="h-16 sm:h-20 lg:h-24 mobile-landscape:h-12 flex items-center">
                {showCard && draw ? (
                  <motion.div
                    key={`card-${player.userId}-${phase}`}
                    initial={{ rotateY: 90, opacity: 0, scale: 0.6 }}
                    animate={{ rotateY: 0, opacity: 1, scale: 1 }}
                    transition={{
                      duration: 0.42,
                      delay: cardFlipDelay,
                      type: "spring",
                      stiffness: 320,
                      damping: 22,
                    }}
                    style={{ transformStyle: "preserve-3d" }}
                  >
                    <Card card={draw.card} size="sm" disabled />
                  </motion.div>
                ) : (
                  <div className="w-10 h-14 sm:w-11 sm:h-16 mobile-landscape:w-8 mobile-landscape:h-12 rounded-lg border border-brass-bright/50 bg-[#1A2438] flex items-center justify-center shadow-md">
                    <span className="text-brass-bright/70 text-sm sm:text-base mobile-landscape:text-xs">◆</span>
                  </div>
                )}
              </div>

              {/* Avatar */}
              <div
                className={`relative w-11 h-11 sm:w-14 sm:h-14 mobile-landscape:w-8 mobile-landscape:h-8 rounded-full ${avatarColor(
                  player.userId
                )} p-[2px] shadow-lg`}
              >
                {player.profileImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={player.profileImage}
                    alt={player.username}
                    className="w-full h-full rounded-full object-cover bg-surface"
                  />
                ) : (
                  <div className="w-full h-full rounded-full bg-surface/80 flex items-center justify-center text-[11px] sm:text-sm mobile-landscape:text-[8px] font-black text-ink">
                    {initials(player.username)}
                  </div>
                )}
                {/* Priority badge (Phase 3) / FCFS badge (Phase 1-2) */}
                <div
                  className={`absolute -top-1.5 -right-1.5 sm:-top-2 sm:-right-2 mobile-landscape:-top-1 mobile-landscape:-right-1 min-w-5 h-5 sm:min-w-6 sm:h-6 mobile-landscape:min-w-4 mobile-landscape:h-4 px-1 rounded-full flex items-center justify-center text-[8px] sm:text-[10px] mobile-landscape:text-[7px] font-black leading-none transition-all duration-300 ${
                    isPriorityPhase
                      ? seatBadgeClass(displayIndex)
                      : "bg-surface-2 text-ink border border-ink/20"
                  }`}
                >
                  {isPriorityPhase && displayIndex === 0 ? (
                    <Crown className="w-3 h-3 sm:w-3.5 sm:h-3.5 mobile-landscape:w-2.5 mobile-landscape:h-2.5" />
                  ) : (
                    `#${displayIndex + 1}`
                  )}
                </div>
              </div>

              {/* Username */}
              <span className="text-[9px] sm:text-[11px] mobile-landscape:text-[8px] font-bold text-ink max-w-[64px] sm:max-w-[84px] mobile-landscape:max-w-[52px] truncate">
                {player.username}
              </span>
              {isPriorityPhase && (
                <span
                  className={`text-[7px] sm:text-[8px] mobile-landscape:text-[6px] font-black uppercase tracking-wider leading-none ${
                    displayIndex === 0 ? "text-brass-bright" : "text-ink-muted"
                  }`}
                >
                  {displayIndex === 0 ? "Plays First" : `Seat ${displayIndex + 1}`}
                </span>
              )}
            </motion.div>
          );
        })}
      </div>

      {/* Phase caption */}
      <div className="flex items-center gap-2 px-3 py-1 rounded-full hud-pill text-[9px] sm:text-[10px] mobile-landscape:text-[8px] text-ink">
        {phase === "fcfs" && (
          <>
            <Layers className="w-3 h-3 text-steel-bright" />
            <span>FCFS: players seated in join order, drawing the toss deck</span>
          </>
        )}
        {phase === "draw" && (
          <>
            <span>Each player draws 1 face-up toss card!</span>
          </>
        )}
        {phase === "priority" && (
          <>
            <ArrowUpDown className="w-3 h-3 text-sage-bright" />
            <span>
              <strong className="text-brass-bright">
                {priorityOrder[0]?.username ?? "Top draw"}
              </strong>{" "}
              draws highest. Seats rearranged by priority!
            </span>
          </>
        )}
      </div>

      {/* Phase stepper */}
      <div className="flex items-center gap-1.5 sm:gap-2">
        {PHASE_STEPS.map((step) => {
          const stepIndex = PHASE_STEPS.findIndex((s) => s.id === step.id);
          const currentIndex = PHASE_STEPS.findIndex((s) => s.id === phase);
          const isActive = step.id === phase;
          const isDone = stepIndex < currentIndex;
          return (
            <div
              key={step.id}
              className={`flex items-center gap-1 px-2 py-0.5 rounded-full border text-[7px] sm:text-[8px] mobile-landscape:text-[6px] font-bold uppercase tracking-wider transition-all duration-300 ${
                isActive
                  ? "bg-brass/25 border-brass/70 text-brass-bright"
                  : isDone
                    ? "bg-sage/15 border-sage/40 text-sage-bright"
                    : "bg-surface/60 border-ink/10 text-ink-muted"
              }`}
            >
              {step.label}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default PriorityTossOverlay;
