
import { validateDeclarationGroup, playerForGroups } from "./declarationValidator.js";
import { isJokerCard } from "./sequenceValidator.js";

const CARD_VALUES = {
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
  K: 10
};

export function calculateCardPoints(
  card,
  wildRank = null,
  player = null
) {
  if (!card || isJokerCard(card, wildRank, player)) {
    return 0;
  }

  const rank = String(card.rank).toUpperCase();

  // wildRank is only supplied for players who have seen the Wild Joker.
  if (
    wildRank &&
    card.type === "normal" &&
    rank === String(wildRank).toUpperCase()
  ) {
    return 0;
  }

  return CARD_VALUES[rank] ?? 0;
}

function getValidGroups(groups, wildRank, player) {
  if (!Array.isArray(groups)) return [];

  return groups
    .map((cards, index) => ({
      index,
      cards,
      ...validateDeclarationGroup(cards, wildRank, player)
    }))
    .filter((group) => group.valid);
}

function getProtectedCardIds(groups, wildRank, player) {
  const validGroups = getValidGroups(
    groups,
    wildRank,
    player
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

  const hasFirstLife = pureSequences.length >= 1;

  const hasSecondSequence =
    pureSequences.length + impureSequences.length >= 2;

  const dummySetsProtected =
    hasFirstLife && hasSecondSequence;

  const protectedIds = new Set();

  // Pure and impure sequences are protected when
  // the player has First Life.
  if (hasFirstLife) {
    [...pureSequences, ...impureSequences].forEach((group) => {
      group.cards.forEach((card) => {
        protectedIds.add(card.id);
      });
    });
  }

  // Dummy sets require First Life and a second sequence.
  if (dummySetsProtected) {
    dummySets.forEach((group) => {
      group.cards.forEach((card) => {
        protectedIds.add(card.id);
      });
    });
  }

  return {
    protectedIds,
    hasFirstLife,
    dummySetsProtected,
    validGroups
  };
}

// A player who never got a turn (someone declared before their first turn came)
// scores half of their points for the round. Players who dropped had a turn.
function shouldApplyEarlyHalf(round, player) {
  if (!round?.declaration?.earlyDeclaration) {
    return false;
  }

  if (player.id === round.winnerId || player.dropped) {
    return false;
  }

  return !player.hasCompletedFirstTurn && !player.hasDrawnFirstTurn;
}

function applyEarlyHalf(points, shouldHalve) {
  return shouldHalve
    ? Math.ceil(points / 2)
    : points;
}

function getDropPenalty(player) {
  if (!player.dropped) return null;

  if (player.dropType === "first") return 20;

  if (player.dropType === "middle") return 40;

  return Number(player.dropPenalty) || 0;
}

export function calculatePlayerPenalty({
  player,
  groups = [],
  wildRank = null,
  round = null
}) {
  if (!player) {
    throw new Error("Player information is required.");
  }

  if (player.id === round?.winnerId) {
    return {
      playerId: player.id,
      playerName: player.name,
      penalty: 0,
      reason: "Winner",
      hasFirstLife: true,
      protectedCardCount: 0,
      unprotectedCardCount: 0,
      earlyDeclarationHalf: false
    };
  }

  const earlyHalf = shouldApplyEarlyHalf(round, player);

  const dropPenalty = getDropPenalty(player);

  if (dropPenalty !== null) {
    return {
      playerId: player.id,
      playerName: player.name,
      penalty: applyEarlyHalf(dropPenalty, earlyHalf),
      reason:
        player.dropType === "first"
          ? "First Drop"
          : "Middle Drop",
      hasFirstLife: false,
      protectedCardCount: 0,
      unprotectedCardCount: 0,
      earlyDeclarationHalf: earlyHalf
    };
  }

  const cards = Array.isArray(player.cards)
    ? player.cards
    : [];

  // Wild Jokers only work as jokers when these groups include a 4-card pure sequence.
  // Otherwise a known wild-rank card is not used, and simply counts 0 points.
  const groupPlayer = playerForGroups(player, groups);

  const protection = getProtectedCardIds(
    groups,
    wildRank,
    groupPlayer
  );

  // Missing First Life results in a fixed penalty of 80.
  if (!protection.hasFirstLife) {
    return {
      playerId: player.id,
      playerName: player.name,
      penalty: applyEarlyHalf(80, earlyHalf),
      reason: "First Life Missing",
      hasFirstLife: false,
      protectedCardCount: 0,
      unprotectedCardCount: cards.length,
      earlyDeclarationHalf: earlyHalf
    };
  }

  const unprotectedCards = cards.filter(
    (card) => !protection.protectedIds.has(card.id)
  );

  const penalty = unprotectedCards.reduce(
    (total, card) =>
      total + calculateCardPoints(card, wildRank, groupPlayer),
    0
  );
  const cappedPenalty = Math.min(80, penalty);

  return {
    playerId: player.id,
    playerName: player.name,
    penalty: applyEarlyHalf(cappedPenalty, earlyHalf),
    reason: "Card Points",
    hasFirstLife: true,
    protectedCardCount:
      cards.length - unprotectedCards.length,
    unprotectedCardCount: unprotectedCards.length,
    dummySetsProtected: protection.dummySetsProtected,
    earlyDeclarationHalf: earlyHalf
  };
}

export function calculateRoundScores({
  round,
  groupsByPlayer = {}
}) {
  if (!round || !Array.isArray(round.players)) {
    throw new Error("Invalid round information.");
  }

  return round.players.map((player) => {
    const groups = groupsByPlayer[player.id] ?? [];
    const knownPlayerIds = round.wildJokerKnowledge ??
      round.hiddenWildJoker?.knownByPlayerIds ?? [];
    const knowsWildJoker = Boolean(
      round.hiddenWildJoker?.publiclyRevealed ||
      knownPlayerIds.includes(player.id)
    );

    return calculatePlayerPenalty({
      player,
      groups,
      wildRank: knowsWildJoker
        ? round.hiddenWildJoker?.rank ?? null
        : null,
      round
    });
  });
}

export function applyRoundScores(round, groupsByPlayer = {}) {
  const results = calculateRoundScores({
    round,
    groupsByPlayer
  });

  const updatedPlayers = round.players.map((player) => {
    const result = results.find(
      (item) => item.playerId === player.id
    );

    return {
      ...player,
      score:
        (Number(player.score) || 0) +
        (result?.penalty ?? 0),
      lastRoundPenalty: result?.penalty ?? 0
    };
  });

  return {
    ...round,
    players: updatedPlayers,
    scoreResults: results,
    status: "completed"
  };
}

// GameScore's published house rule is a 40 point penalty for an
// incorrect declaration; other players receive no points that round.
export function applyInvalidDeclaration(round, playerId) {
  if (!round || round.status !== "playing") {
    throw new Error("This round is not currently active.");
  }
  if (!round.players.some((player) => player.id === playerId)) {
    throw new Error("The declaring player could not be found.");
  }

  const scoreResults = round.players.map((player) => {
    const penalty = player.id === playerId ? 40 : 0;
    return {
      playerId: player.id,
      playerName: player.name,
      penalty,
      reason: player.id === playerId ? "Invalid Declaration" : "Invalid declaration round"
    };
  });

  return {
    ...round,
    status: "completed",
    winnerId: null,
    declaration: { invalid: true, playerId },
    scoreResults,
    players: round.players.map((player) => ({
      ...player,
      score: (Number(player.score) || 0) + (player.id === playerId ? 40 : 0),
      lastRoundPenalty: player.id === playerId ? 40 : 0
    })),
    currentPlayerId: null,
    currentTurnIndex: -1,
    pendingAction: null,
    drawnCardId: null
  };
}

export function getScoreLimitPlayers(round) {
  if (!round || !Array.isArray(round.players)) {
    return [];
  }

  return round.players.filter(
    (player) => player.score >= round.scoreLimit
  );
}

export function getRoundWinner(round) {
  if (!round?.winnerId) return null;

  return (
    round.players.find(
      (player) => player.id === round.winnerId
    ) ?? null
  );
}

export function getCardValueTable() {
  return { ...CARD_VALUES };
}
