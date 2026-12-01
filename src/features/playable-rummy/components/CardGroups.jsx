
import { useMemo } from "react";
import { validateDeclarationGroup } from "../engine/declarationValidator";

const GROUP_LABELS = {
  "four-card-pure-sequence": "Pure Sequence · Special",
  "pure-sequence": "Pure Sequence",
  "impure-sequence": "Impure Sequence",
  "dummy-set": "Set",
};

const SUITS = {
  hearts: "♥",
  diamonds: "♦",
  clubs: "♣",
  spades: "♠",
};

function Card({ card, onDragStart }) {
  const red = ["hearts", "diamonds"].includes(card.suit);

  return (
    <div
      className={`rummy-group-card ${red ? "red" : "black"}`}
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", card.id);
        onDragStart?.(card.id);
      }}
      title="Drag this card to another group or unmatched cards"
    >
      <span className="rummy-group-card-rank">
        {card.type === "printed-joker" ? "JOKER" : card.rank}
      </span>
      <span className="rummy-group-card-suit">
        {SUITS[card.suit] || "★"}
      </span>
    </div>
  );
}

export default function CardGroups({
  groups = [],
  unmatchedCards = [],
  wildRank = null,
  player = null,
  onMoveCard,
}) {
  const validatedGroups = useMemo(
    () =>
      groups.map((group) => ({
        ...group,
        validation: validateDeclarationGroup(
          group.cards,
          wildRank,
          player
        ),
      })),
    [groups, wildRank, player]
  );

  return (
    <section className="rummy-card-groups">
      <div className="rummy-card-groups-grid">
        {validatedGroups.map((group, index) => {
          const type = group.validation.type;
          const label = GROUP_LABELS[type] || "Unclassified Group";

          return (
            <div
              className={`rummy-card-group ${
                group.validation.valid ? "valid" : "invalid"
              }`}
              key={`${type}-${index}`}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const cardId = event.dataTransfer.getData("text/plain");
                if (cardId) onMoveCard?.(cardId, index);
              }}
            >
              <div className="rummy-card-group-heading">
                {label}
              </div>

              <div className="rummy-card-group-cards">
                {group.cards.map((card) => (
                  <Card key={card.id} card={card} />
                ))}
              </div>

              <p className="rummy-card-group-status">
                {group.validation.valid ? "✓ Valid combination" : "Invalid combination"}
              </p>
            </div>
          );
        })}
      </div>

      <div
        className="rummy-unmatched-section"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          const cardId = event.dataTransfer.getData("text/plain");
          if (cardId) onMoveCard?.(cardId, null);
        }}
      >
          <h3>Unmatched Cards</h3>
          <div className="rummy-card-group-cards">
            {unmatchedCards.map((card) => (
              <Card key={card.id} card={card} />
            ))}
          </div>
          {unmatchedCards.length === 0 && <p>Drop a card here to ungroup it.</p>}
      </div>
    </section>
  );
}
