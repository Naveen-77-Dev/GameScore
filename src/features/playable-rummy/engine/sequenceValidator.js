
const RANK_VALUES = {
  A: 1,
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
  "6": 6,
  "7": 7,
  "8": 8,
  "9": 9,
  "10": 10,
  J: 11,
  Q: 12,
  K: 13
};

function getRankValue(rank) {
  return RANK_VALUES[String(rank).toUpperCase()] ?? null;
}

function isPrintedJoker(card) {
  return card?.type === "printed-joker";
}

function canUseWildJoker(player) {
  return Boolean(player?.hasFourCardPureSequence);
}

function isWildJoker(card, wildRank, player = null) {
  return (
    canUseWildJoker(player) &&
    card?.type === "normal" &&
    wildRank !== null &&
    wildRank !== undefined &&
    String(card.rank).toUpperCase() ===
      String(wildRank).toUpperCase()
  );
}

export function isJokerCard(card, wildRank = null, player = null) {
  return (
    isPrintedJoker(card) ||
    isWildJoker(card, wildRank, player)
  );
}

function getNaturalCards(cards, wildRank, player) {
  return cards.filter(
    (card) => !isJokerCard(card, wildRank, player)
  );
}

function hasSameSuit(cards) {
  if (!cards.length) return false;

  const suit = cards[0].suit;

  return (
    Boolean(suit) &&
    cards.every((card) => card.suit === suit)
  );
}

function hasUniqueRanks(cards) {
  const ranks = cards.map((card) =>
    getRankValue(card.rank)
  );

  return (
    ranks.every((rank) => rank !== null) &&
    new Set(ranks).size === ranks.length
  );
}

function isConsecutive(values) {
  const sorted = [...values].sort((a, b) => a - b);

  return sorted.every(
    (value, index) =>
      index === 0 ||
      value === sorted[index - 1] + 1
  );
}

function supportsAceHigh(values) {
  const converted = values.map((value) =>
    value === 1 ? 14 : value
  );

  return isConsecutive(converted);
}

export function validatePureSequence(
  cards,
  wildRank = null,
  player = null
) {
  // House rule: no group may hold more than 4 cards.
  if (!Array.isArray(cards) || cards.length < 3 || cards.length > 4) {
    return false;
  }

  // A pure sequence may not contain printed Jokers. A wild-rank card
  // used in its own natural rank and suit still forms a pure sequence.
  if (cards.some((card) => card?.type !== "normal")) {
    return false;
  }

  if (!hasSameSuit(cards) || !hasUniqueRanks(cards)) {
    return false;
  }

  const values = cards.map((card) =>
    getRankValue(card.rank)
  );

  return (
    isConsecutive(values) ||
    supportsAceHigh(values)
  );
}

export function validateFourCardPureSequence(
  cards,
  wildRank = null,
  player = null
) {
  return (
    Array.isArray(cards) &&
    cards.length === 4 &&
    validatePureSequence(cards, wildRank, player)
  );
}

export function validateImpureSequence(
  cards,
  wildRank = null,
  player = null
) {
  if (!Array.isArray(cards) || cards.length !== 3) {
    return false;
  }

  const naturalCards = getNaturalCards(
    cards,
    wildRank,
    player
  );

  const jokerCards = cards.filter(
    (card) => isJokerCard(card, wildRank, player)
  );
  if (jokerCards.length === 0) {
  return false;
}

  if (naturalCards.length < 2) {
    return false;
  }

  if (!hasSameSuit(naturalCards)) {
    return false;
  }

  const values = naturalCards.map((card) =>
    getRankValue(card.rank)
  );

  if (
    values.some((value) => value === null) ||
    new Set(values).size !== values.length
  ) {
    return false;
  }

  const sequenceLength = cards.length;

  // Check consecutive sequence windows.
  // Ace can be used as either 1 or 14.
  for (
    let start = 1;
    start <= 14 - sequenceLength + 1;
    start++
  ) {
    const end = start + sequenceLength - 1;

    const mappedValues = values.map((value) => {
      if (value === 1 && start >= 2) {
        return 14;
      }

      return value;
    });

    const validNaturalCards = mappedValues.every(
      (value) => value >= start && value <= end
    );

    if (!validNaturalCards) continue;

    if (
      new Set(mappedValues).size !== mappedValues.length
    ) {
      continue;
    }

    const missingCards =
      sequenceLength - mappedValues.length;

    if (missingCards === jokerCards.length) {
      return true;
    }
  }

  return false;
}

export function getSequenceType(
  cards,
  wildRank = null,
  player = null
) {
  if (
    validateFourCardPureSequence(
      cards,
      wildRank,
      player
    )
  ) {
    return "four-card-pure-sequence";
  }

  if (validatePureSequence(cards, wildRank, player)) {
    return "pure-sequence";
  }

  if (validateImpureSequence(cards, wildRank, player)) {
    return "impure-sequence";
  }

  return null;
}
