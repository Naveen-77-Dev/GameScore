import { useEffect, useRef, useState } from "react";
import { Trophy, RefreshCw, LogOut, Crown, Coins, Check, X } from "lucide-react";
import { Confetti } from "../../playable-rummy/components/RoundResultModal";
import { formatScore, NEXT_ROUND_SECONDS } from "../engine/callBreakEngine";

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

const signed = (value) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatScore(Math.abs(value))}`;

// Round result and, after the last round, the final leaderboard.
export default function CallBreakResult({
  round,
  standing,
  meta,
  ownerName,
  prizeMessage,
  error,
  onNext,
  onPlayAgain,
  onExit,
  autoNextAt = null,
}) {
  const secondsLeft = useCountdown(standing.matchOver ? null : autoNextAt, onNext);
  const results = round.roundResults ?? [];
  const history = round.history ?? [];
  const winnerNames = new Set(standing.winners.map((player) => player.name));
  const iWon = winnerNames.has(ownerName);

  const title = standing.matchOver
    ? standing.tie
      ? `It's a tie: ${standing.winners.map((player) => player.name).join(" & ")}!`
      : `${standing.matchWinner.name} wins the match!`
    : `Round ${round.roundNumber} of ${round.totalRounds} complete`;

  const subtitle = standing.matchOver
    ? iWon
      ? "Brilliant calling — you finished on top."
      : "Final scores after all rounds."
    : `${standing.leaders.map((player) => player.name).join(" & ")} ${standing.leaders.length > 1 ? "share" : "has"} the lead.`;

  const rows = standing.ranking.map((entry) => {
    const player = round.players.find((item) => item.id === entry.id);
    const result = results.find((item) => item.playerId === entry.id);
    return { ...entry, player, result };
  });

  return (
    <div className="rt-modal-backdrop rt-result-backdrop" role="dialog" aria-modal="true" aria-labelledby="cb-result-title">
      {standing.matchOver && <Confetti count={80} />}

      <section className={`rt-modal rt-result cb-result ${standing.matchOver ? "is-match-over" : ""}`}>
        <div className="rt-result-trophy">{standing.matchOver ? <Crown size={40} /> : <Trophy size={38} />}</div>
        <p className="rt-eyebrow">{standing.matchOver ? "FINAL LEADERBOARD" : `ROUND ${round.roundNumber} RESULT`}</p>
        <h2 id="cb-result-title">{title}</h2>
        <p className="rt-result-subtitle">{subtitle}</p>

        {prizeMessage && (
          <div className="rt-result-prize">
            <Coins size={18} /> {prizeMessage}
          </div>
        )}

        <div className="cb-result-table" role="table" aria-label="Scores">
          <div className="cb-result-head" role="row">
            <span role="columnheader">#</span>
            <span role="columnheader">Player</span>
            <span role="columnheader">Bid</span>
            <span role="columnheader">Won</span>
            <span role="columnheader">Round</span>
            <span role="columnheader">Total</span>
          </div>
          {rows.map((row, index) => {
            const made = row.result && row.result.won >= row.result.bid;
            return (
              <div
                key={row.id}
                role="row"
                className={`cb-result-row ${winnerNames.has(row.name) ? "is-winner" : ""}`}
                style={{ animationDelay: `${0.3 + index * 0.08}s` }}
              >
                <span className="cb-rank">{index + 1}</span>
                <span className="cb-result-name">
                  <i>{meta[row.name]?.avatar ?? row.name[0]}</i>
                  <strong>
                    {row.name}
                    {row.name === ownerName ? " (You)" : ""}
                  </strong>
                </span>
                <span>{row.result?.bid ?? "—"}</span>
                <span className={made ? "is-made" : "is-missed"}>
                  {row.result?.won ?? "—"} {made ? <Check size={12} /> : <X size={12} />}
                </span>
                <span className={row.result?.points >= 0 ? "is-plus" : "is-minus"}>{signed(row.result?.points ?? 0)}</span>
                <b>{formatScore(row.score)}</b>
              </div>
            );
          })}
        </div>

        {history.length > 1 && (
          <div className="cb-history" role="table" aria-label="Score by round">
            <div className="cb-history-row cb-history-head" role="row" style={{ "--cols": history.length }}>
              <span role="columnheader">Player</span>
              {history.map((entry) => (
                <span role="columnheader" key={entry.roundNumber}>R{entry.roundNumber}</span>
              ))}
            </div>
            {round.players.map((player) => (
              <div className="cb-history-row" role="row" key={player.id} style={{ "--cols": history.length }}>
                <span>{player.name}</span>
                {history.map((entry) => {
                  const points = entry.results.find((item) => item.name === player.name)?.points ?? 0;
                  return (
                    <span key={entry.roundNumber} className={points >= 0 ? "is-plus" : "is-minus"}>
                      {signed(points)}
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
        )}

        {error && <p className="rt-result-error">{error}</p>}
        {secondsLeft !== null && !error && (
          <p className="rt-next-note">
            Round {round.roundNumber + 1} deals automatically in <strong>{secondsLeft}</strong> second
            {secondsLeft === 1 ? "" : "s"}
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
              {secondsLeft !== null && <span className="rt-next-countdown">{secondsLeft}s</span>}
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
