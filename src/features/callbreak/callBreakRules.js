// Call Break rules, shown in the "Do you know the rules?" check before a game
// and in the How to play lessons. Same shape as the Rummy lessons.

import { BID_SECONDS, MAX_BID, MIN_BID, TOTAL_ROUNDS } from "./engine/callBreakEngine.js";

export const callBreakLessons = [
  {
    title: "Welcome to Call Break",
    subtitle: "Game overview",
    points: [
      "Call Break is a trick-taking card game for exactly 4 players.",
      "Everyone plays for themselves: there are no teams.",
      "A standard 52-card deck is used and every player receives 13 cards.",
      "Spades (♠) are always the trump suit.",
      `A match has ${TOTAL_ROUNDS} rounds. The highest total score after round ${TOTAL_ROUNDS} wins.`,
    ],
  },
  {
    title: "Card Ranking",
    subtitle: "Which card is higher",
    points: [
      "Cards rank from highest to lowest: A > K > Q > J > 10 > 9 > 8 > 7 > 6 > 5 > 4 > 3 > 2.",
      "The same ranking applies to all four suits.",
      "Any spade beats any card of another suit.",
      "You can see only your own cards; opponents' cards stay hidden.",
    ],
  },
  {
    title: "Bidding (the Call)",
    subtitle: "Say how many tricks you will win",
    points: [
      `After the deal, starting with the player next to the dealer, each player in turn bids how many tricks they expect to win: ${MIN_BID} to ${MAX_BID}.`,
      `You have ${BID_SECONDS} seconds to choose. If time runs out, a bid of ${MIN_BID} is placed for you.`,
      "Bids cannot be changed once submitted.",
      "The bids do not need to add up to 13.",
      "Play starts once every player has bid.",
    ],
  },
  {
    title: "Playing a Trick",
    subtitle: "One card each, four cards per trick",
    points: [
      "The first dealer is chosen at random; each new round the deal passes clockwise to the next player.",
      "The player next to the dealer (clockwise) bids first and leads the first trick with any card.",
      "Each player plays exactly one card per trick, in turn, clockwise.",
      "You must follow the suit led if you have a card of that suit.",
      "When following suit you must play a HIGHER card than the highest of that suit already played, if you have one. If you have no higher card, play any card of that suit.",
      "If a spade has already been played on a non-spade trick, any card of the suit led is fine.",
      "If you have no card of the suit led, you must play a spade (♠) if you have one.",
      "Only if you have neither the suit led nor any spade may you play a card of any other suit.",
    ],
  },
  {
    title: "Winning a Trick",
    subtitle: "Spades are trump",
    points: [
      "If any spades are played, the highest spade wins the trick.",
      "Otherwise, the highest card of the suit led wins.",
      "A card of another suit (not a spade) can never win the trick.",
      "The winner collects the trick and leads the next one.",
      "Example: ♥10 led, then ♥K, ♠3, ♥A — the ♠3 wins because spades are trump.",
      "Arrange your hand any way you like: drag cards with the mouse (or finger), or press Auto Sort.",
    ],
  },
  {
    title: "Scoring",
    subtitle: "Make your call",
    points: [
      "Win at least your bid: you score your bid, plus 0.1 for every extra trick.",
      "Win fewer tricks than your bid: you lose your bid (minus points).",
      "Examples: bid 3, won 4 → +3.1 · bid 5, won 7 → +5.2 · bid 4, won 3 → −4.0.",
      "Scores add up over all rounds.",
      "Equal top scores at the end of the match are a tie.",
    ],
  },
];
