import { useEffect, useRef, useState } from "react";
import PlayingCard from "./PlayingCard";
import { GROUP_LABELS, TIMING } from "../util/gameConstants";

function getGroupBadge(group) {
  if (group.cards.length < 3) return { text: "Loose", tone: "muted" };
  if (group.cards.length > 4) return { text: "Max 4 cards", tone: "muted" };
  if (group.validation?.valid) {
    const pure = group.validation.type.includes("pure-sequence") &&
      group.validation.type !== "impure-sequence";
    return {
      text: GROUP_LABELS[group.validation.type] || "Valid",
      tone: pure ? "pure" : "valid",
    };
  }
  if (group.cards.length === 4) {
    const naturals = group.cards.filter((card) => card.type === "normal");
    const looksLikeSequence =
      naturals.length < 4 || new Set(naturals.map((card) => card.suit)).size === 1;
    return looksLikeSequence
      ? { text: "4 cards: pure only", tone: "invalid" }
      : { text: "Unmatched", tone: "muted" };
  }
  return { text: "Invalid", tone: "invalid" };
}

const DRAG_START_PX = 6;

// The game may be turned sideways (full screen on an upright phone). Pointer
// positions are on the real screen, so convert movement into the game's own axes.
function screenToLocal(element) {
  const viewport = element?.closest?.(".rt-viewport");
  const transform = viewport ? getComputedStyle(viewport).transform : "none";
  if (!transform || transform === "none" || typeof DOMMatrix === "undefined") {
    return (x, y) => ({ x, y });
  }
  const inverse = new DOMMatrix(transform).inverse();
  return (x, y) => {
    const point = inverse.transformPoint(new DOMPoint(x, y, 0, 0));
    return { x: point.x, y: point.y };
  };
}

// Where a card dropped at screen point (x, y) should go.
function findDropTarget(x, y, toLocal) {
  const element = document.elementFromPoint(x, y);
  if (!element) return null;
  if (element.closest("[data-drop-discard]")) return { kind: "discard", key: "discard" };

  const slot = element.closest("[data-card-slot]");
  if (slot) {
    const groupIndex = Number(slot.dataset.groupIndex);
    const rect = slot.getBoundingClientRect();
    // Over the right half of a card: insert after it (before the next card).
    const centre = toLocal(rect.left + rect.width / 2, rect.top + rect.height / 2);
    const pointer = toLocal(x, y);
    if (pointer.x > centre.x) {
      const next = slot.nextElementSibling?.dataset?.cardSlot ?? null;
      return { kind: "move", groupIndex, beforeCardId: next, key: next ? `c-${next}` : `g-${groupIndex}` };
    }
    return { kind: "move", groupIndex, beforeCardId: slot.dataset.cardSlot, key: `c-${slot.dataset.cardSlot}` };
  }

  const group = element.closest("[data-group-index]");
  if (group) {
    const groupIndex = Number(group.dataset.groupIndex);
    return { kind: "move", groupIndex, beforeCardId: null, key: group.dataset.newGroup ? "new" : `g-${groupIndex}` };
  }
  return null;
}

// The viewing player's hand, rendered as card groups. Cards can be dragged
// (mouse or touch) to reorder them, move them between groups, start a new
// group, or onto the open pile to discard.
export default function PlayerHand({
  groups,
  selectedIds,
  hiddenIds,
  highlightId,
  suggestedIds,
  wildRank,
  wildUsable = false,
  dealing = false,
  faceDown = false,
  interactive = true,
  containerRef,
  onCardClick,
  onMoveCard,
  onDiscardDrop,
  onDragChange,
}) {
  const [dragId, setDragId] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  const dragRef = useRef(null);
  const suppressClickRef = useRef(false);
  let dealIndex = 0;

  const report = (cardId, target) => onDragChange?.(cardId ? { cardId, overDiscard: target?.kind === "discard" } : null);

  // Latest callbacks for the window listeners below.
  const callbacksRef = useRef({});
  callbacksRef.current = { onMoveCard, onDiscardDrop, report };

  const stopListening = () => {
    const drag = dragRef.current;
    if (!drag) return;
    window.removeEventListener("pointermove", drag.onMove);
    window.removeEventListener("pointerup", drag.onUp);
    window.removeEventListener("pointercancel", drag.onCancel);
  };

  const resetDrag = () => {
    const drag = dragRef.current;
    stopListening();
    if (drag?.element) drag.element.style.transform = "";
    const wasActive = Boolean(drag?.active);
    dragRef.current = null;
    if (wasActive) {
      setDragId(null);
      setDragOver(null);
      callbacksRef.current.report(null);
    }
  };

  // Stop any drag in progress if the hand becomes read-only, and on unmount.
  useEffect(() => {
    if (!interactive && dragRef.current) resetDrag();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interactive]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => stopListening(), []);

  const handlePointerDown = (event, cardId) => {
    if (!interactive || faceDown || dragRef.current) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    const drag = {
      cardId,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      element: event.currentTarget,
      active: false,
      target: null,
      toLocal: null,
    };

    drag.onMove = (moveEvent) => {
      if (moveEvent.pointerId !== drag.pointerId) return;
      const dx = moveEvent.clientX - drag.startX;
      const dy = moveEvent.clientY - drag.startY;
      if (!drag.active) {
        if (Math.hypot(dx, dy) < DRAG_START_PX) return;
        drag.active = true;
        drag.toLocal = screenToLocal(drag.element);
        setDragId(drag.cardId);
      }
      moveEvent.preventDefault();
      const local = drag.toLocal(dx, dy);
      drag.element.style.transform = `translate(${local.x}px, ${local.y}px)`;

      const target = findDropTarget(moveEvent.clientX, moveEvent.clientY, drag.toLocal);
      if (target?.key !== drag.target?.key) {
        drag.target = target;
        setDragOver(target?.key ?? null);
        callbacksRef.current.report(drag.cardId, target);
      }
    };

    drag.onUp = (upEvent) => {
      if (upEvent.pointerId !== drag.pointerId) return;
      const { active, target } = drag;
      resetDrag();
      if (!active) return;
      // The click that follows a drag must not toggle the card's selection.
      suppressClickRef.current = true;
      setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
      if (target?.kind === "discard") callbacksRef.current.onDiscardDrop?.(cardId);
      else if (target?.kind === "move") callbacksRef.current.onMoveCard?.(cardId, target.groupIndex, target.beforeCardId);
    };

    drag.onCancel = (cancelEvent) => {
      if (cancelEvent.pointerId === drag.pointerId) resetDrag();
    };

    dragRef.current = drag;
    window.addEventListener("pointermove", drag.onMove, { passive: false });
    window.addEventListener("pointerup", drag.onUp);
    window.addEventListener("pointercancel", drag.onCancel);
  };

  return (
    <div className={`rt-hand ${faceDown ? "is-hidden" : ""} ${dragId ? "is-dragging" : ""}`} ref={containerRef}>
      {groups.map((group, groupIndex) => {
        const badge = getGroupBadge(group);
        const groupKey = `g-${groupIndex}`;

        return (
          <div
            key={group.key}
            data-group-index={groupIndex}
            className={`rt-hand-group tone-${badge.tone} ${dragOver === groupKey ? "is-drop-target" : ""}`}
          >
            {!faceDown && <span className={`rt-group-badge tone-${badge.tone}`}>{badge.text}</span>}
            <div className="rt-hand-group-cards">
              {group.cards.map((card) => {
                const delay = dealing ? dealIndex++ * TIMING.dealStagger : 0;
                const suggestion = suggestedIds?.get(card.id);
                return (
                  <div
                    key={card.id}
                    data-card-slot={card.id}
                    data-group-index={groupIndex}
                    className={[
                      "rt-hand-slot",
                      dealing ? "is-dealing" : "",
                      highlightId === card.id ? "is-new" : "",
                      hiddenIds?.has(card.id) ? "is-flying" : "",
                      dragOver === `c-${card.id}` ? "is-drop-before" : "",
                      dragId === card.id ? "is-dragged" : "",
                      suggestion ? `is-suggested is-suggested-${suggestion.rank}` : "",
                    ].join(" ")}
                    style={dealing ? { animationDelay: `${delay}ms` } : undefined}
                    onPointerDown={(event) => handlePointerDown(event, card.id)}
                  >
                    {suggestion && <span className="rt-suggest-tag">{suggestion.label}</span>}
                    <PlayingCard
                      card={card}
                      faceDown={faceDown}
                      selected={selectedIds?.has(card.id)}
                      isWild={Boolean(wildRank && card.type === "normal" && card.rank === wildRank)}
                      wildLabel={wildUsable ? "WILD" : "0 PTS"}
                      onClick={() => {
                        if (suppressClickRef.current) return;
                        if (interactive && !faceDown) onCardClick?.(card.id);
                      }}
                      role={interactive && !faceDown ? "button" : undefined}
                      tabIndex={interactive && !faceDown ? 0 : undefined}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          onCardClick?.(card.id);
                        }
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {/* Always shown (not tied to `interactive`) so the hand doesn't jump while busy. */}
      {!faceDown && (
        <div
          data-group-index={groups.length}
          data-new-group="true"
          className={`rt-hand-newgroup ${dragOver === "new" ? "is-drop-target" : ""} ${interactive ? "" : "is-disabled"}`}
        >
          <span>Drop here for a new group</span>
        </div>
      )}
    </div>
  );
}
