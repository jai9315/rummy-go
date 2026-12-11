"use client";

import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Lock,
  LogOut,
  Mic,
  MicOff,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Share2,
  UserCheck,
  UserPlus,
  Users,
  Video,
  VideoOff,
  X
} from "@/components/icons";
import React, { useEffect, useMemo, useState } from "react";
import Skeleton from "../Skeleton";
import { useLiveKitMedia } from "@/components/video/VideoOverlay";
import { getPlayerInitials, VideoTile } from "@/components/video/VideoTile";
import {
  DECK_CARD_COUNTS,
  formatModeShortLabel,
  formatTableModeSubtitle,
  GAME_MODE_OPTIONS,
  getDeckCountForPlayerCount,
  getMinDeckCount,
} from "../../lib/gameModes";
import { useAuthStore } from "../../store/useAuthStore";
import { useFriendsStore } from "../../store/useFriendsStore";
import { useGameStore } from "../../store/useGameStore";
import { useVideoStore } from "../../store/useVideoStore";
import { GameMode, PlayerPublicInfo, RoomInfo } from "../../types";

interface LobbyViewProps {
  roomCode: string;
  roomData: RoomInfo | null;
  roomError?: string | null;
  onToggleReady: () => void;
  onStartGame: () => void;
  onUpdateRoomSettings?: (settings: {
    gameMode?: GameMode;
    targetPoints?: number;
    deckCount?: number;
  }) => void;
  onKickPlayer: (targetUserId: string) => void;
  onInviteFriend: (friendId: string, roomCode: string) => void;
  onLeaveRoom: () => void;
}

export const LobbyView: React.FC<LobbyViewProps> = ({
  roomCode,
  roomData,
  roomError,
  onToggleReady,
  onStartGame,
  onUpdateRoomSettings,
  onKickPlayer,
  onInviteFriend,
  onLeaveRoom,
}) => {
  const user = useAuthStore((s) => s.user);
  const lobbyPlayers = useGameStore((s) => s.lobbyPlayers);
  const isLobbySynced = useGameStore((s) => s.isLobbySynced);
  const socketError = useGameStore((s) => s.error);
  const { isConnected: isVideoConnected, getPlayerMedia } = useLiveKitMedia();
  const {
    isCameraOff,
    isMicMuted,
    toggleCamera,
    toggleMic,
    videoStatusLabel,
    connectionError,
    requestRetry,
  } = useVideoStore();
  const isCameraOn = !isCameraOff;
  const isMicOn = !isMicMuted;

  const {
    friends,
    pendingRequests,
    outgoingRequests,
    loading: loadingFriends,
    fetchFriends,
    sendFriendRequest,
    respondFriendRequest,
  } = useFriendsStore();

  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showQR, setShowQR] = useState(false);
  const [showInviteFriends, setShowInviteFriends] = useState(false);
  const [invitedFriendIds, setInvitedFriendIds] = useState<Record<string, boolean>>({});
  const [quickAddUsername, setQuickAddUsername] = useState("");
  const [quickAddBusy, setQuickAddBusy] = useState(false);
  const [tileBusyIds, setTileBusyIds] = useState<Record<string, boolean>>({});
  const [socialNotice, setSocialNotice] = useState<{
    text: string;
    tone: "ok" | "err";
  } | null>(null);

  const showSocialToast = (text: string, tone: "ok" | "err" = "ok") => {
    setSocialNotice({ text, tone });
    setTimeout(() => setSocialNotice(null), 3500);
  };

  useEffect(() => {
    if (user?.id) {
      void fetchFriends();
    }
  }, [user?.id, fetchFriends]);

  useEffect(() => {
    if (showInviteFriends && user?.id) {
      void fetchFriends();
    }
  }, [showInviteFriends, user?.id, fetchFriends]);

  const acceptedFriendIds = useMemo(() => {
    const set = new Set<string>();
    for (const f of friends) {
      if (f.friendUser?.id) set.add(f.friendUser.id);
    }
    return set;
  }, [friends]);

  const outgoingTargetIds = useMemo(() => {
    const set = new Set<string>();
    for (const req of outgoingRequests) {
      const targetId = req.receiver?.id ?? req.addressee?.id;
      if (targetId) set.add(targetId);
    }
    return set;
  }, [outgoingRequests]);

  const incomingRequestBySenderId = useMemo(() => {
    const map = new Map<string, string>();
    for (const req of pendingRequests) {
      const senderId = req.sender?.id ?? req.requester?.id;
      if (senderId) map.set(senderId, req.id);
    }
    return map;
  }, [pendingRequests]);

  const onlineFriendsCount = friends.filter((f) => f.isOnline).length;
  const roomIsFull = lobbyPlayers.length >= (roomData?.maxPlayers || 12);

  const handleSendInvite = (friendId: string) => {
    onInviteFriend(friendId, roomCode);
    setInvitedFriendIds((prev) => ({ ...prev, [friendId]: true }));
    setTimeout(() => {
      setInvitedFriendIds((prev) => {
        const next = { ...prev };
        delete next[friendId];
        return next;
      });
    }, 6000);
  };

  const handleQuickAddByUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickAddUsername.trim();
    if (!trimmed) return;
    setQuickAddBusy(true);
    try {
      await sendFriendRequest({ username: trimmed });
      setQuickAddUsername("");
      showSocialToast(`Friend request sent to ${trimmed}!`, "ok");
    } catch (err: unknown) {
      showSocialToast(
        err instanceof Error ? err.message : "Failed to send friend request",
        "err"
      );
    } finally {
      setQuickAddBusy(false);
    }
  };

  const handleAddTileFriend = async (targetUserId: string, username: string) => {
    setTileBusyIds((prev) => ({ ...prev, [targetUserId]: true }));
    try {
      await sendFriendRequest({ targetUserId });
      showSocialToast(`Friend request sent to ${username}!`, "ok");
    } catch (err: unknown) {
      showSocialToast(
        err instanceof Error ? err.message : "Failed to add friend",
        "err"
      );
    } finally {
      setTileBusyIds((prev) => {
        const next = { ...prev };
        delete next[targetUserId];
        return next;
      });
    }
  };

  const handleAcceptTileFriend = async (
    requestId: string,
    targetUserId: string,
    username: string
  ) => {
    setTileBusyIds((prev) => ({ ...prev, [targetUserId]: true }));
    try {
      await respondFriendRequest(requestId, "ACCEPT");
      showSocialToast(`You and ${username} are now friends!`, "ok");
    } catch (err: unknown) {
      showSocialToast(
        err instanceof Error ? err.message : "Failed to accept request",
        "err"
      );
    } finally {
      setTileBusyIds((prev) => {
        const next = { ...prev };
        delete next[targetUserId];
        return next;
      });
    }
  };

  const inviteUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/room/${roomCode}`
      : `http://localhost:3000/room/${roomCode}`;

  const poolTarget = roomData?.targetPoints ?? 101;
  const activeGameMode: GameMode = roomData?.gameMode ?? "POOL_RUMMY";
  const activeModeSubtitle = formatTableModeSubtitle(activeGameMode, poolTarget);
  const seatedCount = Math.max(2, lobbyPlayers.length || 2);
  const activeDeckCount =
    roomData?.deckCount ??
    getDeckCountForPlayerCount(roomData?.maxPlayers ?? 6);
  const minFeasibleDecks = getMinDeckCount(activeGameMode, seatedCount);

  const currentPlayer = lobbyPlayers.find((p) => p.userId === user?.id);
  const isHost = Boolean(currentPlayer?.isHost);
  const canStart =
    isHost &&
    lobbyPlayers.length >= 2 &&
    lobbyPlayers.every((p) => p.isReady);

  const displayedError = roomError || socketError;

  const copyCodeToClipboard = () => {
    navigator.clipboard?.writeText(roomCode).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  // Part 2 Item 8: One-tap native Share Invite with clipboard fallback
  const handleOneTapShare = async () => {
    const shareText = `Join my Dekko table (${activeModeSubtitle}) with live video! Room Code: ${roomCode}`;
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({
          title: `Dekko: Room ${roomCode}`,
          text: shareText,
          url: inviteUrl,
        });
        setShareFeedback("Shared!");
        setTimeout(() => setShareFeedback(null), 2200);
        return;
      }
    } catch (err: unknown) {
      // If user dismissed native share sheet, don't overwrite clipboard silently
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
    }

    try {
      await navigator.clipboard.writeText(`${shareText}\n${inviteUrl}`);
      setShareFeedback("Invite Copied!");
      setTimeout(() => setShareFeedback(null), 2200);
    } catch {
      setShareFeedback("Copy Code Above");
      setTimeout(() => setShareFeedback(null), 2200);
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col items-center p-4 sm:p-6">
      {/* Visible Error Banner for both roomError and socket/gameStore error */}
      {displayedError && (
        <div
          role="alert"
          className="w-full mb-4 p-3.5 rounded-2xl bg-clay/20 border border-clay/50 text-clay-bright text-xs font-semibold flex items-center justify-center gap-2 shadow-lg"
        >
          <AlertCircle className="w-4 h-4 text-clay-bright shrink-0" />
          <span>{displayedError}</span>
        </div>
      )}

      {/* Lobby Header */}
      <div className="w-full flex flex-col gap-3 p-4 sm:p-5 rounded-2xl bg-surface/85 border border-brass-deep/30 shadow-2xl mb-6">
        <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <span className="text-xs font-bold text-brass-bright uppercase tracking-wider">
                Private Table Lobby
              </span>
              <span className="bg-brass/20 text-brass-bright text-[10px] font-black px-2 py-0.5 rounded-full border border-brass/40">
                {formatModeShortLabel(activeGameMode)}
              </span>
              <span className="bg-sage/20 text-sage-bright text-[10px] font-bold px-2 py-0.5 rounded-full border border-sage/35">
                Pool {poolTarget} Points
              </span>
              <span className="bg-brass/15 text-brass-bright text-[10px] font-bold px-2 py-0.5 rounded-full border border-brass-deep/35">
                {activeDeckCount} Deck{activeDeckCount === 1 ? "" : "s"}
              </span>
              {isVideoConnected ? (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-sage/15 text-sage-bright border-sage/40">
                  ● Live Video Ready
                </span>
              ) : (
                <span
                  className="inline-flex items-center gap-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full border bg-surface-2 text-ink-muted border-line-strong"
                  title={connectionError ?? videoStatusLabel}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-steel animate-pulse" />
                  <span>{videoStatusLabel || "Connecting Video..."}</span>
                  <button
                    type="button"
                    onClick={requestRetry}
                    className="inline-flex items-center gap-1 ml-0.5 pl-1.5 border-l border-line-strong text-brass-bright hover:text-ink transition"
                    title={connectionError ? `${connectionError} — click to retry` : "Retry Video"}
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Retry Video</span>
                  </button>
                </span>
              )}
              {roomData?.hasPassword && (
                <span className="bg-brass/20 text-brass-bright text-[10px] font-bold px-2 py-0.5 rounded-full border border-brass-deep/30 flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  <span>Protected</span>
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-ink tracking-wide">
              {roomData?.roomName || `Dekko Table ${roomCode}`}
            </h1>
            <p className="text-xs text-ink-muted mt-0.5">
              Dekko • {activeModeSubtitle} • {activeDeckCount} Deck
              {activeDeckCount === 1 ? "" : "s"} •{" "}
              {(roomData?.maxPlayers || 12) <= 2
                ? "2 Players"
                : `${roomData?.maxPlayers || 12} Players`}{" "}
              • {roomData?.turnTimeLimitSeconds ?? 30}s Turn
            </p>
          </div>

          {/* Room Code & One-Tap Invite Controls */}
          <div className="flex items-center gap-2 flex-wrap justify-center">
          <div className="flex items-center gap-2 bg-canvas px-3 py-1.5 rounded-xl border border-line">
            <span className="text-xs text-ink-muted font-medium">Code:</span>
            <strong className="text-brass-bright font-mono tracking-widest text-sm font-black">
              {roomCode}
            </strong>
            <button
              onClick={copyCodeToClipboard}
              className="text-ink-muted hover:text-ink transition p-1"
              title="Copy Room Code"
            >
              {copiedCode ? (
                <Check className="w-4 h-4 text-sage-bright" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={handleOneTapShare}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brass hover:opacity-90 text-canvas text-xs font-black uppercase tracking-wider shadow-lg shadow-black/45 transition"
            title="Share invite link & room code"
          >
            {shareFeedback ? (
              <Check className="w-4 h-4" />
            ) : (
              <Share2 className="w-4 h-4" />
            )}
            <span>{shareFeedback || "Share Invite"}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowInviteFriends((prev) => !prev)}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold border transition ${
              showInviteFriends
                ? "bg-sage text-canvas border-sage shadow-lg shadow-black/25"
                : "bg-surface-2 hover:bg-surface-3 text-sage-bright border-sage/45"
            }`}
            title="Expand + Invite Online Friends"
          >
            <Plus className="w-3.5 h-3.5 stroke-[3]" />
            <span>Invite Friends</span>
            {onlineFriendsCount > 0 && (
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                  showInviteFriends
                    ? "bg-canvas/20 text-canvas"
                    : "bg-sage/20 text-sage-bright border border-sage/40"
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-sage" />
                {onlineFriendsCount}
              </span>
            )}
            {showInviteFriends ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          {roomData?.qrCode && (
            <button
              onClick={() => setShowQR(!showQR)}
              className="p-2 rounded-xl bg-surface-2 hover:bg-surface-3 text-brass-bright border border-line-strong transition"
              title="Scan QR Code"
            >
              <QrCode className="w-4 h-4" />
            </button>
          )}

          <button
            onClick={onLeaveRoom}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface hover:bg-red-950 text-xs font-semibold text-ink hover:text-clay-bright border border-line-strong hover:border-clay/40 transition"
            title="Leave Room"
          >
            <LogOut className="w-4 h-4" />
            <span>Leave</span>
          </button>
        </div>
        </div>

        {/* Host Mode & Pool Target Selector Bar */}
        <div className="w-full pt-3 border-t border-ink/10 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted mr-1">
              Game Mode:
            </span>
            {GAME_MODE_OPTIONS.map((opt) => {
              const selected = activeGameMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!isHost || !onUpdateRoomSettings}
                  onClick={() => onUpdateRoomSettings?.({ gameMode: opt.id })}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition ${
                    selected
                      ? "bg-brass text-canvas border-brass shadow"
                      : isHost
                      ? "bg-canvas/80 text-ink border-line hover:border-brass/50 hover:text-ink"
                      : "bg-canvas/40 text-ink-muted border-line/60 cursor-default"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted mr-1">
              Pool Target:
            </span>
            {([101, 201] as const).map((pts) => {
              const selected = poolTarget === pts;
              return (
                <button
                  key={pts}
                  type="button"
                  disabled={!isHost || !onUpdateRoomSettings}
                  onClick={() => onUpdateRoomSettings?.({ targetPoints: pts })}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition ${
                    selected
                      ? "bg-sage text-canvas border-sage-bright/70 shadow"
                      : isHost
                      ? "bg-canvas/80 text-ink border-line hover:border-sage/50 hover:text-ink"
                      : "bg-canvas/40 text-ink-muted border-line/60 cursor-default"
                  }`}
                >
                  {pts} Points
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted mr-1">
              Decks:
            </span>
            {([1, 2, 3, 4, 5, 6] as const).map((num) => {
              const selected = activeDeckCount === num;
              const impossible = num < minFeasibleDecks;
              const disabled =
                !isHost || !onUpdateRoomSettings || impossible;
              return (
                <button
                  key={num}
                  type="button"
                  disabled={disabled}
                  title={
                    impossible
                      ? `Cannot deal ${seatedCount} seated players — at least ${minFeasibleDecks} deck${minFeasibleDecks > 1 ? "s" : ""} required`
                      : `${num} standard 53-card deck${num > 1 ? "s" : ""} (${DECK_CARD_COUNTS[num]} cards)`
                  }
                  aria-pressed={selected}
                  onClick={() => onUpdateRoomSettings?.({ deckCount: num })}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition ${
                    selected
                      ? "bg-brass text-canvas border-brass shadow"
                      : impossible
                      ? "bg-canvas/40 text-ink-muted/50 border-line/60 cursor-not-allowed"
                      : isHost
                      ? "bg-canvas/80 text-ink border-line hover:border-brass/50 hover:text-ink"
                      : "bg-canvas/40 text-ink-muted border-line/60 cursor-default"
                  }`}
                >
                  {num} Deck{num > 1 ? "s" : ""}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Social feedback toast banner */}
      {socialNotice && (
        <div
          className={`w-full mb-4 px-4 py-2.5 rounded-xl text-xs font-semibold border flex items-center justify-center gap-2 ${
            socialNotice.tone === "ok"
              ? "bg-sage/15 border-sage/40 text-sage-bright"
              : "bg-clay/15 border-clay/40 text-clay-bright"
          }`}
        >
          <span>{socialNotice.text}</span>
        </div>
      )}

      {/* Waiting Room + Invite Online Friends Collapsible Extension */}
      {showInviteFriends && (
        <div className="w-full mb-5 p-4 rounded-2xl bg-surface-2 border border-sage/35 shadow-2xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-black text-sage-bright uppercase tracking-wider flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 stroke-[3]" />
                <span>Invite Online Friends (No Room Code Needed)</span>
              </h3>
              <p className="text-[11px] text-ink-muted mt-0.5">
                One-click direct invite pops up instantly on your friend&apos;s screen.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void fetchFriends()}
              className="px-2.5 py-1 rounded-lg bg-surface-2 hover:bg-surface-3 text-[11px] font-semibold text-ink border border-line-strong transition"
            >
              {loadingFriends ? "Refreshing..." : "Refresh"}
            </button>
          </div>

          {/* Quick Add Friend by Username inside the + extension */}
          <form
            onSubmit={handleQuickAddByUsername}
            className="flex flex-col sm:flex-row gap-2 p-2.5 rounded-xl bg-black/30 border border-ink/10"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-muted" />
              <input
                type="text"
                value={quickAddUsername}
                onChange={(e) => setQuickAddUsername(e.target.value)}
                placeholder="Add new friend by username..."
                className="w-full bg-canvas border border-line rounded-lg pl-8 pr-3 py-1.5 text-xs text-ink placeholder-ink-muted focus:outline-none focus:border-brass"
              />
            </div>
            <button
              type="submit"
              disabled={quickAddBusy || !quickAddUsername.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-brass hover:opacity-90 text-canvas text-xs font-black disabled:opacity-50 transition"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{quickAddBusy ? "Sending..." : "+ Add Friend"}</span>
            </button>
          </form>

          {/* Online & Offline Friends List */}
          {friends.length === 0 ? (
            <p className="text-xs text-ink-muted py-3 text-center">
              No accepted friends yet. Add someone by username above or tap <strong className="text-brass-bright">+</strong> on any player tile below!
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
              {[...friends]
                .sort((a, b) => Number(b.isOnline) - Number(a.isOnline))
                .map((f) => {
                  const friendUser = f.friendUser;
                  if (!friendUser) return null;
                  const alreadyInRoom = lobbyPlayers.some(
                    (p) => p.userId === friendUser.id
                  );
                  const alreadyInvited = Boolean(invitedFriendIds[friendUser.id]);

                  return (
                    <div
                      key={f.id}
                      className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border ${
                        f.isOnline
                          ? "bg-surface-2/30 border-sage/25"
                          : "bg-canvas/80 border-line/80"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-brass-deep/50 bg-surface text-[10px] font-bold text-brass-bright">
                          {getPlayerInitials(friendUser.username)}
                          {f.isOnline ? (
                            <span className="absolute -bottom-0.5 -right-0.5 flex h-2.5 w-2.5">
                              
                              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-sage border border-line" />
                            </span>
                          ) : (
                            <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-surface-3 border border-line" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-ink truncate">
                            {friendUser.username}
                          </div>
                          <span
                            className={`text-[10px] font-semibold ${
                              f.isOnline ? "text-sage-bright" : "text-ink-muted"
                            }`}
                          >
                            {alreadyInRoom
                              ? "Already at table"
                              : f.isOnline
                              ? f.inRoomCode
                                ? `Online • In #${f.inRoomCode}`
                                : "Online"
                              : "Offline"}
                          </span>
                        </div>
                      </div>

                      {alreadyInRoom ? (
                        <span className="px-2.5 py-1 rounded-lg bg-sage/15 text-sage-bright border border-sage/30 text-[10px] font-bold shrink-0">
                          Seated
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={!f.isOnline || alreadyInvited || roomIsFull}
                          onClick={() => handleSendInvite(friendUser.id)}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold flex items-center gap-1 shrink-0 transition ${
                            alreadyInvited
                              ? "bg-sage/20 text-sage-bright border border-sage/50"
                              : f.isOnline && !roomIsFull
                              ? "bg-sage hover:opacity-90 text-canvas shadow-sm"
                              : "bg-surface text-ink-muted border border-line cursor-not-allowed"
                          }`}
                        >
                          {alreadyInvited ? (
                            <>
                              <Check className="w-3 h-3 stroke-[3]" />
                              <span>Invited</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3 h-3 stroke-[3]" />
                              <span>Add to Room</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {/* QR Code Modal Overlay */}
      {showQR && roomData?.qrCode && (
        <div className="mb-5 p-4 rounded-2xl bg-canvas border border-brass-deep/40 flex flex-col items-center">
          <h3 className="text-xs font-bold text-brass-bright uppercase tracking-wider mb-2">
            Scan to Join on Mobile
          </h3>
          <div className="p-3 bg-[#FAF7EF] rounded-md border border-line-strong shadow-lg">
            <img src={roomData.qrCode} alt="Room QR Code" className="w-44 h-44" />
          </div>
          <button
            onClick={() => setShowQR(false)}
            className="text-xs text-ink-muted hover:text-ink mt-3 underline"
          >
            Hide QR Code
          </button>
        </div>
      )}

      {/* Virtual Lobby Table with Persistent LiveKit Video Tiles */}
      <div className="w-full relative min-h-[380px] rounded-2xl bg-felt-center border-4 border-brass-deep/60 shadow-2xl p-4 sm:p-6 flex flex-col items-center justify-between">
        {!isLobbySynced && lobbyPlayers.length === 0 && !displayedError ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-4 py-14 w-full" role="status" aria-label="Seating you at the table">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 w-full max-w-lg">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex flex-col items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-4">
                  <Skeleton className="h-12 w-12 sm:h-14 sm:w-14 rounded-full" />
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="h-2.5 w-10" />
                </div>
              ))}
            </div>
            <p className="text-xs text-ink-muted">
              Seating you at Table #{roomCode}. Syncing seats and video.
            </p>
          </div>
        ) : (
          <>
            <div className="w-full flex items-center justify-between gap-3 mb-4 flex-wrap">
              <span className="text-xs font-bold text-sage-bright/90 uppercase tracking-widest flex items-center gap-1.5">
                <Users className="w-4 h-4 text-brass-bright" />
                <span>
                  Seated ({lobbyPlayers.length} / {roomData?.maxPlayers || 12})
                </span>
              </span>

          {/* Persistent Waiting-Room Mic & Camera Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMic}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                isMicOn
                  ? "bg-sage/25 text-sage-bright border-sage/45 hover:bg-sage/35"
                  : "bg-clay/25 text-clay-bright border-red-400/45 hover:bg-clay/35"
              }`}
              title={isMicOn ? "Mute Microphone" : "Unmute Microphone"}
            >
              {isMicOn ? (
                <Mic className="w-3.5 h-3.5" />
              ) : (
                <MicOff className="w-3.5 h-3.5" />
              )}
              <span>{isMicOn ? "Mic On" : "Mic Off"}</span>
            </button>

            <button
              type="button"
              onClick={toggleCamera}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                isCameraOn
                  ? "bg-sage/25 text-sage-bright border-sage/45 hover:bg-sage/35"
                  : "bg-surface/80 text-ink border-line-strong hover:bg-surface-2"
              }`}
              title={isCameraOn ? "Turn Camera Off" : "Turn Camera On"}
            >
              {isCameraOn ? (
                <Video className="w-3.5 h-3.5" />
              ) : (
                <VideoOff className="w-3.5 h-3.5" />
              )}
              <span>{isCameraOn ? "Cam On" : "Cam Off"}</span>
            </button>
          </div>
        </div>

        {/* Live Video Seats Grid (12 seats: 3 rows of 4 / 2 rows of 6 on desktop; 9-10 seat tables kept compact) */}
        <div
          className={`w-full grid my-auto ${
            (roomData?.maxPlayers || 12) > 8
              ? "grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 sm:gap-3"
              : (roomData?.maxPlayers || 12) > 6
              ? "grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-3"
              : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
          }`}
        >
          {Array.from({ length: roomData?.maxPlayers || 12 }).map((_, idx) => {
            const seatNum = idx + 1;
            const player = lobbyPlayers.find((p) => p.seatNumber === seatNum);
            const canKick = isHost && player && player.userId !== user?.id;

            if (!player) {
              return (
                <button
                  key={seatNum}
                  type="button"
                  onClick={() => setShowInviteFriends(true)}
                  className="group aspect-[16/10] rounded-2xl border border-dashed border-sage/35 hover:border-brass/60 bg-surface-2/35 hover:bg-surface-2/55 flex flex-col items-center justify-center gap-1 text-sage-bright/55 hover:text-brass-bright transition"
                  title="Click to invite an online friend to this seat"
                >
                  <span className="w-8 h-8 rounded-full border border-sage/35 group-hover:border-brass/70 group-hover:bg-brass/15 flex items-center justify-center transition">
                    <Plus className="w-4 h-4" />
                  </span>
                  <span className="text-xs font-bold uppercase tracking-wider">
                    Seat #{seatNum}
                  </span>
                  <span className="text-[10px]">
                    {onlineFriendsCount > 0
                      ? `+ Invite online friend (${onlineFriendsCount})`
                      : "Waiting for player..."}
                  </span>
                </button>
              );
            }

            const isSelf = player.userId === user?.id;
            const media = getPlayerMedia(player.userId, isSelf);
            const tilePlayer: PlayerPublicInfo = {
              id: player.userId,
              username: player.username,
              profileImage: player.profileImage || "",
              seatNumber: player.seatNumber,
              cardCount: 0,
              isCurrentTurn: false,
              isReady: player.isReady,
              connectionStatus: player.connectionStatus,
              hasDropped: false,
              score: 0,
            };

            return (
              <div
                key={seatNum}
                className="relative flex flex-col gap-2 p-2.5 rounded-2xl bg-canvas/80 border border-brass-deep/45 shadow-xl"
              >
                {/* Host Kick Button (WAITING lobby */}
                {canKick && (
                  <button
                    type="button"
                    onClick={() => onKickPlayer(player.userId)}
                    className="absolute top-3.5 right-3.5 z-30 w-6 h-6 rounded-full bg-clay/90 hover:bg-clay text-ink flex items-center justify-center shadow-lg border border-red-300/40 transition"
                    title={`Kick ${player.username}`}
                    aria-label={`Kick ${player.username}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}

                <VideoTile
                  player={tilePlayer}
                  isSelf={isSelf}
                  tileScale="lobby"
                  hideCardCount
                  videoTrack={media.videoTrack}
                  isMuted={media.isMuted}
                  isSpeaking={media.isSpeaking}
                  cameraLabel={media.cameraLabel}
                />

                <div className="flex items-center justify-between gap-1.5 px-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs font-bold text-ink truncate">
                      {player.username}
                    </span>
                    {player.isHost && (
                      <span className="bg-brass text-canvas text-[9px] font-black px-1.5 py-0.5 rounded uppercase shrink-0">
                        HOST
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {/* Add Friend (+) Quick Action on Non-Self Player Tiles */}
                    {!isSelf &&
                      (acceptedFriendIds.has(player.userId) ? (
                        <span
                          className="inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-sage/15 text-sage-bright border border-sage/35"
                          title="Already friends"
                        >
                          <UserCheck className="w-3 h-3" />
                          <span>Friend</span>
                        </span>
                      ) : incomingRequestBySenderId.has(player.userId) ? (
                        <button
                          type="button"
                          disabled={Boolean(tileBusyIds[player.userId])}
                          onClick={() =>
                            handleAcceptTileFriend(
                              incomingRequestBySenderId.get(player.userId)!,
                              player.userId,
                              player.username
                            )
                          }
                          className="inline-flex items-center gap-0.5 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-sage hover:bg-sage text-canvas transition disabled:opacity-50"
                          title={`Accept friend request from ${player.username}`}
                        >
                          <Check className="w-3 h-3 stroke-[3]" />
                          <span>Accept</span>
                        </button>
                      ) : outgoingTargetIds.has(player.userId) ? (
                        <span
                          className="inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-brass/15 text-brass-bright border border-brass-deep/35"
                          title="Friend request pending"
                        >
                          <Clock className="w-2.5 h-2.5" />
                          <span>Pending</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(tileBusyIds[player.userId])}
                          onClick={() =>
                            handleAddTileFriend(player.userId, player.username)
                          }
                          className="inline-flex items-center gap-0.5 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-brass/20 hover:bg-brass text-brass-bright hover:text-canvas border border-brass/50 transition disabled:opacity-50"
                          title={`Add ${player.username} as friend`}
                          aria-label={`Add ${player.username} as friend`}
                        >
                          <Plus className="w-3 h-3 stroke-[3]" />
                          <span>Add</span>
                        </button>
                      ))}

                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        player.isReady
                          ? "bg-sage/20 text-sage-bright border border-sage/40"
                          : "bg-surface-2 text-ink-muted border border-line-strong"
                      }`}
                    >
                      {player.isReady ? "Ready" : "Waiting"}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Lobby Action Controls */}
        <div className="w-full flex flex-col sm:flex-row items-center justify-center gap-3 mt-6 pt-4 border-t border-line">
          <button
            onClick={onToggleReady}
            disabled={!currentPlayer}
            className={`w-full sm:w-auto px-6 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider transition flex items-center justify-center gap-2 ${
              !currentPlayer
                ? "bg-surface-2 text-ink-muted border border-line-strong cursor-not-allowed"
                : currentPlayer.isReady
                ? "bg-surface-2 hover:bg-surface-3 text-sage-bright border border-sage/40"
                : "bg-sage hover:bg-sage text-ink shadow-lg shadow-black/30"
            }`}
          >
            <Check className="w-4 h-4" />
            <span>
              {currentPlayer?.isReady ? "Ready (Click to unready)" : "Mark Ready"}
            </span>
          </button>

          {isHost && (
            <button
              onClick={onStartGame}
              disabled={!canStart}
              className={`w-full sm:w-auto px-8 py-2.5 rounded-xl font-extrabold text-xs uppercase tracking-wider transition flex items-center justify-center gap-2 ${
                canStart
                  ? "bg-brass hover:bg-brass-bright text-canvas shadow-xl shadow-black/45 animate-pulse"
                  : "bg-surface-2 text-ink-muted border border-line-strong cursor-not-allowed"
              }`}
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Start Game</span>
            </button>
          )}
        </div>
          </>
        )}
      </div>
    </div>
  );
};
