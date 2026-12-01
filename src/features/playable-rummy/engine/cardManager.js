
export function findCard(cards, cardId) {
  if (!Array.isArray(cards)) return null;

  return cards.find((card) => card.id === cardId) ?? null;
}

export function addCardToHand(hand, card) {
  if (!Array.isArray(hand)) {
    throw new Error("Invalid player hand.");
  }

  if (!card?.id) {
    throw new Error("Invalid card.");
  }

  if (hand.some((item) => item.id === card.id)) {
    throw new Error("This physical card is already in the hand.");
  }

  return [...hand, card];
}

export function removeCardFromHand(hand, cardId) {
  if (!Array.isArray(hand)) {
    throw new Error("Invalid player hand.");
  }

  const card = findCard(hand, cardId);

  if (!card) {
    throw new Error("Card not found in hand.");
  }

  return {
    card,
    hand: hand.filter((item) => item.id !== cardId)
  };
}

export function reorderCards(hand, fromIndex, toIndex) {
  if (!Array.isArray(hand)) {
    throw new Error("Invalid player hand.");
  }

  if (
    fromIndex < 0 ||
    fromIndex >= hand.length ||
    toIndex < 0 ||
    toIndex >= hand.length
  ) {
    throw new Error("Invalid card position.");
  }

  const updatedHand = [...hand];
  const [movedCard] = updatedHand.splice(fromIndex, 1);

  updatedHand.splice(toIndex, 0, movedCard);

  return updatedHand;
}

export function createCardGroup(groups = []) {
  if (!Array.isArray(groups)) {
    throw new Error("Invalid groups.");
  }

  return [
    ...groups,
    {
      id: `GROUP-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}`,
      cards: []
    }
  ];
}

export function addCardToGroup(groups, groupId, card) {
  if (!Array.isArray(groups) || !card?.id) {
    throw new Error("Invalid group or card.");
  }

  const alreadyGrouped = groups.some((group) =>
    group.cards.some((item) => item.id === card.id)
  );

  if (alreadyGrouped) {
    throw new Error("This card is already in a group.");
  }

  const groupExists = groups.some(
    (group) => group.id === groupId
  );

  if (!groupExists) {
    throw new Error("Group not found.");
  }

  return groups.map((group) =>
    group.id === groupId
      ? { ...group, cards: [...group.cards, card] }
      : group
  );
}

export function removeCardFromGroup(groups, groupId, cardId) {
  if (!Array.isArray(groups)) {
    throw new Error("Invalid groups.");
  }

  const group = groups.find((item) => item.id === groupId);

  if (!group) {
    throw new Error("Group not found.");
  }

  if (!group.cards.some((card) => card.id === cardId)) {
    throw new Error("Card not found in this group.");
  }

  return groups.map((item) =>
    item.id === groupId
      ? {
          ...item,
          cards: item.cards.filter(
            (card) => card.id !== cardId
          )
        }
      : item
  );
}

export function deleteCardGroup(groups, groupId) {
  if (!Array.isArray(groups)) {
    throw new Error("Invalid groups.");
  }

  return groups.filter((group) => group.id !== groupId);
}

export function moveCardBetweenGroups(
  groups,
  sourceGroupId,
  targetGroupId,
  cardId
) {
  if (sourceGroupId === targetGroupId) {
    return groups;
  }

  const sourceGroup = groups.find(
    (group) => group.id === sourceGroupId
  );

  const targetGroup = groups.find(
    (group) => group.id === targetGroupId
  );

  if (!sourceGroup || !targetGroup) {
    throw new Error("Source or target group not found.");
  }

  const card = findCard(sourceGroup.cards, cardId);

  if (!card) {
    throw new Error("Card not found in source group.");
  }

  return groups.map((group) => {
    if (group.id === sourceGroupId) {
      return {
        ...group,
        cards: group.cards.filter(
          (item) => item.id !== cardId
        )
      };
    }

    if (group.id === targetGroupId) {
      return {
        ...group,
        cards: [...group.cards, card]
      };
    }

    return group;
  });
}

export function getAllGroupedCards(groups) {
  if (!Array.isArray(groups)) return [];

  return groups.flatMap((group) => group.cards);
}

export function validateUniquePhysicalCards(cards) {
  if (!Array.isArray(cards)) return false;

  const ids = cards.map((card) => card?.id);

  if (ids.some((id) => !id)) return false;

  return new Set(ids).size === ids.length;
}

export function validateGroupCardCount(groups, expectedCount = 13) {
  if (!Array.isArray(groups)) return false;

  return getAllGroupedCards(groups).length === expectedCount;
}

export function getUngroupedCards(hand, groups) {
  if (!Array.isArray(hand) || !Array.isArray(groups)) {
    return [];
  }

  const groupedIds = new Set(
    getAllGroupedCards(groups).map((card) => card.id)
  );

  return hand.filter((card) => !groupedIds.has(card.id));
}

export function resetCardGroups() {
  return [];
}
