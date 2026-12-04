// Connection to the online game server (Rummy and Call Break), shared by the lobby and the table.
// State lives outside React so moving between screens keeps the connection.

import { useSyncExternalStore } from "react";
import { io } from "socket.io-client";
import { getIdToken } from "../account/accountStore";

export const SERVER_URL = (import.meta.env.VITE_GAME_SERVER_URL || "").replace(/\/$/, "");

const TOKEN_KEY = "gamescore_rummy_token";
const ROOM_KEY = "gamescore_rummy_room";

export function isOnlineAvailable() {
  return Boolean(SERVER_URL);
}

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage unavailable; reconnecting after a reload just won't work.
  }
}

// A private random token identifies this player's seat across reconnects.
export function getToken() {
  let token = readStorage(TOKEN_KEY);
  if (!token || !/^[A-Za-z0-9_-]{12,64}$/.test(token)) {
    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    token = Array.from(bytes, (byte) => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"[byte % 64]).join("");
    writeStorage(TOKEN_KEY, token);
  }
  return token;
}

export function getSavedRoomCode() {
  return readStorage(ROOM_KEY);
}

let socket = null;
let state = {
  connected: false,
  connecting: false,
  code: null,
  seatName: null,
  room: null,
  game: null,
  error: null,
  chat: [],
};

const CHAT_KEEP = 50;
const listeners = new Set();

function setState(patch) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useOnline() {
  return useSyncExternalStore(subscribe, () => state);
}

export function getSocket() {
  if (socket || !SERVER_URL) return socket;

  setState({ connecting: true });
  // Render's free tier sleeps after 15 idle minutes. A plain HTTP request starts it
  // waking up (about a minute) while socket.io keeps retrying below.
  fetch(`${SERVER_URL}/health`, { mode: "no-cors", cache: "no-store" }).catch(() => {});

  socket = io(SERVER_URL, {
    transports: ["websocket", "polling"],
    reconnectionDelay: 800,
    reconnectionDelayMax: 4000,
    timeout: 20000,
  });

  let everConnected = false;
  socket.on("connect", () => {
    everConnected = true;
    setState({ connected: true, connecting: false, error: null });
    // Re-attach to our seat after a dropped connection.
    if (state.code) {
      socket.emit("room:sync", { token: getToken(), code: state.code }, (reply) => {
        if (!reply?.ok) setState({ error: reply?.message || "Could not rejoin the room." });
      });
    }
  });
  socket.on("disconnect", () => setState({ connected: false }));
  socket.on("connect_error", () =>
    // Before the first connection, a failure usually means the server is still waking up.
    everConnected
      ? setState({ connecting: false, error: "Can't reach the game server. Retrying…" })
      : setState({ connecting: true, error: null })
  );
  socket.on("room:update", (room) => setState({ room }));
  socket.on("game:state", (game) => setState({ game, room: game.room ?? state.room }));
  socket.on("chat:history", ({ code, messages } = {}) => {
    if (code === state.code && Array.isArray(messages)) setState({ chat: messages.slice(-CHAT_KEEP) });
  });
  socket.on("chat:message", ({ code, message } = {}) => {
    if (code !== state.code || !message || state.chat.some((item) => item.id === message.id)) return;
    setState({ chat: [...state.chat, message].slice(-CHAT_KEEP) });
  });

  return socket;
}

function request(event, data = {}, timeoutMs = 10000) {
  const connection = getSocket();
  if (!connection) return Promise.resolve({ ok: false, message: "Online play is not configured." });

  // socket.io holds messages until connected, so allow for the server waking up.
  if (!connection.connected) timeoutMs = Math.max(timeoutMs, 90000);

  return new Promise((resolve) => {
    const timer = setTimeout(
      () => resolve({ ok: false, message: "The game server is not responding. Check your internet connection." }),
      timeoutMs
    );
    connection.emit(event, data, (reply) => {
      clearTimeout(timer);
      resolve(reply ?? { ok: false, message: "No reply from the server." });
    });
  });
}

function rememberRoom(reply) {
  if (reply?.ok) {
    writeStorage(ROOM_KEY, reply.code);
    setState({ code: reply.code, seatName: reply.seatName, room: reply.room, error: null, game: null, chat: [] });
  }
  return reply;
}

// Who is joining. Google players also send proof of their account (needed
// for coin rooms); guests send none.
const identity = async (profile) => ({
  token: getToken(),
  name: profile?.name || "Player",
  avatar: profile?.avatar || "😀",
  idToken: await getIdToken(),
});

export const createRoom = async (profile, settings) =>
  rememberRoom(await request("room:create", { ...(await identity(profile)), ...settings }));

export const joinRoom = async (profile, code) =>
  rememberRoom(await request("room:join", { ...(await identity(profile)), code }));

export const joinRandomRoom = async (profile, game = "rummy") =>
  rememberRoom(await request("room:random", { ...(await identity(profile)), game }));

export async function rejoinRoom(code) {
  const reply = await request("room:sync", { token: getToken(), code });
  if (reply.ok) setState({ code: reply.code, seatName: reply.seatName, room: reply.room, error: null });
  else writeStorage(ROOM_KEY, null);
  return reply;
}

export async function leaveRoom() {
  const reply = await request("room:leave", {}, 4000);
  writeStorage(ROOM_KEY, null);
  setState({ code: null, seatName: null, room: null, game: null, error: null, chat: [] });
  return reply;
}

export const addComputerPlayer = () => request("room:addBot");
export const removeComputerPlayer = () => request("room:removeBot");
export const startOnlineGame = () => request("room:start");
export const sendAction = (action) => request("game:action", action);
export const requestNextRound = (roundId) => request("game:next", { roundId });
export const requestNewMatch = () => request("game:again");
export const sendChat = ({ text, emoji }) => request("chat:send", { text, emoji }, 6000);

export function getRoomUrl(code) {
  return `${window.location.origin}${window.location.pathname}?room=${code}`;
}
