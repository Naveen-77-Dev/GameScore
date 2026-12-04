// The games the server can run. rooms.js handles seats, turns, timers and
// coins the same way for every game; each mode supplies the rules.

import * as rummy from "./game.js";
import {
  createRound as createCallBreakRound,
  createNextRound as createNextCallBreakRound,
  placeBid,
  playCard,
  getStanding as getCallBreakStanding,
  viewFor as callBreakViewFor,
  PLAYER_COUNT as CALL_BREAK_PLAYERS,
  BID_SECONDS,
  PLAY_SECONDS,
  NEXT_ROUND_SECONDS as CALL_BREAK_NEXT_SECONDS,
  TRICK_SHOW_MS,
} from "../src/features/callbreak/engine/callBreakEngine.js";
import { decideBotBid, decideBotCard } from "../src/features/callbreak/engine/callBreakBot.js";
import { NEXT_ROUND_SECONDS } from "../src/features/playable-rummy/util/gameConstants.js";

const TURN_MS = Number(process.env.TURN_SECONDS || 60) * 1000;
const OFFLINE_TURN_MS = Number(process.env.OFFLINE_TURN_SECONDS || 20) * 1000;
const CALL_BREAK_PLAY_MS = Number(process.env.CALL_BREAK_PLAY_SECONDS || PLAY_SECONDS) * 1000;
// A little extra so a bid sent in the last moment still arrives in time.
const NETWORK_GRACE_MS = 800;

const rummyMode = {
  id: "rummy",
  minPlayers: 2,
  maxPlayers: 6,
  fillWithBots: false,
  // The result appears on screens ~0.7s after the last card lands; then a countdown.
  nextRoundMs: NEXT_ROUND_SECONDS * 1000 + 1500,
  buildFirst: (room) =>
    rummy.buildRound({ names: room.seats.map((seat) => seat.name), scoreLimit: room.settings.scoreLimit }),
  buildNext: (round, seatNames) => rummy.buildNextRound(round, seatNames),
  applyAction: (round, playerId, data) =>
    rummy.applyAction(round, playerId, {
      type: String(data.type),
      cardId: data.cardId ? String(data.cardId) : undefined,
      groups: Array.isArray(data.groups) ? data.groups.slice(0, 14) : [],
    }),
  decideAutoMove: (round, playerId, timedOut) => rummy.decideAutoMove(round, playerId, { simple: timedOut }),
  getStanding: rummy.getStanding,
  viewFor: rummy.viewFor,
  turnMs: (round, connected) => (connected ? TURN_MS : OFFLINE_TURN_MS),
  botDelay: (round) => (round.pendingAction === "draw" ? 1300 : 1200),
  // A timed-out human finishes the whole turn: draw, then discard.
  continuesAfterTimeout: (round, playerId) =>
    round.currentPlayerId === playerId && round.pendingAction === "discard",
  winners: (standing) => (standing?.matchWinner ? [standing.matchWinner] : []),
};

const callBreakMode = {
  id: "callbreak",
  minPlayers: 1,
  maxPlayers: CALL_BREAK_PLAYERS,
  // Call Break always has 4 players: empty seats get computer players at the start.
  fillWithBots: true,
  nextRoundMs: CALL_BREAK_NEXT_SECONDS * 1000 + TRICK_SHOW_MS + 500,
  buildFirst: (room) => createCallBreakRound({ names: room.seats.map((seat) => seat.name) }),
  buildNext: (round) => createNextCallBreakRound(round),
  applyAction: (round, playerId, data) => {
    const type = String(data.type);
    if (type === "bid") {
      return { round: placeBid(round, playerId, Number(data.bid)), action: { type: "bid", playerId, bid: Number(data.bid) } };
    }
    if (type === "play") {
      const cardId = String(data.cardId ?? "");
      const card = round.players.find((player) => player.id === playerId)?.cards.find((item) => item.id === cardId);
      const next = playCard(round, playerId, cardId);
      const trickDone = next.lastTrick && next.lastTrick !== round.lastTrick;
      return {
        round: next,
        action: { type: "play", playerId, card, trickWinnerId: trickDone ? next.lastTrick.winnerId : null },
      };
    }
    throw new Error("Unknown action.");
  },
  // Computer players bid from their hand; a human who runs out of time bids 1.
  decideAutoMove: (round, playerId, timedOut) => {
    if (round.phase === "bidding") {
      const player = round.players.find((item) => item.id === playerId);
      return { type: "bid", bid: timedOut ? 1 : decideBotBid(player.cards) };
    }
    if (round.phase === "playing") return { type: "play", cardId: decideBotCard(round, playerId) };
    return null;
  },
  getStanding: getCallBreakStanding,
  viewFor: callBreakViewFor,
  turnMs: (round, connected) => {
    // Leave time for the finished trick to be shown before the clock matters.
    const afterTrick = round.phase === "playing" && round.trick.plays.length === 0 && round.lastTrick ? TRICK_SHOW_MS : 0;
    if (round.phase === "bidding") return BID_SECONDS * 1000 + NETWORK_GRACE_MS;
    return (connected ? CALL_BREAK_PLAY_MS : Math.min(CALL_BREAK_PLAY_MS, OFFLINE_TURN_MS)) + afterTrick;
  },
  botDelay: (round) => {
    if (round.phase === "bidding") return 900;
    return round.trick.plays.length === 0 && round.lastTrick ? TRICK_SHOW_MS + 300 : 950;
  },
  continuesAfterTimeout: () => false,
  winners: (standing) => standing?.winners ?? [],
};

export const MODES = { rummy: rummyMode, callbreak: callBreakMode };
export const modeOf = (room) => MODES[room?.settings?.game] ?? rummyMode;
export const isGame = (value) => Object.hasOwn(MODES, value);
