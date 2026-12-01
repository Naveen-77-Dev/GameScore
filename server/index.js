// GameScore Rummy online server.
//   PORT             port to listen on (default 3001)
//   ALLOWED_ORIGINS  comma-separated list of sites allowed to connect,
//                    e.g. https://naveen-77-dev.github.io  (default: any)
//   TURN_SECONDS     seconds a player has for each turn (default 60)

import http from "node:http";
import { Server } from "socket.io";
import { createRoomServer } from "./rooms.js";

const PORT = Number(process.env.PORT || 3001);
const origins = (process.env.ALLOWED_ORIGINS || "*")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);

let stats = () => ({});

const httpServer = http.createServer((request, response) => {
  if (request.url === "/health") {
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ ok: true, ...stats() }));
    return;
  }
  response.writeHead(200, { "Content-Type": "text/plain" });
  response.end("GameScore Rummy server is running.");
});

const io = new Server(httpServer, {
  cors: { origin: origins.includes("*") ? "*" : origins },
  pingInterval: 10000,
  pingTimeout: 8000,
  maxHttpBufferSize: 64 * 1024,
});

stats = createRoomServer(io).stats;

httpServer.listen(PORT, () => {
  console.log(`GameScore Rummy server listening on port ${PORT}`);
});

const shutdown = () => {
  io.close();
  httpServer.close(() => process.exit(0));
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
