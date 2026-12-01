
import { validateDeclarationGroup } from "./declarationValidator.js";
import { calculatePlayerPenalty } from "./scoringEngine.js";

const RANK_VALUES = {
  A: 10,
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
  "6": 6,
  "7": 7,
  "8": 8,
  "9": 9,
  "10": 10,
  J: 10,
  Q: 10,
  K: 10,
};

function getCardPoints(card) {
  if (!card || card.type === "printed-joker") return 0;

  return RANK_VALUES[String(card.rank).toUpperCase()] ?? 0;
}

function getGroupPriority(type) {
  switch (type) {
    case "four-card-pure-sequence":
      return 5;
    case "pure-sequence":
      return 4;
    case "impure-sequence":
      return 3;
    case "dummy-set":
      return 2;
    default:
      return 0;
  }
}

function generateValidGroups(cards, wildRank, player) {
  const validGroups = [];
  const count = cards.length;

  for (let mask = 1; mask < (1 << count); mask++) {
    const groupCards = [];

    for (let i = 0; i < count; i++) {
      if (mask & (1 << i)) {
        groupCards.push(cards[i]);
      }
    }

    if (groupCards.length < 3) continue;

    const validation = validateDeclarationGroup(
      groupCards,
      wildRank,
      player
    );

    if (!validation.valid) continue;

    validGroups.push({
      mask,
      cards: groupCards,
      type: validation.type,
      priority: getGroupPriority(validation.type),
    });
  }

  return validGroups;
}

function calculateArrangement(
  groups,
  ungroupedCards,
  allCards,
  player,
  wildRank,
  round
) {
  // IMPORTANT: Pass the COMPLETE hand to the scoring engine.
  const penaltyResult = calculatePlayerPenalty({
    player: {
      ...player,
      cards: [...allCards],
    },
    groups: groups.map((group) => group.cards),
    wildRank,
    round,
  });

  const pureSequences = groups.filter(
    (group) =>
      group.type === "pure-sequence" ||
      group.type === "four-card-pure-sequence"
  );

  const impureSequences = groups.filter(
    (group) => group.type === "impure-sequence"
  );

  const dummySets = groups.filter(
    (group) => group.type === "dummy-set"
  );

  const hasFirstLife = pureSequences.length > 0;

  const hasFourCardPureSequence = groups.some(
    (group) => group.type === "four-card-pure-sequence"
  );

  const hasSecondSequence =
    pureSequences.length + impureSequences.length >= 2;

  const dummySetsProtected =
    hasFirstLife && hasSecondSequence;

  // Arrange grouped cards first, followed by unmatched cards.
  const arrangedCards = [
    ...groups.flatMap((group) => group.cards),
    ...ungroupedCards,
  ];

  return {
    groups,
    ungroupedCards,
    arrangedCards,

    penalty: penaltyResult.penalty,
    reason: penaltyResult.reason,

    hasFirstLife,
    hasFourCardPureSequence,
    hasSecondSequence,
    dummySetsProtected,

    pureSequenceCount: pureSequences.length,
    impureSequenceCount: impureSequences.length,
    dummySetCount: dummySets.length,

    protectedCardCount: penaltyResult.protectedCardCount,
    unprotectedCardCount: penaltyResult.unprotectedCardCount,

    ungroupedCardPoints: ungroupedCards.reduce(
      (total, card) => total + getCardPoints(card),
      0
    ),
  };
}

function isBetterArrangement(candidate, currentBest) {
  if (!currentBest) return true;

  // First priority: lowest actual penalty.
  if (candidate.penalty !== currentBest.penalty) {
    return candidate.penalty < currentBest.penalty;
  }

  // Tie-breakers.
  if (
    candidate.hasFourCardPureSequence !==
    currentBest.hasFourCardPureSequence
  ) {
    return candidate.hasFourCardPureSequence;
  }

  if (candidate.hasFirstLife !== currentBest.hasFirstLife) {
    return candidate.hasFirstLife;
  }

  if (
    candidate.hasSecondSequence !==
    currentBest.hasSecondSequence
  ) {
    return candidate.hasSecondSequence;
  }

  if (
    candidate.groupedCardCount !== currentBest.groupedCardCount
  ) {
    return candidate.groupedCardCount > currentBest.groupedCardCount;
  }

  const candidatePriority = candidate.groups.reduce(
    (total, group) => total + group.priority,
    0
  );

  const currentPriority = currentBest.groups.reduce(
    (total, group) => total + group.priority,
    0
  );

  return candidatePriority > currentPriority;
}

/**
 * Calculates the lowest-penalty valid arrangement.
 *
 * This function analyses cards only.
 * The caller is responsible for applying arrangedCards
 * to the actual player's hand.
 */
export function autoSortCards({
  cards,
  player,
  wildRank = null,
  round = null,
}) {
  if (!Array.isArray(cards) || !player) {
    throw new Error("Valid player and card information are required.");
  }

  if (cards.length < 3) {
    throw new Error("At least three cards are required for Auto Sort.");
  }

  // The game currently supports a maximum of 14 cards per hand.
  if (cards.length > 20) {
    throw new Error("Auto Sort supports a maximum of 20 cards.");
  }

  const ids = cards.map((card) => card.id);

  if (ids.some((id) => !id) || new Set(ids).size !== ids.length) {
    throw new Error("Cards must have unique physical IDs.");
  }

  const validGroups = generateValidGroups(
    cards,
    wildRank,
    player
  );

  const groupsByCard = Array.from(
    { length: cards.length },
    () => []
  );

  validGroups.forEach((group) => {
    for (let i = 0; i < cards.length; i++) {
      if (group.mask & (1 << i)) {
        groupsByCard[i].push(group);
      }
    }
  });

  const fullMask = (1 << cards.length) - 1;

  let bestArrangement = null;

  function search(remainingMask, selectedGroups, ungroupedCards) {
    if (remainingMask === 0) {
      const result = calculateArrangement(
        selectedGroups,
        ungroupedCards,
        cards,
        player,
        wildRank,
        round
      );

      result.groupedCardCount = selectedGroups.reduce(
        (total, group) => total + group.cards.length,
        0
      );

      if (isBetterArrangement(result, bestArrangement)) {
        bestArrangement = result;
      }

      return;
    }

    let firstIndex = 0;

    while (!(remainingMask & (1 << firstIndex))) {
      firstIndex++;
    }

    const firstBit = 1 << firstIndex;

    // Option 1: Keep this card unmatched.
    search(
      remainingMask & ~firstBit,
      selectedGroups,
      [...ungroupedCards, cards[firstIndex]]
    );

    // Option 2: Place this card in a valid group.
    for (const group of groupsByCard[firstIndex]) {
      if ((remainingMask & group.mask) !== group.mask) {
        continue;
      }

      search(
        remainingMask & ~group.mask,
        [...selectedGroups, group],
        ungroupedCards
      );
    }
  }

  search(fullMask, [], []);

  if (!bestArrangement) {
    throw new Error("Unable to calculate a card arrangement.");
  }

  return {
    ...bestArrangement,
    totalCards: cards.length,
    groupedCardCount: bestArrangement.groupedCardCount,
    analysisComplete: true,
  };
}
