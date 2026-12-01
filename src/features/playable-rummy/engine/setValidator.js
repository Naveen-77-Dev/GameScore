
import { isJokerCard } from "./sequenceValidator.js";

export function validateDummySet(
  cards,
  wildRank = null,
  player = null
) {
  // House rule: sets hold exactly 3 cards; only the pure sequence may hold 4.
  if (!Array.isArray(cards) || cards.length !== 3) {
    return false;
  }

  if (cards.some((card) => !card || !card.id)) {
    return false;
  }

  const cardIds = cards.map((card) => card.id);

  if (new Set(cardIds).size !== cardIds.length) {
    return false;
  }

  const naturalCards = cards.filter(
    (card) => !isJokerCard(card, wildRank, player)
  );

  const jokerCards = cards.filter(
    (card) => isJokerCard(card, wildRank, player)
  );

  if (naturalCards.length + jokerCards.length !== cards.length) {
    return false;
  }

  // A set needs at least one natural card to establish its rank.
  if (naturalCards.length === 0) return false;

  if (naturalCards.some((card) => card.type !== "normal")) {
    return false;
  }

  const firstRank = String(
    naturalCards[0].rank
  ).toUpperCase();

  const sameRank = naturalCards.every(
    (card) =>
      String(card.rank).toUpperCase() === firstRank
  );

  if (!sameRank) {
    return false;
  }

  const suits = naturalCards.map((card) => card.suit);

  if (suits.some((suit) => !suit)) {
    return false;
  }

  if (new Set(suits).size !== suits.length) {
    return false;
  }

  return true;
}

export function getSetType(
  cards,
  wildRank = null,
  player = null
) {
  return validateDummySet(cards, wildRank, player)
    ? "dummy-set"
    : null;
}

export function validateMultipleSets(
  groups,
  wildRank = null,
  player = null
) {
  if (!Array.isArray(groups)) {
    return false;
  }

  return groups.every((group) =>
    validateDummySet(group, wildRank, player)
  );
}
