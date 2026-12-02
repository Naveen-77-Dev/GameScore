
import {
  validatePureSequence,
  validateFourCardPureSequence,
  validateImpureSequence
} from "./sequenceValidator.js";

import { validateDummySet } from "./setValidator.js";

export function validateDeclarationGroup(
  cards,
  wildRank = null,
  player = null
) {
  if (!Array.isArray(cards) || cards.length < 3) {
    return {
      valid: false,
      type: null,
      message: "A group must contain at least 3 cards."
    };
  }

  if (cards.length > 4) {
    return {
      valid: false,
      type: null,
      message: "A group can contain at most 4 cards."
    };
  }

  if (cards.some((card) => !card || !card.id)) {
    return {
      valid: false,
      type: null,
      message: "Invalid card information."
    };
  }

  const cardIds = cards.map((card) => card.id);

  if (new Set(cardIds).size !== cardIds.length) {
    return {
      valid: false,
      type: null,
      message: "A card cannot appear twice in the same group."
    };
  }

  if (validateFourCardPureSequence(cards, wildRank, player)) {
    return {
      valid: true,
      type: "four-card-pure-sequence",
      message: "Valid four-card pure sequence."
    };
  }

  if (validatePureSequence(cards, wildRank, player)) {
    return {
      valid: true,
      type: "pure-sequence",
      message: "Valid pure sequence."
    };
  }

  if (validateImpureSequence(cards, wildRank, player)) {
    return {
      valid: true,
      type: "impure-sequence",
      message: "Valid impure sequence."
    };
  }

  if (validateDummySet(cards, wildRank, player)) {
    return {
      valid: true,
      type: "dummy-set",
      message: "Valid dummy set."
    };
  }

  return {
    valid: false,
    type: null,
    message:
      cards.length === 4
        ? "A 4-card group must be a pure sequence with no jokers."
        : "Invalid sequence or dummy set."
  };
}

// A Wild Joker may stand in for other cards only when the player has actually
// arranged a 4-card pure sequence. Holding the four cards split across groups
// does not count. The 4-card pure itself may hold a wild-rank card in its own
// natural place (e.g. as the corner card), because it is used as a normal card there.
export function groupsHaveFourCardPure(groups) {
  return Array.isArray(groups) &&
    groups.some((group) => validateFourCardPureSequence(group));
}

// The player as seen by the rules for these exact groups.
export function playerForGroups(player, groups) {
  return player
    ? { ...player, hasFourCardPureSequence: groupsHaveFourCardPure(groups) }
    : player;
}

function checkUniqueCards(groups) {
  const cardIds = groups.flat().map((card) => card?.id);

  if (cardIds.some((id) => !id)) {
    return false;
  }

  return new Set(cardIds).size === cardIds.length;
}

export function validateDeclaration({
  player,
  groups,
  wildRank = null,
  handCards = null
}) {
  const errors = [];

  if (!player) {
    return {
      valid: false,
      errors: ["Player information is missing."],
      groupResults: []
    };
  }

  if (!Array.isArray(groups) || groups.length === 0) {
    return {
      valid: false,
      errors: ["Arrange your cards into valid groups before declaring."],
      groupResults: []
    };
  }

  const allCards = groups.flat();

  if (allCards.length !== 13) {
    errors.push(
      `A declaration must contain exactly 13 cards. You have ${allCards.length}.`
    );
  }

  if (!checkUniqueCards(groups)) {
    errors.push(
      "A card is missing an ID or has been used more than once."
    );
  }

  if (handCards) {
    const handIds = handCards.map((card) => card.id);
    const groupIds = allCards.map((card) => card.id);

    if (
      handIds.length !== groupIds.length ||
      handIds.some((id) => !groupIds.includes(id)) ||
      groupIds.some((id) => !handIds.includes(id))
    ) {
      errors.push(
        "Every card in your hand must be included exactly once."
      );
    }
  }

  const groupPlayer = playerForGroups(player, groups);

  const groupResults = groups.map((group, index) => {
    const result = validateDeclarationGroup(
      group,
      wildRank,
      groupPlayer
    );

    if (!result.valid) {
      errors.push(`Group ${index + 1}: ${result.message}`);
    }

    return {
      groupIndex: index,
      cards: group,
      ...result
    };
  });

  const validGroups = groupResults.filter(
    (group) => group.valid
  );

  const pureSequences = validGroups.filter(
    (group) =>
      group.type === "pure-sequence" ||
      group.type === "four-card-pure-sequence"
  );

  const impureSequences = validGroups.filter(
    (group) => group.type === "impure-sequence"
  );

  const dummySets = validGroups.filter(
    (group) => group.type === "dummy-set"
  );

  if (pureSequences.length === 0) {
    errors.push(
      "You must have at least one pure sequence to declare."
    );
  }

  const fourCardGroups = groups.filter(
    (group) => Array.isArray(group) && group.length === 4
  );

  if (fourCardGroups.length > 1) {
    errors.push(
      "Only one 4-card group is allowed, and it must be your pure sequence."
    );
  }

  const hasFourCardPureSequence = validGroups.some(
    (group) => group.type === "four-card-pure-sequence"
  );

  if (!hasFourCardPureSequence) {
    errors.push(
      "A four-card pure sequence is mandatory for every winning declaration."
    );
  }

  const totalSequences =
    pureSequences.length + impureSequences.length;

  const dummySetsProtected =
    pureSequences.length >= 1 && totalSequences >= 2;

  if (dummySets.length > 0 && !dummySetsProtected) {
    errors.push(
      "Dummy sets require one pure sequence and another pure or impure sequence."
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    groupResults,
    summary: {
      totalCards: allCards.length,
      pureSequences: pureSequences.length,
      impureSequences: impureSequences.length,
      dummySets: dummySets.length,
      hasFirstLife: pureSequences.length >= 1,
      hasFourCardPureSequence,
      dummySetsProtected
    }
  };
}

export function canDeclare(player, groups, wildRank = null) {
  return validateDeclaration({
    player,
    groups,
    wildRank,
    handCards: player?.cards ?? null
  }).valid;
}
