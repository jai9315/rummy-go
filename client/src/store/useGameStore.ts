import { create } from "zustand";
import {
  Card,
  ChatBubble,
  FeltTheme,
  GameMode,
  LobbyPlayer,
  PokerFaceState,
  PokerFaceVibe,
  PriorityTossResult,
  PublicGameState,
  RoomInvite,
  TableChatMessage,
  TableReaction,
} from "../types";

export interface SetPrivateHandOptions {
  /**
   * When true (e.g. after SORT_HAND), replace existing group ordering with
   * the newly sorted hand order instead of preserving the old group layout.
   */
  applyOrder?: boolean;
}

const FELT_THEME_STORAGE_KEY = "rummy_felt_theme";

function readInitialFeltTheme(): FeltTheme {
  if (typeof window === "undefined") return "emerald";
  try {
    const saved = window.localStorage.getItem(FELT_THEME_STORAGE_KEY);
    if (saved === "royal" || saved === "burgundy" || saved === "emerald") {
      return saved;
    }
    return "emerald";
  } catch {
    return "emerald";
  }
}

interface GameStoreState {
  gameState: PublicGameState | null;
  privateHand: Card[];
  selectedCardIds: string[];
  handGroups: Card[][];
  lobbyPlayers: LobbyPlayer[];
  isLobbySynced: boolean;
  error: string | null;
  kickedMessage: string | null;
  pendingInvite: RoomInvite | null;
  roomSettingsOverride: {
    roomCode: string;
    gameMode: GameMode;
    targetPoints: number;
    deckCount?: number;
  } | null;
  isMuted: boolean;
  feltTheme: FeltTheme;
  chatMessages: TableChatMessage[];
  activeChatBubbles: Record<string, ChatBubble>;
  unreadChatCount: number;
  activeReactions: TableReaction[];
  pokerFaces: Record<string, PokerFaceState>;
  showDeclareModal: boolean;
  declareCardId: string | null;
  pendingDrawTargetGroupIndex: number | null;
  leastCountOrderRoundKey: string | null;

  priorityToss: PriorityTossResult | null;
  deckReshuffleNotice: { id: number; message: string } | null;
  setGameState: (state: PublicGameState | null) => void;
  setPriorityToss: (payload: PriorityTossResult | null) => void;
  setDeckReshuffleNotice: (message: string | null) => void;
  setPrivateHand: (cards: Card[], options?: SetPrivateHandOptions) => void;
  setPendingDrawTargetGroup: (groupIndex: number | null) => void;
  setLobbyPlayers: (players: LobbyPlayer[]) => void;
  setError: (err: string | null) => void;
  setKickedMessage: (msg: string | null) => void;
  setPendingInvite: (invite: RoomInvite | null) => void;
  clearPendingInvite: () => void;
  setRoomSettingsOverride: (
    override: {
      roomCode: string;
      gameMode: GameMode;
      targetPoints: number;
      deckCount?: number;
    } | null
  ) => void;
  toggleMuted: () => void;
  setFeltTheme: (theme: FeltTheme) => void;
  addChatMessage: (msg: TableChatMessage) => void;
  clearChatBubble: (playerId: string, messageId?: string) => void;
  markChatRead: () => void;
  addReaction: (reaction: TableReaction) => void;
  removeReaction: (reactionId: string) => void;
  setPlayerPokerFace: (
    userId: string,
    vibe: PokerFaceVibe | null,
    confidence?: number,
    updatedAt?: number
  ) => void;
  clearPlayerPokerFace: (userId: string) => void;
  clearPokerFaces: () => void;
  toggleCardSelection: (cardId: string) => void;
  selectCardIds: (cardIds: string[]) => void;
  clearSelection: () => void;
  groupSelectedCards: () => void;
  moveSelectedCardsToGroup: (targetGroupIndex: number) => void;
  ungroupMeld: (groupIndex: number) => void;
  moveCard: (
    cardId: string,
    targetGroupIndex: number,
    targetCardIndex?: number
  ) => void;
  reorderLeastCountCard: (draggedCardId: string, targetCardId: string) => void;
  reorderLeastCountCluster: (draggedCardId: string, targetRank: string) => void;
  setHandGroups: (groups: Card[][]) => void;
  setShowDeclareModal: (show: boolean, declareCardId?: string | null) => void;
  returnToLobby: () => void;
  resetGame: () => void;
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  gameState: null,
  priorityToss: null,
  deckReshuffleNotice: null,
  privateHand: [],
  selectedCardIds: [],
  handGroups: [],
  lobbyPlayers: [],
  isLobbySynced: false,
  error: null,
  kickedMessage: null,
  pendingInvite: null,
  roomSettingsOverride: null,
  isMuted: false,
  feltTheme: readInitialFeltTheme(),
  chatMessages: [],
  activeChatBubbles: {},
  unreadChatCount: 0,
  activeReactions: [],
  pokerFaces: {},
  showDeclareModal: false,
  declareCardId: null,
  pendingDrawTargetGroupIndex: null,
  leastCountOrderRoundKey: null,

  setGameState: (state) =>
    set((prev) => {
      if (!state) {
        return {
          gameState: state,
          isLobbySynced: prev.isLobbySynced,
        };
      }
      // Stale-packet guard: within the same round, ignore any GAME_STATE whose
      // stateVersion is older than the one we already applied (out-of-order socket delivery).
      const prevState = prev.gameState;
      if (
        prevState &&
        state.stateVersion !== undefined &&
        prevState.stateVersion !== undefined &&
        state.roundNumber === prevState.roundNumber &&
        state.stateVersion < prevState.stateVersion
      ) {
        return prev;
      }
      const roundChanged =
        prevState != null && state.roundNumber !== prevState.roundNumber;
      // A delayed packet from an earlier round is never legitimate either — drop it.
      if (prevState && state.roundNumber < prevState.roundNumber) {
        return prev;
      }
      const turnChanged =
        prevState?.currentTurnPlayerId !== state.currentTurnPlayerId;
      // Prune poker face entries for any player who disconnected or left the table
      let nextPokerFaces = prev.pokerFaces;
      const connectedIds = new Set(
        state.players
          .filter((p) => p.connectionStatus !== "DISCONNECTED")
          .map((p) => p.id)
      );
      for (const uid of Object.keys(prev.pokerFaces)) {
        if (!connectedIds.has(uid)) {
          if (nextPokerFaces === prev.pokerFaces) {
            nextPokerFaces = { ...prev.pokerFaces };
          }
          delete nextPokerFaces[uid];
        }
      }
      return {
        gameState: state,
        isLobbySynced: true,
        pokerFaces: nextPokerFaces,
        // Clear the Priority Toss payload once Round 1 begins so the overlay unmounts
        priorityToss: state.status === "TOSS" ? prev.priorityToss : null,
        // Selection is meaningless across a turn hand-off or a new round — never leak it
        selectedCardIds:
          roundChanged || turnChanged ? [] : prev.selectedCardIds,
      };
    }),

  setPriorityToss: (payload) => set({ priorityToss: payload }),

  setDeckReshuffleNotice: (message) =>
    set(
      message
        ? { deckReshuffleNotice: { id: Date.now(), message } }
        : { deckReshuffleNotice: null }
    ),

  setPendingDrawTargetGroup: (groupIndex) =>
    set({ pendingDrawTargetGroupIndex: groupIndex }),

  setPrivateHand: (cards, options) => {
    const currentState = get();
    const currentGroups = currentState.handGroups;
    const pendingTargetGroup = currentState.pendingDrawTargetGroupIndex;
    const gs = currentState.gameState;
    const isLeastCount = gs?.gameMode === "LEAST_COUNT";
    const roundKey = gs ? `${gs.gameId}:${gs.roundNumber}` : null;

    // Preserve user's drag-reordered Least Count card sequence within the same round
    // unless an explicit server sort (options.applyOrder) was requested.
    let orderedPrivateHand = cards;
    if (
      isLeastCount &&
      !options?.applyOrder &&
      roundKey !== null &&
      currentState.leastCountOrderRoundKey === roundKey &&
      currentState.privateHand.length > 0
    ) {
      const incomingById = new Map(cards.map((c) => [c.id, c]));
      const preserved: Card[] = [];
      const seen = new Set<string>();
      for (const prevCard of currentState.privateHand) {
        const fresh = incomingById.get(prevCard.id);
        if (fresh) {
          preserved.push(fresh);
          seen.add(fresh.id);
        }
      }
      for (const fresh of cards) {
        if (!seen.has(fresh.id)) {
          preserved.push(fresh);
        }
      }
      orderedPrivateHand = preserved;
    }

    // Apply incoming order directly when groups are empty or an explicit sort was requested
    if (options?.applyOrder || currentGroups.length === 0) {
      set({
        privateHand: orderedPrivateHand,
        handGroups: orderedPrivateHand.length > 0 ? [orderedPrivateHand] : [],
        selectedCardIds: [],
        pendingDrawTargetGroupIndex: null,
        leastCountOrderRoundKey: isLeastCount ? roundKey : null,
      });
      return;
    }

    // Re-map cards preserving existing groups
    const cardMap = new Map(orderedPrivateHand.map((c) => [c.id, c]));
    let newGroups: Card[][] = [];
    const placedIds = new Set<string>();

    for (const group of currentGroups) {
      const updatedGroup = group
        .map((c) => cardMap.get(c.id))
        .filter((c): c is Card => !!c);
      if (updatedGroup.length > 0) {
        newGroups.push(updatedGroup);
        updatedGroup.forEach((c) => placedIds.add(c.id));
      }
    }

    // Place any newly drawn card(s) into the dropped target meld group (if chosen) or last group
    const unplaced = orderedPrivateHand.filter((c) => !placedIds.has(c.id));
    if (unplaced.length > 0) {
      if (
        pendingTargetGroup !== null &&
        pendingTargetGroup >= 0 &&
        pendingTargetGroup < newGroups.length
      ) {
        newGroups[pendingTargetGroup].push(...unplaced);
      } else if (
        pendingTargetGroup !== null &&
        pendingTargetGroup >= newGroups.length
      ) {
        newGroups.push([...unplaced]);
      } else if (newGroups.length > 0) {
        newGroups[newGroups.length - 1].push(...unplaced);
      } else {
        newGroups.push(unplaced);
      }
    }

    // Strict reconciliation check: the groups must contain exactly the incoming
    // card.id multiset — no missing ids, no duplicates, no length drift. On any
    // mismatch reset local order directly from myHand instead of rendering ghosts.
    const incomingIdSet = new Map<string, number>();
    for (const c of orderedPrivateHand) {
      incomingIdSet.set(c.id, (incomingIdSet.get(c.id) ?? 0) + 1);
    }
    const outgoingIdSet = new Map<string, number>();
    for (const group of newGroups) {
      for (const c of group) {
        outgoingIdSet.set(c.id, (outgoingIdSet.get(c.id) ?? 0) + 1);
      }
    }
    const reconcileMismatch =
      incomingIdSet.size !== outgoingIdSet.size ||
      Array.from(incomingIdSet.entries()).some(
        ([id, count]) => outgoingIdSet.get(id) !== count
      );
    if (reconcileMismatch) {
      newGroups = orderedPrivateHand.length > 0 ? [orderedPrivateHand] : [];
    }

    set({
      privateHand: orderedPrivateHand,
      handGroups: newGroups,
      selectedCardIds: [],
      pendingDrawTargetGroupIndex:
        unplaced.length > 0 ? null : pendingTargetGroup,
      leastCountOrderRoundKey: isLeastCount ? roundKey : null,
    });
  },

  setLobbyPlayers: (players) =>
    set({ lobbyPlayers: players, isLobbySynced: true }),

  setError: (err) => set({ error: err }),

  setKickedMessage: (msg) => set({ kickedMessage: msg }),

  setPendingInvite: (invite) => set({ pendingInvite: invite }),

  clearPendingInvite: () => set({ pendingInvite: null }),

  setRoomSettingsOverride: (override) => set({ roomSettingsOverride: override }),

  toggleMuted: () => set((state) => ({ isMuted: !state.isMuted })),

  setFeltTheme: (feltTheme) => {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(FELT_THEME_STORAGE_KEY, feltTheme);
      } catch {}
    }
    set({ feltTheme });
  },

  addChatMessage: (msg) =>
    set((state) => ({
      chatMessages: [...state.chatMessages, msg].slice(-80),
      activeChatBubbles: {
        ...state.activeChatBubbles,
        [msg.playerId]: {
          id: msg.id,
          playerId: msg.playerId,
          username: msg.username,
          text: msg.text,
          timestamp: msg.timestamp,
        },
      },
      unreadChatCount: state.unreadChatCount + 1,
    })),

  clearChatBubble: (playerId, messageId) =>
    set((state) => {
      const existing = state.activeChatBubbles[playerId];
      if (!existing) return state;
      if (messageId && existing.id !== messageId) return state;
      const next = { ...state.activeChatBubbles };
      delete next[playerId];
      return { activeChatBubbles: next };
    }),

  markChatRead: () => set({ unreadChatCount: 0 }),

  addReaction: (reaction) =>
    set((state) => ({
      activeReactions: [...state.activeReactions, reaction].slice(-20),
    })),

  removeReaction: (reactionId) =>
    set((state) => ({
      activeReactions: state.activeReactions.filter((r) => r.id !== reactionId),
    })),

  setPlayerPokerFace: (userId, vibe, confidence = 0, updatedAt = Date.now()) =>
    set((state) => {
      if (!userId) return state;
      if (vibe === null) {
        if (!(userId in state.pokerFaces)) return state;
        const next = { ...state.pokerFaces };
        delete next[userId];
        return { pokerFaces: next };
      }
      return {
        pokerFaces: {
          ...state.pokerFaces,
          [userId]: { vibe, confidence, updatedAt },
        },
      };
    }),

  clearPlayerPokerFace: (userId) =>
    set((state) => {
      if (!userId || !(userId in state.pokerFaces)) return state;
      const next = { ...state.pokerFaces };
      delete next[userId];
      return { pokerFaces: next };
    }),

  clearPokerFaces: () => set({ pokerFaces: {} }),

  toggleCardSelection: (cardId) => {
    const selected = get().selectedCardIds;
    if (selected.includes(cardId)) {
      set({ selectedCardIds: selected.filter((id) => id !== cardId) });
    } else {
      set({ selectedCardIds: [...selected, cardId] });
    }
  },

  selectCardIds: (cardIds) => {
    const validIds = new Set(get().privateHand.map((c) => c.id));
    set({
      selectedCardIds: Array.from(new Set(cardIds)).filter((id) =>
        validIds.has(id)
      ),
    });
  },

  clearSelection: () => set({ selectedCardIds: [] }),

  groupSelectedCards: () => {
    const { selectedCardIds, handGroups } = get();
    if (selectedCardIds.length === 0) return;

    const selectedSet = new Set(selectedCardIds);
    const selectedCards: Card[] = [];
    const remainingGroups: Card[][] = [];

    for (const group of handGroups) {
      const remainingInGroup: Card[] = [];
      for (const card of group) {
        if (selectedSet.has(card.id)) {
          selectedCards.push(card);
        } else {
          remainingInGroup.push(card);
        }
      }
      if (remainingInGroup.length > 0) {
        remainingGroups.push(remainingInGroup);
      }
    }

    if (selectedCards.length > 0) {
      set({
        handGroups: [...remainingGroups, selectedCards],
        selectedCardIds: [],
      });
    }
  },

  moveSelectedCardsToGroup: (targetGroupIndex) => {
    const { selectedCardIds, handGroups } = get();
    if (
      selectedCardIds.length === 0 ||
      targetGroupIndex < 0 ||
      targetGroupIndex >= handGroups.length
    ) {
      return;
    }

    const selectedSet = new Set(selectedCardIds);
    const movingCards: Card[] = [];

    const stripped = handGroups.map((group) => {
      const kept: Card[] = [];
      for (const card of group) {
        if (selectedSet.has(card.id)) {
          movingCards.push(card);
        } else {
          kept.push(card);
        }
      }
      return kept;
    });

    if (movingCards.length === 0) return;

    stripped[targetGroupIndex] = [
      ...stripped[targetGroupIndex],
      ...movingCards,
    ];
    const cleanedGroups = stripped.filter((g) => g.length > 0);
    set({
      handGroups: cleanedGroups,
      selectedCardIds: [],
    });
  },

  ungroupMeld: (groupIndex) => {
    const { handGroups } = get();
    if (
      handGroups.length <= 1 ||
      groupIndex < 0 ||
      groupIndex >= handGroups.length
    ) {
      return;
    }

    const releasedCards = handGroups[groupIndex];
    const remainingGroups = handGroups.filter((_, idx) => idx !== groupIndex);

    if (remainingGroups.length === 0) {
      set({ handGroups: [releasedCards], selectedCardIds: [] });
      return;
    }

    // Merge released cards back into the first (ungrouped) pool
    const updatedGroups = remainingGroups.map((group, idx) =>
      idx === 0 ? [...group, ...releasedCards] : group
    );
    set({ handGroups: updatedGroups, selectedCardIds: [] });
  },

  moveCard: (cardId, targetGroupIndex, targetCardIndex) => {
    const { handGroups } = get();
    let sourceGroupIndex = -1;
    let sourceCardIndex = -1;

    for (let g = 0; g < handGroups.length; g++) {
      const idx = handGroups[g].findIndex((c) => c.id === cardId);
      if (idx !== -1) {
        sourceGroupIndex = g;
        sourceCardIndex = idx;
        break;
      }
    }

    if (sourceGroupIndex === -1 || sourceCardIndex === -1) return;

    // No-op if dropped onto exact same position in same group
    if (
      sourceGroupIndex === targetGroupIndex &&
      targetCardIndex !== undefined &&
      targetCardIndex === sourceCardIndex
    ) {
      return;
    }

    const nextGroups = handGroups.map((group) => [...group]);
    const [movedCard] = nextGroups[sourceGroupIndex].splice(sourceCardIndex, 1);
    if (!movedCard) return;

    if (targetGroupIndex >= nextGroups.length) {
      // Dropped into a brand-new group target
      nextGroups.push([movedCard]);
    } else if (targetGroupIndex >= 0) {
      const destination = nextGroups[targetGroupIndex];
      const insertAt =
        targetCardIndex === undefined
          ? destination.length
          : Math.min(Math.max(0, targetCardIndex), destination.length);
      destination.splice(insertAt, 0, movedCard);
    } else {
      nextGroups[0].push(movedCard);
    }

    const cleanedGroups = nextGroups.filter((group) => group.length > 0);
    set({ handGroups: cleanedGroups });
  },

  reorderLeastCountCard: (draggedCardId, targetCardId) => {
    if (!draggedCardId || !targetCardId || draggedCardId === targetCardId) {
      return;
    }
    const { privateHand, gameState } = get();
    const draggedCard = privateHand.find((c) => c.id === draggedCardId);
    const targetCard = privateHand.find((c) => c.id === targetCardId);
    if (!draggedCard || !targetCard) return;

    const roundKey = gameState
      ? `${gameState.gameId}:${gameState.roundNumber}`
      : null;

    // Reorder within the same rank cluster
    if (draggedCard.rank === targetCard.rank) {
      const next = [...privateHand];
      const fromIdx = next.findIndex((c) => c.id === draggedCardId);
      const toIdx = next.findIndex((c) => c.id === targetCardId);
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      set({
        privateHand: next,
        handGroups: [next],
        leastCountOrderRoundKey: roundKey,
      });
      return;
    }

    // Different rank -> move the dragged card's rank cluster to the target rank cluster's slot
    get().reorderLeastCountCluster(draggedCardId, targetCard.rank);
  },

  reorderLeastCountCluster: (draggedCardId, targetRank) => {
    const { privateHand, gameState } = get();
    const draggedCard = privateHand.find((c) => c.id === draggedCardId);
    if (!draggedCard || draggedCard.rank === targetRank) return;

    // Build rank clusters in current order
    const clusterOrder: string[] = [];
    const clusterMap = new Map<string, Card[]>();
    for (const card of privateHand) {
      const key = card.rank;
      if (!clusterMap.has(key)) {
        clusterOrder.push(key);
        clusterMap.set(key, []);
      }
      clusterMap.get(key)!.push(card);
    }

    const fromClusterIdx = clusterOrder.indexOf(draggedCard.rank);
    const toClusterIdx = clusterOrder.indexOf(targetRank);
    if (
      fromClusterIdx === -1 ||
      toClusterIdx === -1 ||
      fromClusterIdx === toClusterIdx
    ) {
      return;
    }

    const nextOrder = [...clusterOrder];
    const [movedRank] = nextOrder.splice(fromClusterIdx, 1);
    nextOrder.splice(toClusterIdx, 0, movedRank);

    const nextHand = nextOrder.flatMap((r) => clusterMap.get(r) ?? []);
    const roundKey = gameState
      ? `${gameState.gameId}:${gameState.roundNumber}`
      : null;

    set({
      privateHand: nextHand,
      handGroups: [nextHand],
      leastCountOrderRoundKey: roundKey,
    });
  },

  setHandGroups: (groups) => set({ handGroups: groups }),

  setShowDeclareModal: (show, declareCardId = null) =>
    set({ showDeclareModal: show, declareCardId }),

  returnToLobby: () =>
    set({
      gameState: null,
      priorityToss: null,
      deckReshuffleNotice: null,
      privateHand: [],
      selectedCardIds: [],
      handGroups: [],
      showDeclareModal: false,
      declareCardId: null,
    }),

  resetGame: () =>
    set({
      gameState: null,
      priorityToss: null,
      deckReshuffleNotice: null,
      privateHand: [],
      selectedCardIds: [],
      handGroups: [],
      lobbyPlayers: [],
      isLobbySynced: false,
      error: null,
      kickedMessage: null,
      roomSettingsOverride: null,
      chatMessages: [],
      activeChatBubbles: {},
      unreadChatCount: 0,
      activeReactions: [],
      pokerFaces: {},
      showDeclareModal: false,
      declareCardId: null,
    }),
}));
