// A hand layout is the player's own visual grouping of their cards:
// an array of groups, each an array of card IDs.

import { compareCards } from "../util/gameConstants.js";

export function createSuitLayout(cards) {
  const groups = {};
  for (const card of [...cards].sort(compareCards)) {
    const key = card.type === "printed-joker" ? "joker" : card.suit;
    (groups[key] ??= []).push(card.id);
  }
  return Object.values(groups);
}

// Bring a stored layout in line with the cards actually held: removed
// cards disappear, newly received cards appear in their own group.
export function syncLayout(layout, cards) {
  if (!Array.isArray(layout) || layout.length === 0) {
    return createSuitLayout(cards);
  }

  const held = new Set(cards.map((card) => card.id));
  const placed = new Set();

  const groups = layout
    .map((group) =>
      group.filter((id) => {
        if (!held.has(id) || placed.has(id)) return false;
        placed.add(id);
        return true;
      })
    )
    .filter((group) => group.length > 0);

  const newIds = cards.map((card) => card.id).filter((id) => !placed.has(id));
  if (newIds.length) groups.push(newIds);

  return groups;
}

export function layoutToCards(layout, cards) {
  const byId = new Map(cards.map((card) => [card.id, card]));
  return layout.map((group) => group.map((id) => byId.get(id)).filter(Boolean));
}

export function moveCardsToNewGroup(layout, cardIds) {
  const moving = new Set(cardIds);
  const remaining = layout
    .map((group) => group.filter((id) => !moving.has(id)))
    .filter((group) => group.length > 0);
  const ordered = layout.flat().filter((id) => moving.has(id));
  return [...remaining, ordered];
}

// Move one card into a target group, optionally before another card.
// targetGroupIndex === layout.length creates a new group at the end.
export function moveCardToGroup(layout, cardId, targetGroupIndex, beforeCardId = null) {
  if (cardId === beforeCardId) return layout;

  const target = layout[targetGroupIndex];
  const groups = layout.map((group) => group.filter((id) => id !== cardId));

  if (!target) {
    return [...groups.filter((group) => group.length > 0), [cardId]];
  }

  const destination = groups[targetGroupIndex];
  const index = beforeCardId ? destination.indexOf(beforeCardId) : -1;
  if (index === -1) destination.push(cardId);
  else destination.splice(index, 0, cardId);

  return groups.filter((group) => group.length > 0);
}

export function layoutFromArrangement(arrangement) {
  const groups = arrangement.groups.map((group) => group.cards.map((card) => card.id));
  const loose = [...arrangement.ungroupedCards].sort(compareCards).map((card) => card.id);
  return loose.length ? [...groups, loose] : groups;
}
