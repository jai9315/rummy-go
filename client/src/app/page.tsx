"use client";

import {
  ArrowRight,
  BookOpen,
  History,
  LogOut,
  Plus,
  Shield,
  Trophy,
  User as UserIcon,
  Users,
} from "@/components/icons";
import Image from "next/image";
import Skeleton from "@/components/Skeleton";
import BrandMark from "@/components/BrandMark";
import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect, useState } from "react";
import { FriendsDrawer } from "../components/friends/FriendsDrawer";
import { MeldCheckDemo } from "../components/home/MeldCheckDemo";
import { api } from "../lib/api";
import { useAuthStore } from "../store/useAuthStore";
import { useFriendsStore } from "../store/useFriendsStore";
import { MatchHistoryItem } from "../types";

const GAME_MODES = [
  {
    id: "POOL_RUMMY",
    name: "101 / 201 Pool",
    detail: "13 cards, classic declaration scoring. First out of points wins the pool.",
    meta: "2–10 players",
  },
  {
    id: "CLOSED_JOKER",
    name: "Closed Joker",
    detail: "A hidden wild joker held server-side, revealed once you complete a pure sequence. Pick it up and turn the table.",
    meta: "2–10 players",
  },
  {
    id: "LEAST_COUNT",
    name: "Least Count",
    detail: "7 cards. Pile up low, knock with a ≤ 5 point show, and beware the +50 false show.",
    meta: "2–10 players",
  },
];

export default function HomePage() {
  const router = useRouter();
  const { user, isAuthenticated, isLoading, initAuth, logout } = useAuthStore();
  const friends = useFriendsStore((s) => s.friends);
  const pendingRequests = useFriendsStore((s) => s.pendingRequests);
  const fetchFriends = useFriendsStore((s) => s.fetchFriends);

  const [joinCode, setJoinCode] = useState("");
  const [showFriendsDrawer, setShowFriendsDrawer] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [history, setHistory] = useState<MatchHistoryItem[]>([]);

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  useEffect(() => {
    if (isAuthenticated) {
      void fetchFriends();
      api.getHistory().then((res) => setHistory(res.history)).catch(() => {});
    }
  }, [isAuthenticated, fetchFriends]);

  const onlineFriendsCount = friends.filter((f) => f.isOnline).length;
  const pendingRequestsCount = pendingRequests.length;

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (joinCode.trim().length >= 4) {
      router.push(`/room/${joinCode.trim().toUpperCase()}`);
    }
  };

  const handleQuickPlay = async () => {
    setActionLoading(true);
    setError(null);
    try {
      if (!isAuthenticated) {
        const guestRes = await api.guestLogin({ displayName: "CardPlayer" });
        useAuthStore.getState().setUserSession(guestRes.user, guestRes.token);
      }
      const res = await api.createRoom({
        roomName: "Quick Play Table",
        maxPlayers: 2,
      });
      router.push(`/room/${res.room.roomCode}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Quick Play failed");
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <FriendsDrawer
        open={showFriendsDrawer}
        onClose={() => setShowFriendsDrawer(false)}
      />

      {/* Top Header */}
      <header className="w-full flex items-center justify-between gap-3 px-4 sm:px-6 py-3 sm:py-4 bg-canvas border-b border-line">
        <Link href="/" className="flex items-center gap-2 shrink-0" aria-label="Dekko home">
          <BrandMark className="h-6 w-8" />
          <span className="font-display font-semibold text-brass-bright text-xl tracking-wide">
            Dekko
          </span>
        </Link>

        {/* User Profile Bar */}
        <div className="flex items-center gap-2 sm:gap-3">
          {isAuthenticated && user ? (
            <div className="flex items-center gap-2 sm:gap-2.5">
              <button
                type="button"
                onClick={() => setShowFriendsDrawer(true)}
                className="relative flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface hover:bg-surface-2 text-brass-bright border border-brass-deep/35 text-xs font-bold transition-colors shadow-sm"
                title="Open Friends & Requests"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Friends</span>
                {onlineFriendsCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-sage/20 text-sage-bright border border-sage/40 text-[10px] font-bold">
                    {onlineFriendsCount}
                  </span>
                )}
                {pendingRequestsCount > 0 && (
                  <span
                    className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-clay text-canvas text-[10px] font-black flex items-center justify-center border border-line"
                    title={`${pendingRequestsCount} pending friend request(s)`}
                  >
                    {pendingRequestsCount}
                  </span>
                )}
              </button>

              <Link
                href="/leaderboard"
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface hover:bg-surface-2 text-brass-bright border border-brass-deep/35 text-xs font-bold transition-colors shadow-sm"
                title="View Global & Friends Leaderboard"
              >
                <Trophy className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Leaderboard</span>
              </Link>

              <Link
                href="/profile"
                className="flex items-center gap-2 bg-surface hover:bg-surface-2 border border-line hover:border-brass-deep/40 rounded-xl px-2 py-1.5 transition-colors"
                title="Open Profile"
              >
                <div className="relative w-7 h-7 rounded-full overflow-hidden border border-brass">
                  <Image
                    src={
                      user.profileImage ||
                      `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(
                        user.username
                      )}`
                    }
                    alt={user.username}
                    fill
                    className="object-cover"
                  />
                </div>
                <div className="text-left hidden md:block">
                  <div className="text-xs font-bold text-ink leading-none">{user.username}</div>
                  <span className="text-[10px] text-ink-muted font-medium">
                    {user.isGuest ? "Guest" : "Member"}
                  </span>
                </div>
              </Link>

              <button
                onClick={logout}
                className="p-2 rounded-xl bg-surface hover:bg-surface-2 text-ink-muted hover:text-clay-bright border border-line transition-colors"
                title="Log Out"
                aria-label="Log Out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : isLoading ? (
            <Skeleton className="h-9 w-28" />
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/leaderboard"
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface hover:bg-surface-2 text-brass-bright border border-brass-deep/35 text-xs font-bold transition-colors shadow-sm"
                title="View Global Leaderboard"
              >
                <Trophy className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Leaderboard</span>
              </Link>
              <Link
                href="/login"
                className="px-4 py-2 rounded-xl bg-brass hover:bg-brass-bright text-canvas font-bold text-xs uppercase tracking-wider transition-colors shadow-md shadow-black/45"
              >
                Sign In
              </Link>
            </div>
          )}
        </div>
      </header>

      {/* Main Dashboard */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 flex flex-col gap-6 sm:gap-8">
        {error && (
          <div className="p-4 rounded-xl bg-clay/20 border border-clay/50 text-clay-bright text-xs font-semibold text-center">
            {error}
          </div>
        )}

        {/* Hero: flat panel, real value proposition, no stock art */}
        <section className="hud-panel rounded-2xl px-5 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10 grid grid-cols-1 lg:grid-cols-[1.05fr_1fr] gap-6 lg:gap-10 items-center">
          <div>
            <p className="text-[10px] sm:text-[11px] font-black uppercase tracking-[0.22em] text-brass-bright">
              Private Rummy tables
            </p>
            <h1 className="font-display font-semibold text-3xl sm:text-4xl lg:text-[2.9rem] leading-[1.08] tracking-tight text-ink mt-3">
              Pool Rummy with friends, face to face.
            </h1>
            <p className="text-sm sm:text-[15px] text-ink-muted leading-relaxed mt-4 max-w-lg">
              Thirteen cards, three game modes, live video, and an automatic scorekeeper.
              The server deals from a cryptographically random shuffle and scores every
              declaration, so the table plays honest and you play the cards.
            </p>

            <div className="flex flex-wrap items-center gap-3 mt-6">
              <Link
                href="/create"
                className="px-6 py-3 rounded-xl bg-brass hover:bg-brass-bright text-canvas font-extrabold text-xs uppercase tracking-wider transition-colors shadow-md shadow-black/45 flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>Create Private Table</span>
              </Link>

              <button
                onClick={handleQuickPlay}
                disabled={actionLoading}
                className="px-6 py-3 rounded-xl bg-surface-2 hover:bg-surface-3 text-ink font-bold text-xs uppercase tracking-wider border border-line-strong transition-colors flex items-center gap-2 disabled:opacity-60"
              >
                <Users className="w-4 h-4 text-sage-bright" />
                <span>{actionLoading ? "Seating..." : "Quick Play"}</span>
              </button>
            </div>

            <p className="text-[11px] text-ink-muted mt-4">
              No account needed to spectate. Guests can play instantly.
            </p>
          </div>

          {/* Real, functional product demo: the declaration evaluator */}
          <MeldCheckDemo />
        </section>

        {/* Join by code: single slim strip */}
        <section className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5 rounded-2xl border border-line bg-surface px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2 shrink-0">
            <Users className="w-4 h-4 text-brass-bright" />
            <span className="text-xs font-bold uppercase tracking-wider text-ink">
              Have a room code?
            </span>
          </div>
          <form onSubmit={handleJoinByCode} className="flex flex-1 items-center gap-2">
            <input
              type="text"
              placeholder="e.g. AB12CD"
              maxLength={6}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              aria-label="Room code"
              className="flex-1 min-w-0 bg-canvas border border-line rounded-xl px-4 py-2 text-center sm:text-left font-mono text-sm font-bold text-brass-bright tracking-[0.3em] placeholder-ink-muted placeholder:tracking-normal focus:outline-none focus:border-brass uppercase"
            />
            <button
              type="submit"
              disabled={joinCode.length < 4}
              className={`py-2 px-4 rounded-xl text-xs font-bold uppercase tracking-wider transition-colors flex items-center gap-1.5 ${
                joinCode.length >= 4
                  ? "bg-sage hover:bg-sage/85 text-canvas"
                  : "bg-surface-3 text-ink-muted cursor-not-allowed"
              }`}
            >
              <span>Join</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </section>

        {/* Game modes: typographic rows, not cards in a row */}
        <section className="rounded-2xl border border-line bg-surface overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-line flex items-center justify-between gap-3">
            <h2 className="font-display font-semibold text-lg text-ink">
              Three ways to play
            </h2>
            <Link
              href="/rules"
              className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brass-bright hover:text-brass transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Full rules
            </Link>
          </div>
          <ul className="divide-y divide-line">
            {GAME_MODES.map((mode) => (
              <li
                key={mode.id}
                className="px-5 sm:px-6 py-4 grid grid-cols-1 sm:grid-cols-[190px_1fr_auto] sm:items-center gap-1.5 sm:gap-6 hover:bg-surface-2/60 transition-colors"
              >
                <span className="font-bold text-sm text-brass-bright">
                  {mode.name}
                </span>
                <span className="text-xs sm:text-[13px] text-ink-muted leading-snug">
                  {mode.detail}
                </span>
                <span className="text-[10px] font-mono text-ink-muted uppercase tracking-wider whitespace-nowrap">
                  {mode.meta}
                </span>
              </li>
            ))}
          </ul>
        </section>

        {/* Honest product facts: no invented numbers */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          {[
            {
              icon: Shield,
              title: "Server-authoritative dealing",
              body: "Shuffling, dealing, and scoring run on the server. Your hand is visible only to you; rivals see card counts, not cards.",
            },
            {
              icon: Users,
              title: "Face-to-face tables",
              body: "Live audio and video on the table itself, with mic and camera controls and per-seat mute.",
            },
            {
              icon: Trophy,
              title: "Pools, stakes, standings",
              body: "101/201 Pool, Closed Joker, and Least Count side by side, with a global and a friends leaderboard.",
            },
          ].map(({ icon: FactIcon, title, body }) => (
            <div
              key={title}
              className="rounded-2xl border border-line bg-surface px-4 py-4 flex gap-3"
            >
              <FactIcon className="w-5 h-5 text-brass-bright shrink-0 mt-0.5" />
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-ink">
                  {title}
                </h3>
                <p className="text-[11px] leading-snug text-ink-muted mt-1">{body}</p>
              </div>
            </div>
          ))}
        </section>

        {/* Recent Matches Section (if available) */}
        {history.length > 0 && (
          <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
            <div className="flex items-center gap-2 text-[11px] font-bold text-brass-bright uppercase tracking-wider mb-3">
              <History className="w-4 h-4" />
              <span>Recent Match History</span>
            </div>
            <div className="space-y-2">
              {history.slice(0, 5).map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-canvas border border-line text-xs"
                >
                  <span className="text-ink font-medium truncate">
                    {h.game?.room?.roomName || "Rummy Table"}
                  </span>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className={h.isWinner ? "text-sage-bright font-bold" : "text-clay-bright"}>
                      {h.isWinner ? "Winner (0 pts)" : `+${h.points} pts`}
                    </span>
                    <span className="text-ink-muted text-[10px]">
                      {new Date(h.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
