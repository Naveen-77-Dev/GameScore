// Computer players for Call Break: a hand-strength bid and a simple, sensible
// card choice (win cheaply when tricks are needed, otherwise shed low cards).

import {
  TRUMP,
  RANK_VALUE,
  MIN_BID,
  MAX_BID,
  getLegalCards,
  winningPlay,
  beats,
  ledSuitOf,
} from "./callBreakEngine.js";

const value = (card) => RANK_VALUE[card.rank];
const lowest = (cards) => cards.reduce((low, card) => (value(card) < value(low) ? card : low), cards[0]);
const highest = (cards) => cards.reduce((high, card) => (value(card) > value(high) ? card : high), cards[0]);
const bySuit = (cards, suit) => cards.filter((card) => card.suit === suit);

// Estimate how many tricks a hand should win.
export function decideBotBid(cards) {
  const spades = bySuit(cards, TRUMP);
  const has = (suitCards, rank) => suitCards.some((card) => card.rank === rank);
  let estimate = 0;

  // Trumps: top spades, plus length (long trumps win late tricks).
  if (has(spades, "A")) estimate += 1;
  if (has(spades, "K")) estimate += spades.length >= 2 ? 0.9 : 0.4;
  if (has(spades, "Q")) estimate += spades.length >= 3 ? 0.7 : 0.25;
  if (has(spades, "J")) estimate += spades.length >= 4 ? 0.45 : 0.1;
  estimate += Math.max(0, spades.length - 3) * 0.75;

  for (const suit of ["hearts", "clubs", "diamonds"]) {
    const suitCards = bySuit(cards, suit);
    const length = suitCards.length;
    if (has(suitCards, "A")) estimate += length <= 5 ? 0.95 : 0.6;
    if (has(suitCards, "K")) estimate += length >= 2 && length <= 4 ? 0.7 : 0.25;
    if (has(suitCards, "Q")) estimate += length >= 3 && length <= 4 ? 0.3 : 0;
    // Short side suits let spare spades trump in.
    if (length === 0 && spades.length >= 2) estimate += 0.7;
    if (length === 1 && spades.length >= 3) estimate += 0.35;
  }

  return Math.max(MIN_BID, Math.min(MAX_BID, Math.floor(estimate + 0.9)));
}

// Pick a card for the current player.
export function decideBotCard(round, playerId) {
  const me = round.players.find((player) => player.id === playerId);
  const legal = getLegalCards(round, playerId);
  if (!me || !legal.length) return null;
  if (legal.length === 1) return legal[0].id;

  const needMore = (me.bid ?? 1) > me.tricksWon;
  const plays = round.trick.plays;

  // ----- leading ---------------------------------------------------------------
  if (!plays.length) {
    const sideCards = legal.filter((card) => card.suit !== TRUMP);

    if (needMore) {
      // Cash a side-suit Ace while opponents probably still follow.
      const aces = sideCards.filter((card) => card.rank === "A");
      if (aces.length) {
        return aces.sort((a, b) => bySuit(me.cards, a.suit).length - bySuit(me.cards, b.suit).length)[0].id;
      }
      // Holding most of the trumps: draw them out with the top spade.
      const spades = bySuit(legal, TRUMP);
      if (spades.length >= 5 && spades.some((card) => card.rank === "A")) return highest(spades).id;
    }

    if (sideCards.length) {
      // Lead low from the shortest side suit, to get void and trump later.
      const suits = [...new Set(sideCards.map((card) => card.suit))];
      suits.sort((a, b) => bySuit(sideCards, a).length - bySuit(sideCards, b).length);
      return lowest(bySuit(sideCards, suits[0])).id;
    }
    return (needMore ? highest(legal) : lowest(legal)).id;
  }

  // ----- following -------------------------------------------------------------
  const led = ledSuitOf(round.trick);
  const best = winningPlay(plays).card;
  const isLast = plays.length === 3;
  const winners = legal.filter((card) => beats(card, best, led));
  const followingSuit = legal[0].suit === led && legal.every((card) => card.suit === led);

  if (needMore && winners.length) {
    if (isLast) return lowest(winners).id;
    if (followingSuit) {
      // Play the top card of the suit if it is likely to hold; otherwise the cheapest winner.
      const top = highest(winners);
      return (value(top) >= RANK_VALUE.K ? top : lowest(winners)).id;
    }
    // Void in the suit led: trump with the smallest spade that wins.
    const trumps = winners.filter((card) => card.suit === TRUMP);
    if (trumps.length) return lowest(trumps).id;
    return lowest(winners).id;
  }

  // Not trying to win this trick: throw the cheapest card, keeping spades.
  if (followingSuit) return lowest(legal).id;
  const discards = legal.filter((card) => card.suit !== TRUMP);
  return lowest(discards.length ? discards : legal).id;
}
