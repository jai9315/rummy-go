"use client";

import {
  MicOff,
  VolumeX,
  WifiOff
} from "@/components/icons";
import React, { useEffect, useRef, useState } from "react";
import { ScanFace } from "../icons";
import { POKER_FACE_META } from "../../lib/pokerFace";
import { useGameStore } from "../../store/useGameStore";
import { PlayerPublicInfo, PokerFaceState, TableReaction } from "../../types";

export interface AttachableVideoTrack {
  attach(element: HTMLMediaElement): HTMLMediaElement;
  detach(element?: HTMLMediaElement): HTMLMediaElement | HTMLMediaElement[];
}

export type VideoTileScale = "lg" | "md" | "sm" | "lobby" | "dynamic";

interface VideoTileProps {
  player: PlayerPublicInfo;
  isSelf?: boolean;
  videoTrack?: AttachableVideoTrack | null;
  isMuted?: boolean;
  isLocallyMuted?: boolean;
  isSpeaking?: boolean;
  cameraLabel?: string;
  compact?: boolean;
  tileScale?: VideoTileScale;
  seatPlacement?: "top" | "left" | "right" | "self" | "lobby";
  bubblePlacement?: "top" | "bottom";
  hideCardCount?: boolean;
  turnProgress?: number; // 0..1 remaining fraction while player.isCurrentTurn is true
  turnSecondsRemaining?: number;
  turnResetKey?: string | number;
  reactions?: TableReaction[];
  pokerFace?: PokerFaceState | null;
  onVideoElementChange?: (el: HTMLVideoElement | null) => void;
  onSpotlight?: () => void;
  className?: string;
}

const TIMER_PATH_LENGTH = 100;

export function getPlayerInitials(username: string): string {
  const cleaned = (username || "P").trim();
  const parts = cleaned.split(/[\s_-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export const VideoTile: React.FC<VideoTileProps> = ({
  player,
  isSelf = false,
  videoTrack,
  isMuted = false,
  isLocallyMuted = false,
  isSpeaking = false,
  cameraLabel = "Camera Off",
  tileScale = "dynamic",
  seatPlacement,
  bubblePlacement,
  hideCardCount = false,
  turnProgress = 1,
  turnSecondsRemaining,
  turnResetKey,
  reactions = [],
  pokerFace = null,
  onVideoElementChange,
  onSpotlight,
  className = "",
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const chatBubble = useGameStore((s) => s.activeChatBubbles[player.id]);
  const closedJokerMode = useGameStore(
    (s) => s.gameState?.gameMode === "CLOSED_JOKER"
  );
  const showJokerSeenDot = closedJokerMode && player.jokerUnlocked === true;
  const isOffline = player.connectionStatus === "DISCONNECTED";
  const hasLiveVideo = Boolean(videoTrack && !isOffline);

  useEffect(() => {
    const node = videoRef.current;
    if (!node || !videoTrack || isOffline) {
      onVideoElementChange?.(null);
      return;
    }

    videoTrack.attach(node);
    onVideoElementChange?.(node);
    return () => {
      videoTrack.detach(node);
      onVideoElementChange?.(null);
    };
  }, [videoTrack, isOffline, onVideoElementChange]);

  const showTurnRing =
    player.isCurrentTurn && !player.hasDropped && !player.isEliminated;
  const clampedProgress = Math.max(0, Math.min(1, turnProgress));
  const dashOffset = TIMER_PATH_LENGTH * (1 - clampedProgress);
  const effectiveMuted = isMuted || isLocallyMuted;
  const showSpeaking = isSpeaking && !effectiveMuted;
  const initials = getPlayerInitials(player.username);
  const activePokerFaceMeta =
    hasLiveVideo && pokerFace?.vibe ? POKER_FACE_META[pokerFace.vibe] : null;

  // Snap SVG turn ring cleanly with `no-anim` whenever a new turn starts or timer resets upward
  // so stroke-dashoffset never rewinds backward.
  const prevTurnActiveRef = useRef<boolean>(showTurnRing);
  const prevProgressRef = useRef<number>(clampedProgress);
  const prevResetKeyRef = useRef<string | number | undefined>(turnResetKey);
  const [holdNoAnim, setHoldNoAnim] = useState<boolean>(false);

  const isFreshTurnReset =
    showTurnRing &&
    (!prevTurnActiveRef.current ||
      clampedProgress > prevProgressRef.current + 0.04 ||
      turnResetKey !== prevResetKeyRef.current);

  useEffect(() => {
    const didReset =
      showTurnRing &&
      (!prevTurnActiveRef.current ||
        clampedProgress > prevProgressRef.current + 0.04 ||
        turnResetKey !== prevResetKeyRef.current);

    prevTurnActiveRef.current = showTurnRing;
    prevProgressRef.current = clampedProgress;
    prevResetKeyRef.current = turnResetKey;

    if (!didReset) return;

    setHoldNoAnim(true);
    let raf2: number | null = null;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setHoldNoAnim(false);
      });
    });

    return () => {
      cancelAnimationFrame(raf1);
      if (raf2 !== null) cancelAnimationFrame(raf2);
    };
  }, [showTurnRing, clampedProgress, turnResetKey]);

  const suppressRingAnim = isFreshTurnReset || holdNoAnim;

  // Determine dynamic CSS custom-property class vs lobby full-width aspect class
  const resolvedPlacement =
    seatPlacement ?? (tileScale === "lobby" ? "lobby" : isSelf ? "self" : "top");

  const sizeClass =
    resolvedPlacement === "lobby" || tileScale === "lobby"
      ? "w-full aspect-[16/10]"
      : isSelf
      ? "royal-video-self"
      : `royal-video-opp ${
          resolvedPlacement === "left"
            ? "royal-video-left"
            : resolvedPlacement === "right"
            ? "royal-video-right"
            : "royal-video-top"
        }`;

  const resolvedBubblePlacement =
    bubblePlacement ?? (resolvedPlacement === "top" ? "bottom" : "top");

  return (
    <div
      onClick={!isSelf && onSpotlight ? onSpotlight : undefined}
      role={!isSelf && onSpotlight ? "button" : undefined}
      tabIndex={!isSelf && onSpotlight ? 0 : undefined}
      onKeyDown={
        !isSelf && onSpotlight
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSpotlight();
              }
            }
          : undefined
      }
      title={
        !isSelf && onSpotlight
          ? `Click to spotlight or mute ${player.username}`
          : undefined
      }
      className={`
        video-tile relative shrink-0 select-none
        ${sizeClass}
        ${showTurnRing ? "is-active-turn z-20" : "z-10"}
        ${!isSelf && onSpotlight ? "cursor-pointer" : ""}
        ${player.hasDropped || player.isEliminated ? "opacity-75" : ""}
        ${className}
      `}
    >
      {/* Floating 2-Line Chat Speech Bubble (above self/flank/lobby, below top-row so never clipped) */}
      {chatBubble && (
        <div
          key={chatBubble.id}
          className={`chat-bubble-pop pointer-events-none absolute left-1/2 z-50 w-max max-w-[175px] sm:max-w-[220px] px-2.5 py-1.5 rounded-xl bg-canvas/95 border border-brass-bright/80 text-[10px] sm:text-[11px] font-medium text-ink shadow-[0_8px_22px_rgba(0,0,0,0.75)] ${
            resolvedBubblePlacement === "bottom"
              ? "top-full mt-1.5"
              : "bottom-full mb-1.5"
          }`}
        >
          <p className="line-clamp-2 leading-snug break-words text-center">
            {chatBubble.text}
          </p>
          <span
            aria-hidden="true"
            className={`absolute left-1/2 -translate-x-1/2 w-2.5 h-2.5 rotate-45 bg-canvas/95 ${
              resolvedBubblePlacement === "bottom"
                ? "-top-1.5 border-l border-t border-brass-bright/80"
                : "-bottom-1.5 border-r border-b border-brass-bright/80"
            }`}
          />
        </div>
      )}

      {/* Floating reaction tokens rising from the sender tile */}
      {reactions.map((reaction) => (
        <div
          key={reaction.id}
          className="floating-token pointer-events-none absolute top-1/4 left-1/2 z-40 px-2 py-1 rounded-md bg-surface-2 border border-brass-deep text-[10px] sm:text-[11px] font-black uppercase tracking-[0.18em] text-brass-bright shadow-[0_4px_14px_rgba(0,0,0,0.55)]"
        >
          {reaction.emoji}
        </div>
      ))}

      {/* Precision Non-Scaling SVG Gold Turn Ring (pathLength="100", snaps cleanly with no-anim) */}
      {showTurnRing && (
        <svg
          className="turn-timer-svg"
          viewBox="0 0 180 116"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <rect
            x="2"
            y="2"
            width="176"
            height="112"
            rx="14"
            ry="14"
            pathLength={TIMER_PATH_LENGTH}
            vectorEffect="non-scaling-stroke"
            className={`turn-timer-rect ${suppressRingAnim ? "no-anim" : ""}`}
            strokeDasharray={TIMER_PATH_LENGTH}
            strokeDashoffset={dashOffset}
          />
        </svg>
      )}

      {/* Main LiveKit Video Frame */}
      <div className="video-feed-inner relative w-full h-full bg-[#0b101b]">
        {/* Real LiveKit Video Stream (mirrored for local user) OR Sleek Gold-Ringed Initials Avatar Fallback */}
        {hasLiveVideo ? (
          <video
            ref={videoRef}
            data-player-video-id={player.id}
            data-is-self={isSelf ? "true" : "false"}
            autoPlay
            playsInline
            muted={isSelf}
            className={`w-full h-full object-cover ${isSelf ? "scale-x-[-1]" : ""}`}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-canvas">
            <div className="tile-avatar w-9 h-9 sm:w-12 sm:h-12 mobile-landscape:w-6 mobile-landscape:h-6 rounded-full bg-surface-2 border-2 border-brass-deep/80 ring-2 ring-brass/25 shadow-[0_0_16px_rgba(0,0,0,0.45)] flex items-center justify-center">
              <span className="tile-initials font-display text-xs sm:text-sm mobile-landscape:text-[9px] font-bold tracking-wider text-brass-bright">
                {initials}
              </span>
            </div>
            <span className="hidden sm:block mobile-landscape:hidden text-[10px] text-ink-muted font-medium leading-tight mt-1">
              {isOffline ? "Offline" : cameraLabel}
            </span>
          </div>
        )}

        {/* TOP-LEFT OVERLAY: Amber Countdown Badge (18s) + Cards-in-Hand Badge */}
        <div className="tile-badges-tl absolute top-1.5 left-1.5 mobile-landscape:top-1 mobile-landscape:left-1 flex items-center gap-1 z-10 pointer-events-none">
          {showTurnRing && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-brass text-canvas text-[9px] sm:text-[10px] mobile-landscape:text-[8px] font-black font-mono leading-none shadow-md">
              <span className="w-1.5 h-1.5 rounded-full bg-sage-deep" />
              <span>
                {typeof turnSecondsRemaining === "number"
                  ? `${turnSecondsRemaining}s`
                  : isSelf
                  ? "TURN"
                  : "LIVE"}
              </span>
            </span>
          )}

          {!hideCardCount && (
            <span
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-canvas/80 border border-ink/15 text-brass-bright text-[9px] sm:text-[10px] mobile-landscape:text-[8px] font-mono font-bold leading-none"
              title={`${player.cardCount} cards in hand`}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true" className="w-2 h-3 sm:w-2.5 sm:h-3.5 opacity-90"><rect x="5" y="2.5" width="14" height="19" rx="2.4"/><path d="M9.5 9.5h5M9.5 13h3.5"/></svg>
              <span>{player.cardCount}</span>
            </span>
          )}
          {showJokerSeenDot && (
            <span
              className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-red-500 ring-1 ring-black/60 shadow-[0_0_6px_rgba(239,68,68,0.75)]"
              title="Saw Joker"
              aria-label="Saw Joker"
              role="img"
            />
          )}
        </div>

        {/* TOP-RIGHT OVERLAY: 3-Bar Emerald Speaking Equalizer (LiveKit isSpeaking) + Red Muted-Mic Icon */}
        <div className="tile-badges-tr absolute top-1.5 right-1.5 mobile-landscape:top-1 mobile-landscape:right-1 flex items-center gap-1 z-10 pointer-events-none">
          {showSpeaking ? (
            <div
              className="flex items-end gap-[2px] h-4 px-1.5 py-0.5 rounded-full bg-sage/90 shadow-[0_0_10px_rgba(16,185,129,0.65)]"
              title="Speaking"
            >
              <span className="w-[2px] h-2 bg-canvas rounded-full eq-bar-1" />
              <span className="w-[2px] h-2.5 bg-canvas rounded-full eq-bar-2" />
              <span className="w-[2px] h-2 bg-canvas rounded-full eq-bar-3" />
            </div>
          ) : isLocallyMuted ? (
            <span
              className="p-1 rounded-full bg-clay/95 border border-clay-bright/40 text-ink shadow"
              title="Muted by you"
            >
              <VolumeX className="w-2.5 h-2.5 sm:w-3 sm:h-3 mobile-landscape:w-2 mobile-landscape:h-2" />
            </span>
          ) : isMuted ? (
            <span
              className="p-1 rounded-full bg-clay/90 border border-clay-bright/35 text-ink shadow"
              title="Mic muted"
            >
              <MicOff className="w-2.5 h-2.5 sm:w-3 sm:h-3 mobile-landscape:w-2 mobile-landscape:h-2" />
            </span>
          ) : (
            <span
              className="w-2 h-2 rounded-full bg-sage shadow-[0_0_8px_#34d399]"
              title="Mic live"
            />
          )}
        </div>

        {/* LIVE POKER FACE VIBE PILL (only when camera is live & Poker Face is active; clear of top/bottom bars) */}
        {activePokerFaceMeta && (
          <div className="absolute bottom-[22px] sm:bottom-[24px] mobile-landscape:bottom-[18px] left-1.5 mobile-landscape:left-1 max-w-[calc(100%-12px)] z-10 pointer-events-none">
            <span
              className={`inline-flex items-center gap-1 max-w-full truncate px-1.5 py-0.5 rounded-full border text-[8px] sm:text-[9px] mobile-landscape:text-[7px] font-bold tracking-tight leading-none transition-all duration-300 ${activePokerFaceMeta.pillClass}`}
              title={`Live Poker Face: ${activePokerFaceMeta.label}`}
            >
              <ScanFace className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
              <span className="truncate">{activePokerFaceMeta.label}</span>
            </span>
          </div>
        )}

        {/* BOTTOM CORNERS: tiny floating name + points directly over the video (no opaque bar) */}
        <div className="pointer-events-none absolute inset-x-1.5 bottom-1 mobile-landscape:bottom-0.5 z-10 flex items-end justify-between gap-1.5 leading-none">
          <div className="flex items-center gap-1 min-w-0">
            <span className="truncate max-w-[68px] sm:max-w-[120px] mobile-landscape:max-w-[76px] text-[10px] sm:text-[11px] mobile-landscape:text-[9px] font-bold text-white tile-name-text">
              {player.username}
              {isSelf ? " (You)" : ""}
            </span>
            {player.isEliminated && (
              <span className="shrink-0 px-1 py-0.5 rounded bg-clay/95 text-ink text-[7px] sm:text-[8px] font-black uppercase tracking-wider leading-none">
                ELIMINATED
              </span>
            )}
            {!player.isEliminated && isOffline && (
              <span className="shrink-0 inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-clay-deep/90 text-ink text-[7px] sm:text-[8px] font-black uppercase tracking-wider leading-none">
                <WifiOff className="w-2 h-2" />
                <span>
                  OFFLINE
                  {typeof player.offlineTurnsMissed === "number" &&
                  player.offlineTurnsMissed > 0
                    ? ` ${Math.min(2, player.offlineTurnsMissed)}/2`
                    : ""}
                </span>
              </span>
            )}
            {!player.isEliminated && !isOffline && player.hasDropped && (
              <span className="shrink-0 px-1 py-0.5 rounded bg-brass-deep/95 text-brass-bright text-[7px] sm:text-[8px] font-black uppercase leading-none">
                DROPPED
              </span>
            )}
          </div>

          {!hideCardCount && (
            <span className="shrink-0 text-[10px] sm:text-[11px] mobile-landscape:text-[9px] font-mono font-bold text-brass-bright tile-name-text">
              {player.score} pts
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
