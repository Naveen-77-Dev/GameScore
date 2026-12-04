import { useEffect, useMemo, useRef, useState } from "react";
import { Trophy, RefreshCw, LogOut, Crown, Skull, Coins } from "lucide-react";
import PlayingCard from "./PlayingCard";
import { getRoundTags } from "../engine/roundTags";
import { NEXT_ROUND_SECONDS } from "../util/gameConstants";

// Seconds until `deadline`, ticking; calls onZero once when it runs out.
function useCountdown(deadline, onZero) {
  const [now, setNow] = useState(() => Date.now());
  const firedRef = useRef(false);
  const onZeroRef = useRef(onZero);
  onZeroRef.current = onZero;

  useEffect(() => {
    firedRef.current = false;
    if (!deadline) return undefined;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (current >= deadline && !firedRef.current) {
        firedRef.current = true;
        onZeroRef.current?.();
      }
    };
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [deadline]);

  if (!deadline) return null;
  return Math.max(0, Math.min(NEXT_ROUND_SECONDS, Math.ceil((deadline - now) / 1000)));
}

const CONFETTI_COLORS = ["#f4df9b", "#d6ad55", "#34d399", "#f87171", "#60a5fa", "#fffdf5"];

export function Confetti({ count = 46 }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, index) => ({
        id: index,
        left: Math.random() * 100,
        delay: Math.random() * 1.4,
        duration: 2.4 + Math.random() * 2,
        rotate: Math.random() * 360,
        color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
        size: 6 + Math.random() * 7,
      })),
    [count]
  );

  return (
    <div className="rt-confetti" aria-hidden="true">
      {pieces.map((piece) => (
        <i
          key={piece.id}
          style={{
            left: `${piece.left}%`,
            width: piece.size,
            height: piece.size * 0.45,
            background: piece.color,
            animationDelay: `${piece.delay}s`,
            animationDuration: `${piece.duration}s`,
            transform: `rotate(${piece.rotate}deg)`,
          }}
        />
      ))}
    </div>
  );
}

export default function RoundResultModal({
  round,
  standing,
  meta,
  prizeMessage,
  error,
  onNext,
  onPlayAgain,
  onExit,
  autoNextAt = null,
}) {
  const secondsLeft = useCountdown(standing.matchOver ? null : autoNextAt, onNext);
  const winner = round.players.find((player) => player.id === round.winnerId);
  const invalidBy = round.declaration?.invalid
    ? round.players.find((player) => player.id === round.declaration.playerId)
    : null;
  const winningGroups = round.declaration?.groups ?? [];
  const wild = round.hiddenWildJoker;
  const wildCard = wild ? { id: "wild-preview", type: "normal", rank: wild.rank, suit: wild.suit } : null;

  const tags = getRoundTags(round);

  const rows = [...round.players].sort((a, b) => {
    if (a.id === round.winnerId) return -1;
    if (b.id === round.winnerId) return 1;
    return a.score - b.score;
  });

  const title = standing.matchOver
    ? `${standing.matchWinner.name} wins the match!`
    : winner
      ? `${winner.name} wins the round!`
      : invalidBy
        ? "Invalid declaration"
        : "Round complete";

  const subtitle = invalidBy
    ? `${invalidBy.name} declared an invalid hand and takes a 40 point penalty.`
    : round.declaration?.byDrop
      ? "Every other player dropped out of this round."
      : winner
        ? "A valid declaration! Penalties are counted for everyone else."
        : "Final penalties for this round.";

  return (
    <div className="rt-modal-backdrop rt-result-backdrop" role="dialog" aria-modal="true" aria-labelledby="rt-result-title">
      {(winner || standing.matchOver) && <Confetti count={standing.matchOver ? 80 : 46} />}

      <section className={`rt-modal rt-result ${standing.matchOver ? "is-match-over" : ""}`}>
        <div className="rt-result-trophy">
          {standing.matchOver ? <Crown size={40} /> : <Trophy size={38} />}
        </div>
        <p className="rt-eyebrow">
          {standing.matchOver ? "MATCH OVER" : `ROUND ${round.roundNumber} COMPLETE`}
        </p>
        <h2 id="rt-result-title">{title}</h2>
        <p className="rt-result-subtitle">{subtitle}</p>

        {prizeMessage && (
          <div className="rt-result-prize">
            <Coins size={18} /> {prizeMessage}
          </div>
        )}

        <div className="rt-result-reveal">
          {wildCard && (
            <div className="rt-result-wild">
              <span>Wild Joker</span>
              <div className="rt-flip-card is-revealing">
                <div className="rt-flip-inner">
                  <PlayingCard card={null} faceDown size="sm" className="rt-flip-back" />
                  <PlayingCard card={wildCard} size="sm" className="rt-flip-front" />
                </div>
              </div>
            </div>
          )}

          {winningGroups.length > 0 && (
            <div className="rt-result-groups">
              <span>{winner?.name}'s winning hand</span>
              <div className="rt-result-group-row">
                {winningGroups.map((group, index) => (
                  <div className="rt-result-group" key={index} style={{ animationDelay: `${0.25 + index * 0.12}s` }}>
                    {group.map((card) => (
                      <PlayingCard key={card.id} card={card} size="xs" />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="rt-result-table">
          {rows.map((player, index) => {
            const outcome = round.scoreResults?.find((entry) => entry.playerId === player.id);
            const eliminated = player.score >= round.scoreLimit;
            const percent = Math.min(100, (player.score / round.scoreLimit) * 100);
            return (
              <div
                key={player.id}
                className={`rt-result-row ${player.id === round.winnerId ? "is-winner" : ""} ${eliminated ? "is-out" : ""}`}
                style={{ animationDelay: `${0.35 + index * 0.09}s` }}
              >
                <span className="rt-result-avatar">{meta[player.name]?.avatar ?? player.name[0]}</span>
                <div className="rt-result-name">
                  <strong>{player.name}</strong>
                  <small>
                    {outcome?.reason ?? "—"}
                    {outcome?.earlyDeclarationHalf && " · half points (no turn yet)"}
                    {eliminated && (
                      <em>
                        <Skull size={11} /> Eliminated
                      </em>
                    )}
                  </small>
                  {tags[player.id]?.length > 0 && (
                    <div className="rt-result-tags">
                      {tags[player.id].map((tag, tagIndex) => (
                        <span
                          key={tag.key}
                          className={`rt-fun-tag tag-${tag.key}`}
                          title={tag.text}
                          style={{ animationDelay: `${0.6 + index * 0.09 + tagIndex * 0.12}s` }}
                        >
                          <span aria-hidden="true">{tag.emoji}</span> {tag.title}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="rt-progress">
                    <i style={{ width: `${percent}%` }} />
                  </div>
                </div>
                <span className="rt-result-points">+{outcome?.penalty ?? 0}</span>
                <b className="rt-result-total">{player.score}</b>
              </div>
            );
          })}
        </div>

        {error && <p className="rt-result-error">{error}</p>}
        {secondsLeft !== null && !error && (
          <p className="rt-next-note">
            Next round starts automatically in <strong>{secondsLeft}</strong> second{secondsLeft === 1 ? "" : "s"}
            <i style={{ animationDuration: `${NEXT_ROUND_SECONDS}s` }} />
          </p>
        )}

        <div className="rt-result-actions">
          {standing.matchOver ? (
            <button type="button" className="rt-btn rt-btn-gold" onClick={onPlayAgain}>
              <RefreshCw size={17} /> Play Again
            </button>
          ) : (
            <button type="button" className="rt-btn rt-btn-gold rt-next-btn" onClick={onNext}>
              <RefreshCw size={17} /> Next Round
              {secondsLeft !== null && (
                <span className="rt-next-countdown" aria-label={`Starts automatically in ${secondsLeft} seconds`}>
                  {secondsLeft}s
                </span>
              )}
            </button>
          )}
          <button type="button" className="rt-btn rt-btn-ghost" onClick={onExit}>
            <LogOut size={17} /> Exit Table
          </button>
        </div>
      </section>
    </div>
  );
}
