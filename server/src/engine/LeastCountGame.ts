import crypto from "crypto";
import { Deck } from "./Deck";
import { MAX_TABLE_PLAYERS, resolveDeckCount } from "./deckScaling";
import { Evaluator } from "./Evaluator";
import { GameOptions, PlayerInternalState } from "./Game";
import {
  Card,
  GameMode,
  GameStatus,
  LeastCountShowResult,
  PlayerPublicInfo,
  PlayerRanking,
  PriorityTossResult,
  PublicGameState,
  Rank,
  RoundHistoryEntry,
  Suit,
  TossResult,
  TurnPhase,
} from "./types";

const TOSS_RANK_PRIORITY: Record<string, number> = {
  A: 14,
  K: 13,
  Q: 12,
  J: 11,
  "10": 10,
  "9": 9,
  "8": 8,
  "7": 7,
  "6": 6,
  "5": 5,
  "4": 4,
  "3": 3,
  "2": 2,
};

const TOSS_SUIT_PRIORITY: Record<string, number> = {
  SPADES: 4,
  HEARTS: 3,
  DIAMONDS: 2,
  CLUBS: 1,
};

const TOSS_SUITS: Suit[] = ["SPADES", "HEARTS", "DIAMONDS", "CLUBS"];
const TOSS_RANKS: Rank[] = [
  "A",
  "K",
  "Q",
  "J",
  "10",
  "9",
  "8",
  "7",
  "6",
  "5",
  "4",
  "3",
  "2",
];

const LEAST_COUNT_HAND_SIZE = 7;
const FALSE_SHOW_PENALTY = 50;

export class LeastCountGame {
  public readonly id: string;
  public readonly roomId: string;
  public readonly roomCode: string;
  public readonly gameMode: GameMode = "LEAST_COUNT";
  public readonly roundCount: number;
  public readonly targetPoints: number;
  public readonly poolMode: boolean;
  public roundNumber: number = 1;
  public currentRoundGameId: string;
  public status: GameStatus = "WAITING";

  private players: Map<string, PlayerInternalState> = new Map();
  private turnOrder: string[] = [];
  private roundStarterIndex: number = 0;
  private currentTurnIndex: number = 0;
  private turnPhase: TurnPhase = "DISCARD";

  private deck: Deck = new Deck();
  private discardPile: Card[] = [];
  private previousOpenCard: Card | null = null;
  private pendingDiscardCount: number = 0;
  private turnCount: number = 0;
  private wildJoker: Card | null = null;
  private wildRank: Rank = "A";

  private timerInterval: NodeJS.Timeout | null = null;
  private tossTimer: NodeJS.Timeout | null = null;
  private tossDurationMs: number;
  private configuredDeckCount: number | null = null;
  private tossResults?: TossResult[];
  private tossEndsAt: number | null = null;
  private turnTimeLimit: number;
  private showTimeLimit: number;
  private turnTimeRemaining: number;
  private turnEndsAt: number | null = null;
  private nextRoundEndsAt: number | null = null;

  private winnerId?: string;
  private roundRevealedHands?: Record<string, Card[][]>;
  private leastCountShowResult?: LeastCountShowResult;
  private roundScores: Record<string, { points: number; totalScore: number; reason: string }> = {};
  private roundHistory: RoundHistoryEntry[] = [];

  private onStateUpdate?: (state: PublicGameState) => void;
  private onPrivateUpdate?: (playerId: string, cards: Card[]) => void;
  private onTurnTimeout?: (playerId: string) => void;
  private onRemoveOfflinePlayer?: (playerId: string) => void;
  private onPriorityTossResult?: (result: PriorityTossResult) => void;
  private onDeckReshuffled?: () => void;

  constructor(
    id: string,
    roomId: string,
    roomCode: string,
    options: GameOptions = {}
  ) {
    this.id = id;
    this.currentRoundGameId = id;
    this.roomId = roomId;
    this.roomCode = roomCode;
    this.poolMode =
      options.targetPoints !== undefined || options.roundCount === undefined;
    this.targetPoints = Math.max(1, Math.floor(options.targetPoints ?? 101));
    this.roundCount = Math.max(1, options.roundCount ?? 1);
    this.turnTimeLimit = options.turnTimeLimitSeconds || 30;
    this.showTimeLimit = options.showTimeLimitSeconds || 30;
    this.tossDurationMs =
      options.tossDurationMs !== undefined
        ? Math.max(0, options.tossDurationMs)
        : 3500;
    if (options.deckCount !== undefined) {
      this.configuredDeckCount = Math.max(1, Math.min(6, Math.floor(options.deckCount)));
    }
    this.turnTimeRemaining = this.turnTimeLimit;
    this.onStateUpdate = options.onStateUpdate;
    this.onPrivateUpdate = options.onPrivateUpdate;
    this.onTurnTimeout = options.onTurnTimeout;
    this.onRemoveOfflinePlayer = options.onRemoveOfflinePlayer;
    this.onPriorityTossResult = options.onPriorityTossResult;
    this.onDeckReshuffled = options.onDeckReshuffled;
  }

  /**
   * Least Count point values:
   * - Printed Joker & Wildcard Joker = 0
   * - Ace (A) = 1 (unless wild rank -> 0)
   * - 2-10 = Face value (2-10)
   * - J, Q, K = 10
   */
  public static getCardPoints(card: Card, wildRank?: Rank): number {
    if (
      card.isPrintedJoker ||
      card.rank === "PRINTED_JOKER" ||
      card.isWildJoker ||
      (wildRank && card.rank === wildRank)
    ) {
      return 0;
    }
    if (card.rank === "A") return 1;
    if (card.rank === "J" || card.rank === "Q" || card.rank === "K") return 10;
    const numeric = parseInt(card.rank, 10);
    return Number.isNaN(numeric) ? 10 : numeric;
  }

  public static calculateHandScore(cards: Card[], wildRank?: Rank): number {
    return cards.reduce(
      (sum, card) => sum + LeastCountGame.getCardPoints(card, wildRank),
      0
    );
  }

  public static getTossCardPriority(card: Card): number {
    const rankScore = TOSS_RANK_PRIORITY[card.rank] ?? 0;
    const suitScore = TOSS_SUIT_PRIORITY[card.suit] ?? 0;
    return rankScore * 10 + suitScore;
  }

  public addPlayer(
    id: string,
    username: string,
    profileImage: string = "",
    seatNumber: number
  ): void {
    if (this.status !== "WAITING") {
      throw new Error("Cannot add player to an ongoing game");
    }
    if (this.players.size >= MAX_TABLE_PLAYERS) {
      throw new Error(`Room is full (max ${MAX_TABLE_PLAYERS} players)`);
    }
    this.players.set(id, {
      id,
      username,
      profileImage,
      seatNumber,
      hand: [],
      isReady: false,
      connectionStatus: "CONNECTED",
      hasDropped: false,
      isEliminated: false,
      offlineTurnsMissed: 0,
      offlineRoundsMissed: 0,
      canPlayCurrentRound: true,
      score: 0,
      totalScore: 0,
      consecutiveTimeouts: 0,
      hasDrawn: false,
    });
  }

  public setPlayerReady(playerId: string, ready: boolean): void {
    const player = this.players.get(playerId);
    if (player) {
      player.isReady = ready;
    }
  }

  public removePlayer(playerId: string): void {
    this.players.delete(playerId);
    this.turnOrder = this.turnOrder.filter((id) => id !== playerId);
  }

  public setPlayerConnection(
    playerId: string,
    status: "CONNECTED" | "DISCONNECTED"
  ): void {
    const player = this.players.get(playerId);
    if (!player) return;
    player.connectionStatus = status;
    if (status === "CONNECTED") {
      player.offlineRoundsMissed = 0;
    }
  }

  public setNextRoundEndsAt(ts: number | null): void {
    this.nextRoundEndsAt = ts;
  }

  public canStartNextRound(): boolean {
    if (this.status !== "ROUND_END") return false;
    const survivors = Array.from(this.players.values()).filter(
      (p) => !p.isEliminated
    );
    if (survivors.length < 2) return false;
    if (!this.poolMode && this.roundNumber >= this.roundCount) return false;
    return true;
  }

  public canStart(): boolean {
    if (this.players.size < 2) return false;
    for (const player of this.players.values()) {
      if (!player.isReady) return false;
    }
    return true;
  }

  public startToss(): void {
    if (this.players.size < 2) {
      throw new Error("Need at least 2 players to start game");
    }

    this.clearTimers();
    this.winnerId = undefined;
    this.roundRevealedHands = undefined;
    this.leastCountShowResult = undefined;
    this.roundScores = {};
    this.discardPile = [];
    this.previousOpenCard = null;
    this.pendingDiscardCount = 0;
    this.wildJoker = null;
    this.turnEndsAt = null;
    this.nextRoundEndsAt = null;
    this.roundStarterIndex = 0;

    const tossDeck: Card[] = [];
    let counter = 1;
    for (const suit of TOSS_SUITS) {
      for (const rank of TOSS_RANKS) {
        tossDeck.push({
          id: `TOSS_${suit[0]}_${rank}_${counter++}`,
          suit,
          rank,
          isWildJoker: false,
          isPrintedJoker: false,
        });
      }
    }

    for (let i = tossDeck.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      const tmp = tossDeck[i];
      tossDeck[i] = tossDeck[j];
      tossDeck[j] = tmp;
    }

    // FCFS (join order) snapshot captured BEFORE the priority rearrange
    const seatedPlayers = Array.from(this.players.values()).sort(
      (a, b) => a.seatNumber - b.seatNumber
    );
    const fcfsOrder = seatedPlayers.map((player) => ({
      userId: player.id,
      username: player.username,
      seatNumber: player.seatNumber,
      profileImage: player.profileImage,
    }));

    const drawnPairs = seatedPlayers.map((player, idx) => ({
      player,
      card: tossDeck[idx],
      priority: LeastCountGame.getTossCardPriority(tossDeck[idx]),
    }));

    // FCFS (dealing) order toss draws captured BEFORE the priority sort
    const tossDraws = drawnPairs.map((entry) => ({
      userId: entry.player.id,
      username: entry.player.username,
      card: entry.card,
      rankValue: TOSS_RANK_PRIORITY[entry.card.rank] ?? 0,
    }));

    drawnPairs.sort((a, b) => b.priority - a.priority);

    // Reorder the internal players Map to reflect the priority seat order so the
    // public players array is ordered Seat 1..N (highest toss card first)
    const reorderedMap = new Map<string, PlayerInternalState>();
    for (const entry of drawnPairs) {
      reorderedMap.set(entry.player.id, entry.player);
    }
    this.players = reorderedMap;

    this.tossResults = drawnPairs.map((entry, idx) => {
      entry.player.seatNumber = idx + 1;
      return {
        playerId: entry.player.id,
        username: entry.player.username,
        card: entry.card,
        seatIndex: idx,
      };
    });

    // Priority rearranged seats (highest toss card = Seat 1 = first to play)
    const priorityOrder = drawnPairs.map((entry, seatIndex) => ({
      userId: entry.player.id,
      username: entry.player.username,
      seatNumber: seatIndex + 1,
      profileImage: entry.player.profileImage,
    }));

    this.turnOrder = drawnPairs.map((entry) => entry.player.id);
    this.currentTurnIndex = 0;
    this.turnPhase = "DISCARD";
    this.status = "TOSS";
    this.tossEndsAt =
      this.tossDurationMs > 0 ? Date.now() + this.tossDurationMs : Date.now();

    if (this.onPriorityTossResult) {
      this.onPriorityTossResult({
        fcfsOrder,
        tossDraws,
        priorityOrder,
      });
    }

    this.broadcastState();

    if (this.tossDurationMs <= 0) {
      this.startRound();
      return;
    }

    this.scheduleTossCompletion(this.tossDurationMs);
  }

  private scheduleTossCompletion(delayMs: number): void {
    if (this.tossTimer) {
      clearTimeout(this.tossTimer);
      this.tossTimer = null;
    }
    this.tossTimer = setTimeout(() => {
      this.tossTimer = null;
      if (this.status === "TOSS") {
        this.startRound();
      }
    }, Math.max(0, delayMs));
  }

  /**
   * Starts a fresh Least Count round:
   * - Dynamic deck count: 1 deck (53 cards) for 2P, 2 decks (106) for 3-4P, 3 decks (159) for 5-6P, 4 decks (212) for 7-8P, 5 decks (265) for 9-10P, 6 decks (318) for 11-12P.
   * - Deals 7 cards per active player, pops 1 face-up Wildcard Joker, and pops 1 face-up Open Card from closedDeck.
   * - First player starts in DISCARD phase.
   */
  public startRound(): void {
    const allSeated = Array.from(this.players.values()).sort(
      (a, b) => a.seatNumber - b.seatNumber
    );
    const activePlayers = allSeated.filter((p) => !p.isEliminated);

    if (activePlayers.length < 2) {
      throw new Error("Need at least 2 active players to start round");
    }

    this.clearTimers();
    this.status = "DEALING";
    this.winnerId = undefined;
    this.roundRevealedHands = undefined;
    this.leastCountShowResult = undefined;
    this.roundScores = {};
    this.previousOpenCard = null;
    this.pendingDiscardCount = 0;
    this.turnEndsAt = null;
    this.tossEndsAt = null;
    this.nextRoundEndsAt = null;
    this.tossResults = undefined;

    // Host-configured deck count when set (respected exactly when the deal is
    // feasible; resolveDeckCount throws otherwise); else capacity auto default:
    // 2P->1 / 3-4P->2 / 5-6P->3 / 7-8P->4 / 9-10P->5 / 11-12P->6
    const deckCount = resolveDeckCount(
      this.configuredDeckCount ?? undefined,
      activePlayers.length,
      LEAST_COUNT_HAND_SIZE
    );
    this.deck.reset(deckCount);
    this.deck.shuffle();

    this.turnOrder = allSeated.map((p) => p.id);

    const { hands } = this.deck.deal(activePlayers.length, LEAST_COUNT_HAND_SIZE);
    const activeHandById = new Map<string, Card[]>();
    for (let i = 0; i < activePlayers.length; i++) {
      activeHandById.set(activePlayers[i].id, hands[i]);
    }

    for (const p of allSeated) {
      if (p.isEliminated) {
        p.hand = [];
        p.hasDropped = true;
        p.canPlayCurrentRound = false;
        p.offlineTurnsMissed = 0;
        p.score = 0;
        p.consecutiveTimeouts = 0;
        p.hasDrawn = false;
        p.melds = undefined;
      } else {
        p.hand = activeHandById.get(p.id) || [];
        p.hasDropped = false;
        p.canPlayCurrentRound = true;
        p.offlineTurnsMissed = 0;
        p.score = 0;
        p.consecutiveTimeouts = 0;
        p.hasDrawn = false;
        p.melds = undefined;
      }
    }

    // Pop both the Wildcard Joker and the initial Open Card from closedDeck
    const cutCard = this.deck.draw();
    if (!cutCard) throw new Error("Deck exhausted during wild joker cut");

    const initialDiscard = this.deck.draw();
    if (!initialDiscard) throw new Error("Deck exhausted during initial discard");

    const allCardsInPlay: Card[] = [initialDiscard];
    for (const p of activePlayers) {
      allCardsInPlay.push(...p.hand);
    }
    allCardsInPlay.push(...this.deck.getRemainingCards());

    const { cutCard: markedCutCard, wildRank } = Deck.markWildJokers(
      cutCard,
      allCardsInPlay
    );
    this.wildJoker = markedCutCard;
    this.wildRank = wildRank;

    // Place the popped initial card face up in open discard pile
    this.discardPile = [initialDiscard];
    this.turnCount = 0;

    const starterIdx = this.findNextEligibleIndex(
      this.roundStarterIndex % this.turnOrder.length
    );
    this.roundStarterIndex = starterIdx;
    this.currentTurnIndex = starterIdx;
    this.turnPhase = "DISCARD";
    this.status = "PLAYING";

    for (const p of allSeated) {
      if (this.onPrivateUpdate) {
        this.onPrivateUpdate(p.id, [...p.hand]);
      }
    }

    this.startTurnTimer();
    this.broadcastState();
  }

  public startNextRound(nextDbGameId?: string): void {
    if (this.status !== "ROUND_END") {
      throw new Error(`Cannot start next round in status ${this.status}`);
    }

    const toRemove: string[] = [];
    for (const p of this.players.values()) {
      if (p.connectionStatus === "DISCONNECTED" && p.offlineRoundsMissed >= 1) {
        toRemove.push(p.id);
      }
    }
    for (const pid of toRemove) {
      this.players.delete(pid);
      this.turnOrder = this.turnOrder.filter((id) => id !== pid);
      if (this.onRemoveOfflinePlayer) {
        this.onRemoveOfflinePlayer(pid);
      }
    }

    const remainingSurvivors = Array.from(this.players.values()).filter(
      (p) => !p.isEliminated
    );
    if (remainingSurvivors.length < 2) {
      const champ = remainingSurvivors[0] ?? Array.from(this.players.values())[0];
      this.status = "GAME_OVER";
      this.nextRoundEndsAt = null;
      if (champ) {
        this.winnerId = champ.id;
      }
      this.broadcastState();
      return;
    }

    if (!this.poolMode && this.roundNumber >= this.roundCount) {
      throw new Error("All scheduled rounds have already been completed");
    }

    this.roundNumber += 1;
    this.currentRoundGameId = nextDbGameId || `${this.id}_r${this.roundNumber}`;

    if (this.turnOrder.length > 0) {
      const nextCandidate = (this.roundStarterIndex + 1) % this.turnOrder.length;
      this.roundStarterIndex = this.findNextEligibleIndex(nextCandidate);
    }

    this.startRound();
  }

  public nextRound(nextDbGameId?: string): void {
    this.startNextRound(nextDbGameId);
  }

  public restartMatch(nextDbGameId?: string): void {
    if (this.status !== "GAME_OVER") {
      throw new Error(`Cannot restart match in status ${this.status}`);
    }
    if (this.players.size < 2) {
      throw new Error("Need at least 2 players to restart match");
    }

    this.clearTimers();
    this.roundNumber = 1;
    this.currentRoundGameId = nextDbGameId || `${this.id}_rematch_${Date.now()}`;
    this.roundHistory = [];
    this.roundScores = {};
    this.winnerId = undefined;
    this.roundRevealedHands = undefined;
    this.leastCountShowResult = undefined;
    this.previousOpenCard = null;
    this.pendingDiscardCount = 0;
    this.roundStarterIndex = 0;
    this.nextRoundEndsAt = null;

    for (const p of this.players.values()) {
      p.score = 0;
      p.totalScore = 0;
      p.isEliminated = false;
      p.hasDropped = false;
      p.canPlayCurrentRound = true;
      p.offlineTurnsMissed = 0;
      p.offlineRoundsMissed = 0;
      p.consecutiveTimeouts = 0;
      p.hasDrawn = false;
      p.hand = [];
      p.melds = undefined;
    }

    this.startToss();
  }

  /**
   * Least Count Discard (1 card OR multiple cards of the exact same rank).
   * - Rule A (matches current top Open Card's rank): player MAY discard 1 or multiple
   *   cards of that rank at once, does NOT draw; turn advances immediately
   *   (or triggers automatic valid Show if hand becomes empty).
   * - Rule B (does NOT match current top Open Card's rank): multi-card discard is
   *   REJECTED — the player must discard EXACTLY 1 card, then draw 1 card from the
   *   Closed Deck or the Previous Open Card.
   */
  public discardCards(
    playerId: string,
    cardIds: string[]
  ): {
    discardedCards: Card[];
    matchedOpenCard: boolean;
    autoShowTriggered: boolean;
    publicState: PublicGameState;
  } {
    this.validateTurn(playerId, "DISCARD");
    const player = this.players.get(playerId)!;

    if (!Array.isArray(cardIds) || cardIds.length === 0) {
      throw new Error("Select at least 1 card to discard");
    }

    const uniqueIds = Array.from(new Set(cardIds));
    if (uniqueIds.length !== cardIds.length) {
      throw new Error("Duplicate card IDs cannot be discarded together");
    }

    const handMap = new Map<string, Card>();
    for (const c of player.hand) {
      handMap.set(c.id, c);
    }

    const selectedCards: Card[] = [];
    for (const cid of uniqueIds) {
      const card = handMap.get(cid);
      if (!card) {
        throw new Error("Card does not exist in player's hand");
      }
      selectedCards.push(card);
    }

    // All selected cards must share the exact same rank
    const targetRank = selectedCards[0].rank;
    if (selectedCards.some((c) => c.rank !== targetRank)) {
      throw new Error("All discarded cards must have the exact same rank");
    }

    const prevOpenCard =
      this.discardPile.length > 0
        ? this.discardPile[this.discardPile.length - 1]
        : null;
    const matchedOpenCard = Boolean(prevOpenCard && prevOpenCard.rank === targetRank);

    // RULE B GUARD: A multi-card discard is ONLY allowed when the selected rank
    // matches the current top Open Card. Any other multi-card discard is rejected
    // with a clear error — the player must discard exactly 1 card and then draw
    // from the Closed Deck or Previous Open Card.
    if (selectedCards.length > 1 && !matchedOpenCard) {
      throw new Error(
        "You can only discard 1 card when it does not match the Open Card."
      );
    }

    // Remove discarded cards from hand and place on Open Pile
    const idSet = new Set(uniqueIds);
    player.hand = player.hand.filter((c) => !idSet.has(c.id));
    for (const c of selectedCards) {
      this.discardPile.push(c);
    }
    player.consecutiveTimeouts = 0;
    player.offlineTurnsMissed = 0;

    if (this.onPrivateUpdate) {
      this.onPrivateUpdate(player.id, [...player.hand]);
    }

    const lastAction: PublicGameState["lastAction"] = {
      playerId,
      username: player.username,
      type: "DISCARD",
      card: selectedCards[selectedCards.length - 1],
      cards: selectedCards,
      timestamp: Date.now(),
    };

    // Rule A: Matching Open Card -> NO draw required!
    if (matchedOpenCard) {
      this.previousOpenCard = null;
      this.pendingDiscardCount = 0;
      this.turnCount += 1;

      // Emptying the hand on a matching discard automatically triggers a valid Show (0 pts)
      if (player.hand.length === 0) {
        const showRes = this.resolveShow(playerId, true);
        return {
          discardedCards: selectedCards,
          matchedOpenCard: true,
          autoShowTriggered: true,
          publicState: showRes.publicState,
        };
      }

      this.advanceTurnStep();
      const publicState = this.getPublicState(lastAction);
      this.emitStateUpdate(publicState);
      return {
        discardedCards: selectedCards,
        matchedOpenCard: true,
        autoShowTriggered: false,
        publicState,
      };
    }

    // Rule B: Non-Matching Discard -> enter MUST_DRAW sub-phase
    this.previousOpenCard = prevOpenCard;
    this.pendingDiscardCount = selectedCards.length;
    this.turnPhase = "MUST_DRAW";
    this.startTurnTimer();

    const publicState = this.getPublicState(lastAction);
    this.emitStateUpdate(publicState);
    return {
      discardedCards: selectedCards,
      matchedOpenCard: false,
      autoShowTriggered: false,
      publicState,
    };
  }

  /** Single-card convenience alias compatible with DISCARD_CARD socket event */
  public discardCard(
    playerId: string,
    cardId: string
  ): { discardedCard: Card; publicState: PublicGameState } {
    const res = this.discardCards(playerId, [cardId]);
    return {
      discardedCard: res.discardedCards[0],
      publicState: res.publicState,
    };
  }

  /**
   * Least Count Draw (ONLY during MUST_DRAW sub-phase after a non-matching discard).
   * Player draws 1 card from either:
   * - CLOSED: Closed Deck (auto-reshuffling older discards if empty)
   * - OPEN / DISCARD: The previous Open Card (the card that was on top BEFORE this player's
   *   discard — INCLUDING Printed or Wildcard Jokers!).
   */
  public drawCard(
    playerId: string,
    source: "CLOSED" | "DISCARD" | "OPEN"
  ): { drawnCard: Card; publicState: PublicGameState } {
    this.validateTurn(playerId, "MUST_DRAW");
    const player = this.players.get(playerId)!;

    const requestedOpen = source === "DISCARD" || source === "OPEN";
    let effectiveSource: "CLOSED" | "DISCARD" = requestedOpen ? "DISCARD" : "CLOSED";
    let drawnCard: Card | undefined;

    if (effectiveSource === "DISCARD") {
      if (!this.previousOpenCard) {
        throw new Error("No previous open card available to pick up");
      }
      const prevIndex = this.discardPile.length - 1 - this.pendingDiscardCount;
      if (
        prevIndex >= 0 &&
        this.discardPile[prevIndex]?.id === this.previousOpenCard.id
      ) {
        [drawnCard] = this.discardPile.splice(prevIndex, 1);
      } else {
        const fallbackIdx = this.discardPile.findIndex(
          (c) => c.id === this.previousOpenCard?.id
        );
        if (fallbackIdx === -1) {
          throw new Error("Previous open card is no longer available");
        }
        [drawnCard] = this.discardPile.splice(fallbackIdx, 1);
      }
    } else {
      if (this.deck.count === 0) {
        this.reshuffleDiscardIntoDeck();
      }
      if (this.deck.count === 0) {
        // Fallback so the match never stalls if both closed deck & older discards are empty
        if (this.previousOpenCard) {
          const fallbackIdx = this.discardPile.findIndex(
            (c) => c.id === this.previousOpenCard?.id
          );
          if (fallbackIdx !== -1) {
            effectiveSource = "DISCARD";
            [drawnCard] = this.discardPile.splice(fallbackIdx, 1);
          }
        }
        if (!drawnCard) {
          throw new Error("No cards available to draw");
        }
      } else {
        drawnCard = this.deck.draw();
        if (!drawnCard) throw new Error("No cards available to draw");
      }
    }

    if (!drawnCard.isPrintedJoker && drawnCard.rank === this.wildRank) {
      drawnCard.isWildJoker = true;
    }

    player.hand.push(drawnCard);
    player.hasDrawn = true;
    player.consecutiveTimeouts = 0;
    player.offlineTurnsMissed = 0;
    this.previousOpenCard = null;
    this.pendingDiscardCount = 0;
    this.turnCount += 1;

    if (this.onPrivateUpdate) {
      this.onPrivateUpdate(player.id, [...player.hand]);
    }

    const lastAction: PublicGameState["lastAction"] = {
      playerId,
      username: player.username,
      type: effectiveSource === "CLOSED" ? "DRAW_CLOSED" : "DRAW_OPEN",
      card: effectiveSource === "DISCARD" ? drawnCard : undefined,
      timestamp: Date.now(),
    };

    this.advanceTurnStep();
    const publicState = this.getPublicState(lastAction);
    this.emitStateUpdate(publicState);

    return { drawnCard, publicState };
  }

  /**
   * Least Count Show action: called by the active turn player BEFORE discarding,
   * ONLY when their current hand score is <= 5 points.
   */
  public callShow(playerId: string): {
    showResult: LeastCountShowResult;
    publicState: PublicGameState;
  } {
    this.validateTurn(playerId, "DISCARD");
    const player = this.players.get(playerId);
    if (!player) {
      throw new Error("Player not found");
    }
    const handScore = LeastCountGame.calculateHandScore(
      player.hand,
      this.wildRank
    );
    if (handScore > 5) {
      throw new Error(
        "You can only press Show when your score is 5 points or less."
      );
    }
    return this.resolveShow(playerId, false);
  }

  private resolveShow(
    callerId: string,
    isAutoEmptyHandShow: boolean
  ): {
    showResult: LeastCountShowResult;
    publicState: PublicGameState;
  } {
    const caller = this.players.get(callerId);
    if (!caller) {
      throw new Error("Player not found");
    }

    const activePlayers = Array.from(this.players.values()).filter(
      (p) => !p.isEliminated
    );
    const rawScores = new Map<string, number>();
    for (const p of activePlayers) {
      rawScores.set(p.id, LeastCountGame.calculateHandScore(p.hand, this.wildRank));
    }

    const callerRawScore = rawScores.get(callerId) ?? 0;
    const otherActive = activePlayers.filter((p) => p.id !== callerId);
    const minOtherScore =
      otherActive.length > 0
        ? Math.min(...otherActive.map((p) => rawScores.get(p.id) ?? 0))
        : Number.POSITIVE_INFINITY;
    const globalLowest = Math.min(callerRawScore, minOtherScore);

    let outcome: "VALID" | "TIED" | "FALSE";
    if (isAutoEmptyHandShow || callerRawScore < minOtherScore) {
      outcome = "VALID";
    } else if (callerRawScore === minOtherScore) {
      outcome = "TIED";
    } else {
      outcome = "FALSE";
    }

    const playerOutcomes: LeastCountShowResult["playerOutcomes"] = {};
    const roundScores: Record<string, { points: number; totalScore: number; reason: string }> =
      {};
    let winnerId = callerId;

    if (outcome === "FALSE") {
      const lowestOpponent = otherActive.find(
        (p) => (rawScores.get(p.id) ?? 0) === minOtherScore
      );
      if (lowestOpponent) {
        winnerId = lowestOpponent.id;
      }
    }

    for (const p of this.players.values()) {
      if (p.isEliminated) {
        roundScores[p.id] = {
          points: 0,
          totalScore: p.totalScore,
          reason: "Eliminated (Sitting Out)",
        };
        continue;
      }

      const raw = rawScores.get(p.id) ?? 0;
      let pointsAwarded = raw;
      let badge: LeastCountShowResult["playerOutcomes"][string]["badge"] = "HAND_SCORE";
      let label = `Hand Score (${raw} pts)`;

      if (p.id === callerId) {
        if (outcome === "VALID") {
          pointsAwarded = 0;
          badge = "VALID_SHOW";
          label = isAutoEmptyHandShow ? "Valid Show — Empty Hand (0 pts)" : "Valid Show (0 pts)";
        } else if (outcome === "TIED") {
          pointsAwarded = 0;
          badge = "VALID_SHOW";
          label = "Valid Show — Tied Lowest (0 pts)";
        } else {
          pointsAwarded = FALSE_SHOW_PENALTY;
          badge = "FALSE_SHOW";
          label = `False Show (+${FALSE_SHOW_PENALTY} pts)`;
        }
      } else {
        if (outcome === "TIED" && raw === callerRawScore) {
          pointsAwarded = 1;
          badge = "TIED_SHOW";
          label = "Tied Show (+1 pt)";
        } else if (outcome === "FALSE" && raw === minOtherScore) {
          pointsAwarded = 0;
          badge = "LOWEST_WINNER";
          label = "Lowest Hand (0 pts)";
        } else {
          pointsAwarded = raw;
          badge = "HAND_SCORE";
          label = `Hand Score (${raw} pts)`;
        }
      }

      p.score = pointsAwarded;
      p.totalScore += pointsAwarded;
      playerOutcomes[p.id] = {
        rawScore: raw,
        pointsAwarded,
        badge,
        label,
      };
      roundScores[p.id] = {
        points: pointsAwarded,
        totalScore: p.totalScore,
        reason: label,
      };
    }

    const showResult: LeastCountShowResult = {
      callerId,
      callerUsername: caller.username,
      outcome,
      callerRawScore,
      lowestScore: globalLowest,
      playerOutcomes,
    };
    this.leastCountShowResult = showResult;

    const lastAction: PublicGameState["lastAction"] = {
      playerId: callerId,
      username: caller.username,
      type: "SHOW",
      timestamp: Date.now(),
    };

    this.endRound(winnerId, roundScores, lastAction);
    return {
      showResult,
      publicState: this.getPublicState(lastAction),
    };
  }

  public drop(): never {
    throw new Error("Drop is not available in Least Count mode");
  }

  public sortPlayerHand(playerId: string, by: "SUIT" | "RANK" = "RANK"): Card[] {
    const player = this.players.get(playerId);
    if (!player) return [];
    const sorted = Evaluator.sortHand(player.hand, by);
    player.hand = sorted;
    return [...player.hand];
  }

  private reshuffleDiscardIntoDeck(): void {
    // Keep the currently discarded top card(s) (at least top 1) on the discard pile
    const keepCount = Math.max(1, this.pendingDiscardCount);
    if (this.discardPile.length <= keepCount) {
      return;
    }
    const keptTop = this.discardPile.slice(-keepCount);
    const cardsToShuffle = this.discardPile.slice(0, this.discardPile.length - keepCount);
    this.discardPile = keptTop;
    // Replenish the closed deck with a crypto.randomInt Fisher-Yates reshuffle
    this.deck.pushCards(cardsToShuffle);
    this.deck.shuffle();

    // Notify clients that the closed deck was replenished from the open pile
    if (this.onDeckReshuffled) {
      this.onDeckReshuffled();
    }
  }

  private findNextEligibleIndex(startIdx: number): number {
    if (this.turnOrder.length === 0) return 0;
    const len = this.turnOrder.length;
    for (let offset = 0; offset < len; offset++) {
      const idx = (startIdx + offset) % len;
      const p = this.players.get(this.turnOrder[idx]);
      if (p && !p.isEliminated) {
        return idx;
      }
    }
    return 0;
  }

  private advanceTurnStep(): void {
    const activeIds = this.turnOrder.filter((id) => {
      const p = this.players.get(id);
      return p && !p.isEliminated;
    });
    if (activeIds.length <= 1) return;

    let nextIndex = (this.currentTurnIndex + 1) % this.turnOrder.length;
    let guard = 0;
    while (guard < this.turnOrder.length) {
      const candidate = this.players.get(this.turnOrder[nextIndex]);
      if (candidate && !candidate.isEliminated) {
        break;
      }
      nextIndex = (nextIndex + 1) % this.turnOrder.length;
      guard++;
    }

    this.currentTurnIndex = nextIndex;
    this.turnPhase = "DISCARD";
    this.startTurnTimer();
  }

  public isTimerRunning(): boolean {
    return this.timerInterval !== null || this.tossTimer !== null;
  }

  public stopTimer(): void {
    this.clearTimers();
    this.turnEndsAt = null;
    this.tossEndsAt = null;
  }

  public resumeTimer(): boolean {
    if (this.timerInterval !== null || this.tossTimer !== null) return false;
    if (this.status === "TOSS") {
      const remainingMs = Math.min(this.tossDurationMs, 1500);
      this.tossEndsAt = Date.now() + remainingMs;
      this.scheduleTossCompletion(remainingMs);
      return true;
    }
    if (this.status === "PLAYING") {
      const remaining =
        this.turnTimeRemaining > 0 ? this.turnTimeRemaining : this.turnTimeLimit;
      this.startTurnTimer(remaining);
      return true;
    }
    return false;
  }

  private startTurnTimer(secondsOverride?: number): void {
    this.clearTimers();
    const durationSeconds =
      secondsOverride !== undefined && secondsOverride > 0
        ? secondsOverride
        : this.turnTimeLimit;
    this.turnTimeRemaining = durationSeconds;
    const deadline = Date.now() + durationSeconds * 1000;
    this.turnEndsAt = deadline;

    this.timerInterval = setInterval(() => {
      const remainingMs = deadline - Date.now();
      this.turnTimeRemaining = Math.max(0, Math.ceil(remainingMs / 1000));
      if (remainingMs <= 0) {
        this.clearTimers();
        this.turnEndsAt = null;
        this.handleTimeout();
      }
    }, 250);
  }

  private handleTimeout(): void {
    if (this.status !== "PLAYING") return;
    const currentId = this.getCurrentTurnPlayerId();
    const player = this.players.get(currentId);
    if (!player) return;

    try {
      if (this.turnPhase === "MUST_DRAW") {
        this.drawCard(player.id, "CLOSED");
      } else if (player.hand.length > 0) {
        // Auto-discard highest-value single card; if non-matching, auto-draw from closed deck
        const sortedByVal = [...player.hand].sort(
          (a, b) =>
            LeastCountGame.getCardPoints(b, this.wildRank) -
            LeastCountGame.getCardPoints(a, this.wildRank)
        );
        const discardRes = this.discardCards(player.id, [sortedByVal[0].id]);
        if (
          this.status === "PLAYING" &&
          !discardRes.matchedOpenCard &&
          discardRes.publicState.turnPhase === "MUST_DRAW" &&
          this.getCurrentTurnPlayerId() === player.id
        ) {
          this.drawCard(player.id, "CLOSED");
        }
      } else {
        this.advanceTurnStep();
      }
    } catch {
      this.advanceTurnStep();
      this.broadcastState();
    }

    if (this.onTurnTimeout) {
      this.onTurnTimeout(player.id);
    }
  }

  private clearTimers(): void {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
    if (this.tossTimer) {
      clearTimeout(this.tossTimer);
      this.tossTimer = null;
    }
  }

  private endRound(
    winnerId: string,
    scores: Record<string, { points: number; totalScore: number; reason: string }>,
    lastAction?: PublicGameState["lastAction"]
  ): void {
    this.clearTimers();
    this.turnEndsAt = null;
    this.tossEndsAt = null;
    this.previousOpenCard = null;
    this.pendingDiscardCount = 0;
    this.turnTimeRemaining = 0;

    const revealedHands: Record<string, Card[][]> = {};
    for (const p of this.players.values()) {
      if (p.hand.length > 0) {
        revealedHands[p.id] = [Evaluator.sortHand(p.hand, "RANK")];
      } else {
        revealedHands[p.id] = [];
      }

      if (p.totalScore >= this.targetPoints) {
        p.isEliminated = true;
      }

      if (p.connectionStatus === "DISCONNECTED") {
        p.offlineRoundsMissed += 1;
      }
    }
    this.roundRevealedHands = revealedHands;

    const activeSurvivors = Array.from(this.players.values()).filter(
      (p) => !p.isEliminated
    );
    const matchComplete = this.poolMode
      ? activeSurvivors.length <= 1
      : activeSurvivors.length <= 1 || this.roundNumber >= this.roundCount;

    this.status = matchComplete ? "GAME_OVER" : "ROUND_END";
    this.winnerId = winnerId;
    this.roundScores = scores;

    const roundPoints: Record<string, number> = {};
    for (const [pid, info] of Object.entries(scores)) {
      roundPoints[pid] = info.points;
    }
    this.roundHistory.push({ roundNumber: this.roundNumber, scores: roundPoints });
    this.broadcastState(lastAction);
  }

  public getCurrentTurnPlayerId(): string {
    return this.turnOrder[this.currentTurnIndex] || "";
  }

  public getWildRank(): Rank {
    return this.wildRank;
  }

  public getPlayer(playerId: string): PlayerInternalState | undefined {
    return this.players.get(playerId);
  }

  public getPlayerCards(playerId: string): Card[] {
    return this.players.get(playerId)?.hand || [];
  }

  public getPrivateHandForPlayer(playerId: string): Card[] {
    return [...(this.players.get(playerId)?.hand || [])];
  }

  private buildRankings(): PlayerRanking[] {
    const sorted = Array.from(this.players.values()).sort((a, b) => {
      if (a.totalScore !== b.totalScore) return a.totalScore - b.totalScore;
      return a.seatNumber - b.seatNumber;
    });

    const rankings: PlayerRanking[] = [];
    for (let i = 0; i < sorted.length; i++) {
      const p = sorted[i];
      const rank =
        i > 0 && p.totalScore === sorted[i - 1].totalScore
          ? rankings[i - 1].rank
          : i + 1;
      rankings.push({
        playerId: p.id,
        username: p.username,
        totalScore: p.totalScore,
        rank,
      });
    }
    return rankings;
  }

  public getPublicStateForPlayer(
    _viewerPlayerId?: string,
    lastAction?: PublicGameState["lastAction"]
  ): PublicGameState {
    return this.getPublicState(lastAction);
  }

  public getPublicState(lastAction?: PublicGameState["lastAction"]): PublicGameState {
    const currentId = this.getCurrentTurnPlayerId();
    const publicPlayers: PlayerPublicInfo[] = Array.from(this.players.values()).map(
      (p) => ({
        id: p.id,
        username: p.username,
        profileImage: p.profileImage,
        seatNumber: p.seatNumber,
        cardCount: p.hand.length,
        isCurrentTurn: this.status === "PLAYING" && p.id === currentId,
        isReady: p.isReady,
        connectionStatus: p.connectionStatus,
        hasDropped: false,
        hasDrawn: p.hasDrawn,
        isEliminated: p.isEliminated,
        offlineTurnsMissed: p.offlineTurnsMissed,
        canPlayCurrentRound: p.canPlayCurrentRound,
        score: p.totalScore,
        jokerUnlocked: true, // Wildcard Joker is never hidden in Least Count
      })
    );

    const totalScores: Record<string, number> = {};
    for (const p of this.players.values()) {
      totalScores[p.id] = p.totalScore;
    }

    const computedRemainingSeconds =
      this.turnEndsAt !== null
        ? Math.max(0, Math.ceil((this.turnEndsAt - Date.now()) / 1000))
        : Math.max(0, this.turnTimeRemaining);

    const showRevealedHands =
      this.status === "ROUND_END" || this.status === "GAME_OVER";

    return {
      stateVersion: this.stateVersion,
      gameId: this.currentRoundGameId,
      roomId: this.roomId,
      roomCode: this.roomCode,
      gameMode: this.gameMode,
      status: this.status,
      roundNumber: this.roundNumber,
      roundCount: this.roundCount,
      targetPoints: this.targetPoints,
      deckCount: this.deck.deckCount,
      currentTurnPlayerId: currentId,
      turnPhase: this.turnPhase,
      turnTimeLimitSeconds: this.turnTimeLimit,
      turnTimeRemainingSeconds: computedRemainingSeconds,
      turnEndsAt: this.turnEndsAt,
      showTimeLimitSeconds: this.showTimeLimit,
      showEndsAt: null,
      nextRoundEndsAt: this.status === "ROUND_END" ? this.nextRoundEndsAt : null,
      tossResults: this.tossResults,
      tossEndsAt: this.tossEndsAt,
      wildJoker: this.wildJoker,
      wildRank: this.wildRank,
      wildJokerHidden: false,
      jokerRevealedToAll: true,
      topDiscardCard:
        this.discardPile.length > 0
          ? this.discardPile[this.discardPile.length - 1]
          : null,
      previousOpenCard:
        this.turnPhase === "MUST_DRAW" ? this.previousOpenCard : null,
      isInitialOpenCard: false,
      turnCount: this.turnCount,
      recentDiscards: this.discardPile.slice(-5),
      closedDeckCount: this.deck.count,
      discardPileCount: this.discardPile.length,
      players: publicPlayers,
      lastAction,
      winnerId: this.winnerId,
      roundRevealedHands: showRevealedHands ? this.roundRevealedHands : undefined,
      leastCountShowResult: showRevealedHands ? this.leastCountShowResult : undefined,
      roundScores: this.roundScores,
      roundHistory:
        this.roundHistory.length > 0 ? [...this.roundHistory] : undefined,
      totalScores,
      rankings: this.status === "GAME_OVER" ? this.buildRankings() : undefined,
    };
  }

  /** Monotonic broadcast counter; every emitted GAME_STATE carries a strictly greater stateVersion. */
  private stateVersion = 0;

  /**
   * Advance the monotonic state version and emit the state. Every onStateUpdate
   * call in this engine flows through here so clients can detect stale packets.
   */
  private emitStateUpdate(state: PublicGameState): void {
    this.stateVersion += 1;
    state.stateVersion = this.stateVersion;
    if (this.onStateUpdate) {
      this.onStateUpdate(state);
    }
  }

  private broadcastState(lastAction?: PublicGameState["lastAction"]): void {
    this.emitStateUpdate(this.getPublicState(lastAction));
  }

  private validateTurn(playerId: string, requiredPhase: TurnPhase): void {
    if (this.status !== "PLAYING") {
      throw new Error(`Game is not in PLAYING state (current: ${this.status})`);
    }
    const player = this.players.get(playerId);
    if (!player || player.isEliminated) {
      throw new Error("Eliminated players cannot play in this round");
    }
    const currentId = this.getCurrentTurnPlayerId();
    if (playerId !== currentId) {
      throw new Error(`Not your turn! Current turn is player: ${currentId}`);
    }
    if (this.turnPhase !== requiredPhase) {
      throw new Error(
        `Invalid action phase: currently in ${this.turnPhase} phase, required ${requiredPhase}`
      );
    }
  }
}
