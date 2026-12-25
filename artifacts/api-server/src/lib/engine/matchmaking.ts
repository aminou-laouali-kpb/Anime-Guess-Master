import {
  EARLY_EXITS_ALLOWED,
  EARLY_EXIT_DELAY_MS,
  EARLY_EXIT_WINDOW_MS,
  MAX_EARLY_EXIT_DELAY_MS,
} from "./config";
import { networkKey } from "../rate-limit";
import { addToRoom, createRoom, dealBoard, emitRoomJoined, generateCode } from "./rooms";
import { blockedBetween } from "./safety";
import type { Engine, Player, Session } from "./state";
import { updateTimer } from "./timers";

// Quick-play queue: the first player waits, the next one starts a game with them.

export function removeFromQueue(ctx: Engine, token: string): void {
  const idx = ctx.queue.indexOf(token);
  if (idx !== -1) ctx.queue.splice(idx, 1);
}

// Without this, one client that always waits in the queue and leaves as soon
// as it is matched catches every honest player, at no cost.
export function recordEarlyExit(ctx: Engine, player: Player): void {
  const since = Date.now() - EARLY_EXIT_WINDOW_MS;
  for (const [key, times] of ctx.earlyExits) if (times.at(-1)! < since) ctx.earlyExits.delete(key);
  const key = `${player.client}:${networkKey(player.ip)}`;
  ctx.earlyExits.set(key, [...(ctx.earlyExits.get(key) ?? []).filter((t) => t >= since), Date.now()]);
}

// How long this network still has to wait before being matched (0: not at all).
function matchDelay(ctx: Engine, session: Session): number {
  const since = Date.now() - EARLY_EXIT_WINDOW_MS;
  const exits = (ctx.earlyExits.get(session.netKey) ?? []).filter((t) => t >= since);
  const extra = exits.length - EARLY_EXITS_ALLOWED[session.client.kind];
  if (extra <= 0) return 0;
  const delay = Math.min(MAX_EARLY_EXIT_DELAY_MS, EARLY_EXIT_DELAY_MS * 2 ** (extra - 1));
  return Math.max(0, exits.at(-1)! + delay - Date.now());
}

// Tries again once the delay is over: the player just sees a longer search.
function retryAfter(ctx: Engine, session: Session, delay: number): void {
  if (session.queueTimer) return; // checks the delay again when it fires
  session.queueTimer = setTimeout(() => {
    session.queueTimer = null;
    if (ctx.queue.includes(session.token) && session.socketId) tryMatch(ctx, session);
  }, delay + 1);
  session.queueTimer.unref();
}

// Takes the first compatible player out of the queue.
function findPartner(ctx: Engine, session: Session): Session | undefined {
  for (let i = 0; i < ctx.queue.length; ) {
    const candidate = ctx.sessions.get(ctx.queue[i]!);
    // Skip anyone who disconnected while waiting.
    if (!candidate?.socketId) {
      ctx.queue.splice(i, 1);
      continue;
    }
    const delay = matchDelay(ctx, candidate);
    // The delay may have started while they were already waiting.
    if (delay > 0) retryAfter(ctx, candidate, delay);
    // Never pair two players when one blocked the other (that one stays queued).
    if (candidate === session || blockedBetween(candidate, session) || delay > 0) {
      i += 1;
      continue;
    }
    ctx.queue.splice(i, 1);
    return candidate;
  }
  return undefined;
}

// Starts a game with whoever waits, unless this player is delayed.
function tryMatch(ctx: Engine, session: Session): boolean {
  const delay = matchDelay(ctx, session);
  if (delay > 0) {
    retryAfter(ctx, session, delay);
    return false;
  }

  const waiting = findPartner(ctx, session);
  if (!waiting) return false;
  removeFromQueue(ctx, session.token);

  const room = createRoom(generateCode(ctx), "quick");
  ctx.rooms.set(room.code, room);
  addToRoom(ctx, room, waiting);
  addToRoom(ctx, room, session);
  room.phase = "selection";
  room.characterIds = dealBoard(room);
  emitRoomJoined(ctx, room);
  updateTimer(ctx, room);
  return true;
}

// Pairs the player with whoever waits, or queues them. Returns their queue
// position when they wait, null when a game started.
export function joinQueue(ctx: Engine, session: Session): number | null {
  if (!ctx.queue.includes(session.token)) {
    if (tryMatch(ctx, session)) return null;
    ctx.queue.push(session.token);
  }
  return ctx.queue.indexOf(session.token) + 1;
}
