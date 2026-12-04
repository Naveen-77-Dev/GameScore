// Room management and the Socket.io protocol for online Rummy and Call Break.
// The rules of each game live in modes.js; this file runs seats, turns, timers
// and coins the same way for both.
//
// Client -> server (all with an acknowledgement callback):
//   room:create  { token, name, avatar, idToken?, game, maxPlayers, scoreLimit, isPublic, entryFee }
//                game is "rummy" (default) or "callbreak" (always 4 seats)
//   room:join    { token, name, avatar, idToken?, code }
//   room:random  { token, name, avatar, idToken?, game }
//
// idToken is a Google player's Firebase ID token. Coin rooms (entryFee > 0)
// only seat Google players: the server takes each player's fee when a match
// starts and pays the whole pool to the match winner (tied Call Break winners share it).
//   room:sync    { token, code }            reattach after reload / reconnect
//   room:leave   {}
//   room:addBot  {}   room:removeBot {}     host only, before the game starts
//   room:start   {}                         host only
//   game:action  Rummy:      { type, cardId?, groups? } drawClosed | drawDiscard | discard | declare | drop
//                Call Break: { type: "bid", bid } | { type: "play", cardId }
//   game:next    { roundId }                start the next round now (it also starts
//                                           by itself after a countdown: nextRoundAt)
//   game:again   {}                         new match after a match ends
//   chat:send    { text } | { emoji }       table chat / reaction (emoji from CHAT_REACTIONS)
//
// Server -> client:
//   room:update  public room info (seats, host, settings, status)
//   game:state   this player's private view of the game
//   chat:message { code, message }          message = { id, name, text, emoji, at }
//   chat:history { code, messages }         recent messages, sent on joining

import { randomInt } from "node:crypto";
import { modeOf, isGame, MODES } from "./modes.js";
import { coinsEnabled, verifyPlayer, getBalance, chargeEntryFees, payPrize } from "./accounts.js";
import { CHAT_REACTIONS, CHAT_MAX_LENGTH } from "../src/features/playable-rummy/util/gameConstants.js";

const CHAT_GAP_MS = 600;
const CHAT_HISTORY = 30;
const ROOM_IDLE_MS = 15 * 60 * 1000;
const WAITING_SEAT_TIMEOUT_MS = 2 * 60 * 1000;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const BOT_NAMES = ["Aria", "Bolt", "Cosmo", "Dexa", "Echo", "Fynn"];
const SCORE_LIMITS = [101, 151, 201, 251];
const ENTRY_FEES = [0, 10, 25, 50, 100, 200];

const rooms = new Map();

function cleanName(value) {
  const name = String(value ?? "").trim().replace(/\s+/g, " ").slice(0, 20);
  if (!name) throw new Error("Please enter your player name.");
  return name;
}

function cleanAvatar(value) {
  return typeof value === "string" && value.length <= 8 ? value : "😀";
}

function cleanToken(value) {
  const token = String(value ?? "");
  if (!/^[A-Za-z0-9_-]{12,64}$/.test(token)) throw new Error("Invalid player session. Please reload.");
  return token;
}

function newCode() {
  for (;;) {
    const code = Array.from({ length: 6 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
    if (!rooms.has(code)) return code;
  }
}

function uniqueName(room, name) {
  const taken = new Set(room.seats.map((seat) => seat.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const candidate = `${name.slice(0, 17)} ${n}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

function humanSeats(room) {
  return room.seats.filter((seat) => !seat.isBot);
}

function publicRoom(room) {
  return {
    code: room.code,
    status: room.status,
    settings: room.settings,
    seats: room.seats.map((seat) => ({
      name: seat.name,
      avatar: seat.avatar,
      isBot: seat.isBot,
      left: Boolean(seat.left),
      connected: seat.isBot || seat.sockets.size > 0,
      isHost: seat.token === room.hostToken,
      signedIn: Boolean(seat.uid),
    })),
  };
}

export function createRoomServer(io) {
  const emitRoom = (room) => io.to(room.code).emit("room:update", publicRoom(room));

  const payloadFor = (room, seat) => {
    const mode = modeOf(room);
    const round = room.round;
    const me = round.players.find((player) => player.name === seat.name) ?? null;
    let action = room.lastAction;
    if (action?.type === "draw" && action.source === "closed" && action.playerId !== me?.id) {
      action = { ...action, cardId: null };
    }
    return {
      code: room.code,
      game: mode.id,
      seq: room.seq,
      matchId: room.matchId ?? null,
      coins: room.coins ? { fee: room.coins.fee, pool: room.coins.pool } : null,
      you: me?.id ?? null,
      round: mode.viewFor(round, seat.name),
      lastAction: action,
      standing: mode.getStanding(round),
      turnDeadline: room.turnDeadline,
      nextRoundAt: round.status === "completed" && room.nextRoundFor === round.id ? room.nextRoundAt : null,
      serverTime: Date.now(),
      room: publicRoom(room),
    };
  };

  const emitGame = (room, onlySocket = null) => {
    if (!room.round) return;
    for (const seat of humanSeats(room)) {
      const payload = payloadFor(room, seat);
      for (const socketId of seat.sockets) {
        if (!onlySocket || onlySocket === socketId) io.to(socketId).emit("game:state", payload);
      }
    }
  };

  const touch = (room) => {
    room.lastActivity = Date.now();
  };

  const deleteRoom = (room) => {
    clearTimeout(room.timer);
    rooms.delete(room.code);
  };

  // ----- turn scheduling: computer players, timeouts, disconnected players -----

  const schedule = (room) => {
    clearTimeout(room.timer);
    room.timer = null;

    const mode = modeOf(room);
    const round = room.round;

    // A finished round (match not over) deals the next one by itself after a countdown.
    if (room.status === "playing" && round?.status === "completed") {
      room.turnDeadline = null;
      if (mode.getStanding(round)?.matchOver) return;
      if (room.nextRoundFor !== round.id) {
        room.nextRoundFor = round.id;
        room.nextRoundAt = Date.now() + mode.nextRoundMs;
      }
      room.timer = setTimeout(() => startNextRound(room, round.id), Math.max(0, room.nextRoundAt - Date.now()));
      return;
    }

    if (room.status !== "playing" || !round || round.status !== "playing") {
      room.turnDeadline = null;
      return;
    }

    const current = round.players.find((player) => player.id === round.currentPlayerId);
    const seat = room.seats.find((item) => item.name === current?.name);
    if (!current || !seat) return;

    if (seat.isBot) {
      room.turnDeadline = null;
      room.timer = setTimeout(() => autoMove(room, current.id, false), mode.botDelay(round));
      return;
    }

    const turnKey = `${round.id}:${round.turnNumber}`;
    const limit = mode.turnMs(round, seat.sockets.size > 0);
    if (room.turnKey !== turnKey || !room.turnDeadline) {
      room.turnKey = turnKey;
      room.turnDeadline = Date.now() + limit;
    } else if (seat.sockets.size === 0) {
      room.turnDeadline = Math.min(room.turnDeadline, Date.now() + mode.turnMs(round, false));
    }

    room.timer = setTimeout(() => autoMove(room, current.id, true), Math.max(0, room.turnDeadline - Date.now()));
  };

  const commitMove = (room, playerId, move) => {
    const { round, action } = modeOf(room).applyAction(room.round, playerId, move);
    room.round = round;
    room.lastAction = action;
    room.seq += 1;
    touch(room);
    schedule(room);
    settlePrize(room);
    emitGame(room);
  };

  // Deal the next round, once, for the round that just finished.
  const startNextRound = (room, roundId) => {
    const round = room.round;
    if (!rooms.has(room.code) || !round || round.status !== "completed" || round.id !== roundId) return;
    const mode = modeOf(room);
    if (mode.getStanding(round)?.matchOver) return;
    room.round = mode.buildNext(round, room.seats.map((seat) => seat.name));
    room.lastAction = { type: "start" };
    room.seq += 1;
    touch(room);
    schedule(room);
    emitGame(room);
  };

  // When a coin match ends, the whole pool goes to the winner (once); tied
  // winners share it equally. A winner who left (now played by the computer)
  // or a computer player gets nothing: their share goes unclaimed.
  const settlePrize = (room) => {
    const mode = modeOf(room);
    const standing = room.round?.status === "completed" ? mode.getStanding(room.round) : null;
    if (!standing?.matchOver || !room.coins || room.coins.settled) return;
    room.coins.settled = true;
    const winners = mode.winners(standing);
    if (!winners.length) return;
    const share = Math.floor(room.coins.pool / winners.length);
    for (const winner of winners) {
      const seat = room.seats.find((item) => item.name === winner.name);
      if (!seat || seat.isBot || !seat.uid) continue;
      payPrize(seat.uid, share, room.matchId).catch((error) =>
        console.error(`[${room.code}] prize payment failed:`, error.message)
      );
    }
  };

  const addBotSeat = (room) => {
    const used = new Set(room.seats.map((seat) => seat.name.toLowerCase()));
    const name = BOT_NAMES.find((item) => !used.has(item.toLowerCase())) ?? uniqueName(room, "Bot");
    room.seats.push({ token: `bot-${name}-${Date.now()}-${randomInt(1e6)}`, name, avatar: "🤖", isBot: true, sockets: new Set() });
  };

  // Start a match: take entry fees in a coin room, then deal the first round.
  const startMatch = async (room) => {
    const mode = modeOf(room);
    if (mode.fillWithBots) {
      while (room.seats.length < room.settings.maxPlayers) addBotSeat(room);
    }
    const fee = room.settings.entryFee || 0;
    const matchId = `${room.code}-${Date.now().toString(36)}`;
    let coins = null;
    if (fee > 0) {
      const payers = humanSeats(room).map((seat) => ({ uid: seat.uid, name: seat.name }));
      if (payers.some((payer) => !payer.uid)) {
        throw new Error("Everyone in a coin room must be signed in to an account.");
      }
      await chargeEntryFees(payers, fee, matchId);
      coins = { fee, pool: fee * payers.length, settled: false };
    }
    if (!rooms.has(room.code)) return;
    room.matchId = matchId;
    room.coins = coins;
    room.round = mode.buildFirst(room);
    room.status = "playing";
    room.lastAction = { type: "start" };
    room.seq += 1;
    touch(room);
    schedule(room);
    emitRoom(room);
    emitGame(room);
  };

  // Only one start at a time per room (fees are being taken meanwhile).
  const startOnce = async (room) => {
    if (room.starting) throw new Error("The match is already starting…");
    room.starting = true;
    try {
      await startMatch(room);
    } finally {
      room.starting = false;
    }
  };

  // Computer turn, or an automatic move for a human who timed out.
  const autoMove = (room, playerId, timedOut) => {
    if (!rooms.has(room.code) || room.round?.currentPlayerId !== playerId) return;
    const mode = modeOf(room);
    try {
      const move = mode.decideAutoMove(room.round, playerId, timedOut);
      if (move) commitMove(room, playerId, move);
    } catch {
      try {
        commitMove(room, playerId, mode.decideAutoMove(room.round, playerId, true));
      } catch (error) {
        console.error(`[${room.code}] auto move failed:`, error.message);
      }
    }

    // A timed-out Rummy player finishes the whole turn: draw, then discard.
    if (timedOut && room.round && mode.continuesAfterTimeout(room.round, playerId)) {
      clearTimeout(room.timer);
      room.timer = setTimeout(() => autoMove(room, playerId, true), 900);
    }
  };

  // ----- seats --------------------------------------------------------------

  const attach = (socket, room, seat) => {
    const previous = socket.data.code && rooms.get(socket.data.code);
    if (previous && previous !== room) detach(socket, previous);
    socket.data.code = room.code;
    socket.join(room.code);
    seat.sockets.add(socket.id);
    seat.lastSeen = Date.now();
    touch(room);
  };

  const detach = (socket, room) => {
    for (const seat of room.seats) seat.sockets.delete(socket.id);
    socket.leave(room.code);
    if (socket.data.code === room.code) socket.data.code = null;
  };

  const seatOf = (room, token) => room.seats.find((seat) => seat.token === token);

  const removeSeat = (room, seat) => {
    if (room.status === "waiting") {
      room.seats = room.seats.filter((item) => item !== seat);
    } else {
      // Mid-game: a computer player takes over so the game can continue.
      seat.isBot = true;
      seat.left = true;
      seat.token = `left-${seat.token}`;
      seat.sockets.clear();
    }

    const humans = humanSeats(room);
    if (humans.length === 0) {
      deleteRoom(room);
      return;
    }
    if (!humans.some((item) => item.token === room.hostToken)) {
      room.hostToken = humans[0].token;
    }
    schedule(room);
    emitRoom(room);
    emitGame(room);
  };

  const requireRoom = (socket) => {
    const room = socket.data.code && rooms.get(socket.data.code);
    if (!room) throw new Error("You are not in a room.");
    const seat = seatOf(room, socket.data.token);
    if (!seat) throw new Error("You are not seated in this room.");
    return { room, seat };
  };

  const requireHost = (socket) => {
    const found = requireRoom(socket);
    if (found.room.hostToken !== found.seat.token) throw new Error("Only the host can do that.");
    return found;
  };

  // Coin rooms only seat Google players who can afford the entry fee.
  const checkCanJoin = async (room, token, uid) => {
    const fee = room.settings.entryFee || 0;
    if (fee === 0 || seatOf(room, token)) return;
    if (!uid) throw new Error(`This room has a ${fee}-coin entry fee. Log in or sign up to join.`);
    if (room.seats.some((seat) => seat.uid === uid)) throw new Error("You're already in this room on another device.");
    if ((await getBalance(uid)) < fee) throw new Error(`You need ${fee} coins to join this room.`);
  };

  const joinRoom = (socket, room, { token, name, avatar, uid = null }) => {
    let seat = seatOf(room, token);
    if (seat && uid && !seat.uid) seat.uid = uid;
    if (!seat) {
      if (room.status !== "waiting") throw new Error("This game has already started.");
      if (room.seats.length >= room.settings.maxPlayers) throw new Error("This room is full.");
      seat = {
        token,
        uid,
        name: uniqueName(room, cleanName(name)),
        avatar: cleanAvatar(avatar),
        isBot: false,
        sockets: new Set(),
        lastSeen: Date.now(),
      };
      room.seats.push(seat);
    }
    socket.data.token = token;
    attach(socket, room, seat);
    socket.emit("chat:history", { code: room.code, messages: room.chat ?? [] });
    emitRoom(room);
    if (room.status === "playing") {
      schedule(room);
      emitGame(room, socket.id);
    }
    return { ok: true, code: room.code, seatName: seat.name, room: publicRoom(room) };
  };

  // ----- socket protocol ----------------------------------------------------

  io.on("connection", (socket) => {
    const handle = (event, fn) => {
      socket.on(event, async (data, ack) => {
        const reply = typeof ack === "function" ? ack : () => {};
        try {
          reply((await fn(data ?? {})) ?? { ok: true });
        } catch (error) {
          reply({ ok: false, message: error.message || "Something went wrong." });
        }
      });
    };

    handle("room:create", async (data) => {
      const token = cleanToken(data.token);
      const game = isGame(data.game) ? data.game : "rummy";
      const mode = MODES[game];
      const maxPlayers =
        game === "callbreak" ? mode.maxPlayers : Math.min(mode.maxPlayers, Math.max(2, Number(data.maxPlayers) || 4));
      const scoreLimit = SCORE_LIMITS.includes(Number(data.scoreLimit)) ? Number(data.scoreLimit) : 101;
      const entryFee = ENTRY_FEES.includes(Number(data.entryFee)) ? Number(data.entryFee) : 0;
      const uid = await verifyPlayer(data.idToken);
      if (entryFee > 0) {
        if (!coinsEnabled()) throw new Error("Coin rooms aren't available yet. Create a free room instead.");
        if (!uid) throw new Error("Log in or sign up to create a coin room.");
        if ((await getBalance(uid)) < entryFee) throw new Error(`You need ${entryFee} coins for this entry fee.`);
      }
      const room = {
        code: newCode(),
        status: "waiting",
        settings: { game, maxPlayers, scoreLimit, isPublic: data.isPublic !== false, entryFee },
        hostToken: token,
        seats: [],
        round: null,
        seq: 0,
        lastAction: null,
        timer: null,
        turnDeadline: null,
        turnKey: null,
        lastActivity: Date.now(),
      };
      rooms.set(room.code, room);
      return joinRoom(socket, room, { token, name: data.name, avatar: data.avatar, uid });
    });

    handle("room:join", async (data) => {
      const token = cleanToken(data.token);
      const code = String(data.code ?? "").trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) throw new Error("Room not found. Check the code and try again.");
      const uid = await verifyPlayer(data.idToken);
      await checkCanJoin(room, token, uid);
      if (!rooms.has(code)) throw new Error("This room no longer exists.");
      return joinRoom(socket, room, { token, name: data.name, avatar: data.avatar, uid });
    });

    handle("room:random", async (data) => {
      const token = cleanToken(data.token);
      const game = isGame(data.game) ? data.game : "rummy";
      const uid = await verifyPlayer(data.idToken);
      const balance = uid ? await getBalance(uid) : 0;
      const canAfford = (room) =>
        !room.settings.entryFee ||
        (uid && balance >= room.settings.entryFee && !room.seats.some((seat) => seat.uid === uid));
      const open = [...rooms.values()]
        .filter(
          (room) =>
            room.status === "waiting" &&
            (room.settings.game ?? "rummy") === game &&
            room.settings.isPublic &&
            canAfford(room) &&
            room.seats.length < room.settings.maxPlayers &&
            humanSeats(room).some((seat) => seat.sockets.size > 0)
        )
        .sort((a, b) => b.seats.length - a.seats.length);
      if (!open.length) throw new Error("No open rooms right now. Create one and share the code with friends!");
      return joinRoom(socket, open[0], { token, name: data.name, avatar: data.avatar, uid });
    });

    handle("room:sync", (data) => {
      const token = cleanToken(data.token);
      const room = rooms.get(String(data.code ?? "").toUpperCase());
      if (!room) throw new Error("This room no longer exists.");
      const seat = seatOf(room, token);
      if (!seat) throw new Error("You are not seated in this room.");
      return joinRoom(socket, room, { token });
    });

    handle("room:leave", () => {
      const room = socket.data.code && rooms.get(socket.data.code);
      if (!room) return { ok: true };
      const seat = seatOf(room, socket.data.token);
      detach(socket, room);
      if (seat) removeSeat(room, seat);
      return { ok: true };
    });

    handle("room:addBot", () => {
      const { room } = requireHost(socket);
      if (room.status !== "waiting") throw new Error("The game has already started.");
      if (room.seats.length >= room.settings.maxPlayers) throw new Error("The room is full.");
      addBotSeat(room);
      touch(room);
      emitRoom(room);
    });

    handle("room:removeBot", () => {
      const { room } = requireHost(socket);
      if (room.status !== "waiting") throw new Error("The game has already started.");
      const index = room.seats.map((seat) => seat.isBot).lastIndexOf(true);
      if (index === -1) throw new Error("There are no computer players to remove.");
      room.seats.splice(index, 1);
      emitRoom(room);
    });

    handle("room:start", async () => {
      const { room } = requireHost(socket);
      if (room.status !== "waiting") throw new Error("The game has already started.");
      if (room.seats.length < modeOf(room).minPlayers) {
        throw new Error("At least 2 players are needed. Invite a friend or add a computer player.");
      }
      await startOnce(room);
    });

    handle("game:action", (data) => {
      const { room, seat } = requireRoom(socket);
      if (room.status !== "playing" || !room.round) throw new Error("The game has not started.");
      const player = room.round.players.find((item) => item.name === seat.name);
      if (!player) throw new Error("You are not playing this round.");
      commitMove(room, player.id, data);
    });

    handle("game:next", (data) => {
      const { room } = requireRoom(socket);
      const round = room.round;
      if (!round || round.status !== "completed") return { ok: true };
      if (data.roundId && data.roundId !== round.id) return { ok: true };
      if (modeOf(room).getStanding(round)?.matchOver) throw new Error("The match is over. Start a new match instead.");
      startNextRound(room, round.id);
    });

    // Chat and emoji reactions, shown beside the sender's name at the table.
    handle("chat:send", (data) => {
      const { room, seat } = requireRoom(socket);
      const now = Date.now();
      if (now - (seat.lastChat ?? 0) < CHAT_GAP_MS) throw new Error("Slow down a little.");
      const emoji = CHAT_REACTIONS.includes(data.emoji) ? data.emoji : null;
      const text = emoji
        ? null
        : String(data.text ?? "").replace(/\s+/g, " ").trim().slice(0, CHAT_MAX_LENGTH);
      if (!emoji && !text) throw new Error("Type a message first.");
      // A player who dropped can see everyone's cards, so only reactions are allowed.
      const me = room.round?.status === "playing" ? room.round.players.find((item) => item.name === seat.name) : null;
      if (!emoji && me?.dropped) throw new Error("You dropped this round, so you can only send reactions.");
      seat.lastChat = now;
      const message = { id: `${now.toString(36)}-${randomInt(1e9).toString(36)}`, name: seat.name, text, emoji, at: now };
      room.chat = [...(room.chat ?? []), message].slice(-CHAT_HISTORY);
      touch(room);
      io.to(room.code).emit("chat:message", { code: room.code, message });
    });

    handle("game:again", async () => {
      const { room } = requireRoom(socket);
      if (!room.round || !modeOf(room).getStanding(room.round)?.matchOver) return { ok: true };
      await startOnce(room);
    });

    socket.on("disconnect", () => {
      const room = socket.data.code && rooms.get(socket.data.code);
      if (!room) return;
      for (const seat of room.seats) {
        if (seat.sockets.delete(socket.id) && seat.sockets.size === 0) seat.lastSeen = Date.now();
      }
      schedule(room);
      emitRoom(room);
      emitGame(room);
    });
  });

  // ----- housekeeping ---------------------------------------------------------

  setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      const online = humanSeats(room).filter((seat) => seat.sockets.size > 0);
      if (online.length === 0 && now - room.lastActivity > ROOM_IDLE_MS) {
        deleteRoom(room);
        continue;
      }
      if (room.status === "waiting") {
        const stale = humanSeats(room).filter(
          (seat) => seat.sockets.size === 0 && now - (seat.lastSeen ?? 0) > WAITING_SEAT_TIMEOUT_MS
        );
        for (const seat of stale) {
          if (rooms.has(room.code)) removeSeat(room, seat);
        }
      }
    }
  }, 30 * 1000).unref();

  return { stats: () => ({ rooms: rooms.size }) };
}
