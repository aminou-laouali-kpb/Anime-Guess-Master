import { randomBytes } from "crypto";
import type { ClientInfo } from "../client-info";
import { BLOCK_KEY_RE, MAX_BLOCKED, blockKeyOf } from "../moderation";
import { newProfileToken } from "../stats";
import { TOKEN_RE, payloadOf } from "./input";
import { removeFromQueue } from "./matchmaking";
import { leaveRoom } from "./rules";
import { opponentOf } from "./rooms";
import { type Engine, type GameSocket, type Room, type Session, emitToPlayer, socketOf } from "./state";
import { startAwayClock } from "./timers";
import { logger } from "../logger";

// Sessions: a player's identity across sockets (reloads, network blips, tabs).

export function randomId(bytes: number): string {
  return randomBytes(bytes).toString("base64url");
}

const CLOSE_MESSAGES = {
  replaced: "La partie a été ouverte dans un autre onglet.",
  idle: "Déconnecté après un long moment d’inactivité.",
  flood: "Déconnecté : trop d’actions d’un coup.",
};

// Every disconnection decided by the server says why: only an idle client may
// come back by itself.
export function closeSocket(socket: GameSocket, reason: keyof typeof CLOSE_MESSAGES): void {
  socket.emit("session_closed", { reason, message: CLOSE_MESSAGES[reason] });
  socket.disconnect(true);
}

export function endSession(ctx: Engine, session: Session): void {
  if (session.disconnectTimer) clearTimeout(session.disconnectTimer);
  if (session.queueTimer) clearTimeout(session.queueTimer);
  removeFromQueue(ctx, session.token);
  leaveRoom(ctx, session);
  ctx.sessions.delete(session.token);
}

// The player dropped out of a room: keeps their seat for a while and tells the
// opponent. Also called when someone joins a host who is away.
export function holdSeat(ctx: Engine, session: Session, room: Room): void {
  const player = room.players.find((p) => p.token === session.token);
  const opponent = player && opponentOf(room, player);
  const graceMs = startAwayClock(room, player);
  // 0: their disconnection budget is spent, "opponent_left" follows at once.
  if (opponent && graceMs > 0) {
    emitToPlayer(ctx, opponent, "opponent_disconnected", { graceSeconds: Math.ceil(graceMs / 1000) });
  }
  if (session.disconnectTimer) clearTimeout(session.disconnectTimer);
  session.disconnectTimer = setTimeout(() => {
    session.disconnectTimer = null;
    if (session.socketId) return;
    try {
      endSession(ctx, session);
    } catch (err) {
      logger.error({ err }, "Failed to end session");
    }
  }, graceMs);
}

// How many sessions a network holds, counting those whose player is away.
export function sessionsOfNetwork(ctx: Engine, netKey: string): number {
  let count = 0;
  for (const session of ctx.sessions.values()) if (session.netKey === netKey) count += 1;
  return count;
}

// Makes room for a new player of this network: ends its oldest session whose
// player is away and that no other player depends on.
export function evictAwaySession(ctx: Engine, netKey: string): boolean {
  for (const session of ctx.sessions.values()) {
    if (session.netKey !== netKey || session.socketId) continue;
    const room = session.roomCode ? ctx.rooms.get(session.roomCode) : undefined;
    if (room && room.mode !== "bot" && room.phase !== "waiting" && (room.phase !== "ended" || room.pendingForfeit)) continue;
    endSession(ctx, session);
    return true;
  }
  return false;
}

// wasAway: the player had no live connection (a reconnect, not a second tab).
export function attachSession(ctx: Engine, socket: GameSocket): { session: Session; wasAway: boolean } {
  const auth = payloadOf(socket.handshake.auth);
  const token =
    typeof auth["token"] === "string" && TOKEN_RE.test(auth["token"])
      ? auth["token"]
      : null;
  let session = token ? ctx.sessions.get(token) : undefined;
  const wasAway = session !== undefined && session.socketId === null;

  if (session) {
    if (session.disconnectTimer) {
      clearTimeout(session.disconnectTimer);
      session.disconnectTimer = null;
    }
    // The new page shows the home screen: it must not be matched from there. A
    // page that was queueing joins again by itself.
    removeFromQueue(ctx, session.token);
    // Same player opened the game in another tab: the newest tab wins.
    const previous = socketOf(ctx, session);
    session.socketId = socket.id;
    if (previous && previous.id !== socket.id) {
      closeSocket(previous, "replaced");
    }
  } else {
    session = {
      token: randomId(24),
      playerId: randomId(12),
      profileToken: "",
      ip: "",
      client: socket.data.client as ClientInfo,
      netKey: "",
      blockKey: "",
      blocked: new Set(),
      verifiedOnly: false,
      reportsSent: 0,
      name: "Joueur",
      socketId: socket.id,
      roomCode: null,
      disconnectTimer: null,
      queueTimer: null,
      lastReactionAt: 0,
    };
    ctx.sessions.set(session.token, session);
  }

  // Long-lived profile for stats, kept by the browser across sessions.
  const profile = auth["profile"];
  session.profileToken =
    typeof profile === "string" && TOKEN_RE.test(profile) ? profile : newProfileToken();
  session.ip = (socket.data.ip as string | undefined) ?? "unknown";
  session.client = socket.data.client as ClientInfo;
  session.netKey = socket.data.netKey as string;
  session.blockKey = blockKeyOf(session.profileToken);
  // The app keeps its block list and sends it back on every connection.
  if (Array.isArray(auth["blocked"])) {
    session.blocked = new Set(
      auth["blocked"]
        .filter((k): k is string => typeof k === "string" && BLOCK_KEY_RE.test(k))
        .slice(0, MAX_BLOCKED),
    );
  }
  if (typeof auth["verifiedOnly"] === "boolean") session.verifiedOnly = auth["verifiedOnly"];

  return { session, wasAway };
}
