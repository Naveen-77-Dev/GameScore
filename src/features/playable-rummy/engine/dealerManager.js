
export function selectFirstDealer(playerCount) {
  if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 6) {
    throw new Error("Player count must be between 2 and 6.");
  }

  return Math.floor(Math.random() * playerCount);
}

export function getNextDealerIndex(previousDealerIndex, playerCount) {
  if (
    !Number.isInteger(playerCount) ||
    playerCount < 2 ||
    playerCount > 6
  ) {
    throw new Error("Player count must be between 2 and 6.");
  }

  if (
    !Number.isInteger(previousDealerIndex) ||
    previousDealerIndex < 0 ||
    previousDealerIndex >= playerCount
  ) {
    throw new Error("Invalid previous dealer index.");
  }

  return (previousDealerIndex - 1 + playerCount) % playerCount;
}

export function getFirstTurnIndex(dealerIndex, playerCount) {
  if (
    !Number.isInteger(dealerIndex) ||
    dealerIndex < 0 ||
    dealerIndex >= playerCount
  ) {
    throw new Error("Invalid dealer index.");
  }

  return (dealerIndex - 1 + playerCount) % playerCount;
}

export function getNextActivePlayerIndex(players, currentIndex) {
  if (!Array.isArray(players) || players.length < 2) {
    return -1;
  }

  for (let step = 1; step <= players.length; step++) {
    const index = (currentIndex + step) % players.length;

    if (!players[index].dropped) {
      return index;
    }
  }

  return -1;
}

export function getDealer(round) {
  if (!round || !Array.isArray(round.players)) {
    return null;
  }

  return round.players[round.dealerIndex] ?? null;
}

export function getNextRoundDealer(round) {
  if (!round || !Array.isArray(round.players)) {
    throw new Error("Invalid round.");
  }

  return getNextDealerIndex(
    round.dealerIndex,
    round.playerCount
  );
}
