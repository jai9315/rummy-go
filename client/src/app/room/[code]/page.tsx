"use client";

import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Lock,
  Maximize2,
  RotateCw,
  X
} from "@/components/icons";
import { useParams, useRouter } from "next/navigation";
import BrandMark from "@/components/BrandMark";
import Skeleton from "@/components/Skeleton";
import React, { useEffect, useState } from "react";
import { Table } from "@/components/game/Table";
import { LobbyView } from "@/components/lobby/LobbyView";
import { VideoOverlay } from "@/components/video/VideoOverlay";
import { useMobileFullscreenLandscape } from "@/hooks/useMobileFullscreenLandscape";
import { useSocket } from "@/hooks/useSocket";
import { api, ApiError } from "@/lib/api";
import { useAuthStore } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { RoomInfo } from "@/types";

export default function RoomPage() {
  const params = useParams();
  const router = useRouter();
  const roomCode = ((params?.code as string) || "").toUpperCase();

  const { user, isAuthenticated, isLoading, initAuth, setUserSession } =
    useAuthStore();
  const {
    gameState,
    lobbyPlayers,
    error: socketError,
    kickedMessage,
    roomSettingsOverride,
    setError,
    resetGame,
  } = useGameStore();

  const [roomData, setRoomData] = useState<RoomInfo | null>(null);
  const [roomLoading, setRoomLoading] = useState<boolean>(true);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [isRoomNotFound, setIsRoomNotFound] = useState<boolean>(false);

  const [guestName, setGuestName] = useState("");
  const [roomPassword, setRoomPassword] = useState("");
  const [submittedPassword, setSubmittedPassword] = useState<string | undefined>(
    undefined
  );
  const [joiningGuest, setJoiningGuest] = useState(false);
  const [isDirectInvited, setIsDirectInvited] = useState(false);
  const [dismissedPortraitPrompt, setDismissedPortraitPrompt] = useState(false);

  const { isMobilePortrait, triggerFullscreenAndLandscape } =
    useMobileFullscreenLandscape({ autoTriggerOnFirstGesture: true });

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const search = new URLSearchParams(window.location.search);
      setIsDirectInvited(search.get("invited") === "1");
    }
  }, [roomCode]);

  // Fetch room metadata
  useEffect(() => {
    if (!roomCode) return;
    let cancelled = false;
    setRoomLoading(true);
    setRoomError(null);
    setIsRoomNotFound(false);

    api
      .getRoom(roomCode)
      .then((res) => {
        if (cancelled) return;
        setRoomData(res.room);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) {
          setIsRoomNotFound(true);
          setRoomError(err.message || "Room not found or code is invalid");
        } else if (err instanceof Error) {
          setRoomError(err.message || "Failed to load room");
        } else {
          setRoomError("Failed to load room");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setRoomLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [roomCode]);

  // Sync live host mode / pool target updates into roomData
  useEffect(() => {
    if (
      roomSettingsOverride &&
      roomSettingsOverride.roomCode === roomCode.toUpperCase()
    ) {
      setRoomData((prev) =>
        prev
          ? {
              ...prev,
              gameMode: roomSettingsOverride.gameMode,
              targetPoints: roomSettingsOverride.targetPoints,
              deckCount:
                roomSettingsOverride.deckCount ?? prev.deckCount,
            }
          : prev
      );
    }
  }, [roomSettingsOverride, roomCode]);

  const isRoomHost = Boolean(
    roomData?.host?.id && user?.id && roomData.host.id === user.id
  );
  const isInRoom = Boolean(
    gameState || lobbyPlayers.some((p) => p.userId === user?.id)
  );
  const canAutoJoin = Boolean(
    isAuthenticated &&
      !roomLoading &&
      !isRoomNotFound &&
      !kickedMessage &&
      (!roomData?.hasPassword ||
        isRoomHost ||
        isDirectInvited ||
        Boolean(submittedPassword))
  );

  // Initialize socket hook
  const {
    joinRoom,
    leaveRoom,
    kickPlayer,
    toggleReady,
    startGame,
    nextRound,
    restartMatch,
    returnToLobby,
    drawCard,
    discardCard,
    discardCards,
    callLeastCountShow,
    updateRoomSettings,
    declareGame,
    submitMelds,
    syncMelds,
    dropGame,
    sortHand,
    inviteFriend,
    sendChatMessage,
    sendReaction,
    sendPokerFaceUpdate,
  } = useSocket(roomCode, {
    autoJoin: canAutoJoin,
    password: submittedPassword,
  });

  // Guest Join Action for friends opening invite link directly
  const handleQuickGuestJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isRoomNotFound) return;
    setJoiningGuest(true);
    setRoomError(null);
    try {
      if (roomData?.hasPassword && roomPassword.trim()) {
        setSubmittedPassword(roomPassword.trim());
      }
      const res = await api.guestLogin({ displayName: guestName });
      setUserSession(res.user, res.token);
    } catch (err: unknown) {
      setRoomError(
        err instanceof Error ? err.message : "Failed to join as guest"
      );
    } finally {
      setJoiningGuest(false);
    }
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const pwd = roomPassword.trim();
    if (!pwd) {
      setError("Please enter the room password");
      return;
    }
    setError(null);
    setSubmittedPassword(pwd);
    joinRoom(pwd);
  };

  const handleExitRoom = () => {
    leaveRoom();
    resetGame();
    router.push("/");
  };

  const handleGoHome = () => {
    resetGame();
    router.push("/");
  };

  const combinedError = roomError || socketError;

  // If loading authentication or initial room metadata for an authenticated user
  if (isLoading || (isAuthenticated && roomLoading && !roomData && !isRoomNotFound)) {
    return (
      <div className="min-h-screen bg-canvas text-ink flex flex-col p-4 sm:p-6 gap-4" role="status" aria-label="Loading room">
        <div className="flex items-center justify-between">
          <Skeleton className="h-6 w-36" />
          <Skeleton className="h-8 w-24" />
        </div>
        <Skeleton className="flex-1 min-h-[420px] rounded-2xl" />
        <div className="flex items-center justify-center gap-3">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-14 rounded-full" />)}
        </div>
      </div>
    );
  }

  // If user is not yet authenticated, show 1-click guest name prompt for instant invite joining
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas p-4">
        <div className="w-full max-w-md rounded-3xl bg-surface/90 border border-brass-deep/30 p-6 sm:p-8 shadow-2xl">
          <div className="flex flex-col items-center text-center mb-6">
            <BrandMark className="h-9 w-13 mb-1" />
            <h2 className="text-2xl font-black text-ink">Join Dekko Table</h2>
            <p className="text-xs text-brass-bright font-mono mt-1 font-bold">
              Room Code: {roomCode}
            </p>
          </div>

          {combinedError && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-xl bg-clay/20 border border-clay/50 text-clay-bright text-xs font-semibold flex items-center justify-center gap-2 text-center"
            >
              <AlertCircle className="w-4 h-4 text-clay-bright shrink-0" />
              <span>{combinedError}</span>
            </div>
          )}

          <form onSubmit={handleQuickGuestJoin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-1.5">
                Enter Your Player Name
              </label>
              <input
                type="text"
                placeholder="e.g. AceOfHearts"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                maxLength={15}
                required
                disabled={isRoomNotFound || joiningGuest}
                className="w-full bg-canvas border border-line rounded-xl px-4 py-2.5 text-sm text-ink placeholder-ink-muted focus:outline-none focus:border-brass disabled:opacity-50 disabled:cursor-not-allowed"
              />
            </div>

            {roomData?.hasPassword && !isRoomNotFound && (
              <div>
                <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-1.5">
                  Room Password
                </label>
                <input
                  type="password"
                  placeholder="Enter table password"
                  value={roomPassword}
                  onChange={(e) => setRoomPassword(e.target.value)}
                  required
                  disabled={joiningGuest}
                  className="w-full bg-canvas border border-line rounded-xl px-4 py-2.5 text-sm text-ink placeholder-ink-muted focus:outline-none focus:border-brass disabled:opacity-50"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={joiningGuest || isRoomNotFound}
              className={`w-full py-3 rounded-xl font-black text-xs uppercase tracking-wider transition flex items-center justify-center gap-2 ${
                isRoomNotFound
                  ? "bg-surface-2 text-ink-muted border border-line-strong cursor-not-allowed"
                  : "bg-brass hover:bg-brass-bright text-canvas shadow-lg shadow-black/45"
              }`}
            >
              <span>
                {isRoomNotFound
                  ? "Room Not Found"
                  : joiningGuest
                  ? "Entering Room..."
                  : "Join Table Now"}
              </span>
              {!isRoomNotFound && <ArrowRight className="w-4 h-4" />}
            </button>

            {isRoomNotFound && (
              <button
                type="button"
                onClick={handleGoHome}
                className="w-full py-2.5 rounded-xl bg-surface-2 hover:bg-surface-3 text-ink text-xs font-bold uppercase tracking-wider transition flex items-center justify-center gap-2"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Home</span>
              </button>
            )}
          </form>
        </div>
      </div>
    );
  }

  // Authenticated user kicked by host
  if (kickedMessage) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas text-ink p-4">
        <div className="w-full max-w-md rounded-3xl bg-surface border border-clay/40 p-6 sm:p-8 text-center shadow-2xl">
          <div className="w-12 h-12 rounded-full bg-clay/20 border border-clay/40 text-clay-bright flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-black text-ink mb-2">Removed from Room</h2>
          <p className="text-xs text-clay-bright mb-6">{kickedMessage}</p>
          <button
            onClick={handleGoHome}
            className="w-full py-2.5 rounded-xl bg-brass hover:bg-brass text-canvas font-black text-xs uppercase tracking-wider transition flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </button>
        </div>
      </div>
    );
  }

  // Authenticated user landed on a non-existent room (404)
  if (isRoomNotFound) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas text-ink p-4">
        <div className="w-full max-w-md rounded-3xl bg-surface border border-clay/40 p-6 sm:p-8 text-center shadow-2xl">
          <div className="w-12 h-12 rounded-full bg-clay/20 border border-clay/40 text-clay-bright flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-black text-ink mb-2">Room Not Found</h2>
          <p className="text-xs text-clay-bright mb-6">
            {combinedError || `Room ${roomCode} does not exist.`}
          </p>
          <button
            onClick={handleGoHome}
            className="w-full py-2.5 rounded-xl bg-brass hover:bg-brass text-canvas font-black text-xs uppercase tracking-wider transition flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </button>
        </div>
      </div>
    );
  }

  // Authenticated user joining a password-protected room (non-host, not yet joined, not directly invited)
  if (roomData?.hasPassword && !isRoomHost && !isInRoom && !isDirectInvited) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas text-ink p-4">
        <div className="w-full max-w-md rounded-3xl bg-surface border border-brass-deep/40 p-6 sm:p-8 shadow-2xl">
          <div className="flex flex-col items-center text-center mb-6">
            <div className="w-12 h-12 rounded-full bg-brass/20 border border-brass-deep/40 text-brass-bright flex items-center justify-center mb-3">
              <Lock className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-black text-ink">Password Required</h2>
            <p className="text-xs text-ink-muted mt-1">
              {roomData.roomName} ({roomCode}) is protected by a room password.
            </p>
          </div>

          {combinedError && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-xl bg-clay/20 border border-clay/50 text-clay-bright text-xs font-semibold flex items-center justify-center gap-2 text-center"
            >
              <AlertCircle className="w-4 h-4 text-clay-bright shrink-0" />
              <span>{combinedError}</span>
            </div>
          )}

          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <input
              type="password"
              placeholder="Enter room password"
              value={roomPassword}
              onChange={(e) => setRoomPassword(e.target.value)}
              required
              className="w-full bg-canvas border border-line rounded-xl px-4 py-2.5 text-sm text-ink placeholder-ink-muted focus:outline-none focus:border-brass"
            />
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-brass hover:bg-brass-bright text-canvas font-black text-xs uppercase tracking-wider transition flex items-center justify-center gap-2"
            >
              <span>Unlock & Join Room</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleGoHome}
              className="w-full py-2 rounded-xl bg-surface-2 hover:bg-surface-3 text-ink text-xs font-semibold transition"
            >
              Cancel
            </button>
          </form>
        </div>
      </div>
    );
  }

  const isActiveGameView = Boolean(
    gameState &&
      (gameState.status === "TOSS" ||
        gameState.status === "PLAYING" ||
        gameState.status === "DEALING" ||
        gameState.status === "SHOW" ||
        gameState.status === "DECLARED" ||
        gameState.status === "ROUND_END" ||
        gameState.status === "GAME_OVER")
  );

  // Persistent LiveKit VideoOverlay stays mounted across WAITING, TOSS, PLAYING, ROUND_END, GAME_OVER & RESTART_MATCH
  return (
    <VideoOverlay roomCode={roomCode}>
      {/* Subtle one-tap Rotate & Fullscreen prompt when entering a room in mobile portrait mode */}
      {!isActiveGameView && isMobilePortrait && !dismissedPortraitPrompt && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-surface/95 border border-brass/45 px-3.5 py-2.5 shadow-2xl flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-brass/20 border border-brass/40 text-brass-bright flex items-center justify-center shrink-0">
              <RotateCw className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold text-ink leading-tight truncate">
                Best played in Landscape
              </div>
              <div className="text-[10px] text-ink-muted truncate">
                Tap for fullscreen table view
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void triggerFullscreenAndLandscape()}
              className="px-2.5 py-1.5 rounded-xl bg-brass text-canvas text-[10px] font-black uppercase tracking-wider flex items-center gap-1 shadow"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Rotate &amp; Fullscreen</span>
            </button>
            <button
              type="button"
              onClick={() => setDismissedPortraitPrompt(true)}
              aria-label="Dismiss rotate prompt"
              className="p-1 rounded-lg text-ink-muted hover:text-ink hover:bg-ink/10 transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {isActiveGameView ? (
        <div className="h-[100dvh] w-full overflow-hidden">
          <Table
            roomCode={roomCode}
            onDraw={drawCard}
            onDiscard={discardCard}
            onDiscardCards={discardCards}
            onCallShow={callLeastCountShow}
            onDeclare={declareGame}
            onSubmitMelds={submitMelds}
            onSyncMelds={syncMelds}
            onNextRound={nextRound}
            onRestartMatch={restartMatch}
            onReturnToLobby={returnToLobby}
            onDrop={dropGame}
            onSort={sortHand}
            onSendChat={sendChatMessage}
            onSendReaction={sendReaction}
            onSendPokerFace={sendPokerFaceUpdate}
            onExit={handleExitRoom}
          />
        </div>
      ) : (
        <div className="min-h-screen bg-canvas text-ink flex flex-col items-center justify-center">
          <LobbyView
            roomCode={roomCode}
            roomData={roomData}
            roomError={roomError}
            onToggleReady={toggleReady}
            onStartGame={startGame}
            onUpdateRoomSettings={updateRoomSettings}
            onKickPlayer={kickPlayer}
            onInviteFriend={inviteFriend}
            onLeaveRoom={handleExitRoom}
          />
        </div>
      )}
    </VideoOverlay>
  );
}
