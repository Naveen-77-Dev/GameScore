
import { dealCards } from "./deck.js";

import {
  selectFirstDealer,
  getNextDealerIndex,
  getFirstTurnIndex
} from "./dealerManager.js";

function createRoundId() {
  return `ROUND-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}

function chooseHiddenWildJoker(closedDeck) {
  const normalCards = closedDeck.filter(
    (card) => card.type === "normal"
  );

  if (!normalCards.length) {
    throw new Error(
      "Unable to select a Wild Joker from the closed deck."
    );
  }

  const selectedCard =
    normalCards[Math.floor(Math.random() * normalCards.length)];

  return {
    cardId: selectedCard.id,
    rank: selectedCard.rank,
    suit: selectedCard.suit,
    revealed: false,
    publiclyRevealed: false,
    location: "closed-deck",
    playerId: null,
    knownByPlayerIds: []
  };
}

function findCardLocation(
  cardId,
  players,
  closedDeck,
  discardPile,
  revealedWildJokerCard
) {
  for (const player of players) {
    if (player.cards.some((card) => card.id === cardId)) {
      return {
        location: "player",
        playerId: player.id
      };
    }
  }

  if (closedDeck.some((card) => card.id === cardId)) {
    return {
      location: "closed-deck",
      playerId: null
    };
  }

  if (discardPile.some((card) => card.id === cardId)) {
    return {
      location: "discard-pile",
      playerId: null
    };
  }

  if (revealedWildJokerCard?.id === cardId) {
    return {
      location: "revealed-aside",
      playerId: null
    };
  }

  return {
    location: "unknown",
    playerId: null
  };
}

export function updateWildCardLocation(round) {
  if (!round?.hiddenWildJoker) return round;

  const result = findCardLocation(
    round.hiddenWildJoker.cardId,
    round.players,
    round.closedDeck,
    round.discardPile,
    round.revealedWildJokerCard
  );

  return {
    ...round,
    hiddenWildJoker: {
      ...round.hiddenWildJoker,
      location: result.location,
      playerId: result.playerId
    }
  };
}

export function revealWildJoker(round) {
  if (!round?.hiddenWildJoker) {
    throw new Error("Wild Joker information is unavailable.");
  }

  return {
    ...round,
    hiddenWildJoker: {
      ...round.hiddenWildJoker,
      revealed: true
    }
  };
}

export function getCurrentRoundPlayer(round) {
  if (!round || !Array.isArray(round.players)) {
    return null;
  }

  return (
    round.players.find(
      (player) => player.id === round.currentPlayerId
    ) ?? null
  );
}

export function initializeRound({
  playerNames,
  previousDealerIndex = null,
  roundNumber = 1,
  scoreLimit = 101,
  entryFee = 0
}) {
  if (!Array.isArray(playerNames)) {
    throw new Error("Player names must be provided.");
  }

  const playerCount = playerNames.length;

  if (playerCount < 2 || playerCount > 6) {
    throw new Error("A Rummy game requires 2 to 6 players.");
  }

  const cleanedNames = playerNames.map((name) =>
    String(name).trim()
  );

  if (cleanedNames.some((name) => !name)) {
    throw new Error("Every player must have a name.");
  }

  if (cleanedNames.some((name) => name.length > 20)) {
    throw new Error("Player names cannot exceed 20 characters.");
  }

  const normalizedNames = cleanedNames.map((name) =>
    name.toLowerCase()
  );

  if (new Set(normalizedNames).size !== playerCount) {
    throw new Error("Player names must be unique.");
  }

  const dealt = dealCards(playerCount);

  if (
    !dealt ||
    !Array.isArray(dealt.hands) ||
    !Array.isArray(dealt.closedDeck) ||
    !Array.isArray(dealt.discardPile)
  ) {
    throw new Error(
      "dealCards must return hands, closedDeck and discardPile."
    );
  }

  const { hands, closedDeck, discardPile } = dealt;

  if (hands.length !== playerCount) {
    throw new Error("The number of dealt hands is incorrect.");
  }

  if (hands.some((hand) => hand.length !== 13)) {
    throw new Error("Every player must receive exactly 13 cards.");
  }

  const players = cleanedNames.map((name, index) => ({
    id: `PLAYER-${index + 1}`,
    name,
    seatIndex: index,
    cards: hands[index],

    score: 0,
    lastRoundPenalty: 0,

    dropped: false,
    dropType: null,
    dropPenalty: 0,

    hasTakenTurn: false,
    hasDrawnFirstTurn: false,
    hasCompletedFirstTurn: false,

    hasFirstLife: false,
    hasFourCardPureSequence: false
  }));

  const dealerIndex =
    previousDealerIndex === null
      ? selectFirstDealer(playerCount)
      : getNextDealerIndex(
          previousDealerIndex,
          playerCount
        );

  const currentTurnIndex = getFirstTurnIndex(
    dealerIndex,
    playerCount
  );

  // Select the Wild Joker exclusively from the closed deck.
  const hiddenWildJoker =
    chooseHiddenWildJoker(closedDeck);

  const round = {
    id: createRoundId(),
    roundNumber,
    status: "playing",

    playerCount,
    scoreLimit,
    entryFee,

    players,

    dealerIndex,
    currentTurnIndex,
    currentPlayerId: players[currentTurnIndex].id,

    closedDeck,
    discardPile,

    hiddenWildJoker,

    // Physical Wild Joker storage after the first reveal.
    revealedWildJokerCard: null,

    // Track players who have used their reveal option.
    wildJokerRevealUsedBy: [],

    // Track players who know the Wild Joker's identity.
    wildJokerKnowledge: [],

    turnNumber: 1,
    pendingAction: "draw",
    drawnCardId: null,

    winnerId: null,
    declaration: null,
    scoreResults: null,

    createdAt: new Date().toISOString()
  };

  return updateWildCardLocation(round);
}
