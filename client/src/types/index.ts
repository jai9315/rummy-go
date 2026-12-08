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
  id: string;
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
  isEliminated?: boolean;
  offlineTurnsMissed?: number;
  canPlayCurrentRound?: boolean;
  score: number;
  /** Closed Joker mode: true once this player auto-verified a Pure Sequence and unlocked the Wildcard Joker */
  jokerUnlocked?: boolean;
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
 * before Round 1 (~3.5s before dealing) so all clients play the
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
  /** Monotonic per-game broadcast counter; clients ignore GAME_STATE packets with a lower version in the same round. */
  stateVersion?: number;
  gameId: string;
  roomId: string;
  roomCode: string;
  gameMode?: GameMode;
  status: GameStatus;
  roundNumber: number;
  roundCount?: number;
  targetPoints?: number;
  deckCount?: number;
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
  isInitialOpenCard?: boolean;
  turnCount?: number;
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

export interface TableChatMessage {
  id: string;
  roomCode: string;
  playerId: string;
  username: string;
  text: string;
  timestamp: number;
}

export interface ChatBubble {
  id: string;
  playerId: string;
  username: string;
  text: string;
  timestamp: number;
}

export interface TableReaction {
  id: string;
  roomCode: string;
  playerId: string;
  username: string;
  emoji: string;
  timestamp: number;
}

export type FeltTheme = "emerald" | "royal" | "burgundy";

export type PokerFaceVibe = "STONE_COLD" | "SMIRK" | "SWEATING" | "SHOCKED";

export interface PokerFaceState {
  vibe: PokerFaceVibe;
  confidence: number;
  updatedAt?: number;
}

export interface PlayerPokerFacePayload {
  userId: string;
  vibe: PokerFaceVibe | null;
  confidence: number;
  updatedAt: number;
}

export interface RoomInfo {
  id: string;
  roomCode: string;
  roomName: string;
  maxPlayers: number;
  roundCount: number;
  targetPoints?: number;
  gameMode?: GameMode;
  entryPoints: number;
  deckCount?: number;
  turnTimeLimitSeconds?: number;
  hasPassword?: boolean;
  status: string;
  host?: {
    id: string;
    username: string;
    profileImage?: string | null;
  } | null;
  players?: Array<{
    userId: string;
    username: string;
    profileImage: string | null;
    seatNumber: number;
    isReady: boolean;
    connectionStatus: string;
  }>;
  inviteUrl?: string;
  qrCode?: string;
}

export interface FriendUserSummary {
  id: string;
  username: string;
  profileImage?: string | null;
}

export interface FriendItem {
  id: string;
  friendUser: FriendUserSummary | null;
  isOnline: boolean;
  inRoomCode?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface PendingFriendRequest {
  id: string;
  sender: FriendUserSummary | null;
  requester?: FriendUserSummary | null;
  createdAt: string;
}

export interface OutgoingFriendRequest {
  id: string;
  receiver: FriendUserSummary | null;
  addressee?: FriendUserSummary | null;
  createdAt: string;
}

export interface FriendPresenceUpdate {
  userId: string;
  isOnline: boolean;
  inRoomCode: string | null;
}

export interface MatchHistoryItem {
  id: string;
  points: number;
  isWinner: boolean;
  hasDropped: boolean;
  createdAt: string;
  game?: {
    id?: string;
    gameStatus?: string;
    room?: {
      roomName?: string;
      roomCode?: string;
    } | null;
  } | null;
}

export interface ModeStatsSummary {
  matchesPlayed: number;
  wins: number;
  winRate: number;
  avgScore: number;
  bestScore: number | null;
}

export interface MatchOpponentSummary {
  userId: string;
  username: string;
  placement: number;
  finalScore: number;
  isWinner: boolean;
}

export interface RecentMatchSummary {
  matchId: string;
  roomCode: string;
  gameMode: GameMode;
  targetPoints: number;
  roundsPlayed: number;
  durationSeconds: number;
  placement: number;
  finalScore: number;
  isWinner: boolean;
  dropsCount: number;
  falseShowsCount: number;
  createdAt: string;
  opponents: MatchOpponentSummary[];
  players: MatchOpponentSummary[];
}

export interface PlayerStatsResponse {
  matchesPlayed: number;
  wins: number;
  winRate: number;
  avgScore: number;
  bestLeastCountScore: number | null;
  totalDrops: number;
  totalFalseShows: number;
  byMode: Record<GameMode, ModeStatsSummary>;
  recentMatches: RecentMatchSummary[];
}

export type LeaderboardScope = "global" | "friends";
export type LeaderboardModeFilter = "ALL" | GameMode;

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  profileImage: string | null;
  matchesPlayed: number;
  wins: number;
  winRate: number;
  avgScore: number;
}

export interface LeaderboardResponse {
  scope: LeaderboardScope;
  mode: LeaderboardModeFilter;
  leaderboard: LeaderboardEntry[];
}

export interface RoomInvite {
  inviteId?: string;
  roomCode: string;
  roomName: string;
  fromUser?: {
    id: string;
    name: string;
  };
  fromUsername: string;
  fromUserId?: string;
  targetPoints?: number;
  gameMode?: GameMode;
  playerCount?: number;
  maxPlayers?: number;
  timestamp: number;
}

export interface User {
  id: string;
  username: string;
  email?: string;
  profileImage: string;
  isGuest: boolean;
}

export interface LobbyPlayer {
  userId: string;
  username: string;
  profileImage: string;
  seatNumber: number;
  isReady: boolean;
  connectionStatus: "CONNECTED" | "DISCONNECTED";
  isHost: boolean;
}
