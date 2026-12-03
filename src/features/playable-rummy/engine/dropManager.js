
import { shuffleDeck } from "./deck.js";
import { updateWildJokerLocation } from "./jokerManager.js";

function getCurrentPlayer(round) {
  return round?.players?.find(
    (player) => player.id === round.currentPlayerId
  ) ?? null;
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

// A drop costs 20 until the player has finished their first turn (drawn AND
// discarded). That includes dropping right after seeing the first drawn card.
// Once they have discarded once, any later drop costs 40.
function isFirstDropAvailable(player) {
  return !player.hasCompletedFirstTurn;
}

export function canDropGame(round, playerId) {
  if (!round || round.status !== "playing") {
    return false;
  }

  if (round.currentPlayerId !== playerId) {
    return false;
  }

  const player = getCurrentPlayer(round);

  return Boolean(player && !player.dropped);
}

export function getDropType(round, playerId) {
  if (!canDropGame(round, playerId)) {
    return null;
  }

  const player = getCurrentPlayer(round);

  return isFirstDropAvailable(player)
    ? "first"
    : "middle";
}

export function dropGame(round, playerId) {
  if (!canDropGame(round, playerId)) {
    throw new Error(
      "You can only drop the game during your own turn."
    );
  }

  const player = getCurrentPlayer(round);

  const dropType = isFirstDropAvailable(player)
    ? "first"
    : "middle";

  const dropPenalty = dropType === "first" ? 20 : 40;

  // The dropped hand (with any card just drawn) goes back into the closed
  // deck, and the deck is shuffled.
  const closedDeck = shuffleDeck([...(round.closedDeck ?? []), ...player.cards]);

  const updatedPlayers = round.players.map((item) => {
    if (item.id !== playerId) return item;

    return {
      ...item,
      cards: [],
      dropped: true,
      dropType,
      dropPenalty,
      returnedCardCount: player.cards.length
    };
  });

  // Order in which players dropped this round (used for the "Early Bird" tag).
  const dropOrder = [...(round.dropOrder ?? []), playerId];

  const nextIndex = getNextActivePlayerIndex(
    updatedPlayers,
    round.currentTurnIndex
  );

  if (nextIndex === -1) {
    return updateWildJokerLocation({
      ...round,
      closedDeck,
      pickedDiscardCardId: null,
      players: updatedPlayers,
      dropOrder,
      status: "completed",
      currentPlayerId: null,
      currentTurnIndex: -1,
      pendingAction: null,
      drawnCardId: null
    });
  }

  return updateWildJokerLocation({
    ...round,
    closedDeck,
    pickedDiscardCardId: null,
    players: updatedPlayers,
    dropOrder,
    currentTurnIndex: nextIndex,
    currentPlayerId: updatedPlayers[nextIndex].id,
    turnNumber: round.turnNumber + 1,
    pendingAction: "draw",
    drawnCardId: null
  });
}

export function getDropPenalty(player) {
  if (!player?.dropped) return 0;

  if (player.dropType === "first") return 20;

  if (player.dropType === "middle") return 40;

  return Number(player.dropPenalty) || 0;
}
