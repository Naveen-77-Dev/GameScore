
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

function isFirstDropAvailable(round, player) {
  return (
    !player.hasDrawnFirstTurn &&
    !player.hasCompletedFirstTurn &&
    round.pendingAction === "draw"
  );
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

  return isFirstDropAvailable(round, player)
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

  const dropType = isFirstDropAvailable(round, player)
    ? "first"
    : "middle";

  const dropPenalty = dropType === "first" ? 20 : 40;

  const updatedPlayers = round.players.map((item) => {
    if (item.id !== playerId) return item;

    return {
      ...item,
      dropped: true,
      dropType,
      dropPenalty
    };
  });

  // Order in which players dropped this round (used for the "Early Bird" tag).
  const dropOrder = [...(round.dropOrder ?? []), playerId];

  const nextIndex = getNextActivePlayerIndex(
    updatedPlayers,
    round.currentTurnIndex
  );

  if (nextIndex === -1) {
    return {
      ...round,
      players: updatedPlayers,
      dropOrder,
      status: "completed",
      currentPlayerId: null,
      currentTurnIndex: -1,
      pendingAction: null,
      drawnCardId: null
    };
  }

  return {
    ...round,
    players: updatedPlayers,
    dropOrder,
    currentTurnIndex: nextIndex,
    currentPlayerId: updatedPlayers[nextIndex].id,
    turnNumber: round.turnNumber + 1,
    pendingAction: "draw",
    drawnCardId: null
  };
}

export function getDropPenalty(player) {
  if (!player?.dropped) return 0;

  if (player.dropType === "first") return 20;

  if (player.dropType === "middle") return 40;

  return Number(player.dropPenalty) || 0;
}
