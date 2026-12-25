import type { Server, Socket } from "socket.io";
import type {
  BoardCharacter,
  ClientToServerEvents,
  GameOverReason,
  LogEntry,
  RatingUpdate,
  RoomMode,
  RoomPhase,
  ServerToClientEvents,
} from "@workspace/game-protocol";
import type { BotLevel } from "../bot";
import type { ClientInfo } from "../client-info";
import { SHUTDOWN_MESSAGE } from "./config";

// ─── Types ────────────────────────────────────────────────────────────────────

// A character as stored in characters.json. Clients get a BoardCharacter: the
// same fields, with the portrait URL resolved by the server.
export type Character = Omit<BoardCharacter, "imageUrl"> & {
  image?: string; // optional manual override for the portrait URL
};

export type CharacterWithImage = BoardCharacter;

export interface Player {
  id: string; // public id, safe to share with the opponent
  token: string; // secret session token, never sent to anyone but its owner
  profileToken: string; // secret, long-lived: links results to stats
  ip: string;
  client: ClientInfo["kind"];
  deviceKey: string | null; // hashed install id (mobile app), memory only
  isBot: boolean;
  name: string;
  selectedCharacterId: string | null;
  eliminatedIds: string[];
  lives: number;
  isReady: boolean;
  // Time spent disconnected during this game (see DISCONNECT_BUDGET_MS), and
  // when the current disconnection started (null while connected).
  awayMs: number;
  awaySince: number | null;
  // Time spent on this player's own turns this game (thinking before a move,
  // answering a free question), used to break a tie after the last chance.
  // It keeps counting while this player is disconnected: the board can still be
  // studied, so dropping out must not give free thinking time. While only the
  // opponent is away it stops: the player here is told to wait.
  turnMs: number;
}

export interface Room {
  code: string;
  phase: RoomPhase;
  mode: RoomMode; // only quick-play games count for the leaderboard
  round: number; // 1 for the first game, +1 per rematch (rematches are never ranked)
  botLevel: BotLevel | null;
  botTimer: NodeJS.Timeout | null;
  botKey: string | null; // state the pending bot move was planned for
  characterIds: string[]; // this game's board, a random subset of all characters
  players: Player[];
  currentTurnPlayerId: string | null;
  log: LogEntry[];
  pendingQuestion: string | null;
  pendingAskerId: string | null;
  winnerId: string | null;
  gameOverReason: GameOverReason | null;
  rematchRequestedBy: string | null;
  // The player who got the first turn. Moving first is an edge (they find the
  // character one turn earlier), so their correct guess doesn't end the game
  // outright: see lastChanceFor.
  firstPlayerId: string | null;
  // The second player's one final guess after the first player guessed right.
  lastChanceFor: string | null;
  timer: NodeJS.Timeout | null;
  timerKey: string | null;
  timerDeadline: number | null;
  timerPlayerId: string | null; // who must act before the deadline (null = both)
  // Time left on a clock paused by a disconnect, so a reconnect resumes it
  // instead of granting a fresh full clock (which allowed stalling forever).
  pausedTimerKey: string | null;
  pausedTimerMs: number;
  // Whose turn time (turnMs) is running, and since when. Unlike the turn
  // clock, it doesn't stop when that player disconnects.
  thinkingPlayerId: string | null;
  thinkingSince: number | null;
  // Kept for the end screen, so a reload shows the same result.
  turnMs: Record<string, number> | null; // only when a tie was broken
  ratingUpdates: Record<string, RatingUpdate>; // by player id
  startedAt: number; // when the first turn began
  // A player left while the other was disconnected: who forfeited is only
  // known once the other one comes back or not (see settleForfeit).
  pendingForfeit: { leaver: Player; onPurpose: boolean } | null;
  // The opponent who left, so the remaining player can still report or block them.
  departed: Player | null;
  // Free questions sent in this room, kept across rematches, timeouts and
  // departures: the evidence joined to a report (see safety.ts).
  freeQuestions: { askerId: string; question: string }[];
  // Rewarded videos against the computer (see bot-rewards.ts).
  extraLifeWanted: boolean; // the client can show the offer
  extraLifePending: boolean; // last life lost, waiting for the player's choice
  extraLivesUsed: number;
  hintsUsed: number;
  rewardInFlight: boolean;
  adPause: NodeJS.Timeout | null; // clocks stopped while a video plays
  adPauses: number;
}

// A session outlives a single socket so a player can reload the page or lose
// the network for a moment without forfeiting the game.
export interface Session {
  token: string;
  playerId: string;
  profileToken: string;
  ip: string;
  client: ClientInfo;
  netKey: string; // "web:<network>" or "mobile:<network>", see connectionGate
  // Public key other players use to block this profile (see moderation.ts).
  blockKey: string;
  // Profiles this player blocked: never matched together again.
  blocked: Set<string>;
  // Refuses free (unverified) questions from opponents (default for minors in the app).
  verifiedOnly: boolean;
  reportsSent: number;
  name: string;
  socketId: string | null;
  roomCode: string | null;
  disconnectTimer: NodeJS.Timeout | null;
  queueTimer: NodeJS.Timeout | null; // end of a delay before being matched
  lastReactionAt: number;
}

// The wire contract lives in @workspace/game-protocol, so every emit and
// handler is checked against it.
export type GameServer = Server<ClientToServerEvents, ServerToClientEvents>;
export type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

// ─── State ─────────────────────────────────────────────────────────────────────

// Process-wide: every Socket.IO server set up in this process shares the same
// games (the tests rely on it to inspect state across servers).
const rooms = new Map<string, Room>();
const sessions = new Map<string, Session>(); // token → session
const matchmakingQueue: string[] = []; // tokens

// Cleared when the process is asked to stop (see index.ts): no new game
// starts, so nobody begins a match that is about to be cut off.
const lifecycle = { acceptingGames: true };

// Everything the engine functions work on, passed explicitly instead of being
// captured by one big closure.
export interface Engine {
  io: GameServer;
  rooms: Map<string, Room>;
  sessions: Map<string, Session>;
  queue: string[];
  lifecycle: { acceptingGames: boolean };
  // Caps how many sockets one network (IPv4 address or IPv6 /64, see
  // networkKey) can hold: "web:<network>" and "mobile:<network>" are counted
  // apart. One count per Socket.IO server.
  connectionsPerNetwork: Map<string, number>;
  connectionsPerProfile: Map<string, number>; // mobile app only
  // Quick games left right after the match, by network (see matchmaking.ts).
  earlyExits: Map<string, number[]>;
  // Ranked games of the last 24 h by pair of networks (see ranking.ts).
  rankedPairs: Map<string, number[]>;
}

export function createEngine(io: GameServer): Engine {
  return {
    io,
    rooms,
    sessions,
    queue: matchmakingQueue,
    lifecycle,
    connectionsPerNetwork: new Map(),
    connectionsPerProfile: new Map(),
    earlyExits: new Map(),
    rankedPairs: new Map(),
  };
}

// First step of a graceful shutdown: refuse new games and warn everyone
// connected. index.ts then closes the server.
export function beginShutdown(io: GameServer): void {
  lifecycle.acceptingGames = false;
  matchmakingQueue.length = 0;
  io.emit("error", { message: SHUTDOWN_MESSAGE });
}

// ─── Session/socket lookups ────────────────────────────────────────────────────

export function socketOf(ctx: Engine, session: Session | undefined): GameSocket | undefined {
  return session?.socketId ? ctx.io.sockets.sockets.get(session.socketId) : undefined;
}

export function emitToPlayer<E extends keyof ServerToClientEvents>(
  ctx: Engine,
  player: Player,
  event: E,
  ...args: Parameters<ServerToClientEvents[E]>
): void {
  socketOf(ctx, ctx.sessions.get(player.token))?.emit(event, ...args);
}

// For the end of a game: a player who already left doesn't want its result.
export function isInRoom(ctx: Engine, room: Room, player: Player): boolean {
  return ctx.sessions.get(player.token)?.roomCode === room.code;
}

export function roomOf(ctx: Engine, session: Session): Room | undefined {
  if (!session.roomCode) return undefined;
  const room = ctx.rooms.get(session.roomCode);
  if (!room) session.roomCode = null;
  return room;
}

export function isPlayerConnected(ctx: Engine, player: Player): boolean {
  return player.isBot || ctx.sessions.get(player.token)?.socketId != null;
}
