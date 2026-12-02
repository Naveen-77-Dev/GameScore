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

  if (canDiscard) {
    const top = round.discardPile.at(-1);
    const wildRank = getWildRankFor(round, botId);

    if (isValuableCard(top, wildRank)) return "discard";

    const withTop = safeArrangement(round, player, [...player.cards, top]);
    if (
      withTop &&
      cardIsGrouped(withTop, top.id) &&
      (!current || withTop.ungroupedCardPoints < current.ungroupedCardPoints + 10)
    ) {
      return "discard";
    }
  }

  if (canClosed) return "closed";
  if (canDiscard) return "discard";
  return "drop";
}

// Cards to throw away, least useful first: loose high-point cards, then the
// ends of a 4-card group, then anything. Jokers are kept while possible.
// Cards in `excludeIds` are never offered.
function rankDiscardCandidates(player, arrangement, wildRank, excludeIds = new Set()) {
  const allowed = (card) => card && !excludeIds.has(card.id);
  const points = (card) => (isValuableCard(card, wildRank) ? -1 : CARD_POINTS[card.rank] ?? 0);
  const ungrouped = arrangement?.ungroupedCards ?? player.cards;

  let candidates = [...ungrouped]
    .filter((card) => allowed(card) && !isValuableCard(card, wildRank))
    .sort((a, b) => points(b) - points(a));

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
export function decideBotFinish(round, botId) {
  const player = findPlayer(round, botId);
  const wildRank = getWildRankFor(round, botId);
  const arrangement = safeArrangement(round, player, player.cards);

  const ungrouped = arrangement?.ungroupedCards ?? player.cards;
  const candidates = rankDiscardCandidates(player, arrangement, wildRank);

  // Try to finish the round with the best few candidates.
  if (ungrouped.length <= 2) {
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

// A human ran out of time. Pick up the open (discard pile) card when allowed,
// otherwise draw from the closed deck, then throw away the least useful card
// in the hand (never the open card that was just picked).
export function decideTimeoutMove(round, playerId) {
  if (round.pendingAction === "draw") {
    if (canDrawFromDiscardPile(round, playerId)) return { type: "drawDiscard" };
    if (canDrawFromClosedDeck(round, playerId)) return { type: "drawClosed" };
    return { type: "drop" };
  }
  if (round.pendingAction === "discard") {
    // Throw the least useful card for this player, but never the card just
    // picked from the open pile (the one the previous player discarded).
    const player = findPlayer(round, playerId);
    const picked = round.pickedDiscardCardId && round.pickedDiscardCardId === round.drawnCardId
      ? round.pickedDiscardCardId
      : null;
    const arrangement = safeArrangement(round, player, player.cards);
    const candidates = rankDiscardCandidates(
      player,
      arrangement,
      getWildRankFor(round, playerId),
      new Set(picked ? [picked] : [])
    );
    const card = candidates[0] ?? player.cards.find((item) => item.id !== picked) ?? player.cards.at(-1);
    return { type: "discard", cardId: card.id };
  }
  if (round.pendingAction === "special-transfer-response") return { type: "declineTransfer" };
  return null;
}
