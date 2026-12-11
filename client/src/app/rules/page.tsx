"use client";

import {
  ArrowLeft,
  Award,
  Flame,
  HelpCircle,
  ShieldAlert,
  Star
} from "@/components/icons";
import Link from "next/link";
import React from "react";

export default function RulesPage() {
  return (
    <div className="min-h-screen bg-canvas text-ink p-4 sm:p-8">
      <div className="max-w-4xl mx-auto">
        {/* Back Link */}
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-brass-bright hover:text-brass-bright mb-6 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Game Dashboard</span>
        </Link>

        {/* Title */}
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-2">
            <span className="w-2 h-2 rounded-sm bg-brass inline-block" aria-hidden="true" />
            <span className="text-xs font-bold text-brass-bright uppercase tracking-widest">
              Dekko Official Regulations
            </span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-black text-ink tracking-tight">
            Dekko: Game Modes &amp; Official Rules
          </h1>
          <p className="text-sm text-ink-muted mt-2">
            Play 13-Card Pool Rummy (101/201), Closed Joker Rummy, or 7-Card Least Count. Decks scale with the table: 1 deck (53 cards) for 2 players, 2 decks (106 cards) for 3–4 players, 3 decks (159 cards) for 5–6 players, 4 decks (212 cards) for 7–8 players, 5 decks (265 cards) for 9–10 players, and 6 decks (318 cards) for 11–12 players.
          </p>
        </div>

        {/* Core Winning Condition */}
        <div className="p-6 rounded-2xl bg-surface border-2 border-brass-deep/40 shadow-xl mb-8">
          <div className="flex items-center gap-2 text-brass-bright font-bold text-base mb-2">
            <Award className="w-5 h-5" />
            <span>Winning Declaration Criteria</span>
          </div>
          <p className="text-xs text-ink leading-relaxed mb-4">
            To make a valid declaration, a player must fulfill the following mandatory rules:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-canvas/80 border border-line flex items-start gap-2">
              <span className="w-2 h-2 rounded-sm bg-brass inline-block shrink-0 mt-1.5" aria-hidden="true" />
              <div>
                <strong className="text-ink block font-bold">1. At Least Two Sequences</strong>
                <span className="text-ink-muted text-[11px]">
                  You cannot win solely with sets. At least two sequences are strictly mandatory.
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-canvas/80 border border-line flex items-start gap-2">
              <span className="w-2 h-2 rounded-sm bg-brass inline-block shrink-0 mt-1.5" aria-hidden="true" />
              <div>
                <strong className="text-ink block font-bold">2. Mandatory Pure Sequence</strong>
                <span className="text-ink-muted text-[11px]">
                  At least one sequence must be pure (no jokers substituted).
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-canvas/80 border border-line flex items-start gap-2">
              <span className="w-2 h-2 rounded-sm bg-brass inline-block shrink-0 mt-1.5" aria-hidden="true" />
              <div>
                <strong className="text-ink block font-bold">3. Valid Card Arrangements</strong>
                <span className="text-ink-muted text-[11px]">
                  All remaining cards must be arranged in valid impure sequences or sets.
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-canvas/80 border border-line flex items-start gap-2">
              <span className="w-2 h-2 rounded-sm bg-brass inline-block shrink-0 mt-1.5" aria-hidden="true" />
              <div>
                <strong className="text-ink block font-bold">4. Final Card Discard</strong>
                <span className="text-ink-muted text-[11px]">
                  Exactly 1 card is discarded into the declare box, leaving 13 melded cards.
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Combinations Breakdown */}
        <div className="space-y-6 mb-8">
          {/* Pure Sequence */}
          <div className="p-5 rounded-2xl bg-surface/70 border border-line">
            <h3 className="text-sm font-bold text-sage-bright uppercase tracking-wider mb-1 flex items-center gap-2">
              <span>Pure Sequence (Pure Life)</span>
            </h3>
            <p className="text-xs text-ink-muted mb-3">
              Three or more consecutive cards of the same suit formed without any joker substitute.
            </p>
            <div className="flex items-center gap-2 font-mono text-xs font-bold text-ink bg-canvas p-3 rounded-xl border border-line">
              <span className="text-clay-bright">5♥</span>
              <span className="text-clay-bright">6♥</span>
              <span className="text-clay-bright">7♥</span>
              <span className="text-sage-bright ml-4 font-sans text-[11px]">Valid pure sequence</span>
            </div>
          </div>

          {/* Impure Sequence */}
          <div className="p-5 rounded-2xl bg-surface/70 border border-line">
            <h3 className="text-sm font-bold text-steel-bright uppercase tracking-wider mb-1 flex items-center gap-2">
              <Flame className="w-4 h-4" />
              <span>Impure Sequence</span>
            </h3>
            <p className="text-xs text-ink-muted mb-3">
              Three or more consecutive cards of the same suit using one or more printed or wild jokers to fill gaps.
            </p>
            <div className="flex items-center gap-2 font-mono text-xs font-bold text-ink bg-canvas p-3 rounded-xl border border-line">
              <span className="text-ink">7♣</span>
              <span className="text-ink">8♣</span>
              <span className="text-brass-bright bg-brass/20 px-1 rounded inline-flex items-center gap-1"><Star className="w-3 h-3 inline" /> JOKER</span>
              <span className="text-ink">10♣</span>
              <span className="text-steel-bright ml-4 font-sans text-[11px]">Valid impure sequence</span>
            </div>
          </div>

          {/* Set */}
          <div className="p-5 rounded-2xl bg-surface/70 border border-line">
            <h3 className="text-sm font-bold text-brass-bright uppercase tracking-wider mb-1 flex items-center gap-2">
              <Award className="w-4 h-4" />
              <span>Set</span>
            </h3>
            <p className="text-xs text-ink-muted mb-3">
              Three or four cards of the same rank with DIFFERENT suits. Cannot contain duplicate suits.
            </p>
            <div className="flex items-center gap-2 font-mono text-xs font-bold text-ink bg-canvas p-3 rounded-xl border border-line">
              <span className="text-clay-bright">8♥</span>
              <span className="text-clay-bright">8♦</span>
              <span className="text-ink">8♠</span>
              <span className="text-brass-bright ml-4 font-sans text-[11px]">Valid set</span>
            </div>
          </div>
        </div>

        {/* Scoring & Penalty Rules */}
        <div className="p-6 rounded-2xl bg-surface/70 border border-line mb-8">
          <h3 className="text-sm font-bold text-brass-bright uppercase tracking-wider mb-3 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4" />
            <span>Card Values & Drop Penalties</span>
          </h3>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center mb-6">
            <div className="p-3 bg-canvas rounded-xl border border-line">
              <div className="text-base font-bold text-brass-bright">10 Points</div>
              <span className="text-[11px] text-ink-muted">Ace, King, Queen, Jack</span>
            </div>
            <div className="p-3 bg-canvas rounded-xl border border-line">
              <div className="text-base font-bold text-brass-bright">Face Value</div>
              <span className="text-[11px] text-ink-muted">Cards 2 through 10</span>
            </div>
            <div className="p-3 bg-canvas rounded-xl border border-line">
              <div className="text-base font-bold text-sage-bright">0 Points</div>
              <span className="text-[11px] text-ink-muted">Printed & Wild Jokers</span>
            </div>
            <div className="p-3 bg-canvas rounded-xl border border-line">
              <div className="text-base font-bold text-clay-bright">80 Points</div>
              <span className="text-[11px] text-ink-muted">Maximum Penalty Cap</span>
            </div>
          </div>

          <div className="space-y-2 text-xs text-ink">
            <div className="flex justify-between py-1.5 border-b border-line">
              <span>101 Pool: First Drop (before drawing any card)</span>
              <strong className="text-brass-bright font-mono">20 Points</strong>
            </div>
            <div className="flex justify-between py-1.5 border-b border-line">
              <span>101 Pool: Middle Drop (after playing at least 1 turn)</span>
              <strong className="text-clay-bright font-mono">40 Points</strong>
            </div>
            <div className="flex justify-between py-1.5 border-b border-line">
              <span>201 Pool: First Drop (before drawing any card)</span>
              <strong className="text-brass-bright font-mono">24 Points</strong>
            </div>
            <div className="flex justify-between py-1.5 border-b border-line">
              <span>201 Pool: Middle Drop (after playing at least 1 turn)</span>
              <strong className="text-clay-bright font-mono">48 Points</strong>
            </div>
            <div className="flex justify-between py-1.5 border-b border-line">
              <span>First-Turn Open Joker Rule</span>
              <strong className="text-sage-bright">
                1st player may pick initial dealt open Joker on Turn 1; later discarded Jokers are locked
              </strong>
            </div>
            <div className="flex justify-between py-1.5 border-b border-line">
              <span>Wrong Declaration Penalty</span>
              <strong className="text-clay-bright font-mono">80 Points</strong>
            </div>
            <div className="flex justify-between py-1.5">
              <span>Winner Score</span>
              <strong className="text-sage-bright font-mono">0 Points</strong>
            </div>
          </div>
        </div>

        {/* Closed Joker Rummy Mode */}
        <div className="p-6 rounded-2xl bg-surface/90 border border-brass-deep/35 shadow-xl mb-6 space-y-3">
          <div className="flex items-center gap-2 text-brass-bright font-black text-base">
            <HelpCircle className="w-5 h-5" />
            <span>Closed Joker Rummy (13 Cards • Pool 101 / 201)</span>
          </div>
          <p className="text-xs text-ink leading-relaxed">
            Follows every 13-Card Pool Rummy rule, except the Wildcard Joker starts{" "}
            <strong className="text-brass-bright">face-down (? Closed Joker)</strong> and is hidden by the server for each player individually:
          </p>
          <ul className="list-disc pl-5 text-xs text-ink space-y-1.5">
            <li>
              <strong className="text-ink">Pure Life Unlock (13 Cards Only):</strong> While holding <strong className="text-ink">13 cards</strong> (if you drew your 14th card, discard down to 13 first), hold any valid Pure Sequence — including one you make after discarding. The server{" "}
              <strong className="text-brass-bright">auto-verifies it and unlocks the Wildcard Joker instantly</strong>. No rival approval is required; the server Evaluator is the final authority.
            </li>
            <li>
              <strong className="text-ink">Open Pile Joker Pickup:</strong> Until every active player at the table has unlocked the Closed Joker, players{" "}
              <strong className="text-sage-bright">ARE allowed</strong> to pick up discarded Jokers from the Open Pile. Once all active players unlock it, standard Rummy Joker locks apply.
            </li>
          </ul>
        </div>

        {/* Least Count Mode */}
        <div className="p-6 rounded-2xl bg-surface/90 border border-steel/35 shadow-xl mb-8 space-y-3">
          <div className="flex items-center gap-2 text-steel-bright font-black text-base">
            <span>Least Count (7-Card Show • Pool 101 / 201)</span>
          </div>
          <p className="text-xs text-ink leading-relaxed">
            Fast-paced 7-card point race with no sequences, sets, or drops. Lower score wins!
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-canvas/80 border border-line space-y-1">
              <strong className="text-brass-bright block">Card Values</strong>
              <p className="text-ink-muted text-[11px]">
                Printed &amp; Wildcard Jokers = <strong className="text-sage-bright">0</strong> • Ace = <strong className="text-ink">1</strong> • 2–10 = Face Value • J, Q, K = <strong className="text-ink">10</strong>.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-canvas/80 border border-line space-y-1">
              <strong className="text-brass-bright block">Discard-First Turn Flow</strong>
              <p className="text-ink-muted text-[11px]">
                Discard 1 or multiple cards of the <strong className="text-ink">exact same rank</strong>. If rank matches the top Open Card, you skip drawing (0 cards left auto-wins!). Otherwise, draw 1 card from the Closed Deck or Previous Open Card (even if Joker).
              </p>
            </div>
            <div className="p-3 rounded-xl bg-canvas/80 border border-line space-y-1 sm:col-span-2">
              <strong className="text-brass-bright block">SHOW Resolution (≤ 5 pts Required) &amp; Pool Elimination</strong>
              <p className="text-ink-muted text-[11px]">
                Call <strong className="text-brass-bright">SHOW</strong> on your turn before discarding (only allowed when your live hand score is <strong className="text-sage-bright">5 points or less</strong>): <strong className="text-sage-bright">Valid Show</strong> (strictly lowest) = Caller 0 pts, others exact hand sum • <strong className="text-brass-bright">Tied Lowest</strong> = Caller 0 pts, tied player(s) +1 pt, others hand sum • <strong className="text-clay-bright">False Show</strong> (someone strictly lower) = Caller +50 pts penalty, lowest player(s) 0 pts, others hand sum. Players reaching 101+ or 201+ are eliminated.
              </p>
            </div>
          </div>
        </div>

        {/* Start Playing CTA */}
        <div className="text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-8 py-3 rounded-xl bg-brass text-canvas font-black text-xs uppercase tracking-wider shadow-lg shadow-black/45  transition"
          >
            <span>Play Now</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
