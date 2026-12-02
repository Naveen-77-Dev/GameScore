import { useState } from "react";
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

// The viewing player's hand, rendered as draggable card groups.
export default function PlayerHand({
  groups,
  selectedIds,
  hiddenIds,
  highlightId,
  wildRank,
  wildUsable = false,
  dealing = false,
  faceDown = false,
  interactive = true,
  containerRef,
  onCardClick,
  onMoveCard,
}) {
  const [dragOver, setDragOver] = useState(null);
  let dealIndex = 0;

  const readCardId = (event) => event.dataTransfer.getData("text/plain");

  const dropHandlers = (key, groupIndex, beforeCardId = null) => ({
    onDragOver: (event) => {
      if (!interactive) return;
      event.preventDefault();
      event.stopPropagation();
      setDragOver(key);
    },
    onDragLeave: () => setDragOver((current) => (current === key ? null : current)),
    onDrop: (event) => {
      event.preventDefault();
      event.stopPropagation();
      setDragOver(null);
      const cardId = readCardId(event);
      if (cardId) onMoveCard?.(cardId, groupIndex, beforeCardId);
    },
  });

  return (
    <div className={`rt-hand ${faceDown ? "is-hidden" : ""}`} ref={containerRef}>
      {groups.map((group, groupIndex) => {
        const badge = getGroupBadge(group);
        const groupKey = `g-${groupIndex}`;

        return (
          <div
            key={group.key}
            className={`rt-hand-group tone-${badge.tone} ${dragOver === groupKey ? "is-drop-target" : ""}`}
            {...dropHandlers(groupKey, groupIndex)}
          >
            {!faceDown && <span className={`rt-group-badge tone-${badge.tone}`}>{badge.text}</span>}
            <div className="rt-hand-group-cards">
              {group.cards.map((card) => {
                const delay = dealing ? dealIndex++ * TIMING.dealStagger : 0;
                const cardKey = `c-${card.id}`;
                return (
                  <div
                    key={card.id}
                    className={[
                      "rt-hand-slot",
                      dealing ? "is-dealing" : "",
                      highlightId === card.id ? "is-new" : "",
                      hiddenIds?.has(card.id) ? "is-flying" : "",
                      dragOver === cardKey ? "is-drop-before" : "",
                    ].join(" ")}
                    style={dealing ? { animationDelay: `${delay}ms` } : undefined}
                    draggable={interactive && !faceDown}
                    onDragStart={(event) => {
                      event.dataTransfer.setData("text/plain", card.id);
                      event.dataTransfer.effectAllowed = "move";
                    }}
                    onDragEnd={() => setDragOver(null)}
                    {...dropHandlers(cardKey, groupIndex, card.id)}
                  >
                    <PlayingCard
                      card={card}
                      faceDown={faceDown}
                      selected={selectedIds?.has(card.id)}
                      isWild={Boolean(wildRank && card.type === "normal" && card.rank === wildRank)}
                      wildLabel={wildUsable ? "WILD" : "0 PTS"}
                      onClick={() => interactive && !faceDown && onCardClick?.(card.id)}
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
          className={`rt-hand-newgroup ${dragOver === "new" ? "is-drop-target" : ""} ${interactive ? "" : "is-disabled"}`}
          {...dropHandlers("new", groups.length)}
        >
          <span>Drop here for a new group</span>
        </div>
      )}
    </div>
  );
}
