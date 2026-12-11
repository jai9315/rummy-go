import { getPlayerInitials } from "../components/video/VideoTile";
import { formatModeShortLabel } from "./gameModes";
import { POKER_FACE_META } from "./pokerFace";
import type {
  PlayerPublicInfo,
  PokerFaceState,
  PublicGameState,
} from "../types";

export interface ShowdownPolaroidResult {
  dataUrl: string;
  filename: string;
  headline: string;
  modeRoundLabel: string;
  capturedAt: number;
}

export interface CaptureShowdownPolaroidInput {
  gameState: PublicGameState;
  currentUserId?: string;
  pokerFaces: Record<string, PokerFaceState>;
  /** Optional explicit map of playerId -> HTMLVideoElement (falls back to DOM lookup) */
  videoElementsByPlayerId?: Map<string, HTMLVideoElement>;
}

interface CellRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PlayerPointsBadge {
  text: string;
  bg: string;
  border: string;
  color: string;
  accent: "winner" | "false_show" | "penalty" | "neutral";
}

const CANVAS_W = 1080;
const CANVAS_H = 1350;

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

export function buildModeRoundLabel(gameState: PublicGameState): string {
  const modeLabel = formatModeShortLabel(gameState.gameMode);
  const roundNum = gameState.roundNumber || 1;
  return `${modeLabel} • Round ${roundNum}`;
}

export function buildShowdownHeadline(gameState: PublicGameState): string {
  const winner = gameState.players.find((p) => p.id === gameState.winnerId);
  const winnerName = winner?.username || "Champion";

  // Least Count specific headlines
  if (gameState.gameMode === "LEAST_COUNT" && gameState.leastCountShowResult) {
    const res = gameState.leastCountShowResult;
    if (res.outcome === "FALSE") {
      return `${res.callerUsername} Caught on a +50 False Show`;
    }
    if (res.outcome === "TIED") {
      return `${res.callerUsername} Tied the Show (${res.callerRawScore} pts)`;
    }
    return `${res.callerUsername} Called a Winning Show`;
  }

  // Match Complete (GAME_OVER)
  if (gameState.status === "GAME_OVER" && gameState.rankings?.[0]) {
    const champ = gameState.rankings[0].username;
    if (gameState.lastAction?.type === "DECLARE") {
      return `${champ} Declared and Won the Match`;
    }
    return `${champ} Wins the Match`;
  }

  // Rummy / Closed Joker Declare or Drop win
  if (gameState.lastAction?.type === "DROP") {
    return `${winnerName} Takes the Round`;
  }

  return `${winnerName} Declared`;
}

export function buildPlayerPointsStamp(
  gameState: PublicGameState,
  player: PlayerPublicInfo
): PlayerPointsBadge {
  const roundScore = gameState.roundScores?.[player.id];
  const lcOutcome = gameState.leastCountShowResult?.playerOutcomes?.[player.id];
  const isWinner = player.id === gameState.winnerId;

  if (lcOutcome?.badge === "FALSE_SHOW") {
    return {
      text: `+${lcOutcome.pointsAwarded} FALSE SHOW`,
      bg: "rgba(190, 18, 60, 0.94)",
      border: "rgba(253, 164, 175, 0.85)",
      color: "#ffffff",
      accent: "false_show",
    };
  }

  if (lcOutcome?.badge === "VALID_SHOW" || lcOutcome?.badge === "LOWEST_WINNER") {
    return {
      text: `0 pts`,
      bg: "rgba(6, 95, 70, 0.92)",
      border: "rgba(110, 231, 183, 0.8)",
      color: "#ecfdf5",
      accent: "winner",
    };
  }

  if (lcOutcome?.badge === "TIED_SHOW") {
    return {
      text:
        lcOutcome.pointsAwarded === 0
          ? "0 pts (TIED)"
          : `+${lcOutcome.pointsAwarded} TIED`,
      bg: "rgba(146, 64, 14, 0.92)",
      border: "rgba(252, 211, 77, 0.8)",
      color: "#fef3c7",
      accent: "neutral",
    };
  }

  if (isWinner) {
    return {
      text: "0 pts",
      bg: "rgba(6, 95, 70, 0.92)",
      border: "rgba(110, 231, 183, 0.85)",
      color: "#ecfdf5",
      accent: "winner",
    };
  }

  if (player.hasDropped) {
    const pts = roundScore?.points ?? 20;
    return {
      text: `+${pts} DROP`,
      bg: "rgba(120, 53, 15, 0.92)",
      border: "rgba(251, 191, 36, 0.72)",
      color: "#fef3c7",
      accent: "penalty",
    };
  }

  if (roundScore) {
    const isZero = roundScore.points === 0;
    return {
      text: isZero ? "0 pts" : `+${roundScore.points} pts`,
      bg: isZero ? "rgba(6, 95, 70, 0.9)" : "rgba(127, 29, 29, 0.9)",
      border: isZero
        ? "rgba(110, 231, 183, 0.75)"
        : "rgba(252, 165, 165, 0.72)",
      color: "#ffffff",
      accent: isZero ? "winner" : "penalty",
    };
  }

  return {
    text: `${player.score} pts`,
    bg: "rgba(15, 23, 42, 0.88)",
    border: "rgba(212, 175, 55, 0.55)",
    color: "#f6e09e",
    accent: "neutral",
  };
}

function computeCellLayout(
  playerCount: number,
  wellX: number,
  wellY: number,
  wellW: number,
  wellH: number,
  gap: number
): CellRect[] {
  const count = Math.max(1, Math.min(10, playerCount));

  if (count === 1) {
    return [{ x: wellX, y: wellY, w: wellW, h: wellH }];
  }

  if (count === 2) {
    // 2 stacked widescreen frames (natural aspect for LiveKit camera feeds)
    const rowH = (wellH - gap) / 2;
    return [
      { x: wellX, y: wellY, w: wellW, h: rowH },
      { x: wellX, y: wellY + rowH + gap, w: wellW, h: rowH },
    ];
  }

  if (count === 3) {
    // 2 top + 1 centered wide below
    const rowH = (wellH - gap) / 2;
    const topW = (wellW - gap) / 2;
    const bottomW = Math.round(wellW * 0.62);
    const bottomX = wellX + Math.round((wellW - bottomW) / 2);
    return [
      { x: wellX, y: wellY, w: topW, h: rowH },
      { x: wellX + topW + gap, y: wellY, w: topW, h: rowH },
      { x: bottomX, y: wellY + rowH + gap, w: bottomW, h: rowH },
    ];
  }

  if (count === 4) {
    // Classic 2x2 photo booth grid
    const colW = (wellW - gap) / 2;
    const rowH = (wellH - gap) / 2;
    return [
      { x: wellX, y: wellY, w: colW, h: rowH },
      { x: wellX + colW + gap, y: wellY, w: colW, h: rowH },
      { x: wellX, y: wellY + rowH + gap, w: colW, h: rowH },
      { x: wellX + colW + gap, y: wellY + rowH + gap, w: colW, h: rowH },
    ];
  }

  if (count === 5) {
    // 3 top + 2 centered below
    const rowH = (wellH - gap) / 2;
    const topW = (wellW - gap * 2) / 3;
    const botW = (wellW - gap * 2) / 2.25;
    const totalBotW = botW * 2 + gap;
    const botStartX = wellX + (wellW - totalBotW) / 2;
    return [
      { x: wellX, y: wellY, w: topW, h: rowH },
      { x: wellX + topW + gap, y: wellY, w: topW, h: rowH },
      { x: wellX + (topW + gap) * 2, y: wellY, w: topW, h: rowH },
      { x: botStartX, y: wellY + rowH + gap, w: botW, h: rowH },
      { x: botStartX + botW + gap, y: wellY + rowH + gap, w: botW, h: rowH },
    ];
  }

  if (count <= 6) {
    // 6 or fewer players: balanced 3-column grid (rows as needed)
    const cols = 3;
    const rows = Math.ceil(count / cols);
    const colW = (wellW - gap * (cols - 1)) / cols;
    const rowH = (wellH - gap * (rows - 1)) / rows;
    const cells: CellRect[] = [];
    for (let i = 0; i < count; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      cells.push({ x: wellX + col * (colW + gap), y: wellY + row * (rowH + gap), w: colW, h: rowH });
    }
    return cells;
  }

  if (count <= 10) {
    // 7-10 players: 5-column x 2-row grid (matches the on-felt top/flank layout)
    const colW = (wellW - gap * 4) / 5;
    const rowH = (wellH - gap) / 2;
    const cells: CellRect[] = [];
    for (let i = 0; i < count; i++) {
      const col = i % 5;
      const row = Math.floor(i / 5);
      const inRow = Math.min(5, count - row * 5);
      // Center a partial second row
      const rowWidth = inRow * colW + (inRow - 1) * gap;
      const rowStartX = wellX + (wellW - rowWidth) / 2;
      cells.push({ x: rowStartX + col * (colW + gap), y: wellY + row * (rowH + gap), w: colW, h: rowH });
    }
    return cells;
  }

  // 11-12 players: 6-column x 2-row grid
  const colW = (wellW - gap * 5) / 6;
  const rowH = (wellH - gap) / 2;
  const cells: CellRect[] = [];
  for (let i = 0; i < count; i++) {
    const col = i % 6;
    const row = Math.floor(i / 6);
    const inRow = Math.min(6, count - row * 6);
    const rowWidth = inRow * colW + (inRow - 1) * gap;
    const rowStartX = wellX + (wellW - rowWidth) / 2;
    cells.push({ x: rowStartX + col * (colW + gap), y: wellY + row * (rowH + gap), w: colW, h: rowH });
  }
  return cells;
}

function drawAvatarFallback(
  ctx: CanvasRenderingContext2D,
  rect: CellRect,
  player: PlayerPublicInfo
): void {
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2 - 12;

  const grad = ctx.createRadialGradient(
    cx,
    cy,
    12,
    cx,
    cy,
    Math.max(rect.w, rect.h) * 0.72
  );
  grad.addColorStop(0, "#1e293b");
  grad.addColorStop(0.6, "#0f172a");
  grad.addColorStop(1, "#060a14");
  ctx.fillStyle = grad;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

  // Subtle decorative card suit watermark in background
  ctx.save();
  ctx.fillStyle = "rgba(212, 175, 55, 0.06)";
  ctx.font = `700 ${Math.round(Math.min(rect.w, rect.h) * 0.34)}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("RG", cx, cy);
  ctx.restore();

  const avatarRadius = Math.max(38, Math.min(rect.w, rect.h) * 0.21);

  // Outer gold halo
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, avatarRadius + 7, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(212, 175, 55, 0.14)";
  ctx.fill();

  // Slate circle with metallic gold ring
  const circleGrad = ctx.createLinearGradient(
    cx - avatarRadius,
    cy - avatarRadius,
    cx + avatarRadius,
    cy + avatarRadius
  );
  circleGrad.addColorStop(0, "#1e293b");
  circleGrad.addColorStop(0.55, "#0f172a");
  circleGrad.addColorStop(1, "#020617");

  ctx.beginPath();
  ctx.arc(cx, cy, avatarRadius, 0, Math.PI * 2);
  ctx.fillStyle = circleGrad;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#d4af37";
  ctx.stroke();

  // Player initials
  ctx.fillStyle = "#f6e09e";
  ctx.font = `700 ${Math.round(avatarRadius * 0.78)}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(getPlayerInitials(player.username), cx, cy + 2);

  // Camera Off label
  ctx.fillStyle = "rgba(148, 163, 184, 0.85)";
  ctx.font = `600 ${Math.max(14, Math.round(avatarRadius * 0.28))}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(
    player.connectionStatus === "DISCONNECTED" ? "Offline" : "Camera Off",
    cx,
    cy + avatarRadius + 24
  );
  ctx.restore();
}

function drawVideoFrameCover(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  rect: CellRect,
  mirror: boolean
): boolean {
  if (
    video.readyState < 2 ||
    video.videoWidth <= 0 ||
    video.videoHeight <= 0
  ) {
    return false;
  }

  try {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const videoRatio = vw / vh;
    const cellRatio = rect.w / rect.h;

    let sx = 0;
    let sy = 0;
    let sw = vw;
    let sh = vh;

    if (videoRatio > cellRatio) {
      sw = vh * cellRatio;
      sx = (vw - sw) / 2;
    } else {
      sh = vw / cellRatio;
      sy = (vh - sh) / 2;
    }

    ctx.save();
    if (mirror) {
      ctx.translate(rect.x + rect.w, rect.y);
      ctx.scale(-1, 1);
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, rect.w, rect.h);
    } else {
      ctx.drawImage(video, sx, sy, sw, sh, rect.x, rect.y, rect.w, rect.h);
    }
    ctx.restore();
    return true;
  } catch {
    return false;
  }
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: {
    bg: string;
    border: string;
    color: string;
    fontSize: number;
    alignRight?: boolean;
    maxWidth?: number;
  }
): void {
  ctx.save();
  ctx.font = `800 ${options.fontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  const padX = Math.round(options.fontSize * 0.72);
  const padY = Math.round(options.fontSize * 0.42);
  const displayText =
    options.maxWidth !== undefined
      ? truncateText(ctx, text, Math.max(40, options.maxWidth - padX * 2))
      : text;

  const textWidth = ctx.measureText(displayText).width;
  const pillW = textWidth + padX * 2;
  const pillH = options.fontSize + padY * 2;
  const pillX = options.alignRight ? x - pillW : x;

  drawRoundedRectPath(ctx, pillX, y, pillW, pillH, pillH / 2);
  ctx.fillStyle = options.bg;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = options.border;
  ctx.stroke();

  ctx.fillStyle = options.color;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(displayText, pillX + padX, y + pillH / 2 + 1);
  ctx.restore();
}

function collectDomVideoElements(): Map<string, HTMLVideoElement> {
  const map = new Map<string, HTMLVideoElement>();
  if (typeof document === "undefined") return map;
  const nodes = document.querySelectorAll<HTMLVideoElement>(
    "video[data-player-video-id]"
  );
  nodes.forEach((el) => {
    const pid = el.getAttribute("data-player-video-id");
    if (pid) {
      map.set(pid, el);
    }
  });
  return map;
}

/**
 * Captures a single-frame 1080x1350 Polaroid PNG collage completely client-side
 * from all visible LiveKit <video> elements (with gold-ringed avatar fallback).
 * Returns null gracefully if running outside a browser or if Canvas fails.
 */
export function captureShowdownPolaroid({
  gameState,
  currentUserId,
  pokerFaces,
  videoElementsByPlayerId,
}: CaptureShowdownPolaroidInput): ShowdownPolaroidResult | null {
  if (typeof document === "undefined") return null;

  try {
    const canvas = document.createElement("canvas");
    canvas.width = CANVAS_W;
    canvas.height = CANVAS_H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    const videoMap = videoElementsByPlayerId ?? collectDomVideoElements();

    // Order players so Round Winner / Champion appears first, followed by remaining players
    const players = [...gameState.players].slice(0, 12).sort((a, b) => {
      if (a.id === gameState.winnerId) return -1;
      if (b.id === gameState.winnerId) return 1;
      return a.seatNumber - b.seatNumber;
    });

    // 1. Warm Ivory Polaroid Card Stock Background
    const cardGrad = ctx.createLinearGradient(0, 0, CANVAS_W, CANVAS_H);
    cardGrad.addColorStop(0, "#fbf8f1");
    cardGrad.addColorStop(0.55, "#f5efe2");
    cardGrad.addColorStop(1, "#ede4d0");
    ctx.fillStyle = cardGrad;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Subtle outer hairline border
    ctx.strokeStyle = "rgba(180, 146, 70, 0.35)";
    ctx.lineWidth = 4;
    ctx.strokeRect(12, 12, CANVAS_W - 24, CANVAS_H - 24);

    // 2. Dark Obsidian Photo Well Frame
    const wellPadX = 44;
    const wellTop = 44;
    const wellW = CANVAS_W - wellPadX * 2; // 992
    const wellH = 950;

    drawRoundedRectPath(ctx, wellPadX, wellTop, wellW, wellH, 24);
    ctx.fillStyle = "#070b14";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(212, 175, 55, 0.55)";
    ctx.stroke();

    // 3. Draw Each Player Cell inside the Photo Well
    const innerPad = 14;
    const gap = 12;
    const cells = computeCellLayout(
      players.length,
      wellPadX + innerPad,
      wellTop + innerPad,
      wellW - innerPad * 2,
      wellH - innerPad * 2,
      gap
    );

    const pillFontSize = players.length >= 7 ? 12 : players.length >= 5 ? 16 : 20;
    const nameFontSize = players.length >= 7 ? 15 : players.length >= 5 ? 21 : 25;

    players.forEach((player, idx) => {
      const rect = cells[idx];
      if (!rect) return;

      const pointsBadge = buildPlayerPointsStamp(gameState, player);
      const pokerFace = pokerFaces[player.id];
      const videoEl = videoMap.get(player.id);
      const isSelf =
        player.id === currentUserId ||
        videoEl?.getAttribute("data-is-self") === "true";

      ctx.save();
      drawRoundedRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 16);
      ctx.clip();

      // Draw live camera frame or fallback gold-ringed initials avatar
      const drewVideo =
        videoEl && player.connectionStatus !== "DISCONNECTED"
          ? drawVideoFrameCover(ctx, videoEl, rect, isSelf)
          : false;
      if (!drewVideo) {
        drawAvatarFallback(ctx, rect, player);
      }

      // Top subtle vignette for badge legibility
      const topGrad = ctx.createLinearGradient(
        rect.x,
        rect.y,
        rect.x,
        rect.y + 84
      );
      topGrad.addColorStop(0, "rgba(2, 6, 23, 0.72)");
      topGrad.addColorStop(1, "rgba(2, 6, 23, 0)");
      ctx.fillStyle = topGrad;
      ctx.fillRect(rect.x, rect.y, rect.w, 84);

      // Bottom gradient bar for player name & total score
      const botHeight = Math.max(76, Math.round(rect.h * 0.24));
      const botGrad = ctx.createLinearGradient(
        rect.x,
        rect.y + rect.h - botHeight,
        rect.x,
        rect.y + rect.h
      );
      botGrad.addColorStop(0, "rgba(2, 6, 23, 0)");
      botGrad.addColorStop(0.55, "rgba(2, 6, 23, 0.78)");
      botGrad.addColorStop(1, "rgba(2, 6, 23, 0.95)");
      ctx.fillStyle = botGrad;
      ctx.fillRect(rect.x, rect.y + rect.h - botHeight, rect.w, botHeight);

      // Top-left stamp: Round Points / False Show badge
      drawPill(ctx, pointsBadge.text, rect.x + 12, rect.y + 12, {
        bg: pointsBadge.bg,
        border: pointsBadge.border,
        color: pointsBadge.color,
        fontSize: pillFontSize,
        maxWidth: rect.w * 0.56,
      });

      // Top-right stamp: Poker Face Vibe at the moment of showdown
      if (pokerFace?.vibe) {
        const meta = POKER_FACE_META[pokerFace.vibe];
        if (meta) {
          drawPill(ctx, meta.label.toUpperCase(), rect.x + rect.w - 12, rect.y + 12, {
            bg: meta.canvasBg,
            border: meta.canvasBorder,
            color: meta.canvasText,
            fontSize: Math.max(14, pillFontSize - 1),
            alignRight: true,
            maxWidth: rect.w * 0.44,
          });
        }
      }

      // Bottom-left: Player Name
      const displayName = `${player.username}${isSelf ? " (You)" : ""}`;
      ctx.fillStyle = "#ffffff";
      ctx.font = `800 ${nameFontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      const totalScore =
        gameState.totalScores?.[player.id] ?? player.score ?? 0;
      const targetPts = gameState.targetPoints ?? 101;
      const scoreText = `${totalScore}/${targetPts}`;
      ctx.font = `700 ${Math.max(15, nameFontSize - 6)}px ui-monospace, SFMono-Regular, monospace`;
      const scoreTextW = ctx.measureText(scoreText).width;

      ctx.font = `800 ${nameFontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      const nameMaxW = Math.max(80, rect.w - scoreTextW - 44);
      ctx.fillText(
        truncateText(ctx, displayName, nameMaxW),
        rect.x + 16,
        rect.y + rect.h - 14
      );

      // Bottom-right: Total Pool Score
      ctx.fillStyle = "#f6e09e";
      ctx.font = `700 ${Math.max(15, nameFontSize - 6)}px ui-monospace, SFMono-Regular, monospace`;
      ctx.textAlign = "right";
      ctx.textBaseline = "bottom";
      ctx.fillText(scoreText, rect.x + rect.w - 16, rect.y + rect.h - 16);

      ctx.restore();

      // Cell border highlight (Gold for Winner, Crimson for +50 False Show)
      ctx.save();
      drawRoundedRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 16);
      if (pointsBadge.accent === "winner") {
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#f6e09e";
      } else if (pointsBadge.accent === "false_show") {
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#fb7185";
      } else {
        ctx.lineWidth = 2;
        ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
      }
      ctx.stroke();
      ctx.restore();
    });

    // 4. Clean Polaroid Footer (Dekko logo + Mode/Round + Showdown Headline)
    const footerTop = wellTop + wellH + 38;
    const modeRoundLabel = buildModeRoundLabel(gameState);
    const headline = buildShowdownHeadline(gameState);

    // Top row of footer: Dekko crest (left) + Mode & Round badge (right)
    ctx.save();
    ctx.fillStyle = "#111827";
    ctx.font = `700 34px Georgia, "Times New Roman", serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("Dekko", wellPadX, footerTop + 18);

    drawPill(ctx, modeRoundLabel, CANVAS_W - wellPadX, footerTop, {
      bg: "#111827",
      border: "#d4af37",
      color: "#f6e09e",
      fontSize: 20,
      alignRight: true,
    });
    ctx.restore();

    // Subtle gold divider rule
    ctx.save();
    const divGrad = ctx.createLinearGradient(
      wellPadX,
      0,
      CANVAS_W - wellPadX,
      0
    );
    divGrad.addColorStop(0, "rgba(180, 146, 70, 0.1)");
    divGrad.addColorStop(0.5, "rgba(180, 146, 70, 0.65)");
    divGrad.addColorStop(1, "rgba(180, 146, 70, 0.1)");
    ctx.strokeStyle = divGrad;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(wellPadX, footerTop + 58);
    ctx.lineTo(CANVAS_W - wellPadX, footerTop + 58);
    ctx.stroke();
    ctx.restore();

    // Main Showdown Headline (centered, crisp dark-ink typography)
    ctx.save();
    ctx.fillStyle = "#0f172a";
    let headlineSize = 44;
    ctx.font = `900 ${headlineSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    while (
      headlineSize > 26 &&
      ctx.measureText(headline).width > wellW - 16
    ) {
      headlineSize -= 2;
      ctx.font = `900 ${headlineSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      truncateText(ctx, headline, wellW - 12),
      CANVAS_W / 2,
      footerTop + 132
    );
    ctx.restore();

    // Bottom Polaroid metadata watermark
    const capturedAt = Date.now();
    const dateStamp = new Date(capturedAt).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    ctx.save();
    ctx.fillStyle = "#64748b";
    ctx.font = `600 20px ui-monospace, SFMono-Regular, monospace`;
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText(
      `ROOM ${gameState.roomCode} • POOL ${gameState.targetPoints ?? 101}`,
      wellPadX,
      CANVAS_H - 34
    );

    ctx.textAlign = "right";
    ctx.fillText(
      `SHOWDOWN POLAROID • ${dateStamp}`,
      CANVAS_W - wellPadX,
      CANVAS_H - 34
    );
    ctx.restore();

    const dataUrl = canvas.toDataURL("image/png");
    const safeRoom = (gameState.roomCode || "table")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
    const filename = `dekko-showdown-${safeRoom}-r${gameState.roundNumber || 1}.png`;

    return {
      dataUrl,
      filename,
      headline,
      modeRoundLabel,
      capturedAt,
    };
  } catch {
    return null;
  }
}

export function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const [header, base64] = dataUrl.split(",");
    if (!header || !base64) return null;
    const mimeMatch = header.match(/data:([^;]+);base64/);
    const mime = mimeMatch ? mimeMatch[1] : "image/png";
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

export function downloadShowdownPolaroid(polaroid: ShowdownPolaroidResult): void {
  if (typeof document === "undefined") return;
  try {
    const link = document.createElement("a");
    link.href = polaroid.dataUrl;
    link.download = polaroid.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } catch {
    // Ignore download failure
  }
}

/**
 * Shares the Showdown Polaroid using native Web Share API (with PNG File on mobile),
 * falling back cleanly on desktop to clipboard PNG copy or instant PNG download.
 */
export async function shareShowdownPolaroid(
  polaroid: ShowdownPolaroidResult
): Promise<"shared" | "copied" | "downloaded" | "cancelled"> {
  const blob = dataUrlToBlob(polaroid.dataUrl);

  // 1. Mobile / supporting browsers: Web Share API with PNG File attachment
  if (
    blob &&
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof File !== "undefined"
  ) {
    try {
      const file = new File([blob], polaroid.filename, { type: "image/png" });
      const sharePayload: ShareData = {
        title: `Dekko: ${polaroid.modeRoundLabel}`,
        text: `${polaroid.headline} (${polaroid.modeRoundLabel})`,
        files: [file],
      };
      if (
        typeof navigator.canShare !== "function" ||
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share(sharePayload);
        return "shared";
      }
    } catch (err: unknown) {
      if (
        err &&
        typeof err === "object" &&
        "name" in err &&
        (err as { name?: unknown }).name === "AbortError"
      ) {
        return "cancelled";
      }
      // Fall through to desktop clipboard/download fallback
    }
  }

  // 2. Desktop fallback: Copy PNG to clipboard when supported
  if (
    blob &&
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.write === "function" &&
    typeof ClipboardItem !== "undefined"
  ) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": blob }),
      ]);
      return "copied";
    } catch {
      // Fall through to direct download
    }
  }

  // 3. Final fallback: trigger PNG file download
  downloadShowdownPolaroid(polaroid);
  return "downloaded";
}
