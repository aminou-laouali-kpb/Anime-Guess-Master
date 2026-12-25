import { createServer, type IncomingMessage, type Server } from "http";
import { Server as SocketIOServer } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents } from "@workspace/game-protocol";
import app, { allowedOrigins } from "./app";
import { makeOriginCheck } from "./lib/origin";
import { rawConnectionCap } from "./lib/rate-limit";
import { setupGameEngine } from "./lib/engine";

type RawSocket = { request: IncomingMessage; once(event: "close", listener: () => void): unknown };

// Builds the HTTP + Socket.IO server without listening, so tests can start it
// on any port.
export function createGameServer(): { httpServer: Server; io: SocketIOServer<ClientToServerEvents, ServerToClientEvents> } {
  const httpServer = createServer(app);
  const checkOrigin = makeOriginCheck(allowedOrigins);
  const rawCap = rawConnectionCap();

  const io = new SocketIOServer<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    // Same-origin only unless ALLOWED_ORIGINS lists more (see app.ts).
    ...(allowedOrigins.length > 0
      ? { cors: { origin: allowedOrigins, methods: ["GET", "POST"] } }
      : {}),
    // Mount under /api so the shared proxy (which already routes /api → this server)
    // forwards socket.io handshakes and WebSocket upgrades without extra path config.
    path: "/api/socket.io",
    // Game messages are tiny; refuse anything big instead of buffering 1 MB.
    maxHttpBufferSize: 16 * 1024,
    // Browsers on other websites can't open game connections.
    allowRequest: (req, callback) => {
      if (rawCap.isFull(req)) callback("too many connections", false);
      else checkOrigin(req, callback);
    },
    // Real clients introduce themselves as soon as the connection opens.
    connectTimeout: 10_000,
  });
  io.engine.on("connection", (raw: RawSocket) => {
    rawCap.track(raw.request, (release) => raw.once("close", release));
  });

  setupGameEngine(io);
  return { httpServer, io };
}
