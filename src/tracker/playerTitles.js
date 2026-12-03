// Titles for the score tracker (games played with real cards).
//
// Every title is worked out from the rounds of the current match only:
//   round.changes[name]  points that round (Rummy: penalty 0–80; Call Break: score)
//                        null once a Rummy player is out of the match
//   round.showWinner     Rummy: who made the show (won the round)
//   round.bids / round.tricks   Call Break bids and tricks won
//
// computeTitles() returns { [playerName]: [{ id, emoji, title, description }] }.
// Ties share a title. A title needs some real achievement (thresholds below),
// so early in a match only a few are handed out.

const IMPACT_POINTS = 45; // an opponent took at least this many points in your show
const BIG_HIT = 60; // a heavy round for the loser
const FULL_COUNT = 80;

export const TITLE_INFO = {
  // ----- Rummy -----
  showMaster: { emoji: "👑", title: "Show Master", description: "Made the most shows" },
  impactPlayer: { emoji: "💥", title: "Impact Player", description: `Won a round while an opponent took ${IMPACT_POINTS}+ points` },
  hotStreak: { emoji: "🔥", title: "Hot Streak", description: "Won rounds back to back" },
  hatTrick: { emoji: "🎩", title: "Hat-trick Hero", description: "Won 3 or more rounds in a row" },
  earlyBird: { emoji: "⚡", title: "Early Bird", description: "Won the very first round" },
  lowestCount: { emoji: "🥇", title: "Lowest Count Champion", description: "Lowest total points right now" },
  ironPlayer: { emoji: "🛡️", title: "Iron Player", description: "Played the most rounds" },
  bootedFirst: { emoji: "🥾", title: "Butt Kicked First", description: "First player knocked out of the match" },
  pointMagnet: { emoji: "🧲", title: "Point Magnet", description: "Collected the most points overall" },
  fullCount: { emoji: "💀", title: "Full Count Club", description: `Took the full ${FULL_COUNT} points in a round` },
  bigHit: { emoji: "🤕", title: "Took a Beating", description: "Biggest single-round penalty" },
  bounceBack: { emoji: "🪃", title: "Bounce Back", description: "Won a round right after a heavy one" },
  livingOnEdge: { emoji: "😬", title: "Living on the Edge", description: "Still in, but close to the limit" },
  steadyHand: { emoji: "🧊", title: "Steady Hand", description: "Most consistent scores (3+ rounds)" },
  rollercoaster: { emoji: "🎢", title: "Rollercoaster", description: "Wildest swing between rounds" },
  lastStanding: { emoji: "🏆", title: "Last One Standing", description: "Outlasted everyone" },
  woodenSpoon: { emoji: "🥄", title: "Wooden Spoon", description: "Bottom of the table — better luck next time" },
  // ----- Call Break -----
  successfulBidder: { emoji: "✅", title: "Most Successful Bids", description: "Made their bid most often" },
  bullseye: { emoji: "🎯", title: "Bullseye", description: "Won exactly the tricks they bid, most often" },
  bestRound: { emoji: "🚀", title: "Best Round", description: "Highest score in a single round" },
  callBreakExpert: { emoji: "♠️", title: "Call Break Expert", description: "Highest total score" },
  bigBidder: { emoji: "🦁", title: "Big Bidder", description: "Bravest bid of the match (5+)" },
  overtrickKing: { emoji: "➕", title: "Overtrick King", description: "Most extra tricks beyond the bid" },
  overconfident: { emoji: "🤡", title: "Overconfident", description: "Missed their bid most often" },
  bidStreak: { emoji: "🔥", title: "On a Roll", description: "Made 3+ bids in a row" },
  iceCold: { emoji: "🥶", title: "Ice Cold", description: "Missed 2+ bids in a row" },
};

const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const played = (round, name) => round.changes?.[name] !== null && round.changes?.[name] !== undefined;

// Names holding the best value (by `better`), when that value passes `qualifies`.
function leaders(values, { better = (a, b) => a > b, qualifies = () => true } = {}) {
  let best = null;
  for (const value of Object.values(values)) {
    if (!qualifies(value)) continue;
    if (best === null || better(value, best)) best = value;
  }
  if (best === null) return [];
  return Object.entries(values)
    .filter(([, value]) => qualifies(value) && value === best)
    .map(([name]) => name);
}

function longestRun(flags) {
  let best = 0;
  let run = 0;
  for (const flag of flags) {
    run = flag ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

function spread(values) {
  if (values.length < 3) return null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((total, value) => total + (value - mean) ** 2, 0) / values.length);
}

function rummyTitles({ players, rounds, scores, limit, isEnded, winners }) {
  const give = {};
  const award = (names, id, extra = {}) => names.forEach((name) => (give[name] ??= []).push({ id, ...TITLE_INFO[id], ...extra }));
  const byPlayer = (fn) => Object.fromEntries(players.map((name) => [name, fn(name)]));
  const pointsIn = (round, name) => num(round.changes?.[name]);

  const shows = byPlayer((name) => rounds.filter((round) => round.showWinner === name).length);
  award(leaders(shows, { qualifies: (v) => v > 0 }), "showMaster");

  // Impact Player: won a round in which some opponent took 45+ points.
  const impact = byPlayer((name) =>
    rounds.filter(
      (round) =>
        round.showWinner === name &&
        players.some((other) => other !== name && played(round, other) && pointsIn(round, other) >= IMPACT_POINTS)
    ).length
  );
  for (const name of leaders(impact, { qualifies: (v) => v > 0 })) {
    award([name], "impactPlayer", impact[name] > 1 ? { title: `Impact Player ×${impact[name]}` } : {});
  }

  // Win streaks.
  const streak = byPlayer((name) => longestRun(rounds.map((round) => round.showWinner === name)));
  for (const name of leaders(streak, { qualifies: (v) => v >= 2 })) {
    award([name], streak[name] >= 3 ? "hatTrick" : "hotStreak", { title: `${TITLE_INFO[streak[name] >= 3 ? "hatTrick" : "hotStreak"].title} ×${streak[name]}` });
  }

  if (rounds[0]?.showWinner) award([rounds[0].showWinner], "earlyBird");

  const roundsPlayed = byPlayer((name) => rounds.filter((round) => played(round, name)).length);
  award(leaders(roundsPlayed, { qualifies: (v) => v >= 3 }), "ironPlayer");

  // First player knocked out: the earliest round after which their total reached the limit.
  const running = {};
  let bootedRound = null;
  const booted = [];
  rounds.forEach((round, index) => {
    if (bootedRound !== null) return;
    const before = { ...running };
    for (const name of players) if (played(round, name)) running[name] = num(running[name]) + pointsIn(round, name);
    const out = players.filter((name) => num(before[name]) < limit && num(running[name]) >= limit);
    if (out.length) {
      bootedRound = index;
      booted.push(...out);
    }
  });
  award(booted, "bootedFirst");

  if (rounds.length >= 2) {
    const totals = byPlayer((name) => num(scores[name]));
    award(leaders(totals, { qualifies: (v) => v > 0 }), "pointMagnet");
  }

  const fullCounts = byPlayer((name) => rounds.filter((round) => played(round, name) && pointsIn(round, name) >= FULL_COUNT).length);
  award(leaders(fullCounts, { qualifies: (v) => v > 0 }), "fullCount");

  const biggest = byPlayer((name) => Math.max(0, ...rounds.filter((round) => played(round, name)).map((round) => pointsIn(round, name))));
  award(leaders(biggest, { qualifies: (v) => v >= BIG_HIT && v < FULL_COUNT }), "bigHit");

  // Bounce Back: won the round right after taking 40+ points.
  const bounce = byPlayer((name) =>
    rounds.filter((round, index) => index > 0 && round.showWinner === name && pointsIn(rounds[index - 1], name) >= 40).length
  );
  award(leaders(bounce, { qualifies: (v) => v > 0 }), "bounceBack");

  // Living on the Edge: still in the match, within 20 points of the limit.
  const edge = players.filter((name) => {
    const total = num(scores[name]);
    return rounds.length > 0 && total < limit && total >= limit - 20;
  });
  award(edge, "livingOnEdge");

  // Steady Hand / Rollercoaster from each player's round-by-round points (losses only).
  const lossPoints = byPlayer((name) =>
    rounds.filter((round) => played(round, name) && round.showWinner !== name).map((round) => pointsIn(round, name))
  );
  const spreads = Object.fromEntries(
    Object.entries(lossPoints).map(([name, values]) => [name, spread(values)]).filter(([, value]) => value !== null)
  );
  award(leaders(spreads, { better: (a, b) => a < b }), "steadyHand");
  const swings = byPlayer((name) => {
    const values = rounds.filter((round) => played(round, name)).map((round) => pointsIn(round, name));
    return values.length >= 2 ? Math.max(...values) - Math.min(...values) : 0;
  });
  award(leaders(swings, { qualifies: (v) => v >= 50 }), "rollercoaster");

  const active = players.filter((name) => num(scores[name]) < limit);
  if (rounds.length > 0 && active.length) {
    const lowest = Math.min(...active.map((name) => num(scores[name])));
    award(active.filter((name) => num(scores[name]) === lowest), "lowestCount");
  }

  if (isEnded) {
    award(winners.filter((name) => active.includes(name) && active.length === 1), "lastStanding");
    // Wooden spoon: the highest total at the end (most points collected), if not already booted first.
    const candidates = Object.fromEntries(
      players.filter((name) => !winners.includes(name) && !booted.includes(name)).map((name) => [name, num(scores[name])])
    );
    award(leaders(candidates, { qualifies: (v) => v > 0 }), "woodenSpoon");
  }

  return give;
}

function callBreakTitles({ players, rounds, scores, isEnded, winners }) {
  const give = {};
  const award = (names, id, extra = {}) => names.forEach((name) => (give[name] ??= []).push({ id, ...TITLE_INFO[id], ...extra }));
  const byPlayer = (fn) => Object.fromEntries(players.map((name) => [name, fn(name)]));
  const cb = rounds.filter((round) => round.game === "callbreak");
  const made = (round, name) => num(round.tricks?.[name]) >= num(round.bids?.[name]);

  const successes = byPlayer((name) => cb.filter((round) => made(round, name)).length);
  award(leaders(successes, { qualifies: (v) => v > 0 }), "successfulBidder");

  const exact = byPlayer((name) => cb.filter((round) => num(round.tricks?.[name]) === num(round.bids?.[name])).length);
  award(leaders(exact, { qualifies: (v) => v >= 2 }), "bullseye");

  const best = byPlayer((name) => Math.max(0, ...cb.map((round) => num(round.changes?.[name]))));
  award(leaders(best, { qualifies: (v) => v > 0 }), "bestRound");

  if (cb.length) {
    const totals = byPlayer((name) => num(scores[name]));
    award(leaders(totals), "callBreakExpert");
  }

  const biggestBid = byPlayer((name) => Math.max(0, ...cb.map((round) => num(round.bids?.[name]))));
  award(leaders(biggestBid, { qualifies: (v) => v >= 5 }), "bigBidder");

  const extra = byPlayer((name) =>
    cb.reduce((total, round) => total + Math.max(0, num(round.tricks?.[name]) - num(round.bids?.[name])), 0)
  );
  award(leaders(extra, { qualifies: (v) => v >= 2 }), "overtrickKing");

  const misses = byPlayer((name) => cb.filter((round) => !made(round, name)).length);
  award(leaders(misses, { qualifies: (v) => v >= 2 }), "overconfident");

  const rolls = byPlayer((name) => longestRun(cb.map((round) => made(round, name))));
  for (const name of leaders(rolls, { qualifies: (v) => v >= 3 })) award([name], "bidStreak", { title: `On a Roll ×${rolls[name]}` });

  const cold = byPlayer((name) => longestRun(cb.map((round) => !made(round, name))));
  award(leaders(cold, { qualifies: (v) => v >= 2 }), "iceCold");

  if (isEnded && cb.length) {
    const totals = byPlayer((name) => num(scores[name]));
    award(leaders(totals, { better: (a, b) => a < b }).filter((name) => !winners.includes(name)), "woodenSpoon");
  }

  return give;
}

export function computeTitles({ game, players, rounds, scores, limit, isEnded, winners = [] }) {
  const titles = game === "callbreak"
    ? callBreakTitles({ players, rounds, scores, isEnded, winners })
    : rummyTitles({ players, rounds, scores, limit, isEnded, winners });
  return Object.fromEntries(players.map((name) => [name, titles[name] ?? []]));
}
