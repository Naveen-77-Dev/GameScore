
export function getTopClosedCard(
  closedDeck,
  reservedCardId = null
) {
  if (!Array.isArray(closedDeck) || closedDeck.length === 0) {
    return null;
  }

  return (
    closedDeck.find((card) => card.id !== reservedCardId) ??
    null
  );
}

export function getTopDiscardCard(discardPile) {
  if (!Array.isArray(discardPile) || discardPile.length === 0) {
    return null;
  }

  return discardPile[discardPile.length - 1];
}

// Ordinary draws must skip the reserved Wild Joker.
export function drawFromClosedDeck(
  closedDeck,
  reservedCardId = null
) {
  if (!Array.isArray(closedDeck) || closedDeck.length === 0) {
    throw new Error("The closed deck is empty.");
  }

  const cardIndex = closedDeck.findIndex(
    (card) => card.id !== reservedCardId
  );

  if (cardIndex === -1) {
    throw new Error(
      "No ordinary cards are available in the closed deck."
    );
  }

  const card = closedDeck[cardIndex];

  return {
    card,
    remainingDeck: closedDeck.filter(
      (_, index) => index !== cardIndex
    )
  };
}

// Special action: retrieve the exact reserved Wild Joker.
export function takeReservedWildJoker(
  closedDeck,
  reservedCardId
) {
  if (!Array.isArray(closedDeck)) {
    throw new Error("Invalid closed deck.");
  }

  if (!reservedCardId) {
    throw new Error("Reserved Wild Joker ID is required.");
  }

  const cardIndex = closedDeck.findIndex(
    (card) => card.id === reservedCardId
  );

  if (cardIndex === -1) {
    throw new Error(
      "The reserved Wild Joker is not in the closed deck."
    );
  }

  const card = closedDeck[cardIndex];

  return {
    card,
    remainingDeck: closedDeck.filter(
      (_, index) => index !== cardIndex
    )
  };
}

export function drawFromDiscardPile(discardPile) {
  if (!Array.isArray(discardPile) || discardPile.length === 0) {
    throw new Error("The discard pile is empty.");
  }

  // Whether this card may be taken (e.g. a Joker thrown away by a player
  // can't) is decided by canDrawFromDiscardPile in turnManager.js.
  const card = getTopDiscardCard(discardPile);

  return {
    card,
    remainingDiscardPile: discardPile.slice(0, -1)
  };
}

export function addToDiscardPile(discardPile, card) {
  if (!Array.isArray(discardPile)) {
    throw new Error("Invalid discard pile.");
  }

  if (!card || !card.id) {
    throw new Error("Invalid card.");
  }

  return [...discardPile, card];
}

export function isClosedDeckEmpty(closedDeck) {
  return !Array.isArray(closedDeck) || closedDeck.length === 0;
}

export function isDiscardPileEmpty(discardPile) {
  return !Array.isArray(discardPile) || discardPile.length === 0;
}

export function reshuffleDiscardPile(discardPile) {
  if (!Array.isArray(discardPile) || discardPile.length <= 1) {
    throw new Error(
      "There are not enough cards in the discard pile to reshuffle."
    );
  }

  const topCard = getTopDiscardCard(discardPile);

  const cardsToShuffle = discardPile.slice(0, -1);

  for (let i = cardsToShuffle.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [cardsToShuffle[i], cardsToShuffle[j]] = [
      cardsToShuffle[j],
      cardsToShuffle[i]
    ];
  }

  return {
    closedDeck: cardsToShuffle,
    discardPile: [topCard]
  };
}
