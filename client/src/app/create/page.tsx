"use client";

import {
  ArrowLeft,
  Clock,
  Coins,
  Eye,
  EyeOff,
  Layers,
  Lock,
  Shield,
  Trophy,
  Unlock,
  Users,
  Video
} from "@/components/icons";
import Link from "next/link";
import BrandMark from "@/components/BrandMark";
import { useRouter } from "next/navigation";
import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";
import {
  DECK_CARD_COUNTS,
  GAME_MODE_OPTIONS,
  formatDeckCountLabel,
  formatModeLabel,
  formatTableModeSubtitle,
  getDeckCountForPlayerCount,
  getMinDeckCount,
} from "@/lib/gameModes";
import { useAuthStore } from "@/store/useAuthStore";
import { GameMode } from "@/types";

export default function CreateRoomPage() {
  const router = useRouter();
  const { user, isAuthenticated, initAuth } = useAuthStore();

  const [roomName, setRoomName] = useState("");
  const [maxPlayers, setMaxPlayers] = useState(6);
  // null = auto (Smart default by seats). Hosts can pin 1-6 decks; unsafe counts are disabled.
  const [deckChoice, setDeckChoice] = useState<1 | 2 | 3 | 4 | 5 | 6 | null>(null);
  const [gameMode, setGameMode] = useState<GameMode>("POOL_RUMMY");
  const [targetPoints, setTargetPoints] = useState<101 | 201>(101);
  const [turnTimeLimitSeconds, setTurnTimeLimitSeconds] = useState(30);
  const [entryPoints, setEntryPoints] = useState(80);
  const [roomPassword, setRoomPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  const minDecks = getMinDeckCount(gameMode, maxPlayers);
  const deckCount = Math.max(
    deckChoice ?? getDeckCountForPlayerCount(maxPlayers),
    minDecks
  ) as 1 | 2 | 3 | 4 | 5 | 6;
  const deckChoiceLocked = minDecks > 1;
  const firstDropPts = targetPoints >= 201 ? 24 : 20;
  const middleDropPts = targetPoints >= 201 ? 48 : 40;
  const effectiveRoomName =
    roomName.trim() || `${user?.username || "Player"}'s Table`;

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreating(true);

    try {
      if (!isAuthenticated) {
        const guestRes = await api.guestLogin({ displayName: "HostPlayer" });
        useAuthStore.getState().setUserSession(guestRes.user, guestRes.token);
      }

      const currentUser = useAuthStore.getState().user;
      const res = await api.createRoom({
        roomName:
          roomName.trim() || `${currentUser?.username || "Player"}'s Room`,
        maxPlayers,
        gameMode,
        targetPoints,
        entryPoints,
        turnTimeLimitSeconds,
        password: roomPassword.trim() || undefined,
        deckCount,
      });

      router.push(`/room/${res.room.roomCode}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to create room");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-canvas text-ink flex flex-col">
      {/* Top Navigation Header */}
      <header className="w-full flex items-center justify-between px-4 sm:px-6 py-3.5 bg-canvas/80 border-b border-line sticky top-0 z-30">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface hover:bg-surface-2 border border-line text-ink hover:text-brass-bright text-xs font-bold transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </Link>

          <Link href="/" className="flex items-center gap-2">
            <BrandMark className="h-5 w-7" />
            <span className="font-display font-semibold text-brass-bright text-lg tracking-wide">Dekko</span>
          </Link>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {isAuthenticated && user ? (
            <span className="px-3 py-1.5 rounded-xl bg-surface border border-line text-ink font-semibold">
              Host: <strong className="text-brass-bright">{user.username}</strong>
            </span>
          ) : (
            <span className="px-3 py-1.5 rounded-xl bg-sage/15 border border-sage/30 text-sage-bright font-semibold text-[11px]">
              Instant Guest Host Ready
            </span>
          )}
        </div>
      </header>

      {/* Full-Page Responsive 2-Column Builder */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 lg:py-10">
        {/* Page Heading */}
        <div className="mb-6 sm:mb-8">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brass/15 border border-brass/35 text-brass-bright text-[10px] font-bold uppercase tracking-widest mb-2.5">
            <span>Private Table Setup</span>
          </div>
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black text-ink tracking-tight">
            Create Private Rummy Room
          </h1>
          <p className="text-xs sm:text-sm text-ink-muted mt-1.5 max-w-2xl">
            Customize your mode, pool target, seats, timer, and optional password. An invite code and shareable link are generated instantly.
          </p>
        </div>

        <form
          onSubmit={handleCreateRoom}
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start"
        >
          {/* LEFT COLUMN: Configuration Controls */}
          <div className="lg:col-span-7 xl:col-span-8 space-y-5">
            {/* Room Name & Seats Card */}
            <section className="rounded-3xl bg-surface/75 border border-line/90 p-5 sm:p-6 shadow-xl space-y-5">
              <div>
                <label
                  htmlFor="create-room-name"
                  className="block text-xs font-bold text-ink uppercase tracking-wider mb-2"
                >
                  Room Name
                </label>
                <input
                  id="create-room-name"
                  type="text"
                  maxLength={40}
                  placeholder="e.g. Friday Night Rummy Club"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  className="w-full bg-canvas border border-line rounded-xl px-4 py-3 text-sm text-ink placeholder-ink-muted focus:outline-none focus:border-brass focus:ring-1 focus:ring-brass/30 transition"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-brass-bright" />
                    <span>Max Players</span>
                  </label>
                  <span className="text-[11px] font-semibold text-sage-bright bg-sage/10 border border-sage/30 px-2 py-0.5 rounded-full">
                    {formatDeckCountLabel(deckCount)} ({DECK_CARD_COUNTS[deckCount]}{" "}
                    Cards)
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-2 sm:gap-2.5">
                  {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setMaxPlayers(num)}
                      className={`py-2.5 rounded-xl text-sm font-black border transition ${
                        maxPlayers === num
                          ? "bg-brass text-canvas border-brass shadow-lg shadow-black/45"
                          : "bg-canvas text-ink-muted border-line hover:text-ink hover:border-line-strong"
                      }`}
                    >
                      {num}P
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label
                    id="create-deck-count-label"
                    className="text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-1.5"
                  >
                    <Layers className="w-3.5 h-3.5 text-brass-bright" />
                    <span>Number of Decks</span>
                  </label>
                  <span className="text-[11px] font-semibold text-ink-muted">
                    {deckChoice === null ? "Auto for seats" : "Host pick"}
                    {deckChoiceLocked && ` • min ${minDecks} for ${maxPlayers} seats (${gameMode === "LEAST_COUNT" ? "7" : "13"}-card)`}
                  </span>
                </div>
                <div
                  role="group"
                  aria-labelledby="create-deck-count-label"
                  className="grid grid-cols-5 gap-1.5 sm:gap-2"
                >
                  {([1, 2, 3, 4, 5, 6] as const).map((num) => {
                    const disabled = num < minDecks;
                    const active = deckCount === num;
                    return (
                      <button
                        key={num}
                        type="button"
                        disabled={disabled}
                        title={
                          disabled
                            ? `Unsafe for ${maxPlayers} seats in this mode — at least ${minDecks} deck${minDecks > 1 ? "s" : ""} required`
                            : `${num} standard 53-card deck${num > 1 ? "s" : ""}`
                        }
                        onClick={() => setDeckChoice(num)}
                        className={`py-2.5 rounded-xl border transition flex flex-col items-center justify-center gap-0.5 ${
                          active
                            ? "bg-brass text-canvas border-brass shadow-lg shadow-black/45"
                            : disabled
                            ? "bg-canvas/60 text-ink-muted/50 border-line/70 cursor-not-allowed"
                            : "bg-canvas text-ink-muted border-line hover:text-ink hover:border-line-strong"
                        }`}
                      >
                        <span className="text-[11px] sm:text-xs font-black leading-none">
                          {num} Deck{num > 1 ? "s" : ""}
                        </span>
                        <span
                          className={`text-[9px] sm:text-[10px] font-semibold leading-none ${
                            active ? "text-canvas/85" : "text-ink-muted"
                          }`}
                        >
                          {DECK_CARD_COUNTS[num]} cards
                        </span>
                      </button>
                    );
                  })}
                </div>
                {deckChoice !== null && (
                  <button
                    type="button"
                    onClick={() => setDeckChoice(null)}
                    className="mt-1.5 text-[11px] font-semibold text-brass-bright hover:text-brass underline underline-offset-2 decoration-brass/40 transition"
                  >
                    Reset to auto ({getDeckCountForPlayerCount(maxPlayers)} deck{getDeckCountForPlayerCount(maxPlayers) > 1 ? "s" : ""} for {maxPlayers} seats)
                  </button>
                )}
              </div>
            </section>

            {/* Game Mode & Pool Target Card */}
            <section className="rounded-3xl bg-surface/75 border border-line/90 p-5 sm:p-6 shadow-xl space-y-5">
              <div>
                <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-2.5">
                  Game Mode
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {GAME_MODE_OPTIONS.map((opt) => {
                    const active = gameMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setGameMode(opt.id)}
                        className={`p-3.5 rounded-2xl border transition text-left flex flex-col justify-between gap-2 ${
                          active
                            ? "bg-brass text-canvas border-brass shadow-lg shadow-black/45"
                            : "bg-canvas/90 text-ink border-line hover:border-line-strong hover:bg-canvas"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-black leading-tight">
                            {opt.label}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                              active
                                ? "bg-canvas/20 text-canvas"
                                : "bg-surface text-brass-bright border border-line"
                            }`}
                          >
                            {opt.handSize} Cards
                          </span>
                        </div>
                        <p
                          className={`text-[11px] leading-snug ${
                            active
                              ? "text-surface/85 font-medium"
                              : "text-ink-muted"
                          }`}
                        >
                          {opt.subtitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                  <Trophy className="w-3.5 h-3.5 text-brass-bright" />
                  <span>Pool Target</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {([101, 201] as const).map((pts) => {
                    const active = targetPoints === pts;
                    const fDrop = pts >= 201 ? 24 : 20;
                    const mDrop = pts >= 201 ? 48 : 40;
                    return (
                      <button
                        key={pts}
                        type="button"
                        onClick={() => setTargetPoints(pts)}
                        className={`p-3.5 rounded-2xl border transition text-left ${
                          active
                            ? "bg-brass/15 border-brass text-ink ring-1 ring-brass/30"
                            : "bg-canvas/90 border-line text-ink hover:border-line-strong"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-black text-ink">
                            {pts} Points Pool
                          </span>
                          {active && (
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-brass text-canvas">
                              Selected
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-ink-muted mt-1">
                          Eliminated at {pts}+ pts
                          {gameMode !== "LEAST_COUNT" &&
                            ` • Drops ${fDrop}/${mDrop} pts`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Turn Timer, Entry Points & Optional Password Card */}
            <section className="rounded-3xl bg-surface/75 border border-line/90 p-5 sm:p-6 shadow-xl space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-brass-bright" />
                    <span>Turn Timer</span>
                  </label>
                  <div className="grid grid-cols-4 sm:grid-cols-2 gap-2">
                    {[20, 30, 45, 60].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setTurnTimeLimitSeconds(sec)}
                        className={`py-2.5 rounded-xl text-xs font-bold border transition ${
                          turnTimeLimitSeconds === sec
                            ? "bg-brass text-canvas border-brass shadow"
                            : "bg-canvas text-ink-muted border-line hover:text-ink hover:border-line-strong"
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <Coins className="w-3.5 h-3.5 text-brass-bright" />
                    <span>Entry Points</span>
                  </label>
                  <div className="grid grid-cols-4 sm:grid-cols-2 gap-2">
                    {[80, 100, 160, 200].map((pts) => (
                      <button
                        key={pts}
                        type="button"
                        onClick={() => setEntryPoints(pts)}
                        className={`py-2.5 rounded-xl text-xs font-bold border transition ${
                          entryPoints === pts
                            ? "bg-brass text-canvas border-brass shadow"
                            : "bg-canvas text-ink-muted border-line hover:text-ink hover:border-line-strong"
                        }`}
                      >
                        {pts} pts
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="create-room-password"
                  className="block text-xs font-bold text-ink uppercase tracking-wider mb-2 flex items-center gap-1.5"
                >
                  {roomPassword.trim() ? (
                    <Lock className="w-3.5 h-3.5 text-brass-bright" />
                  ) : (
                    <Unlock className="w-3.5 h-3.5 text-ink-muted" />
                  )}
                  <span>Password (Optional)</span>
                </label>
                <div className="relative">
                  <input
                    id="create-room-password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Leave blank for open invite link"
                    value={roomPassword}
                    onChange={(e) => setRoomPassword(e.target.value)}
                    className="w-full bg-canvas border border-line rounded-xl pl-4 pr-11 py-3 text-sm text-ink placeholder-ink-muted focus:outline-none focus:border-brass focus:ring-1 focus:ring-brass/30 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink p-1 transition"
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN: Live Table Summary Card + Prominent CTA */}
          <aside className="lg:col-span-5 xl:col-span-4 lg:sticky lg:top-20 space-y-4">
            <div className="rounded-3xl bg-surface-2 border border-brass-deep/35 p-5 sm:p-6 shadow-2xl space-y-5">
              <div className="flex items-start justify-between gap-2 pb-4 border-b border-line">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-brass-bright">
                    Live Table Summary
                  </span>
                  <h2 className="text-lg font-black text-ink truncate mt-0.5">
                    {effectiveRoomName}
                  </h2>
                  <p className="text-xs text-sage-bright font-semibold mt-0.5">
                    {formatTableModeSubtitle(gameMode, targetPoints)}
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-brass/15 border border-brass/40 text-brass-bright text-[10px] font-black uppercase shrink-0">
                  {maxPlayers} Seats
                </span>
              </div>

              {/* Key Configuration Breakdown */}
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between py-1.5 border-b border-line/70">
                  <span className="text-ink-muted">Game Mode</span>
                  <strong className="text-ink">
                    {formatModeLabel(gameMode)}
                  </strong>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-line/70">
                  <span className="text-ink-muted">Pool Target</span>
                  <strong className="text-brass-bright">
                    {targetPoints} Points
                  </strong>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-line/70">
                  <span className="text-ink-muted">Table Capacity</span>
                  <strong className="text-ink">
                    Up to {maxPlayers} Players ({deckCount}{" "}
                    {deckCount === 1 ? "Deck" : "Decks"})
                  </strong>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-line/70">
                  <span className="text-ink-muted">Turn Timer</span>
                  <strong className="text-ink">
                    {turnTimeLimitSeconds} Seconds
                  </strong>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-line/70">
                  <span className="text-ink-muted">Entry Points</span>
                  <strong className="text-brass-bright">
                    {entryPoints} Points
                  </strong>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span className="text-ink-muted">Access</span>
                  <strong
                    className={
                      roomPassword.trim()
                        ? "text-brass-bright"
                        : "text-sage-bright"
                    }
                  >
                    {roomPassword.trim()
                      ? "Password Protected"
                      : "Open Invite Link"}
                  </strong>
                </div>
              </div>

              {/* Active Mode Rule Highlights */}
              <div className="rounded-2xl bg-canvas/85 border border-line p-3.5 space-y-1.5 text-[11px] text-ink">
                <div className="font-bold text-brass-bright uppercase tracking-wider text-[10px]">
                  Active Rules Snapshot
                </div>
                {gameMode === "LEAST_COUNT" ? (
                  <p className="leading-relaxed">
                    7 cards each • Discard 1+ cards of the same rank • Match Open Card to skip drawing •{" "}
                    <strong className="text-sage-bright">
                      SHOW enabled at ≤ 5 pts
                    </strong>{" "}
                    (False Show +50).
                  </p>
                ) : gameMode === "CLOSED_JOKER" ? (
                  <p className="leading-relaxed">
                    13 cards • Wildcard Joker stays hidden until the server auto-verifies your Pure Sequence at 13 cards • First Drop{" "}
                    <strong className="text-ink">{firstDropPts} pts</strong> • Middle Drop{" "}
                    <strong className="text-ink">{middleDropPts} pts</strong>.
                  </p>
                ) : (
                  <p className="leading-relaxed">
                    13 cards • Open Wildcard Joker • First Drop{" "}
                    <strong className="text-ink">{firstDropPts} pts</strong> • Middle Drop{" "}
                    <strong className="text-ink">{middleDropPts} pts</strong> • Max deadwood 80 pts.
                  </p>
                )}
              </div>

              {/* Included Table Features */}
              <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted px-1">
                <span className="inline-flex items-center gap-1">
                  <Video className="w-3.5 h-3.5 text-sage-bright" />
                  Live Video Ready
                </span>
                <span className="inline-flex items-center gap-1">
                  <Shield className="w-3.5 h-3.5 text-steel-bright" />
                  Server-Secured Cards
                </span>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-clay/20 border border-clay/50 text-clay-bright text-xs font-semibold text-center"
                >
                  {error}
                </div>
              )}

              {/* Primary CTA + Back Button */}
              <div className="space-y-2.5 pt-1">
                <button
                  type="submit"
                  disabled={creating}
                  className="w-full py-3.5 px-6 rounded-2xl bg-brass hover:bg-brass-bright disabled:opacity-60 text-canvas font-black text-sm uppercase tracking-wider transition shadow-xl shadow-black/45 flex items-center justify-center gap-2"
                >
                  <span>{creating ? "Creating Table..." : "Create Table"}</span>
                </button>

                <Link
                  href="/"
                  className="w-full py-2.5 px-4 rounded-xl bg-surface-2/80 hover:bg-surface-2 border border-line-strong/80 text-ink text-xs font-bold uppercase tracking-wider transition flex items-center justify-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Lobby</span>
                </Link>
              </div>
            </div>
          </aside>
        </form>
      </main>
    </div>
  );
}
