// Computer opponent decisions. Bots only use information their seat is
// allowed to know (their own cards, public piles and revealed Jokers).

import {
  canDrawFromClosedDeck,
  canDrawFromDiscardPile,
} from "./turnManager.js";
import { getDropType } from "./dropManager.js";
import {
  getBestArrangement,
  evaluateDeclaration,
  getWildRankFor,
} from "./gameFlow.js";

const CARD_POINTS = {
  A: 10, "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7,
  "8": 8, "9": 9, "10": 10, J: 10, Q: 10, K: 10,
};

function findPlayer(round, playerId) {
  return round.players.find((player) => player.id === playerId);
}

function isValuableCard(card, wildRank) {
  return (
    card.type === "printed-joker" ||
    (wildRank && card.type === "normal" && card.rank === wildRank)
  );
}

function cardIsGrouped(arrangement, cardId) {
  return arrangement.groups.some((group) =>
    group.cards.some((card) => card.id === cardId)
  );
}

function safeArrangement(round, player, cards) {
  try {
    return getBestArrangement(round, player, cards);
  } catch {
    return null;
  }
}

// Returns "closed", "discard" or "drop".
export function decideBotDraw(round, botId) {
  const player = findPlayer(round, botId);
  const canClosed = canDrawFromClosedDeck(round, botId);
  const canDiscard = canDrawFromDiscardPile(round, botId);

  const current = safeArrangement(round, player, player.cards);

  // Very weak opening hands occasionally take the cheap first drop.
  if (
    getDropType(round, botId) === "first" &&
    current &&
    !current.hasFirstLife &&
    current.ungroupedCardPoints >= 70 &&
    Math.random() < 0.3
  ) {
    return "drop";
  }

  if (canDiscard && openCardIsUseful(round, botId)) return "discard";
  if (canClosed) return "closed";
  if (canDiscard) return "discard";
  return "drop";
}

const RANK_NUMBERS = {
  A: 1, "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7,
  "8": 8, "9": 9, "10": 10, J: 11, Q: 12, K: 13,
};

// Distance between two ranks in a sequence (the Ace can sit low or high).
function rankGap(a, b) {
  const x = RANK_NUMBERS[a];
  const y = RANK_NUMBERS[b];
  if (!x || !y) return Infinity;
  const plain = Math.abs(x - y);
  const highX = x === 1 ? 14 : x;
  const highY = y === 1 ? 14 : y;
  return Math.min(plain, Math.abs(highX - highY));
}

// How many other cards in `cards` could join `card` in a meld: same suit within
// two ranks (a sequence draw) or same rank in another suit (a set draw).
// 0 means the card is isolated: it has no neighbour at all.
export function countNeighbours(card, cards, wildRank = null) {
  if (!card || card.type !== "normal") return 99;
  if (isValuableCard(card, wildRank)) return 99;
  let count = 0;
  for (const other of cards) {
    if (!other || other.id === card.id || other.type !== "normal") continue;
    if (isValuableCard(other, wildRank)) continue;
    if (other.suit === card.suit) {
      const gap = rankGap(card.rank, other.rank);
      if (gap >= 1 && gap <= 2) count++;
    } else if (other.rank === card.rank) {
      count++;
    }
  }
  return count;
}

export function cardPoints(card) {
  return card?.type === "normal" ? CARD_POINTS[card.rank] ?? 0 : 0;
}

// Cards to throw away, least useful first: loose cards with no neighbour at all
// (highest points first), then loose cards with fewer neighbours, then the ends
// of a 4-card group, then anything. Jokers are kept while possible.
// Cards in `excludeIds` are never offered.
function rankDiscardCandidates(player, arrangement, wildRank, excludeIds = new Set()) {
  const allowed = (card) => card && !excludeIds.has(card.id);
  const points = (card) => (isValuableCard(card, wildRank) ? -1 : CARD_POINTS[card.rank] ?? 0);
  const ungrouped = arrangement?.ungroupedCards ?? player.cards;
  const neighbours = new Map(
    ungrouped.map((card) => [card.id, countNeighbours(card, player.cards, wildRank)])
  );

  let candidates = [...ungrouped]
    .filter((card) => allowed(card) && !isValuableCard(card, wildRank))
    .sort((a, b) => neighbours.get(a.id) - neighbours.get(b.id) || points(b) - points(a));

  // Everything is grouped: any card from a long group could be the finish card.
  if (candidates.length === 0) {
    const longGroups = (arrangement?.groups ?? []).filter((group) => group.cards.length > 3);
    candidates = longGroups.flatMap((group) => [group.cards.at(-1), group.cards[0]]).filter(allowed);
  }
  if (candidates.length === 0) {
    candidates = [...player.cards].filter(allowed).sort((a, b) => points(b) - points(a));
  }
  return candidates;
}

// After drawing: { type: "declare" | "discard", cardId }.
// `excludeIds` are cards that must not be thrown away (never declared with).
export function decideBotFinish(round, botId, excludeIds = new Set()) {
  const player = findPlayer(round, botId);
  const wildRank = getWildRankFor(round, botId);
  const arrangement = safeArrangement(round, player, player.cards);

  const ungrouped = arrangement?.ungroupedCards ?? player.cards;
  let candidates = rankDiscardCandidates(player, arrangement, wildRank, excludeIds);
  if (candidates.length === 0) {
    candidates = player.cards.filter((card) => !excludeIds.has(card.id));
  }
  if (candidates.length === 0) candidates = [player.cards.at(-1)];

  // Try to finish the round with the best few candidates.
  if (ungrouped.length <= 4) {
    for (const card of candidates.slice(0, 4)) {
      const result = evaluateDeclaration(round, botId, card.id, []);
      if (result.valid) {
        return { type: "declare", cardId: card.id, groups: result.groups };
      }
    }
  }

  return { type: "discard", cardId: candidates[0].id };
}

// Accept a privately passed card when it fits into a group.
export function decideBotTransfer(round, botId) {
  const player = findPlayer(round, botId);
  const offer = round.pendingSpecialTransfer;
  if (!offer) return false;

  const wildRank = getWildRankFor(round, botId);
  if (isValuableCard(offer.card, wildRank)) return true;

  const withCard = safeArrangement(round, player, [...player.cards, offer.card]);
  return Boolean(withCard && cardIsGrouped(withCard, offer.card.id));
}

// A human ran out of time or went offline: the computer plays the turn for
// them exactly like a computer player would, except it never drops by choice.
// Draw: take the open card only when it is a joker or fits into a group,
// otherwise draw from the closed deck. Then declare if the hand is finished,
// or throw away the least useful card: one with no neighbouring cards first
// (never the open card that was just picked).
// Declare moves carry `groups` as arrays of cards.
export function decideTimeoutMove(round, playerId) {
  if (round.pendingAction === "draw") {
    const canDiscard = canDrawFromDiscardPile(round, playerId);
    const canClosed = canDrawFromClosedDeck(round, playerId);
    if (canDiscard && (!canClosed || openCardIsUseful(round, playerId))) return { type: "drawDiscard" };
    if (canClosed) return { type: "drawClosed" };
    return { type: "drop" };
  }
  if (round.pendingAction === "discard") {
    const picked = round.pickedDiscardCardId && round.pickedDiscardCardId === round.drawnCardId
      ? round.pickedDiscardCardId
      : null;
    const decision = decideBotFinish(round, playerId, new Set(picked ? [picked] : []));
    return decision.type === "declare"
      ? { type: "declare", cardId: decision.cardId, groups: decision.groups ?? [] }
      : { type: "discard", cardId: decision.cardId };
  }
  if (round.pendingAction === "special-transfer-response") return { type: "declineTransfer" };
  return null;
}

// True when the open card is worth picking up: a joker, or it fits into a group
// without making the hand's loose cards much worse.
export function openCardIsUseful(round, playerId) {
  const player = findPlayer(round, playerId);
  const top = round.discardPile?.at(-1);
  if (!player || !top) return false;
  const wildRank = getWildRankFor(round, playerId);
  if (isValuableCard(top, wildRank)) return true;
  const current = safeArrangement(round, player, player.cards);
  const withTop = safeArrangement(round, player, [...player.cards, top]);
  return Boolean(
    withTop &&
    cardIsGrouped(withTop, top.id) &&
    (!current || withTop.ungroupedCardPoints < current.ungroupedCardPoints + 10)
  );
}
