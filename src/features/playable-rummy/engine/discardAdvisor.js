// "Suggest" helper for the human player. It only uses what that player is
// allowed to know: their own cards, the open pile and a Wild Joker they've seen.
//
// For every card that could be thrown away it works out:
//   points     – the hand's penalty after that discard (lower is better)
//   outs       – how many different unseen cards would join one of the loose
//                cards left behind (more outs = better chance to finish)
//   neighbours – cards in hand that could form a meld with the thrown card
//                (0 means the card is isolated and is the safest throw)

import { getBestArrangement, getWildRankFor } from "./gameFlow.js";
import { countNeighbours, cardPoints, openCardIsUseful } from "./botPlayer.js";
import { canDrawFromDiscardPile } from "./turnManager.js";

const SUITS = ["hearts", "diamonds", "clubs", "spades"];
const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const RANK_INDEX = Object.fromEntries(RANKS.map((rank, index) => [rank, index]));
const COPIES_PER_CARD = 2; // two decks are used
const PRINTED_JOKERS = 4;

const kindOf = (card) => (card.type === "printed-joker" ? "JOKER" : `${card.rank}-${card.suit}`);

// Ranks that sit within two places of `rank` in a sequence (Ace wraps high).
function nearbyRanks(rank) {
  const index = RANK_INDEX[rank];
  if (index === undefined) return [];
  const result = new Set();
  for (const step of [-2, -1, 1, 2]) {
    const target = index + step;
    if (target >= 0 && target < RANKS.length) result.add(RANKS[target]);
  }
  // Q-K-A: the Ace also sits above the King.
  if (rank === "A") ["Q", "K"].forEach((item) => result.add(item));
  if (rank === "K" || rank === "Q") result.add("A");
  result.delete(rank);
  return [...result];
}

// Distinct unseen cards that would connect with at least one loose card.
function countOuts(handCards, looseCards, discardPile, wildRank) {
  const seen = new Map();
  for (const card of [...handCards, ...discardPile]) {
    seen.set(kindOf(card), (seen.get(kindOf(card)) ?? 0) + 1);
  }
  const available = (kind, copies) => (seen.get(kind) ?? 0) < copies;

  const outs = new Set();
  for (const card of looseCards) {
    if (card.type !== "normal" || card.rank === wildRank) continue;
    for (const rank of nearbyRanks(card.rank)) {
      const kind = `${rank}-${card.suit}`;
      if (available(kind, COPIES_PER_CARD)) outs.add(kind);
    }
    for (const suit of SUITS) {
      if (suit === card.suit) continue;
      const kind = `${card.rank}-${suit}`;
      if (available(kind, COPIES_PER_CARD)) outs.add(kind);
    }
  }

  // Jokers help any loose card.
  if (looseCards.length > 0) {
    if (available("JOKER", PRINTED_JOKERS)) outs.add("JOKER");
    if (wildRank) {
      for (const suit of SUITS) {
        const kind = `${wildRank}-${suit}`;
        if (available(kind, COPIES_PER_CARD)) outs.add(kind);
      }
    }
  }
  return outs.size;
}

function isJokerCard(card, wildRank) {
  return card.type === "printed-joker" || (wildRank && card.type === "normal" && card.rank === wildRank);
}

// Ranked discard options for a player holding 14 cards, best first.
export function suggestDiscards(round, playerId) {
  const player = round.players.find((item) => item.id === playerId);
  if (!player || player.cards.length < 4) return [];

  const wildRank = getWildRankFor(round, playerId);
  const picked =
    round.pickedDiscardCardId && round.pickedDiscardCardId === round.drawnCardId ? round.pickedDiscardCardId : null;

  // Identical cards (two decks) give identical results, so test each kind once.
  const tested = new Map();
  const options = [];
  for (const card of player.cards) {
    if (card.id === picked) continue;
    const kind = kindOf(card);
    if (tested.has(kind)) continue;
    tested.set(kind, true);

    const rest = player.cards.filter((item) => item.id !== card.id);
    let arrangement;
    try {
      arrangement = getBestArrangement(round, player, rest);
    } catch {
      continue;
    }
    options.push({
      card,
      points: arrangement.penalty,
      outs: countOuts(rest, arrangement.ungroupedCards, round.discardPile ?? [], wildRank),
      neighbours: countNeighbours(card, player.cards, wildRank),
      isJoker: isJokerCard(card, wildRank),
      cardValue: cardPoints(card),
    });
  }

  options.sort(
    (a, b) =>
      Number(a.isJoker) - Number(b.isJoker) ||
      a.points - b.points ||
      b.outs - a.outs ||
      a.neighbours - b.neighbours ||
      b.cardValue - a.cardValue
  );

  return options.map((option, index) => ({
    ...option,
    reason: describe(option, index === 0),
  }));
}

function describe(option, best) {
  const parts = [];
  if (option.isJoker) parts.push("a joker — keep it if you can");
  else if (option.neighbours === 0) parts.push("no neighbouring cards");
  else parts.push(`${option.neighbours} neighbour${option.neighbours === 1 ? "" : "s"}`);
  if (best && option.cardValue >= 10 && !option.isJoker) parts.push("high points");
  return parts.join(" · ");
}

// Before drawing: is the open card worth taking?
export function suggestDraw(round, playerId) {
  if (canDrawFromDiscardPile(round, playerId) && openCardIsUseful(round, playerId)) {
    return { source: "discard", reason: "The open card fits into your hand." };
  }
  return { source: "closed", reason: "The open card doesn't help — draw from the closed deck." };
}
