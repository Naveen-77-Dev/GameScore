
import { updateWildJokerLocation } from "./jokerManager.js";

import {
  drawFromClosedDeck as takeFromClosedDeck,
  drawFromDiscardPile as takeFromDiscardPile,
  takeReservedWildJoker,
  addToDiscardPile,
  reshuffleDiscardPile
} from "./deckManager.js";

function validateRound(round) {
  if (!round || !Array.isArray(round.players)) {
    throw new Error("Invalid round.");
  }

  if (round.status !== "playing") {
    throw new Error("This round is not currently active.");
  }
}

function getCurrentPlayerInternal(round) {
  return round?.players?.find(
    (player) => player.id === round.currentPlayerId
  ) ?? null;
}

function validateCurrentPlayer(round, playerId) {
  validateRound(round);

  const player = getCurrentPlayerInternal(round);

  if (!player) {
    throw new Error("Current player could not be found.");
  }

  if (player.id !== playerId) {
    throw new Error("It is not your turn.");
  }

  if (player.dropped) {
    throw new Error("A dropped player cannot play.");
  }

  return player;
}

function getNextActivePlayerIndex(players, currentIndex) {
  for (let step = 1; step <= players.length; step++) {
    const index = (currentIndex + step) % players.length;

    if (!players[index].dropped) {
      return index;
    }
  }

  return -1;
}

function updateCurrentPlayer(round, nextIndex) {
  if (nextIndex === -1) {
    return {
      ...round,
      status: "completed",
      currentPlayerId: null,
      currentTurnIndex: -1,
      pendingAction: null,
      drawnCardId: null,
      pendingSpecialTransfer: null
    };
  }

  return {
    ...round,
    currentTurnIndex: nextIndex,
    currentPlayerId: round.players[nextIndex].id,
    turnNumber: round.turnNumber + 1,
    pendingAction: "draw",
    drawnCardId: null
  };
}

function refreshWildJoker(round) {
  return updateWildJokerLocation(round);
}

function getKnownPlayerIds(round) {
  return round.wildJokerKnowledge ??
    round.hiddenWildJoker?.knownByPlayerIds ??
    [];
}

function playerKnowsWildJoker(round, playerId) {
  return Boolean(
    round.hiddenWildJoker?.publiclyRevealed ||
    getKnownPlayerIds(round).includes(playerId)
  );
}

function isWildRankCard(card, round) {
  return Boolean(
    card?.type === "normal" &&
    round.hiddenWildJoker?.rank &&
    String(card.rank).toUpperCase() ===
      String(round.hiddenWildJoker.rank).toUpperCase()
  );
}

function hasReservedWildJoker(round) {
  return Boolean(
    round.hiddenWildJoker?.location === "closed-deck" &&
    round.closedDeck?.some(
      (card) => card.id === round.hiddenWildJoker.cardId
    )
  );
}

function getOrdinaryClosedCards(round) {
  const reservedId = hasReservedWildJoker(round)
    ? round.hiddenWildJoker.cardId
    : null;

  return (round.closedDeck ?? []).filter(
    (card) => card.id !== reservedId
  );
}

function getPendingTransfer(round) {
  return round.pendingSpecialTransfer ?? null;
}

function findNextActivePlayer(round) {
  const index = getNextActivePlayerIndex(
    round.players,
    round.currentTurnIndex
  );

  return index === -1
    ? null
    : round.players[index];
}

export function getCurrentPlayer(round) {
  return getCurrentPlayerInternal(round);
}

export function canDrawFromClosedDeck(round, playerId) {
  if (!round || round.status !== "playing") return false;

  const player = getCurrentPlayerInternal(round);

  if (
    player?.id !== playerId ||
    player.dropped ||
    round.pendingAction !== "draw"
  ) {
    return false;
  }

  return (
    getOrdinaryClosedCards(round).length > 0 ||
    (round.discardPile?.length ?? 0) > 1
  );
}

// Who threw each open-pile card away: { [cardId]: { playerId, knewWild } }.
// A card with no entry is the one turned face up when the cards were dealt.
function getDiscardInfo(round, cardId) {
  return round.discardedBy?.[cardId] ?? null;
}

// Why the open card can't be picked up by this player (null when it can).
// Jokers thrown away by a player stay on the pile:
//  - a printed Joker can only be picked up if it is the card turned face up
//    at the deal; one discarded by a player can't be taken;
//  - a Wild-rank card discarded by a player who knew the Wild Joker can't be
//    taken by a player who also knows it (to anyone else it is an ordinary card).
export function getDiscardPickBlock(round, playerId) {
  const topCard = round?.discardPile?.at(-1);
  if (!topCard) return null;
  const info = getDiscardInfo(round, topCard.id);

  if (topCard.type === "printed-joker" && info) {
    return "A Joker thrown away by a player can't be picked up. Draw from the closed deck.";
  }

  if (
    isWildRankCard(topCard, round) &&
    info?.knewWild &&
    playerKnowsWildJoker(round, playerId)
  ) {
    return "That's a Wild Joker thrown away by a player who knew it. Draw from the closed deck.";
  }

  return null;
}

export function canDrawFromDiscardPile(round, playerId) {
  if (!round || round.status !== "playing") return false;

  const player = getCurrentPlayerInternal(round);
  const topCard = round.discardPile?.at(-1);

  if (
    player?.id !== playerId ||
    player.dropped ||
    round.pendingAction !== "draw" ||
    !topCard
  ) {
    return false;
  }

  return getDiscardPickBlock(round, playerId) === null;
}

export function canDiscardCard(round, playerId, cardId) {
  if (!round || round.status !== "playing") return false;

  const player = getCurrentPlayerInternal(round);

  return Boolean(
    player?.id === playerId &&
    !player.dropped &&
    round.pendingAction === "discard" &&
    player.cards.length === 14 &&
    player.cards.some((card) => card.id === cardId)
  );
}

export function drawFromClosedDeck(round, playerId) {
  validateCurrentPlayer(round, playerId);

  if (round.pendingAction !== "draw") {
    throw new Error("You must draw before discarding.");
  }

  let workingRound = round;

  // Reshuffle the discard pile if no ordinary closed cards remain.
  // The reserved Wild Joker must never enter the shuffled cards.
  if (getOrdinaryClosedCards(workingRound).length === 0) {
    if (workingRound.discardPile.length <= 1) {
      throw new Error(
        "No ordinary cards are available in the closed deck."
      );
    }

    const reservedCards = hasReservedWildJoker(workingRound)
      ? workingRound.closedDeck.filter(
          (card) => card.id === workingRound.hiddenWildJoker.cardId
        )
      : [];

    const reshuffled = reshuffleDiscardPile(
      workingRound.discardPile
    );

    workingRound = {
      ...workingRound,
      closedDeck: [
        ...reservedCards,
        ...reshuffled.closedDeck
      ],
      discardPile: reshuffled.discardPile
    };
  }

  const reservedId = hasReservedWildJoker(workingRound)
    ? workingRound.hiddenWildJoker.cardId
    : null;

  const result = takeFromClosedDeck(
    workingRound.closedDeck,
    reservedId
  );

  const drawnCard = result.card;

  const updatedPlayers = workingRound.players.map((player) => {
    if (player.id !== playerId) return player;

    return {
      ...player,
      cards: [...player.cards, drawnCard],
      hasDrawnFirstTurn:
        player.hasCompletedFirstTurn
          ? player.hasDrawnFirstTurn
          : true
    };
  });

  const updatedRound = {
    ...workingRound,
    players: updatedPlayers,
    closedDeck: result.remainingDeck,
    pendingAction: "discard",
    drawnCardId: drawnCard.id,
    pickedDiscardCardId: null
  };

  return refreshWildJoker(updatedRound);
}

export function drawFromDiscardPile(round, playerId) {
  validateCurrentPlayer(round, playerId);

  if (!canDrawFromDiscardPile(round, playerId)) {
    throw new Error(
      getDiscardPickBlock(round, playerId) ??
        "This discard card cannot be picked up by this player."
    );
  }

  const result = takeFromDiscardPile(round.discardPile);
  const drawnCard = result.card;

  const updatedPlayers = round.players.map((player) => {
    if (player.id !== playerId) return player;

    return {
      ...player,
      cards: [...player.cards, drawnCard],
      hasDrawnFirstTurn:
        player.hasCompletedFirstTurn
          ? player.hasDrawnFirstTurn
          : true
    };
  });

  return refreshWildJoker({
    ...round,
    players: updatedPlayers,
    discardPile: result.remainingDiscardPile,
    pendingAction: "discard",
    drawnCardId: drawnCard.id,
    // Remembered so an automatic (timed-out) discard never throws this card back.
    pickedDiscardCardId: drawnCard.id
  });
}

// Shows whether the current player can use the special reveal action.
export function canRevealSpecialWildJoker(round, playerId) {
  if (!round || round.status !== "playing") return false;

  const player = getCurrentPlayerInternal(round);

  return Boolean(
    player?.id === playerId &&
    !player.dropped &&
    player.hasFourCardPureSequence &&
    player.cards.length === 14 &&
    round.pendingAction === "discard" &&
    !(round.wildJokerRevealUsedBy ?? []).includes(playerId) &&
    !getPendingTransfer(round)
  );
}

// The player gives one card directly to the next active player,
// then privately reveals the physical Wild Joker.
export function revealSpecialWildJoker(
  round,
  playerId,
  transferCardId
) {
  const player = validateCurrentPlayer(round, playerId);

  if (!canRevealSpecialWildJoker(round, playerId)) {
    throw new Error(
      "You are not eligible to reveal the Wild Joker."
    );
  }

  if (!transferCardId) {
    throw new Error("Select one card to transfer.");
  }

  const nextPlayer = findNextActivePlayer(round);

  if (!nextPlayer) {
    throw new Error("There is no active next player.");
  }

  const card = player.cards.find(
    (item) => item.id === transferCardId
  );

  if (!card) {
    throw new Error("The selected card is not in your hand.");
  }

  let workingRound = round;
  let revealedCard = workingRound.revealedWildJokerCard ?? null;

  // The first eligible player retrieves the exact reserved card.
  if (!revealedCard) {
    if (!hasReservedWildJoker(workingRound)) {
      throw new Error(
        "The reserved Wild Joker is not available."
      );
    }

    const result = takeReservedWildJoker(
      workingRound.closedDeck,
      workingRound.hiddenWildJoker.cardId
    );

    revealedCard = result.card;

    workingRound = {
      ...workingRound,
      closedDeck: result.remainingDeck,
      revealedWildJokerCard: revealedCard
    };
  }

  const remainingCards = player.cards.filter(
    (item) => item.id !== transferCardId
  );

  if (remainingCards.length !== 13) {
    throw new Error(
      "You must have exactly 13 cards after transferring."
    );
  }

  const updatedPlayers = workingRound.players.map((item) =>
    item.id === playerId
      ? {
          ...item,
          cards: remainingCards,
          hasTakenTurn: true,
          hasCompletedFirstTurn: true
        }
      : item
  );

  const previousKnowledge = getKnownPlayerIds(workingRound);

  const knowledge = previousKnowledge.includes(playerId)
    ? previousKnowledge
    : [...previousKnowledge, playerId];

  const revealUsed = [
    ...(workingRound.wildJokerRevealUsedBy ?? []),
    playerId
  ];

  const publiclyRevealed =
    knowledge.length === workingRound.players.length;

  const nextRound = {
    ...workingRound,
    players: updatedPlayers,

    hiddenWildJoker: {
      ...workingRound.hiddenWildJoker,
      location: "revealed-aside",
      playerId: null,
      knownByPlayerIds: knowledge,
      revealed: publiclyRevealed,
      publiclyRevealed
    },

    wildJokerKnowledge: knowledge,
    wildJokerRevealUsedBy: revealUsed,

    // Only the immediate next player may accept this offer.
    pendingSpecialTransfer: {
      id: `TRANSFER-${Date.now()}-${playerId}`,
      card,
      fromPlayerId: playerId,
      toPlayerId: nextPlayer.id,
      status: "pending"
    },

    specialTransferArea: workingRound.specialTransferArea ?? [],

    pendingAction: "special-transfer-response",
    drawnCardId: null,
    lastDiscarderId: null
  };

  const nextIndex = nextPlayer.seatIndex;

  const advancedRound = updateCurrentPlayer(
  nextRound,
  nextIndex
);

return refreshWildJoker({
  ...advancedRound,
  pendingAction: "special-transfer-response"
});
}

// The immediate next player may accept the offered card.
export function canAcceptSpecialTransfer(round, playerId) {
  const offer = getPendingTransfer(round);
  const player = getCurrentPlayerInternal(round);

  return Boolean(
    round?.status === "playing" &&
    round.pendingAction === "special-transfer-response" &&
    offer?.status === "pending" &&
    offer.toPlayerId === playerId &&
    player?.id === playerId &&
    !player.dropped
  );
}

export function acceptSpecialTransfer(round, playerId) {
  validateCurrentPlayer(round, playerId);

  if (!canAcceptSpecialTransfer(round, playerId)) {
    throw new Error(
      "There is no available transfer card for this player."
    );
  }

  const offer = getPendingTransfer(round);
  const player = getCurrentPlayerInternal(round);

  if (player.cards.length !== 13) {
    throw new Error(
      "The receiving player must have exactly 13 cards."
    );
  }

  const updatedPlayers = round.players.map((item) =>
    item.id === playerId
      ? {
          ...item,
          cards: [...item.cards, offer.card],
          hasDrawnFirstTurn:
            item.hasCompletedFirstTurn
              ? item.hasDrawnFirstTurn
              : true
        }
      : item
  );

  return {
    ...round,
    players: updatedPlayers,
    pendingSpecialTransfer: null,

    specialTransferHistory: [
      ...(round.specialTransferHistory ?? []),
      {
        id: offer.id,
        cardId: offer.card.id,
        fromPlayerId: offer.fromPlayerId,
        toPlayerId: playerId,
        status: "accepted"
      }
    ],

    pendingAction: "discard",
    pickedDiscardCardId: null,
    drawnCardId: offer.card.id
  };
}

// If declined, the card remains face-up and locked until round end.
export function canDeclineSpecialTransfer(round, playerId) {
  return canAcceptSpecialTransfer(round, playerId);
}

export function declineSpecialTransfer(round, playerId) {
  validateCurrentPlayer(round, playerId);

  if (!canDeclineSpecialTransfer(round, playerId)) {
    throw new Error(
      "There is no available transfer card to decline."
    );
  }

  const offer = getPendingTransfer(round);

  return {
    ...round,
    pendingSpecialTransfer: null,

    specialTransferArea: [
      ...(round.specialTransferArea ?? []),
      {
        id: offer.id,
        card: offer.card,
        fromPlayerId: offer.fromPlayerId,
        offeredToPlayerId: offer.toPlayerId,
        status: "declined",
        lockedUntilRoundEnd: true
      }
    ],

    specialTransferHistory: [
      ...(round.specialTransferHistory ?? []),
      {
        id: offer.id,
        cardId: offer.card.id,
        fromPlayerId: offer.fromPlayerId,
        toPlayerId: playerId,
        status: "declined"
      }
    ],

    pendingAction: "draw",
    drawnCardId: null
  };
}

export function discardCard(round, playerId, cardId) {
  const player = validateCurrentPlayer(round, playerId);

  if (round.pendingAction !== "discard") {
    throw new Error("Draw a card before discarding.");
  }

  if (player.cards.length !== 14) {
    throw new Error("You must have 14 cards before discarding.");
  }

  const cardIndex = player.cards.findIndex(
    (card) => card.id === cardId
  );

  if (cardIndex === -1) {
    throw new Error("The selected card is not in your hand.");
  }

  const discardedCard = player.cards[cardIndex];

  const remainingCards = player.cards.filter(
    (card) => card.id !== cardId
  );

  if (remainingCards.length !== 13) {
    throw new Error(
      "You must have exactly 13 cards after discarding."
    );
  }

  const updatedPlayers = round.players.map((item) => {
    if (item.id !== playerId) return item;

    return {
      ...item,
      cards: remainingCards,
      hasTakenTurn: true,
      hasCompletedFirstTurn: true
    };
  });

  const updatedRound = {
    ...round,
    players: updatedPlayers,
    discardPile: addToDiscardPile(
      round.discardPile,
      discardedCard
    ),
    lastDiscarderId: playerId,
    discardedBy: {
      ...(round.discardedBy ?? {}),
      [cardId]: { playerId, knewWild: playerKnowsWildJoker(round, playerId) }
    },
    pendingAction: "draw",
    drawnCardId: null
  };

  const nextIndex = getNextActivePlayerIndex(
    updatedPlayers,
    round.currentTurnIndex
  );

  return refreshWildJoker(
    updateCurrentPlayer(updatedRound, nextIndex)
  );
}
