export type Suit = "HEARTS" | "SPADES" | "DIAMONDS" | "CLUBS" | "JOKER";

export type Rank =
  | "A"
  | "2"
  | "3"
  | "4"
  | "5"
  | "6"
  | "7"
  | "8"
  | "9"
  | "10"
  | "J"
  | "Q"
  | "K"
  | "PRINTED_JOKER";

export interface Card {
  id: string; // e.g. "H_A_1", "PJ_1"
  suit: Suit;
  rank: Rank;
  isWildJoker: boolean;
  isPrintedJoker: boolean;
  deckIndex?: number;
}

export type MeldType = "PURE_SEQUENCE" | "IMPURE_SEQUENCE" | "SET" | "INVALID";

export interface MeldGroup {
  type: MeldType;
  cards: Card[];
  isValid: boolean;
  reason?: string;
}

export interface PlayerPublicInfo {
  id: string;
  username: string;
  profileImage: string;
  seatNumber: number;
  cardCount: number;
  isCurrentTurn: boolean;
  isReady: boolean;
  connectionStatus: "CONNECTED" | "DISCONNECTED";
  hasDropped: boolean;
  hasDrawn?: boolean;
  isEliminated: boolean;
  offlineTurnsMissed: number;
  canPlayCurrentRound: boolean;
  score: number;
  /** Closed Joker mode: true once this player has unlocked the Wildcard Joker
   *  (auto-verified server-side). Always true in other modes. */
  jokerUnlocked: boolean;
}

export type GameMode = "POOL_RUMMY" | "CLOSED_JOKER" | "LEAST_COUNT";

export type GameStatus =
  | "WAITING"
  | "TOSS"
  | "DEALING"
  | "PLAYING"
  | "SHOW"
  | "DECLARED"
  | "ROUND_END"
  | "GAME_OVER";

export type TurnPhase = "DRAW" | "DISCARD" | "MUST_DRAW";

export interface LeastCountShowResult {
  callerId: string;
  callerUsername: string;
  outcome: "VALID" | "TIED" | "FALSE";
  callerRawScore: number;
  lowestScore: number;
  playerOutcomes: Record<
    string,
    {
      rawScore: number;
      pointsAwarded: number;
      badge: "VALID_SHOW" | "TIED_SHOW" | "FALSE_SHOW" | "LOWEST_WINNER" | "HAND_SCORE";
      label: string;
    }
  >;
}

export interface TossResult {
  playerId: string;
  username: string;
  card: Card;
  seatIndex: number;
}

/** FCFS (join order) seat entry used by the Priority Toss animation */
export interface PriorityTossPlayer {
  userId: string;
  username: string;
  seatNumber: number;
  profileImage?: string;
}

/** A single toss draw in FCFS (dealing) order */
export interface PriorityTossDraw {
  userId: string;
  username: string;
  card: Card;
  /** Rank priority value (A=14 … K=13 … J=11 … 2=2). Ties are broken by suit ♠>♥>♦>♣ */
  rankValue: number;
}

/**
 * Server-authoritative Priority Toss result emitted as PRIORITY_TOSS_RESULT
 * before Round 1 (~3.5s before dealing) so all clients can play the
 * FCFS -> card draw -> priority rearrange animation in sync.
 */
export interface PriorityTossResult {
  /** Players in FCFS (join) order, seat numbers 1..N before the toss rearrange */
  fcfsOrder: PriorityTossPlayer[];
  /** One face-up toss card per player, in FCFS dealing order */
  tossDraws: PriorityTossDraw[];
  /** Players re-sorted into priority turn order (highest toss card = Seat 1 / first to play) */
  priorityOrder: PriorityTossPlayer[];
}

export interface RoundHistoryEntry {
  roundNumber: number;
  scores: Record<string, number>;
}

export interface PlayerRanking {
  playerId: string;
  username: string;
  totalScore: number;
  rank: number;
}

export interface PublicGameState {
  /** Monotonic per-game broadcast counter; strictly increases on every state emission. */
  stateVersion?: number;
  gameId: string;
  roomId: string;
  roomCode: string;
  gameMode: GameMode;
  status: GameStatus;
  roundNumber: number;
  roundCount: number;
  targetPoints: number;
  deckCount: number;
  currentTurnPlayerId: string;
  turnPhase: TurnPhase;
  turnTimeLimitSeconds: number;
  turnTimeRemainingSeconds: number;
  turnEndsAt?: number | null;
  showTimeLimitSeconds?: number;
  showEndsAt?: number | null;
  nextRoundEndsAt?: number | null;
  tossResults?: TossResult[];
  tossEndsAt?: number | null;
  wildJoker: Card | null;
  wildRank?: Rank;
  wildJokerHidden?: boolean;
  jokerRevealedToAll?: boolean;
  jokerUnlockedPlayerIds?: string[];
  topDiscardCard: Card | null;
  previousOpenCard?: Card | null;
  isInitialOpenCard: boolean;
  turnCount: number;
  recentDiscards?: Card[];
  closedDeckCount: number;
  discardPileCount: number;
  players: PlayerPublicInfo[];
  lastAction?: {
    playerId: string;
    username: string;
    type:
      | "DRAW_CLOSED"
      | "DRAW_OPEN"
      | "DISCARD"
      | "DROP"
      | "DECLARE"
      | "SUBMIT_MELDS"
      | "SKIP_OFFLINE"
      | "SHOW"
      | "UNLOCK_JOKER";
    card?: Card;
    cards?: Card[];
    timestamp: number;
  };
  winnerId?: string;
  winnerMelds?: Card[][];
  roundRevealedHands?: Record<string, Card[][]>;
  leastCountShowResult?: LeastCountShowResult;
  submittedMeldPlayerIds?: string[];
  roundScores?: Record<string, { points: number; totalScore: number; reason: string }>;
  roundHistory?: RoundHistoryEntry[];
  totalScores?: Record<string, number>;
  rankings?: PlayerRanking[];
}

export interface PrivateHandUpdate {
  type: "PRIVATE_HAND_UPDATE";
  playerId: string;
  cards: Card[];
  groups?: Card[][];
  sortedBy?: "SUIT" | "RANK";
  timestamp: number;
}
