"use client";

import {
  LiveKitRoom,
  RoomAudioRenderer,
  useConnectionState,
  useLocalParticipant,
  useParticipants,
  useSpeakingParticipants,
  useTracks,
} from "@livekit/components-react";
import {
  ConnectionState,
  MediaDeviceFailure,
  RemoteAudioTrack,
  Track,
} from "livekit-client";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AttachableVideoTrack } from "@/components/video/VideoTile";
import { api } from "@/lib/api";
import {
  DISCONNECTED_FAILURE,
  UNREACHABLE_FAILURE,
  categorizeRoomError,
  categorizeTokenError,
} from "@/lib/videoFailure";
import { useAuthStore } from "@/store/useAuthStore";
import { useVideoStore } from "@/store/useVideoStore";

export interface PlayerMediaInfo {
  videoTrack?: AttachableVideoTrack;
  isMuted: boolean;
  isSpeaking: boolean;
  cameraLabel: string;
}

interface LiveKitMediaContextValue {
  isConnected: boolean;
  getPlayerMedia: (playerId: string, isSelf?: boolean) => PlayerMediaInfo;
}

const defaultMediaContext: LiveKitMediaContextValue = {
  isConnected: false,
  getPlayerMedia: (_playerId, isSelf) => ({
    videoTrack: undefined,
    isMuted: true,
    isSpeaking: false,
    cameraLabel: isSelf ? "Camera Off" : "Offline",
  }),
};

const LiveKitMediaContext =
  createContext<LiveKitMediaContextValue>(defaultMediaContext);

export function useLiveKitMedia(): LiveKitMediaContextValue {
  return useContext(LiveKitMediaContext);
}

function isPermissionOrDeviceError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = "name" in err ? String((err as { name?: unknown }).name) : "";
  const message =
    "message" in err ? String((err as { message?: unknown }).message) : "";
  return (
    name === "NotAllowedError" ||
    name === "PermissionDeniedError" ||
    name === "NotFoundError" ||
    name === "DevicesNotFoundError" ||
    name === "NotReadableError" ||
    /permission|camera|video|device|not allowed/i.test(message)
  );
}

interface LiveKitMediaBridgeProps {
  audioOnlyMode: boolean;
  children: React.ReactNode;
}

/**
 * Connected LiveKit media bridge. MUST ONLY be rendered inside <LiveKitRoom>.
 * All LiveKit hooks and <RoomAudioRenderer /> live strictly inside this component
 * so perimeter opponent tiles, bottom-left local tile, and spotlight modal all
 * consume real LiveKit tracks from a single connection.
 */
function LiveKitMediaBridge({
  audioOnlyMode,
  children,
}: LiveKitMediaBridgeProps) {
  const user = useAuthStore((s) => s.user);
  const {
    isMicMuted,
    isCameraOff,
    cameraPermissionDenied,
    micPermissionDenied,
    activeSpeakers,
    mutedRemotePlayerIds,
    setCameraPermissionDenied,
    setMicPermissionDenied,
    setActiveSpeakers,
    setVideoStatus,
  } = useVideoStore();

  const connectionState = useConnectionState();
  const { localParticipant, cameraTrack } = useLocalParticipant();
  const participants = useParticipants();
  const speakingParticipants = useSpeakingParticipants();
  const trackReferences = useTracks(
    [Track.Source.Camera, Track.Source.Microphone],
    { onlySubscribed: false }
  );

  const isRoomConnected = connectionState === ConnectionState.Connected;

  // Publish live connection state for the Top HUD Bar badge
  useEffect(() => {
    if (!isRoomConnected) {
      setVideoStatus("connecting", "Connecting...");
    } else if (audioOnlyMode || cameraPermissionDenied) {
      setVideoStatus("audio-only", "Audio Only");
    } else {
      setVideoStatus("live", "Live Video");
    }
  }, [isRoomConnected, audioOnlyMode, cameraPermissionDenied, setVideoStatus]);

  // Sync active speaker identities into video store
  useEffect(() => {
    const speakerIds = speakingParticipants.map((p) => p.identity);
    setActiveSpeakers(speakerIds);
  }, [speakingParticipants, setActiveSpeakers]);

  // Apply microphone toggle once LiveKit room is connected (single media controller)
  useEffect(() => {
    if (!localParticipant || !isRoomConnected) return;
    if (micPermissionDenied && !isMicMuted) return;
    const shouldEnable = !isMicMuted;
    if (localParticipant.isMicrophoneEnabled === shouldEnable) return;

    localParticipant.setMicrophoneEnabled(shouldEnable).catch((err: unknown) => {
      console.warn("Microphone toggle failed:", err);
      if (isPermissionOrDeviceError(err)) {
        setMicPermissionDenied(true);
      }
    });
  }, [
    localParticipant,
    isRoomConnected,
    isMicMuted,
    micPermissionDenied,
    setMicPermissionDenied,
  ]);

  // Apply camera toggle once LiveKit room is connected; fall back to audio-only on denial
  useEffect(() => {
    if (!localParticipant || !isRoomConnected) return;
    if (cameraPermissionDenied && !isCameraOff) return;
    const shouldEnable = !isCameraOff;
    if (localParticipant.isCameraEnabled === shouldEnable) return;

    localParticipant.setCameraEnabled(shouldEnable).catch((err: unknown) => {
      console.warn(
        "Camera unavailable or denied, falling back to audio-only:",
        err
      );
      if (isPermissionOrDeviceError(err)) {
        setCameraPermissionDenied(true);
      }
    });
  }, [
    localParticipant,
    isRoomConnected,
    isCameraOff,
    cameraPermissionDenied,
    setCameraPermissionDenied,
  ]);

  // Apply local per-opponent mute directly onto subscribed RemoteAudioTracks
  useEffect(() => {
    const mutedSet = new Set(mutedRemotePlayerIds);
    for (const ref of trackReferences) {
      if (ref.source !== Track.Source.Microphone) continue;
      const track = ref.publication?.track;
      if (track instanceof RemoteAudioTrack) {
        const shouldSilence = mutedSet.has(ref.participant.identity);
        track.setVolume(shouldSilence ? 0 : 1);
      }
    }
  }, [trackReferences, mutedRemotePlayerIds]);

  const activeSpeakerSet = useMemo(
    () => new Set(activeSpeakers),
    [activeSpeakers]
  );

  const localCameraPub =
    cameraTrack ?? localParticipant?.getTrackPublication(Track.Source.Camera);
  const localCameraTrack =
    !isCameraOff &&
    !cameraPermissionDenied &&
    localCameraPub &&
    !localCameraPub.isMuted
      ? localCameraPub.track
      : undefined;

  const getPlayerMedia = useCallback(
    (playerId: string, isSelf = false): PlayerMediaInfo => {
      if (isSelf || playerId === user?.id) {
        return {
          videoTrack: localCameraTrack,
          isMuted: isMicMuted || micPermissionDenied,
          isSpeaking:
            activeSpeakerSet.has(playerId) ||
            Boolean(localParticipant?.isSpeaking),
          cameraLabel: cameraPermissionDenied
            ? "Audio Only"
            : isCameraOff
            ? "Camera Off"
            : "Starting...",
        };
      }

      const remoteParticipant = participants.find(
        (p) => p.identity === playerId
      );
      const cameraTrackRef = trackReferences.find(
        (t) =>
          t.participant.identity === playerId &&
          t.source === Track.Source.Camera &&
          !t.publication?.isMuted &&
          Boolean(t.publication?.track)
      );
      const micTrackRef = trackReferences.find(
        (t) =>
          t.participant.identity === playerId &&
          t.source === Track.Source.Microphone
      );

      const isRemoteMuted = remoteParticipant
        ? !remoteParticipant.isMicrophoneEnabled
        : micTrackRef?.publication?.isMuted ?? true;

      const isRemoteSpeaking =
        activeSpeakerSet.has(playerId) ||
        Boolean(remoteParticipant?.isSpeaking);

      return {
        videoTrack: cameraTrackRef?.publication?.track,
        isMuted: isRemoteMuted,
        isSpeaking: isRemoteSpeaking,
        cameraLabel: remoteParticipant ? "Camera Off" : "Connected",
      };
    },
    [
      user?.id,
      localCameraTrack,
      isMicMuted,
      micPermissionDenied,
      activeSpeakerSet,
      localParticipant?.isSpeaking,
      cameraPermissionDenied,
      isCameraOff,
      participants,
      trackReferences,
    ]
  );

  const contextValue = useMemo<LiveKitMediaContextValue>(
    () => ({
      isConnected: isRoomConnected,
      getPlayerMedia,
    }),
    [isRoomConnected, getPlayerMedia]
  );

  return (
    <LiveKitMediaContext.Provider value={contextValue}>
      {children}
      <RoomAudioRenderer />
    </LiveKitMediaContext.Provider>
  );
}

const MAX_AUTO_RETRIES = 3;
const RETRY_BACKOFF_MS = [1500, 4000, 8000];
const CONNECT_WATCHDOG_MS = 12000;

interface ConnectionWatchdogProps {
  onConnected: () => void;
  onUnreachable: () => void;
  onDropped: () => void;
}

/**
 * Watches the live connection INSIDE <LiveKitRoom>.
 * - Connected -> reports success once.
 * - Connected -> Disconnected transition -> reports a hard drop.
 * - Never connects within CONNECT_WATCHDOG_MS -> reports unreachable.
 */
function ConnectionWatchdog({
  onConnected,
  onUnreachable,
  onDropped,
}: ConnectionWatchdogProps) {
  const connectionState = useConnectionState();
  const wasConnectedRef = useRef(false);
  const reportedRef = useRef(false);
  const onConnectedRef = useRef(onConnected);
  const onUnreachableRef = useRef(onUnreachable);
  const onDroppedRef = useRef(onDropped);
  onConnectedRef.current = onConnected;
  onUnreachableRef.current = onUnreachable;
  onDroppedRef.current = onDropped;

  useEffect(() => {
    if (connectionState === ConnectionState.Connected) {
      wasConnectedRef.current = true;
      if (!reportedRef.current) {
        reportedRef.current = true;
        onConnectedRef.current();
      }
      return;
    }
    if (
      wasConnectedRef.current &&
      connectionState === ConnectionState.Disconnected
    ) {
      onDroppedRef.current();
    }
  }, [connectionState]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!wasConnectedRef.current) {
        onUnreachableRef.current();
      }
    }, CONNECT_WATCHDOG_MS);
    return () => window.clearTimeout(timer);
  }, []);

  return null;
}

interface VideoOverlayProps {
  roomCode: string;
  children?: React.ReactNode;
}

/**
 * Wraps the active Dekko Table in a single resilient LiveKit connection.
 * When LiveKit is unavailable, offline, or credentials are placeholders, renders
 * children directly inside a safe fallback context (ZERO LiveKit hooks called).
 */
export const VideoOverlay: React.FC<VideoOverlayProps> = ({
  roomCode,
  children,
}) => {
  const [token, setToken] = useState<string | null>(null);
  const [serverUrl, setServerUrl] = useState<string | null>(null);
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);

  const autoRetryCountRef = useRef(0);
  const retryTimerRef = useRef<number | null>(null);
  // Stable LiveKitRoom options: creating a new object identity every render
  // can tear down and re-establish the Room — keep it memoized once.
  const roomOptions = useMemo(
    () => ({
      adaptiveStream: true,
      dynacast: true,
    }),
    []
  );

  const {
    cameraPermissionDenied,
    retryNonce,
    videoStatus,
    setVideoCredentials,
    setCameraPermissionDenied,
    setMicPermissionDenied,
    setConnectionError,
    setVideoStatus,
    requestRetry,
    resetVideo,
  } = useVideoStore();

  const requestRetryRef = useRef(requestRetry);
  requestRetryRef.current = requestRetry;
  const scheduleAutoRetry = useCallback(
    (retryable: boolean) => {
      if (!retryable) return;
      const attempt = autoRetryCountRef.current;
      if (attempt >= MAX_AUTO_RETRIES) {
        console.warn(
          `LiveKit: auto-retry budget exhausted (${MAX_AUTO_RETRIES} attempts). Use the Retry Video button.`
        );
        return;
      }
      const delay = RETRY_BACKOFF_MS[attempt] ?? RETRY_BACKOFF_MS[RETRY_BACKOFF_MS.length - 1];
      autoRetryCountRef.current = attempt + 1;
      console.warn(
        `LiveKit: scheduling auto-retry ${attempt + 1}/${MAX_AUTO_RETRIES} in ${delay}ms`
      );
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = window.setTimeout(() => {
        retryTimerRef.current = null;
        setVideoStatus("connecting", "Connecting...");
        requestRetryRef.current();
      }, delay);
    },
    [setVideoStatus]
  );

  // Auto-retry budget refills once the connection is healthy again
  useEffect(() => {
    if (videoStatus === "live" || videoStatus === "audio-only") {
      autoRetryCountRef.current = 0;
    }
  }, [videoStatus]);

  // Cleanup any pending auto-retry timer on unmount
  useEffect(() => {
    return () => {
      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    setToken(null);
    setServerUrl(null);
    setFallbackReason(null);
    setVideoStatus("connecting", "Connecting...");

    api
      .getLiveKitToken(roomCode)
      .then((data) => {
        if (!mounted) return;
        if (data?.token && data?.serverUrl) {
          if (data.serverUrl.includes("your-livekit-server.example.com")) {
            console.warn(
              "LiveKit: placeholder LIVEKIT_URL detected in server env — set a real wss:// URL"
            );
            setFallbackReason("Configure LIVEKIT_URL");
            setConnectionError("Placeholder LiveKit URL detected in server configuration");
            setVideoStatus("offline", "Configure LiveKit");
            return;
          }
          setToken(data.token);
          setServerUrl(data.serverUrl);
          setVideoCredentials(data.token, data.serverUrl);
          setFallbackReason(null);
        } else {
          console.warn("LiveKit: token endpoint returned an empty payload");
          setFallbackReason("Video Unavailable");
          setConnectionError("Token endpoint returned no credentials");
          setVideoStatus("offline", "Token error");
          scheduleAutoRetry(true);
        }
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        const failure = categorizeTokenError(err);
        console.warn(`LiveKit: ${failure.detail}`);
        setToken(null);
        setServerUrl(null);
        setFallbackReason(failure.label);
        setConnectionError(failure.detail);
        setVideoStatus("offline", failure.label);
        scheduleAutoRetry(failure.retryable);
      });

    return () => {
      mounted = false;
    };
  }, [
    roomCode,
    retryNonce,
    setVideoCredentials,
    setConnectionError,
    setVideoStatus,
    scheduleAutoRetry,
  ]);

  // Reset store credentials cleanly on unmount
  useEffect(() => {
    return () => {
      resetVideo();
    };
  }, [resetVideo]);

  const handleMediaDeviceFailure = useCallback(
    (failure?: MediaDeviceFailure, kind?: MediaDeviceKind) => {
      console.warn("LiveKit media device failure:", failure, kind);
      if (kind === "videoinput") {
        setCameraPermissionDenied(true);
        return;
      }
      if (kind === "audioinput") {
        setMicPermissionDenied(true);
        return;
      }
      setCameraPermissionDenied(true);
    },
    [setCameraPermissionDenied, setMicPermissionDenied]
  );

  const handleLiveKitError = useCallback(
    (err: Error) => {
      const failure = categorizeRoomError(err);
      console.warn(`LiveKit: ${failure.detail}`);
      if (failure.kind === "permission") {
        setCameraPermissionDenied(true);
        return;
      }
      setConnectionError(failure.detail);
      setFallbackReason(failure.label);
      setVideoStatus("offline", failure.label);
      scheduleAutoRetry(failure.retryable);
    },
    [setCameraPermissionDenied, setConnectionError, setVideoStatus, scheduleAutoRetry]
  );

  const handleWatchdogConnected = useCallback(() => {
    autoRetryCountRef.current = 0;
  }, []);

  const handleWatchdogUnreachable = useCallback(() => {
    console.warn(`LiveKit: ${UNREACHABLE_FAILURE.detail}`);
    setToken(null);
    setServerUrl(null);
    setConnectionError(UNREACHABLE_FAILURE.detail);
    setFallbackReason(UNREACHABLE_FAILURE.label);
    setVideoStatus("offline", UNREACHABLE_FAILURE.label);
    scheduleAutoRetry(true);
  }, [setConnectionError, setVideoStatus, scheduleAutoRetry]);

  const handleWatchdogDropped = useCallback(() => {
    console.warn(`LiveKit: ${DISCONNECTED_FAILURE.detail}`);
    setToken(null);
    setServerUrl(null);
    setConnectionError(DISCONNECTED_FAILURE.detail);
    setFallbackReason(DISCONNECTED_FAILURE.label);
    setVideoStatus("offline", DISCONNECTED_FAILURE.label);
    scheduleAutoRetry(DISCONNECTED_FAILURE.retryable);
  }, [setConnectionError, setVideoStatus, scheduleAutoRetry]);

  const fallbackContext = useMemo<LiveKitMediaContextValue>(
    () => ({
      isConnected: false,
      getPlayerMedia: (_playerId, isSelf) => ({
        videoTrack: undefined,
        isMuted: true,
        isSpeaking: false,
        cameraLabel: isSelf ? "Avatar" : "Connected",
      }),
    }),
    []
  );

  if (token && serverUrl && !fallbackReason) {
    return (
      <LiveKitRoom
        token={token}
        serverUrl={serverUrl}
        connect={true}
        video={false}
        audio={false}
        options={roomOptions}
        onMediaDeviceFailure={handleMediaDeviceFailure}
        onError={handleLiveKitError}
        className="w-full h-full flex flex-col flex-1 min-h-0"
      >
        <ConnectionWatchdog
          onConnected={handleWatchdogConnected}
          onUnreachable={handleWatchdogUnreachable}
          onDropped={handleWatchdogDropped}
        />
        <LiveKitMediaBridge audioOnlyMode={cameraPermissionDenied}>
          {children}
        </LiveKitMediaBridge>
      </LiveKitRoom>
    );
  }

  // Fallback: ZERO LiveKit hooks. Children still render the full table & avatars cleanly
  return (
    <LiveKitMediaContext.Provider value={fallbackContext}>
      <div className="w-full h-full flex flex-col flex-1 min-h-0">{children}</div>
    </LiveKitMediaContext.Provider>
  );
};

// Backwards-compatible fallback export for VideoErrorBoundary
export const VideoFallbackGrid: React.FC<{ children?: React.ReactNode }> = ({
  children,
}) => (
  <LiveKitMediaContext.Provider value={defaultMediaContext}>
    <div className="w-full h-full flex flex-col flex-1 min-h-0">{children}</div>
  </LiveKitMediaContext.Provider>
);
