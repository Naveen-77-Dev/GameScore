
import {
  validateFourCardPureSequence
} from "./sequenceValidator.js";

function isPrintedJoker(card) {
  return card?.type === "printed-joker";
}

function isWildRank(card, wildRank) {
  return (
    card?.type === "normal" &&
    wildRank !== null &&
    wildRank !== undefined &&
    String(card.rank).toUpperCase() ===
      String(wildRank).toUpperCase()
  );
}

export function isJoker(card, wildRank = null) {
  return (
    isPrintedJoker(card) ||
    isWildRank(card, wildRank)
  );
}

export function isPrintedJokerCard(card) {
  return isPrintedJoker(card);
}

export function isWildJokerCard(card, round) {
  return Boolean(
    card &&
    round?.hiddenWildJoker &&
    isWildRank(card, round.hiddenWildJoker.rank)
  );
}

export function getWildJokerRank(round) {
  return round?.hiddenWildJoker?.rank ?? null;
}

// Track the physical location of the actual Wild Joker.
export function updateWildJokerLocation(round) {
  if (!round?.hiddenWildJoker) return round;

  const wildCardId = round.hiddenWildJoker.cardId;

  if (round.revealedWildJokerCard?.id === wildCardId) {
    return {
      ...round,
      hiddenWildJoker: {
        ...round.hiddenWildJoker,
        location: "revealed-aside",
        playerId: null
      }
    };
  }

  for (const player of round.players ?? []) {
    if (player.cards.some((card) => card.id === wildCardId)) {
      return {
        ...round,
        hiddenWildJoker: {
          ...round.hiddenWildJoker,
          location: "player",
          playerId: player.id
        }
      };
    }
  }

  if (
    round.closedDeck?.some((card) => card.id === wildCardId)
  ) {
    return {
      ...round,
      hiddenWildJoker: {
        ...round.hiddenWildJoker,
        location: "closed-deck",
        playerId: null
      }
    };
  }

  if (
    round.discardPile?.some((card) => card.id === wildCardId)
  ) {
    return {
      ...round,
      hiddenWildJoker: {
        ...round.hiddenWildJoker,
        location: "discard-pile",
        playerId: null
      }
    };
  }

  return {
    ...round,
    hiddenWildJoker: {
      ...round.hiddenWildJoker,
      location: "unknown",
      playerId: null
    }
  };
}

// This function publicly reveals the Joker.
export function revealWildJoker(round) {
  if (!round?.hiddenWildJoker) {
    throw new Error("Wild Joker information is unavailable.");
  }

  return {
    ...round,
    hiddenWildJoker: {
      ...round.hiddenWildJoker,
      revealed: true,
      publiclyRevealed: true
    }
  };
}

export function getHiddenWildJoker(round) {
  if (!round?.hiddenWildJoker) return null;

  return {
    cardId: round.hiddenWildJoker.cardId,
    revealed: round.hiddenWildJoker.revealed,
    publiclyRevealed:
      round.hiddenWildJoker.publiclyRevealed,
    location: round.hiddenWildJoker.location,
    playerId: round.hiddenWildJoker.playerId ?? null
  };
}

export function hasFourCardPureSequence(player) {
  return Boolean(player?.hasFourCardPureSequence);
}

export function canUseSpecialJokerOption(player) {
  return hasFourCardPureSequence(player);
}

export function getEligibleSpecialJokerPlayers(round) {
  if (!Array.isArray(round?.players)) return [];

  return round.players.filter(
    (player) =>
      !player.dropped &&
      canUseSpecialJokerOption(player)
  );
}

export function getJokerPoints(card, wildRank = null) {
  return isJoker(card, wildRank) ? 0 : null;
}

// Update eligibility using the player's current card groups.
export function updateSpecialJokerEligibility(
  round,
  playerId,
  groups,
  wildRank = null
) {
  if (!round || !Array.isArray(round.players)) {
    throw new Error("Invalid round.");
  }

  if (!Array.isArray(groups)) {
    throw new Error("Invalid card groups.");
  }

  const playerExists = round.players.some(
    (player) => player.id === playerId
  );

  if (!playerExists) {
    throw new Error("Player not found.");
  }

  const hasFourCardPure = groups.some(
    (group) =>
      Array.isArray(group) &&
      validateFourCardPureSequence(group, wildRank)
  );

  return {
    ...round,
    players: round.players.map((player) =>
      player.id === playerId
        ? {
            ...player,
            hasFourCardPureSequence: hasFourCardPure
          }
        : player
    )
  };
}

// Return only the Joker information that this player is allowed to see.
export function getJokerInformationForPlayer(round, playerId) {
  if (!round?.hiddenWildJoker) return null;

  const player = round.players?.find(
    (item) => item.id === playerId
  );

  if (!player) return null;

  const knownPlayers =
    round.wildJokerKnowledge ??
    round.hiddenWildJoker.knownByPlayerIds ??
    [];

  const canSee =
    round.status === "completed" ||
    round.hiddenWildJoker.publiclyRevealed ||
    knownPlayers.includes(playerId);

  if (!canSee) {
    return {
      revealed: false,
      rank: null,
      suit: null
    };
  }

  return {
    revealed: true,
    rank: round.hiddenWildJoker.rank,
    suit: round.hiddenWildJoker.suit
  };
}
