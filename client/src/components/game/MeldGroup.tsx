"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  Ungroup
} from "@/components/icons";
import React from "react";
import {
  parseDragDataTransfer,
  RUMMY_DRAG_MIME,
  serializeDragItem,
  TableDragItem,
  TableDropZone,
} from "@/components/game/dragTypes";
import { ClientEvaluator } from "../../lib/clientEvaluator";
import { Card as CardType } from "../../types";
import { Card } from "./Card";

interface MeldGroupProps {
  cards: CardType[];
  groupIndex: number;
  selectedCardIds: string[];
  activeDrag: TableDragItem | null;
  hoveredZone: TableDropZone | null;
  cardOverlapMarginPx?: number;
  isDealingHand?: boolean;
  dealBatchKey?: number;
  dealIndexOffset?: number;
  onCardClick: (cardId: string) => void;
  onMoveSelectedHere?: () => void;
  onUngroup?: () => void;
  onStartDrag: (item: TableDragItem) => void;
  onEndDrag: () => void;
  onHoverZone: (zone: TableDropZone | null) => void;
  onDropOnZone: (item: TableDragItem, zone: TableDropZone) => void;
  onTouchDragStart: (e: React.TouchEvent, item: TableDragItem) => void;
}

export const MeldGroupView: React.FC<MeldGroupProps> = ({
  cards,
  groupIndex,
  selectedCardIds,
  activeDrag,
  hoveredZone,
  cardOverlapMarginPx,
  isDealingHand = false,
  dealBatchKey = 0,
  dealIndexOffset = 0,
  onCardClick,
  onMoveSelectedHere,
  onUngroup,
  onStartDrag,
  onEndDrag,
  onHoverZone,
  onDropOnZone,
  onTouchDragStart,
}) => {
  const meld = ClientEvaluator.evaluateMeld(cards);

  const badgeConfig = {
    PURE_SEQUENCE: {
      label: "Pure Sequence",
      shortLabel: "Pure",
      color: "bg-sage/25 text-sage-bright border-sage/60",
    },
    IMPURE_SEQUENCE: {
      label: "Impure Sequence",
      shortLabel: "Impure",
      color: "bg-steel/25 text-steel-bright border-steel/60",
    },
    SET: {
      label: "Set",
      shortLabel: "Set",
      color: "bg-brass-deep/25 text-brass-bright border-brass-deep/60",
    },
    INVALID: {
      label: "Ungrouped",
      shortLabel: `${cards.length}c`,
      color: "bg-surface-2/80 text-ink border-ink/15",
    },
  }[meld.type];

  const isDrawDrag =
    activeDrag?.kind === "DRAW_CLOSED" || activeDrag?.kind === "DRAW_OPEN";
  const draggingCardId =
    activeDrag?.kind === "HAND_CARD" ? activeDrag.cardId : null;

  // Touch-friendly one-tap regrouping: show "+ Move here" on any group pill
  // whenever at least one selected card comes from outside this group.
  const groupCardIdSet = new Set(cards.map((c) => c.id));
  const canTapMoveSelectedHere = Boolean(
    onMoveSelectedHere &&
      selectedCardIds.length > 0 &&
      selectedCardIds.some((id) => !groupCardIdSet.has(id))
  );

  const isGroupHovered =
    activeDrag !== null &&
    hoveredZone?.zone === "meld-group" &&
    hoveredZone.groupIndex === groupIndex;

  const handleGroupDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = isDrawDrag ? "copy" : "move";
    onHoverZone({ zone: "meld-group", groupIndex });
  };

  const handleGroupDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const item = parseDragDataTransfer(e.dataTransfer, activeDrag);
    if (item) {
      onDropOnZone(item, { zone: "meld-group", groupIndex });
    }
    onEndDrag();
  };

  return (
    <motion.div
      layout={!isDealingHand}
      transition={{ type: "spring", stiffness: 360, damping: 28 }}
      data-drop-zone="meld-group"
      data-group-index={groupIndex}
      onDragOver={handleGroupDragOver}
      onDrop={handleGroupDrop}
      className={`flex flex-col items-center px-1.5 py-1 mobile-landscape:px-1 mobile-landscape:py-0.5 rounded-xl mobile-landscape:rounded-lg border transition-all shrink-0 ${
        isGroupHovered
          ? isDrawDrag
            ? "bg-surface-3/55 border-sage-bright/70 ring-2 ring-sage/60 shadow-[0_0_16px_rgba(0,0,0,0.45)]"
            : "bg-surface-3/50 border-brass-bright ring-2 ring-brass/25"
          : canTapMoveSelectedHere
          ? "bg-surface-2/35 border-brass-bright/55 shadow-[0_0_12px_rgba(246,224,158,0.18)]"
          : isDrawDrag
          ? "bg-surface/60 border-sage/35"
          : "bg-canvas/45 border-ink/10"
      }`}
    >
      {/* Colored Meld Validation Pill (clickable "+ Move here" when cards are selected) & Optional Ungroup Button */}
      <div className="flex items-center gap-1 mb-0.5">
        {canTapMoveSelectedHere ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onMoveSelectedHere?.();
            }}
            title={`Move ${selectedCardIds.length} selected card(s) into this group`}
            className="inline-flex items-center gap-1 text-[9px] sm:text-[10px] mobile-landscape:text-[8px] font-black px-2 py-0.5 mobile-landscape:px-1.5 rounded-full border border-brass-bright bg-brass text-canvas leading-none whitespace-nowrap shadow hover:opacity-90 active:scale-95 transition"
          >
            <span>+ Move here</span>
          </button>
        ) : (
          <span
            className={`text-[9px] sm:text-[10px] mobile-landscape:text-[8px] font-bold px-2 py-0.5 mobile-landscape:px-1.5 rounded-full border leading-none whitespace-nowrap ${badgeConfig.color}`}
          >
            <span className="hidden sm:inline mobile-landscape:hidden">
              {badgeConfig.label}
            </span>
            <span className="sm:hidden mobile-landscape:inline">
              {badgeConfig.shortLabel}
            </span>
          </span>
        )}
        {onUngroup && (
          <button
            type="button"
            onClick={onUngroup}
            className="flex items-center gap-0.5 px-1 py-0.5 rounded-full bg-surface-2/80 hover:bg-surface-3 text-ink hover:text-brass-bright border border-ink/10 text-[9px] font-semibold leading-none transition"
            title="Ungroup cards back to hand"
            aria-label={`Ungroup group ${groupIndex + 1}`}
          >
            <Ungroup className="w-2.5 h-2.5" />
          </button>
        )}
      </div>

      {/* Cards with Dynamic Computed Horizontal Overlap & Lift Clearance */}
      <div className="flex items-end px-0.5 pt-2.5 pb-0.5 mobile-landscape:pt-2 mobile-landscape:pb-0">
        <AnimatePresence mode="popLayout">
          {cards.map((card, cardIdx) => {
            const isBeingDragged = draggingCardId === card.id;
            const isCardDropTarget =
              draggingCardId !== null &&
              draggingCardId !== card.id &&
              hoveredZone?.zone === "meld-group" &&
              hoveredZone.groupIndex === groupIndex &&
              hoveredZone.cardIndex === cardIdx;

            // Stable identity: the unique card.id is the React key (never array index).
            // dealBatchKey still drives the per-deal stagger via staggerDelay/isDealingHand.
            const cardKey = card.id;
            const staggerDelay = isDealingHand
              ? Math.min((dealIndexOffset + cardIdx) * 0.045, 0.65)
              : undefined;

            const overlapStyle =
              cardIdx > 0 && typeof cardOverlapMarginPx === "number"
                ? { marginLeft: `${cardOverlapMarginPx}px` }
                : undefined;

            return (
              <div
                key={cardKey}
                draggable
                style={overlapStyle}
                data-card-id={card.id}
                data-drop-zone="meld-group"
                data-group-index={groupIndex}
                data-card-index={cardIdx}
                onDragStart={(e) => {
                  const dragItem: TableDragItem = {
                    kind: "HAND_CARD",
                    cardId: card.id,
                    card,
                  };
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData(
                    RUMMY_DRAG_MIME,
                    serializeDragItem(dragItem)
                  );
                  e.dataTransfer.setData("text/plain", card.id);
                  onStartDrag(dragItem);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = isDrawDrag ? "copy" : "move";
                  onHoverZone({
                    zone: "meld-group",
                    groupIndex,
                    cardIndex: isDrawDrag ? undefined : cardIdx,
                  });
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const item = parseDragDataTransfer(
                    e.dataTransfer,
                    activeDrag
                  );
                  if (item) {
                    onDropOnZone(item, {
                      zone: "meld-group",
                      groupIndex,
                      cardIndex: item.kind === "HAND_CARD" ? cardIdx : undefined,
                    });
                  }
                  onEndDrag();
                }}
                onDragEnd={onEndDrag}
                onTouchStart={(e) =>
                  onTouchDragStart(e, {
                    kind: "HAND_CARD",
                    cardId: card.id,
                    card,
                  })
                }
                className={`relative z-10 hover:z-30 transition-all touch-pan-x ${
                  cardIdx > 0 && typeof cardOverlapMarginPx !== "number"
                    ? "-ml-4 sm:-ml-5 xl:-ml-6 mobile-landscape:-ml-3.5"
                    : ""
                } ${
                  isCardDropTarget
                    ? "rounded-xl ring-2 ring-brass-bright bg-brass/10"
                    : ""
                }`}
              >
                <Card
                  card={card}
                  size="hand"
                  isSelected={selectedCardIds.includes(card.id)}
                  isDragging={isBeingDragged}
                  dealDelay={staggerDelay}
                  onClick={() => onCardClick(card.id)}
                />
              </div>
            );
          })}
        </AnimatePresence>
      </div>
    </motion.div>
  );
};
