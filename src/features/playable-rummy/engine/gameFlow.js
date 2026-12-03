// High-level round helpers that combine the individual engine modules
// into complete game actions used by the table UI and the computer players.

import { autoSortCards } from "./autoSortEngine.js";
import { validateDeclaration } from "./declarationValidator.js";
import { applyRoundScores, applyInvalidDeclaration } from "./scoringEngine.js";
import { dropGame } from "./dropManager.js";
import { getJokerInformationForPlayer } from "./jokerManager.js";
import { addToDiscardPile } from "./deckManager.js";

const RANK_VALUES = {
  A: 1, "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7,
  "8": 8, "9": 9, "10": 10, J: 11, Q: 12, K: 13,
};

// True when the cards contain four consecutive natural cards of one suit.
export function hasFourCardPureInHand(cards = []) {
  const bySuit = {};

  for (const card of cards) {
    if (card?.type !== "normal") continue;
    const value = RANK_VALUES[card.rank];
    (bySuit[card.suit] ??= new Set()).add(value);
    if (value === 1) bySuit[card.suit].add(14);
  }

  return Object.values(bySuit).some((values) => {
    for (let start = 1; start <= 11; start++) {
      if ([0, 1, 2, 3].every((offset) => values.has(start + offset))) {
        return true;
      }
    }
    return false;
  });
}

// Wild rank that this player is allowed to use (null while unknown).
export function getWildRankFor(round, playerId) {
  const info = getJokerInformationForPlayer(round, playerId);
  return info?.revealed ? info.rank : null;
}

// Keep each player's four-card pure sequence flag in sync with the hand.
// Holding a four-card pure sequence lets a player see the Wild Joker, but only
// once their hand is settled at 13 cards: a player who has just drawn (14 cards)
// must discard first, and still hold the sequence afterwards, to see it.
// That knowledge lasts for the rest of the round even if the sequence is broken.
// Once every player has seen it, the Wild Joker becomes public.
export function refreshFourCardFlags(round) {
  if (!round?.players) return round;

  let changed = false;
  const players = round.players.map((player) => {
    const flag = hasFourCardPureInHand(player.cards);
    if (flag === Boolean(player.hasFourCardPureSequence)) return player;
    changed = true;
    return { ...player, hasFourCardPureSequence: flag };
  });

  const previous = round.wildJokerKnowledge ?? [];
  const knowledge = [...previous];
  for (const player of players) {
    if (player.hasFourCardPureSequence && player.cards.length === 13 && !knowledge.includes(player.id)) {
      knowledge.push(player.id);
    }
  }

  if (!changed && knowledge.length === previous.length) return round;

  // Players who dropped hold no cards and are out of the round, so only the
  // players still playing need to have seen it for it to become public.
  const stillPlaying = players.filter((player) => !player.dropped);
  const everyoneKnows = stillPlaying.length > 0 && stillPlaying.every((player) => knowledge.includes(player.id));

  return {
    ...round,
    players,
    wildJokerKnowledge: knowledge,
    hiddenWildJoker: round.hiddenWildJoker
      ? {
          ...round.hiddenWildJoker,
          knownByPlayerIds: knowledge,
          revealed: everyoneKnows || round.hiddenWildJoker.revealed,
          publiclyRevealed: everyoneKnows || round.hiddenWildJoker.publiclyRevealed,
        }
      : round.hiddenWildJoker,
  };
}

// True when this player has seen the Wild Joker but cannot use it as a
// joker right now (no four-card pure sequence): wild cards then score 0.
export function canUseWildJoker(round, playerId) {
  const player = round?.players?.find((item) => item.id === playerId);
  return Boolean(getWildRankFor(round, playerId) && player?.hasFourCardPureSequence);
}

export function getBestArrangement(round, player, cards = player.cards) {
  const wildRank = getWildRankFor(round, player.id);
  return autoSortCards({
    cards,
    player: { ...player, hasFourCardPureSequence: hasFourCardPureInHand(cards) },
    wildRank,
    round,
  });
}

// Checks whether the 13 cards left after placing the finish card form a
// winning declaration. The player's own grouping is tried first, then the
// best arrangement the engine can find.
export function evaluateDeclaration(round, playerId, finishCardId, layoutGroups = []) {
  const player = round.players.find((item) => item.id === playerId);
  if (!player) return { valid: false, errors: ["Player not found."], groups: [] };

  const cards = player.cards.filter((card) => card.id !== finishCardId);
  if (cards.length !== 13) {
    return {
      valid: false,
      errors: ["Select exactly one finish card before declaring."],
      groups: [],
      cards,
    };
  }

  const wildRank = getWildRankFor(round, playerId);
  const scoringPlayer = {
    ...player,
    cards,
    hasFourCardPureSequence: hasFourCardPureInHand(cards),
  };

  const userGroups = layoutGroups
    .map((group) => group.filter((card) => card.id !== finishCardId))
    .filter((group) => group.length > 0);

  const userResult = validateDeclaration({
    player: scoringPlayer,
    groups: userGroups,
    wildRank,
    handCards: cards,
  });

  if (userResult.valid) {
    return { ...userResult, groups: userGroups, cards, source: "layout" };
  }

  try {
    const best = autoSortCards({ cards, player: scoringPlayer, wildRank, round });
    const autoGroups = [
      ...best.groups.map((group) => group.cards),
      ...(best.ungroupedCards.length ? [best.ungroupedCards] : []),
    ];
    const autoResult = validateDeclaration({
      player: scoringPlayer,
      groups: autoGroups,
      wildRank,
      handCards: cards,
    });

    if (autoResult.valid) {
      return { ...autoResult, groups: autoGroups, cards, source: "auto" };
    }
  } catch {
    // Fall through to the user's validation result.
  }

  return { ...userResult, groups: userGroups, cards, source: "layout" };
}

function placeFinishCard(round, playerId, finishCardId) {
  const player = round.players.find((item) => item.id === playerId);
  const finishCard = player.cards.find((card) => card.id === finishCardId);

  return {
    ...round,
    discardPile: addToDiscardPile(round.discardPile, finishCard),
    players: round.players.map((item) =>
      item.id === playerId
        ? { ...item, cards: item.cards.filter((card) => card.id !== finishCardId) }
        : item
    ),
  };
}

// Finish the round after a valid declaration and score every player.
export function completeValidDeclaration(round, playerId, finishCardId, winningGroups) {
  let working = refreshFourCardFlags(placeFinishCard(round, playerId, finishCardId));
  const declarer = working.players.find((item) => item.id === playerId);

  const groupsByPlayer = {};
  for (const player of working.players) {
    if (player.id === playerId) {
      groupsByPlayer[player.id] = winningGroups;
      continue;
    }
    if (player.dropped) continue;
    try {
      groupsByPlayer[player.id] = getBestArrangement(working, player).groups.map(
        (group) => group.cards
      );
    } catch {
      groupsByPlayer[player.id] = [];
    }
  }

  working = {
    ...working,
    winnerId: playerId,
    declaration: {
      groups: winningGroups,
      groupsByPlayer,
      // Someone (not dropped) never got a turn: they score half this round.
      earlyDeclaration: working.players.some(
        (player) => player.id !== playerId && !player.dropped && !player.hasCompletedFirstTurn && !player.hasDrawnFirstTurn
      ),
    },
    currentPlayerId: null,
    currentTurnIndex: -1,
    pendingAction: null,
    drawnCardId: null,
  };

  return applyRoundScores(working, groupsByPlayer);
}

// An invalid declaration: the declarer takes the house penalty.
export function completeInvalidDeclaration(round, playerId, finishCardId) {
  const placed = placeFinishCard(round, playerId, finishCardId);
  return applyInvalidDeclaration(placed, playerId);
}

// Drop the current player; if only one player remains, they win the round.
export function resolveDrop(round, playerId) {
  const dropped = dropGame(round, playerId);
  const active = dropped.players.filter((player) => !player.dropped);

  if (active.length === 1) {
    const winner = active[0];
    return applyRoundScores(
      {
        ...dropped,
        winnerId: winner.id,
        declaration: { byDrop: true, earlyDeclaration: false },
        currentPlayerId: null,
        currentTurnIndex: -1,
        pendingAction: null,
        drawnCardId: null,
      },
      {}
    );
  }

  if (dropped.status === "completed") {
    return applyRoundScores(dropped, {});
  }

  return dropped;
}

// Match standings after a completed round.
export function getMatchStanding(players, scoreLimit) {
  const remaining = players.filter((player) => player.score < scoreLimit);
  const eliminated = players.filter((player) => player.score >= scoreLimit);

  let matchWinner = null;
  if (remaining.length === 1) {
    matchWinner = remaining[0];
  } else if (remaining.length === 0) {
    matchWinner = [...players].sort((a, b) => a.score - b.score)[0];
  }

  return { remaining, eliminated, matchOver: Boolean(matchWinner), matchWinner };
}
