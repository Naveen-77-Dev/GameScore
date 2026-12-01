import { getSuitSymbol, isRedSuit, getCardLabel } from "../util/gameConstants";

// A single playing card, face up or face down.
export default function PlayingCard({
  card,
  faceDown = false,
  selected = false,
  isWild = false,
  wildLabel = "WILD",
  size = "md",
  className = "",
  style,
  ...rest
}) {
  if (faceDown || !card) {
    return (
      <div
        className={`rt-card rt-card-back rt-card-${size} ${className}`}
        style={style}
        aria-label="Face-down card"
        {...rest}
      >
        <span className="rt-card-back-emblem">♠</span>
      </div>
    );
  }

  const joker = card.type === "printed-joker";
  const symbol = getSuitSymbol(card.suit);
  const color = joker ? "joker" : isRedSuit(card.suit) ? "red" : "black";

  return (
    <div
      className={[
        "rt-card",
        `rt-card-${size}`,
        `rt-card-${color}`,
        selected ? "is-selected" : "",
        isWild ? "is-wild" : "",
        className,
      ].join(" ")}
      style={style}
      aria-label={getCardLabel(card)}
      data-card-id={card.id}
      {...rest}
    >
      {joker ? (
        <>
          <span className="rt-card-corner rt-card-corner-tl">
            <b>J</b>
            <i>★</i>
          </span>
          <span className="rt-card-joker-face">
            <span className="rt-card-joker-star">★</span>
            <span className="rt-card-joker-text">JOKER</span>
          </span>
          <span className="rt-card-corner rt-card-corner-br">
            <b>J</b>
            <i>★</i>
          </span>
        </>
      ) : (
        <>
          <span className="rt-card-corner rt-card-corner-tl">
            <b>{card.rank}</b>
            <i>{symbol}</i>
          </span>
          <span className="rt-card-pip">{symbol}</span>
          <span className="rt-card-corner rt-card-corner-br">
            <b>{card.rank}</b>
            <i>{symbol}</i>
          </span>
        </>
      )}
      {isWild && <span className="rt-card-wild-badge">{wildLabel}</span>}
    </div>
  );
}
