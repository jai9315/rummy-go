import { useCallback, useEffect, useRef } from "react";
import { io, Socket } from "socket.io-client";
import { getSocketServerUrl } from "../lib/serverUrl";
import { getActiveSocket, setActiveSocket } from "../lib/socketRegistry";
import { soundEffects } from "../lib/soundEffects";
import { useAuthStore } from "../store/useAuthStore";
import { useFriendsStore } from "../store/useFriendsStore";
import { useGameStore } from "../store/useGameStore";
import {
  Card,
  FriendPresenceUpdate,
  GameMode,
  LobbyPlayer,
  PlayerPokerFacePayload,
  PokerFaceVibe,
  PriorityTossResult,
  PublicGameState,
  RoomInvite,
  TableChatMessage,
  TableReaction,
} from "../types";

export interface UseSocketOptions {
  autoJoin?: boolean;
  password?: string;
  enabled?: boolean;
}

export function useSocket(roomCode?: string, options?: UseSocketOptions) {
  const socketRef = useRef<Socket | null>(null);
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enabled = options?.enabled ?? true;
  const autoJoin = options?.autoJoin ?? true;
  const autoJoinRef = useRef<boolean>(autoJoin);
  const passwordRef = useRef<string | undefined>(options?.password);
  const joinedRoomRef = useRef<string | null>(null);

  autoJoinRef.current = autoJoin;
  if (options?.password !== undefined) {
    passwordRef.current = options.password;
  }

  const token = useAuthStore((s) => s.token);
  const {
    setGameState,
    setPrivateHand,
    setLobbyPlayers,
    setError,
    setKickedMessage,
    setPendingInvite,
    setRoomSettingsOverride,
    addChatMessage,
    clearChatBubble,
    addReaction,
    removeReaction,
    setPlayerPokerFace,
    setPriorityToss,
    setDeckReshuffleNotice,
    returnToLobby: resetToLobbyStore,
  } = useGameStore();

  useEffect(() => {
    if (!token || !enabled) return;

    const socket = io(getSocketServerUrl(), {
      auth: { token },
      transports: ["websocket", "polling"],
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });

    socketRef.current = socket;
    setActiveSocket(socket);
    joinedRoomRef.current = null;

    const requestStateSync = () => {
      if (socket.connected) {
        socket.emit("REQUEST_STATE_SYNC");
      }
    };
    // Mobile tab resume: returning to a background tab (screen lock, app switch)
    // pulls the authoritative GAME_STATE + private hand without a manual refresh.
    const handleVisibilityChange = () => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "visible"
      ) {
        requestStateSync();
      }
    };

    socket.on("connect", () => {
      if (roomCode && autoJoinRef.current) {
        const normalized = roomCode.toUpperCase();
        joinedRoomRef.current = normalized;
        socket.emit("JOIN_ROOM", {
          roomCode: normalized,
          password: passwordRef.current,
        });
      }
      // Safety net alongside JOIN_ROOM's own state push: ask for a fresh snapshot.
      requestStateSync();
    });
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }

    socket.on("GAME_STATE_UPDATE", (state: PublicGameState) => {
      setGameState(state);
    });

    socket.on("PRIORITY_TOSS_RESULT", (payload: PriorityTossResult) => {
      if (!payload || !Array.isArray(payload.tossDraws)) return;
      setPriorityToss(payload);
    });

    socket.on(
      "DECK_RESHUFFLED",
      (payload?: { message?: string }) => {
        setDeckReshuffleNotice(
          payload?.message || "Closed deck reshuffled from open pile"
        );
      }
    );

    socket.on(
      "PRIVATE_HAND_UPDATE",
      (data: { cards: Card[]; sortedBy?: "SUIT" | "RANK" }) => {
        setPrivateHand(data.cards, { applyOrder: Boolean(data.sortedBy) });
      }
    );

    socket.on("ROOM_PLAYERS_UPDATE", (data: { players: LobbyPlayer[] }) => {
      setLobbyPlayers(data.players);
    });

    socket.on(
      "ROOM_SETTINGS_UPDATE",
      (data: {
        roomCode: string;
        gameMode: GameMode;
        targetPoints: number;
        deckCount?: number;
      }) => {
        if (data && data.roomCode) {
          setRoomSettingsOverride({
            roomCode: data.roomCode.toUpperCase(),
            gameMode: data.gameMode,
            targetPoints: data.targetPoints,
            deckCount: data.deckCount,
          });
        }
      }
    );

    socket.on("RETURNED_TO_LOBBY", () => {
      resetToLobbyStore();
    });

    socket.on("KICKED", (data: { message?: string }) => {
      const msg = data?.message || "You were kicked from the room by the host";
      setKickedMessage(msg);
      setError(msg);
      setLobbyPlayers([]);
      resetToLobbyStore();
    });

    socket.on("ROOM_INVITE_RECEIVED", (invite: RoomInvite) => {
      const fromName =
        invite.fromUser?.name || invite.fromUsername || "Your friend";
      const fromId = invite.fromUser?.id || invite.fromUserId;
      setPendingInvite({
        inviteId: invite.inviteId,
        roomCode: invite.roomCode,
        roomName: invite.roomName,
        fromUser: fromId ? { id: fromId, name: fromName } : undefined,
        fromUsername: fromName,
        fromUserId: fromId,
        targetPoints: invite.targetPoints ?? 101,
        gameMode: invite.gameMode ?? "POOL_RUMMY",
        playerCount: invite.playerCount,
        maxPlayers: invite.maxPlayers,
        timestamp: invite.timestamp ?? Date.now(),
      });
      soundEffects.playInviteChime(useGameStore.getState().isMuted);
    });

    socket.on("FRIEND_PRESENCE_UPDATE", (update: FriendPresenceUpdate) => {
      if (update && typeof update.userId === "string") {
        useFriendsStore.getState().applyPresenceUpdate(update);
      }
    });

    socket.on("FRIEND_REQUEST_RECEIVED", () => {
      void useFriendsStore.getState().fetchFriends();
      soundEffects.playInviteChime(useGameStore.getState().isMuted);
    });

    socket.on("FRIENDSHIP_UPDATED", () => {
      void useFriendsStore.getState().fetchFriends();
    });

    socket.on("CHAT_MESSAGE", (msg: TableChatMessage) => {
      addChatMessage(msg);
      setTimeout(() => {
        clearChatBubble(msg.playerId, msg.id);
      }, 4500);
    });

    socket.on("SEND_REACTION", (reaction: TableReaction) => {
      addReaction(reaction);
      setTimeout(() => {
        removeReaction(reaction.id);
      }, 2300);
    });

    socket.on("PLAYER_POKER_FACE", (payload: PlayerPokerFacePayload) => {
      if (!payload || typeof payload.userId !== "string") return;
      setPlayerPokerFace(
        payload.userId,
        payload.vibe ?? null,
        payload.confidence ?? 0,
        payload.updatedAt ?? Date.now()
      );
    });

    socket.on("ERROR", (err: { message: string }) => {
      setError(err.message);
      if (errorTimerRef.current) {
        clearTimeout(errorTimerRef.current);
      }
      errorTimerRef.current = setTimeout(() => {
        setError(null);
      }, 6000);
    });

    return () => {
      if (errorTimerRef.current) {
        clearTimeout(errorTimerRef.current);
        errorTimerRef.current = null;
      }
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }
      if (getActiveSocket() === socket) {
        setActiveSocket(null);
      }
      socket.disconnect();
      socketRef.current = null;
      joinedRoomRef.current = null;
    };
  }, [
    token,
    enabled,
    roomCode,
    setGameState,
    setPrivateHand,
    setLobbyPlayers,
    setError,
    setKickedMessage,
    setPendingInvite,
    setRoomSettingsOverride,
    addChatMessage,
    clearChatBubble,
    addReaction,
    removeReaction,
    setPlayerPokerFace,
    setPriorityToss,
    setDeckReshuffleNotice,
    resetToLobbyStore,
  ]);

  // If autoJoin flips from false -> true after socket already connected (e.g. room metadata loaded), emit JOIN_ROOM
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !socket.connected || !roomCode || !autoJoin) return;
    const normalized = roomCode.toUpperCase();
    if (joinedRoomRef.current !== normalized) {
      joinedRoomRef.current = normalized;
      socket.emit("JOIN_ROOM", {
        roomCode: normalized,
        password: passwordRef.current,
      });
    }
  }, [roomCode, autoJoin]);

  const joinRoom = useCallback(
    (password?: string) => {
      if (!roomCode) return;
      if (password !== undefined) {
        passwordRef.current = password;
      }
      const socket = socketRef.current;
      if (socket && socket.connected) {
        const normalized = roomCode.toUpperCase();
        joinedRoomRef.current = normalized;
        socket.emit("JOIN_ROOM", {
          roomCode: normalized,
          password: passwordRef.current,
        });
      }
    },
    [roomCode]
  );

  const leaveRoom = useCallback(() => {
    joinedRoomRef.current = null;
    socketRef.current?.emit("LEAVE_ROOM");
  }, []);

  const kickPlayer = useCallback((targetUserId: string) => {
    socketRef.current?.emit("KICK_PLAYER", { targetUserId });
  }, []);

  const toggleReady = useCallback(() => {
    socketRef.current?.emit("TOGGLE_READY");
  }, []);

  const startGame = useCallback(() => {
    socketRef.current?.emit("START_GAME");
  }, []);

  const nextRound = useCallback(() => {
    socketRef.current?.emit("NEXT_ROUND");
  }, []);

  const restartMatch = useCallback(() => {
    socketRef.current?.emit("RESTART_MATCH");
  }, []);

  const returnToLobby = useCallback(() => {
    socketRef.current?.emit("RETURN_TO_LOBBY");
    useGameStore.getState().returnToLobby();
  }, []);

  const drawCard = useCallback((source: "CLOSED" | "DISCARD") => {
    socketRef.current?.emit("DRAW_CARD", { source });
  }, []);

  const discardCard = useCallback((cardId: string) => {
    socketRef.current?.emit("DISCARD_CARD", { cardId });
    useGameStore.getState().clearSelection();
  }, []);

  const discardCards = useCallback((cardIds: string[]) => {
    if (!cardIds || cardIds.length === 0) return;
    socketRef.current?.emit("DISCARD_CARDS", { cardIds });
    useGameStore.getState().clearSelection();
  }, []);

  const callLeastCountShow = useCallback(() => {
    socketRef.current?.emit("CALL_SHOW");
  }, []);

  const updateRoomSettings = useCallback(
    (settings: { gameMode?: GameMode; targetPoints?: number; deckCount?: number }) => {
      socketRef.current?.emit("UPDATE_ROOM_SETTINGS", settings);
    },
    []
  );

  const declareGame = useCallback((melds: Card[][], declareCardId: string) => {
    socketRef.current?.emit("DECLARE", { melds, declareCardId });
  }, []);

  const submitMelds = useCallback((melds: Card[][]) => {
    socketRef.current?.emit("SUBMIT_MELDS", { melds });
  }, []);

  const syncMelds = useCallback((melds: Card[][]) => {
    socketRef.current?.emit("SYNC_MELDS", { melds });
  }, []);

  const dropGame = useCallback(() => {
    socketRef.current?.emit("DROP");
  }, []);

  const sortHand = useCallback((by: "SUIT" | "RANK") => {
    socketRef.current?.emit("SORT_HAND", { by });
  }, []);

  const inviteFriend = useCallback(
    (targetUserId: string, targetRoomCode: string) => {
      socketRef.current?.emit("SEND_ROOM_INVITE", {
        targetUserId,
        roomCode: targetRoomCode,
      });
    },
    []
  );

  const acceptRoomInvite = useCallback(
    (inviteId: string | undefined, targetRoomCode: string) => {
      socketRef.current?.emit("ACCEPT_ROOM_INVITE", {
        inviteId,
        roomCode: targetRoomCode,
      });
    },
    []
  );

  const sendChatMessage = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    socketRef.current?.emit("CHAT_MESSAGE", { text: trimmed });
  }, []);

  const sendReaction = useCallback((emoji: string) => {
    if (!emoji) return;
    socketRef.current?.emit("SEND_REACTION", { emoji });
  }, []);

  const sendPokerFaceUpdate = useCallback(
    (vibe: PokerFaceVibe | null, confidence: number) => {
      const targetCode = roomCode?.toUpperCase() || joinedRoomRef.current;
      if (!targetCode) return;
      socketRef.current?.emit("POKER_FACE_UPDATE", {
        roomCode: targetCode,
        vibe,
        confidence,
      });
    },
    [roomCode]
  );

  return {
    socket: socketRef.current,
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
    acceptRoomInvite,
    sendChatMessage,
    sendReaction,
    sendPokerFaceUpdate,
  };
}
