// Call Break rules engine (standard Indian Call Break).
//
// Pure functions only: every action takes a round and returns a new one, so the
// same code runs the offline table in the browser and the online game server.
//
//   4 players · 52 cards · 13 each · Spades are always trump · 5 rounds.
//   Bidding: each player, in turn, calls 1–8 tricks (10 seconds; 1 if time runs out).
//   Play: follow the suit led with a higher card than the best one played if you
//   can (any card of the suit if you can't); with no card of that suit you must
//   play a spade if you have one; only with neither may you play any card.
//   The dealer is random for round 1, then passes clockwise; the player next to
//   the dealer bids first and leads the first trick.
//   A trick goes to the highest spade, or else the highest card of the suit led.
//   Score: tricks ≥ call → call + 0.1 per extra trick; tricks < call → −call.

export const PLAYER_COUNT = 4;
export const CARDS_PER_PLAYER = 13;
export const TOTAL_TRICKS = 13;
export const TOTAL_ROUNDS = 5;
export const MIN_BID = 1;
export const MAX_BID = 8;
export const BIDS = Array.from({ length: MAX_BID - MIN_BID + 1 }, (_, index) => MIN_BID + index);
export const TRUMP = "spades";

// Timings shared by the offline table and the server.
export const BID_SECONDS = 10;
export const PLAY_SECONDS = 30;
export const NEXT_ROUND_SECONDS = 8;
// How long a finished trick stays on the table before it is swept to the winner.
export const TRICK_SHOW_MS = 1400;

export const SUITS = ["spades", "hearts", "clubs", "diamonds"];
export const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
export const RANK_VALUE = Object.fromEntries(RANKS.map((rank, index) => [rank, index + 2]));

const SUIT_SYMBOL = { spades: "♠", hearts: "♥", clubs: "♣", diamonds: "♦" };
export const suitSymbol = (suit) => SUIT_SYMBOL[suit] ?? "";
export const cardLabel = (card) => (card ? `${card.rank}${suitSymbol(card.suit)}` : "—");

// ---------------------------------------------------------------------------
// Deck
// ---------------------------------------------------------------------------

export function createDeck() {
  return SUITS.flatMap((suit) => RANKS.map((rank) => ({ id: `${rank}-${suit}`, rank, suit, type: "normal" })));
}

function randomIndex(max) {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.getRandomValues) {
    const values = new Uint32Array(1);
    cryptoApi.getRandomValues(values);
    return values[0] % max;
  }
  return Math.floor(Math.random() * max);
}

export function shuffle(cards) {
  const result = [...cards];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// Spades first (trump), then alternating colours; high cards first in each suit.
const HAND_SUIT_ORDER = ["spades", "hearts", "clubs", "diamonds"];
export function sortHand(cards) {
  return [...cards].sort(
    (a, b) =>
      HAND_SUIT_ORDER.indexOf(a.suit) - HAND_SUIT_ORDER.indexOf(b.suit) || RANK_VALUE[b.rank] - RANK_VALUE[a.rank]
  );
}

// ---------------------------------------------------------------------------
// Rounds
// ---------------------------------------------------------------------------

const roundId = (roundNumber) => `cb-${roundNumber}-${Date.now().toString(36)}-${randomIndex(1e9).toString(36)}`;

const nextSeat = (index) => (index + 1) % PLAYER_COUNT;

// Deal a new round. `scores` carries cumulative scores by name; `history` the
// results of earlier rounds.
export function createRound({
  names,
  roundNumber = 1,
  dealerIndex = null,
  scores = {},
  history = [],
  totalRounds = TOTAL_ROUNDS,
}) {
  if (!Array.isArray(names) || names.length !== PLAYER_COUNT) {
    throw new Error("Call Break needs exactly 4 players.");
  }
  const dealer = Number.isInteger(dealerIndex) ? dealerIndex % PLAYER_COUNT : randomIndex(PLAYER_COUNT);

  // Deal one card at a time, starting with the player after the dealer.
  const deck = shuffle(createDeck());
  const hands = names.map(() => []);
  deck.forEach((card, index) => hands[(dealer + 1 + index) % PLAYER_COUNT].push(card));

  const players = names.map((name, index) => ({
    id: `p${index + 1}`,
    name,
    seatIndex: index,
    cards: sortHand(hands[index]),
    bid: null,
    tricksWon: 0,
    score: Number(scores[name]) || 0,
  }));

  const first = players[nextSeat(dealer)].id;

  return {
    id: roundId(roundNumber),
    game: "callbreak",
    roundNumber,
    totalRounds,
    dealerIndex: dealer,
    players,
    status: "playing",
    phase: "bidding",
    firstPlayerId: first,
    currentPlayerId: first,
    trick: { leaderId: first, plays: [] },
    trickNumber: 1,
    lastTrick: null,
    turnNumber: 1,
    history,
    roundResults: null,
  };
}

// The next round of the same match: new shuffle, dealer moves one seat on.
export function createNextRound(previous) {
  return createRound({
    names: previous.players.map((player) => player.name),
    roundNumber: previous.roundNumber + 1,
    dealerIndex: nextSeat(previous.dealerIndex),
    scores: Object.fromEntries(previous.players.map((player) => [player.name, player.score])),
    history: previous.history,
    totalRounds: previous.totalRounds,
  });
}

const playerAfter = (round, playerId) => {
  const player = round.players.find((item) => item.id === playerId);
  return round.players[nextSeat(player.seatIndex)].id;
};

function requireTurn(round, playerId, phase) {
  if (round.status !== "playing") throw new Error("This round has finished.");
  if (round.phase !== phase) {
    throw new Error(phase === "bidding" ? "Bidding is over." : "Wait until every player has bid.");
  }
  if (round.currentPlayerId !== playerId) throw new Error("It is not your turn.");
  const player = round.players.find((item) => item.id === playerId);
  if (!player) throw new Error("Player not found.");
  return player;
}

// ---------------------------------------------------------------------------
// Bidding
// ---------------------------------------------------------------------------

export function placeBid(round, playerId, bid) {
  requireTurn(round, playerId, "bidding");
  const value = Number(bid);
  if (!Number.isInteger(value) || value < MIN_BID || value > MAX_BID) {
    throw new Error(`Choose a bid from ${MIN_BID} to ${MAX_BID}.`);
  }

  const players = round.players.map((player) => (player.id === playerId ? { ...player, bid: value } : player));
  const allBid = players.every((player) => player.bid !== null);

  return {
    ...round,
    players,
    phase: allBid ? "playing" : "bidding",
    currentPlayerId: allBid ? round.firstPlayerId : playerAfter(round, playerId),
    trick: allBid ? { leaderId: round.firstPlayerId, plays: [] } : round.trick,
    turnNumber: round.turnNumber + 1,
  };
}

// ---------------------------------------------------------------------------
// Playing tricks
// ---------------------------------------------------------------------------

export const ledSuitOf = (trick) => trick?.plays?.[0]?.card.suit ?? null;

// The highest card of the suit led so far — the card a follower must beat —
// or null once a spade has taken over the trick (then any card of the suit will do).
export function cardToBeat(trick) {
  const led = ledSuitOf(trick);
  if (!led) return null;
  const best = winningPlay(trick.plays).card;
  return best.suit === led ? best : null;
}

// The cards this player may play now:
//   leading            → any card
//   holds the suit led → a card of that suit HIGHER than the best one played,
//                        if they have one; otherwise any card of that suit
//                        (when a spade has already trumped the trick, any card of the suit)
//   void in that suit  → a spade (trump) if they hold one
//   no spades either   → any card
export function getLegalCards(round, playerId) {
  const player = round.players.find((item) => item.id === playerId);
  if (!player) return [];
  const led = ledSuitOf(round.trick);
  if (!led) return player.cards;
  const following = player.cards.filter((card) => card.suit === led);
  if (following.length) {
    const target = cardToBeat(round.trick);
    const higher = target ? following.filter((card) => RANK_VALUE[card.rank] > RANK_VALUE[target.rank]) : [];
    return higher.length ? higher : following;
  }
  const trumps = player.cards.filter((card) => card.suit === TRUMP);
  return trumps.length ? trumps : player.cards;
}

// Why a card can't be played right now (for messages), or null if it can.
export function illegalReason(round, playerId, cardId) {
  if (isLegalCard(round, playerId, cardId)) return null;
  const player = round.players.find((item) => item.id === playerId);
  const card = player?.cards.find((item) => item.id === cardId);
  const led = ledSuitOf(round.trick);
  if (player?.cards.some((item) => item.suit === led)) {
    const target = cardToBeat(round.trick);
    if (card?.suit === led && target) {
      return `You have a higher ${suitSymbol(led)}: play a card above ${cardLabel(target)}.`;
    }
    return `You must follow suit: play a ${suitSymbol(led)} card.`;
  }
  return `You have no ${suitSymbol(led)}, so you must play a spade ${suitSymbol(TRUMP)}.`;
}

export function isLegalCard(round, playerId, cardId) {
  return getLegalCards(round, playerId).some((card) => card.id === cardId);
}

// Does `card` beat the current best card of a trick led in `led`?
export function beats(card, best, led) {
  if (!best) return true;
  const cardTrump = card.suit === TRUMP;
  const bestTrump = best.suit === TRUMP;
  if (cardTrump && !bestTrump) return true;
  if (!cardTrump && bestTrump) return false;
  if (card.suit !== best.suit) return false; // off-suit never wins
  if (!cardTrump && card.suit !== led) return false;
  return RANK_VALUE[card.rank] > RANK_VALUE[best.rank];
}

// The play currently winning a (possibly unfinished) trick.
export function winningPlay(plays) {
  if (!plays?.length) return null;
  const led = plays[0].card.suit;
  return plays.reduce((best, play) => (beats(play.card, best.card, led) ? play : best), plays[0]);
}

export function playCard(round, playerId, cardId) {
  const player = requireTurn(round, playerId, "playing");
  const card = player.cards.find((item) => item.id === cardId);
  if (!card) throw new Error("You don't have that card.");
  const reason = illegalReason(round, playerId, cardId);
  if (reason) throw new Error(reason);

  const plays = [...round.trick.plays, { playerId, card }];
  let players = round.players.map((item) =>
    item.id === playerId ? { ...item, cards: item.cards.filter((other) => other.id !== cardId) } : item
  );

  // Trick not finished: next player clockwise.
  if (plays.length < PLAYER_COUNT) {
    return {
      ...round,
      players,
      trick: { ...round.trick, plays },
      currentPlayerId: playerAfter(round, playerId),
      turnNumber: round.turnNumber + 1,
    };
  }

  // Trick complete: the winner collects it and leads the next one.
  const winnerId = winningPlay(plays).playerId;
  players = players.map((item) => (item.id === winnerId ? { ...item, tricksWon: item.tricksWon + 1 } : item));
  const lastTrick = { number: round.trickNumber, plays, winnerId, ledSuit: plays[0].card.suit };

  const next = {
    ...round,
    players,
    trick: { leaderId: winnerId, plays: [] },
    lastTrick,
    trickNumber: round.trickNumber + 1,
    currentPlayerId: winnerId,
    turnNumber: round.turnNumber + 1,
  };

  return round.trickNumber >= TOTAL_TRICKS ? finishRound(next) : next;
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

const tenth = (value) => Math.round(value * 10) / 10;

// Made the call: call + 0.1 per extra trick. Missed it: minus the call.
export function scoreRound(bid, won) {
  return won >= bid ? tenth(bid + (won - bid) * 0.1) : -bid;
}

export const formatScore = (value) => {
  const number = tenth(Number(value) || 0);
  return Number.isInteger(number) ? `${number}.0` : String(number);
};

function finishRound(round) {
  const results = round.players.map((player) => ({
    playerId: player.id,
    name: player.name,
    bid: player.bid,
    won: player.tricksWon,
    points: scoreRound(player.bid, player.tricksWon),
  }));
  const players = round.players.map((player, index) => ({
    ...player,
    score: tenth(player.score + results[index].points),
  }));

  return {
    ...round,
    players,
    status: "completed",
    phase: "completed",
    currentPlayerId: null,
    roundResults: results,
    history: [...(round.history ?? []), { roundNumber: round.roundNumber, results }],
  };
}

// Standings after a completed round. After the last round the match is over and
// the highest cumulative score wins (equal top scores are a tie).
export function getStanding(round) {
  if (!round || round.status !== "completed") return null;
  const ranking = [...round.players]
    .sort((a, b) => b.score - a.score)
    .map((player) => ({ id: player.id, name: player.name, score: player.score }));
  const top = ranking[0]?.score ?? 0;
  const winners = ranking.filter((player) => Math.abs(player.score - top) < 0.001);
  const matchOver = round.roundNumber >= round.totalRounds;
  return {
    matchOver,
    ranking,
    leaders: winners,
    winners: matchOver ? winners : [],
    matchWinner: matchOver && winners.length === 1 ? winners[0] : null,
    tie: matchOver && winners.length > 1,
  };
}

// ---------------------------------------------------------------------------
// Online: what one player is allowed to see
// ---------------------------------------------------------------------------

export function viewFor(round, viewerName) {
  const viewer = round.players.find((player) => player.name === viewerName);
  const completed = round.status === "completed";
  return {
    ...round,
    players: round.players.map((player) =>
      completed || player.id === viewer?.id
        ? player
        : {
            ...player,
            cards: Array.from({ length: player.cards.length }, (_, index) => ({ id: `h-${player.id}-${index}`, type: "hidden" })),
          }
    ),
  };
}
