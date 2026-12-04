// Server-side game logic. Reuses the exact same rules engine as the web app,
// so the server is the single source of truth for every move.

import { initializeRound } from "../src/features/playable-rummy/engine/roundManager.js";
import {
  drawFromClosedDeck,
  drawFromDiscardPile,
  discardCard,
} from "../src/features/playable-rummy/engine/turnManager.js";
import {
  refreshFourCardFlags,
  evaluateDeclaration,
  completeValidDeclaration,
  completeInvalidDeclaration,
  resolveDrop,
  getMatchStanding,
} from "../src/features/playable-rummy/engine/gameFlow.js";
import { getDropType } from "../src/features/playable-rummy/engine/dropManager.js";
import { decideBotDraw, decideBotFinish, decideTimeoutMove } from "../src/features/playable-rummy/engine/botPlayer.js";

export function buildRound({ names, scoreLimit, roundNumber = 1, previousDealerIndex = null, scores = {} }) {
  const round = initializeRound({
    playerNames: names,
    previousDealerIndex,
    roundNumber,
    scoreLimit,
    entryFee: 0,
  });

  return refreshFourCardFlags({
    ...round,
    players: round.players.map((player) => ({ ...player, score: Number(scores[player.name]) || 0 })),
  });
}

// Next round for the players still under the score limit.
export function buildNextRound(previous, seatNames) {
  const remaining = new Set(
    previous.players.filter((player) => player.score < previous.scoreLimit).map((player) => player.name)
  );
  const names = seatNames.filter((name) => remaining.has(name));
  // The deal passes clockwise to the next player still in the match
  // (buildRound moves it one seat on from previousDealerIndex).
  const oldSeat = seatNames.indexOf(previous.players[previous.dealerIndex]?.name);
  let nextDealer = names[0];
  for (let step = 1; step <= seatNames.length; step++) {
    const candidate = seatNames[(oldSeat + step) % seatNames.length];
    if (names.includes(candidate)) {
      nextDealer = candidate;
      break;
    }
  }
  const dealerIndex = (names.indexOf(nextDealer) - 1 + names.length) % names.length;

  return buildRound({
    names,
    scoreLimit: previous.scoreLimit,
    roundNumber: previous.roundNumber + 1,
    previousDealerIndex: dealerIndex,
    scores: Object.fromEntries(previous.players.map((player) => [player.name, player.score])),
  });
}

// Apply one move. Returns { round, action } or throws with a readable message.
export function applyAction(round, playerId, { type, cardId, groups }) {
  if (round.status !== "playing") throw new Error("This round has finished.");
  if (round.currentPlayerId !== playerId) throw new Error("It is not your turn.");

  const player = round.players.find((item) => item.id === playerId);
  let next;
  let action;

  switch (type) {
    case "drawClosed": {
      next = drawFromClosedDeck(round, playerId);
      action = { type: "draw", source: "closed", playerId, cardId: next.drawnCardId };
      break;
    }
    case "drawDiscard": {
      const card = round.discardPile.at(-1);
      next = drawFromDiscardPile(round, playerId);
      action = { type: "draw", source: "discard", playerId, card, cardId: card?.id };
      break;
    }
    case "discard": {
      const card = player.cards.find((item) => item.id === cardId);
      next = discardCard(round, playerId, cardId);
      action = { type: "discard", playerId, card };
      break;
    }
    case "declare": {
      if (round.pendingAction !== "discard") throw new Error("Draw a card before declaring.");
      const card = player.cards.find((item) => item.id === cardId);
      if (!card) throw new Error("Select a finish card from your hand.");
      const byId = new Map(player.cards.map((item) => [item.id, item]));
      const groupCards = Array.isArray(groups)
        ? groups.map((group) => (Array.isArray(group) ? group.map((id) => byId.get(id)).filter(Boolean) : []))
        : [];
      const evaluation = evaluateDeclaration(round, playerId, cardId, groupCards);
      next = evaluation.valid
        ? completeValidDeclaration(round, playerId, cardId, evaluation.groups)
        : completeInvalidDeclaration(round, playerId, cardId);
      action = { type: "declare", playerId, card, valid: evaluation.valid };
      break;
    }
    case "drop": {
      const penalty = getDropType(round, playerId) === "first" ? 20 : 40;
      next = resolveDrop(round, playerId);
      action = { type: "drop", playerId, penalty };
      break;
    }
    default:
      throw new Error("Unknown action.");
  }

  return { round: refreshFourCardFlags(next), action };
}

// One computer decision for the current player (also used for players
// who are disconnected or run out of time).
export function decideAutoMove(round, playerId, { simple = false } = {}) {
  if (simple) {
    // Timed-out or offline human: played like a computer player (never a
    // voluntary drop), throwing away cards with no neighbours first and never
    // the open card just picked.
    const move = decideTimeoutMove(round, playerId);
    if (!move || move.type === "declineTransfer") return null;
    if (move.type === "declare") {
      return { ...move, groups: (move.groups ?? []).map((group) => group.map((card) => card.id)) };
    }
    return move;
  }

  if (round.pendingAction === "draw") {
    const decision = decideBotDraw(round, playerId);
    if (decision === "drop") return { type: "drop" };
    return { type: decision === "discard" ? "drawDiscard" : "drawClosed" };
  }

  if (round.pendingAction === "discard") {
    const decision = decideBotFinish(round, playerId);
    return decision.type === "declare"
      ? { type: "declare", cardId: decision.cardId, groups: (decision.groups ?? []).map((g) => g.map((c) => c.id)) }
      : { type: "discard", cardId: decision.cardId };
  }

  return null;
}

export function getStanding(round) {
  return round.status === "completed" ? getMatchStanding(round.players, round.scoreLimit) : null;
}

// What one player is allowed to see. Other hands and the closed deck are
// replaced by placeholders; the Wild Joker is hidden unless this player knows it.
export function viewFor(round, viewerName) {
  const viewer = round.players.find((player) => player.name === viewerName);
  const completed = round.status === "completed";
  const knowledge = round.wildJokerKnowledge ?? [];
  const knows = completed || Boolean(round.hiddenWildJoker?.publiclyRevealed) || (viewer && knowledge.includes(viewer.id));

  const hide = (prefix, count) =>
    Array.from({ length: count }, (_, index) => ({ id: `${prefix}-${index}`, type: "hidden" }));

  const wild = round.hiddenWildJoker;
  // A player who has dropped is out of the round and may watch everyone's hands.
  // (The closed deck and the Wild Joker stay hidden from them.)
  const spectator = Boolean(viewer?.dropped);

  return {
    ...round,
    players: round.players.map((player) =>
      completed || spectator || player.id === viewer?.id
        ? player
        : { ...player, cards: hide(`h-${player.id}`, player.cards.length) }
    ),
    closedDeck: hide("closed", round.closedDeck.length),
    // Card IDs encode rank and suit, so only the drawer may see this one.
    drawnCardId: completed || round.currentPlayerId === viewer?.id ? round.drawnCardId : null,
    hiddenWildJoker: wild
      ? knows
        ? wild
        : { ...wild, cardId: null, rank: null, suit: null, location: "hidden" }
      : null,
    revealedWildJokerCard: knows ? round.revealedWildJokerCard : null,
  };
}
