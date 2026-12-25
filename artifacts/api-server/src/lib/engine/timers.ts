import type { LogEntry } from "@workspace/game-protocol";
import { logger } from "../logger";
import { driveBot } from "./bot-driver";
import {
  ANSWER_TIME_MS,
  DISCONNECT_BUDGET_MS,
  EXTRA_LIFE_TIME_MS,
  RECONNECT_GRACE_MS,
  SELECTION_TIME_MS,
  TURN_TIME_MS,
  WAITING_GRACE_MS,
} from "./config";
import { opponentOf, pickRandomCharacterId, timerPayload } from "./rooms";
import { endGame, maybeStartGame, outOfLives } from "./rules";
import { type Engine, type Player, type Room, emitToPlayer, isPlayerConnected } from "./state";

// Selection/turn/answer clocks, and the disconnection budget that keeps a
// player from stalling a game by dropping out.

// Adds the time the acting player has spent since the last count to their
// turn total (used by the tiebreak), and restarts the count from now.
export function chargeTurnTime(room: Room): void {
  if (room.thinkingSince === null) return;
  const player = room.players.find((p) => p.id === room.thinkingPlayerId);
  if (player) player.turnMs += Date.now() - room.thinkingSince;
  room.thinkingSince = Date.now();
}

// Who has to move, whether or not both players are connected.
function playerToAct(room: Room): string | null {
  if (room.phase !== "playing" || room.players.length < 2 || room.extraLifePending) return null;
  if (!room.pendingQuestion) return room.currentTurnPlayerId;
  return room.players.find((p) => p.id !== room.pendingAskerId)?.id ?? null;
}

export function clearTimer(room: Room): void {
  if (room.timer) clearTimeout(room.timer);
  room.timer = null;
  room.timerKey = null;
  room.timerDeadline = null;
  room.timerPlayerId = null;
}

// Works out who has to act next and (re)arms the deadline. Call it after
// every state change. The clock pauses while a player is disconnected and
// resumes with the time that was left when they come back.
export function updateTimer(ctx: Engine, room: Room): void {
  let key: string | null = null;
  let duration = 0;
  const actingPlayerId = playerToAct(room);

  const everyoneHere = !room.adPause && room.players.length === 2 && room.players.every((p) => isPlayerConnected(ctx, p));
  if (everyoneHere && room.phase === "selection") {
    key = `selection:${room.characterIds[0]}`; // unique per board (rematches)
    duration = SELECTION_TIME_MS;
  } else if (everyoneHere && room.phase === "playing" && room.extraLifePending) {
    key = `extra-life:${room.log.length}`;
    duration = EXTRA_LIFE_TIME_MS;
  } else if (everyoneHere && room.phase === "playing" && room.pendingQuestion) {
    key = `answer:${actingPlayerId}:${room.log.length}`;
    duration = ANSWER_TIME_MS;
  } else if (everyoneHere && room.phase === "playing") {
    key = `turn:${actingPlayerId}:${room.log.length}`;
    duration = TURN_TIME_MS;
  }

  // Same step still running (e.g. a tab takeover): keep the current deadline.
  if (key !== null && key === room.timerKey && room.timer) {
    driveBot(ctx, room);
    return;
  }
  const hadTimer = room.timerKey !== null;
  // The step changed (or the clock paused): the time so far counts for the
  // player who had to act, then the count goes on for whoever acts now.
  chargeTurnTime(room);
  // It also goes on while that player is away (cutting the connection must not
  // give free time), but not while they are here, waiting for the other one.
  const acting = room.players.find((p) => p.id === actingPlayerId);
  const waitsForOpponent = !everyoneHere && acting !== undefined && isPlayerConnected(ctx, acting);
  room.thinkingPlayerId = actingPlayerId;
  room.thinkingSince = acting && !waitsForOpponent ? Date.now() : null;
  if (key === null && room.timer && room.timerKey && room.timerDeadline !== null) {
    room.pausedTimerKey = room.timerKey;
    room.pausedTimerMs = Math.max(0, room.timerDeadline - Date.now());
  }
  clearTimer(room);

  if (key !== null) {
    if (key === room.pausedTimerKey) duration = room.pausedTimerMs;
    room.pausedTimerKey = null;
    room.timerKey = key;
    room.timerDeadline = Date.now() + duration;
    room.timerPlayerId = actingPlayerId;
    room.timer = setTimeout(() => {
      try {
        onTimeout(ctx, room);
      } catch (err) {
        logger.error({ err }, "Turn timeout handler failed");
      }
    }, duration);
  }

  if (key !== null || hadTimer) ctx.io.to(room.code).emit("timer", timerPayload(room));
  driveBot(ctx, room);
}

function onTimeout(ctx: Engine, room: Room): void {
  room.timer = null;
  if (!ctx.rooms.has(room.code)) return;

  if (room.phase === "selection") {
    // Pick a random character for whoever didn't choose in time.
    for (const player of room.players.filter((p) => !p.isReady)) {
      player.selectedCharacterId = pickRandomCharacterId(room);
      player.isReady = true;
      emitToPlayer(ctx, player, "character_assigned", { characterId: player.selectedCharacterId });
      const opponent = opponentOf(room, player);
      if (opponent) emitToPlayer(ctx, opponent, "opponent_ready");
    }
    maybeStartGame(ctx, room);
    updateTimer(ctx, room);
    return;
  }

  if (room.phase !== "playing") return;

  // No video watched in time: the last life lost ends the game after all.
  if (room.extraLifePending) {
    room.extraLifePending = false;
    endGame(ctx, room, room.players.find((p) => p.isBot)?.id ?? null, "out_of_lives");
    return;
  }

  // Out of time on the last-chance guess: the first player's win stands.
  if (room.lastChanceFor && room.firstPlayerId) {
    const entry: LogEntry = { type: "timeout", playerId: room.lastChanceFor };
    room.log.push(entry);
    endGame(ctx, room, room.firstPlayerId, "correct_guess", entry);
    return;
  }

  // Stalling costs a life, like a wrong guess.
  const answering = room.pendingQuestion !== null;
  const staller = room.players.find((p) => p.id === room.timerPlayerId);
  const opponent = staller && opponentOf(room, staller);
  if (!staller || !opponent) return;

  staller.lives -= 1;
  // A silent answerer drops the question and the asker keeps the turn;
  // a silent turn holder passes the turn. Either way the opponent plays.
  room.pendingQuestion = null;
  room.pendingAskerId = null;
  room.currentTurnPlayerId = opponent.id;
  const entry: LogEntry = { type: "timeout", playerId: staller.id };
  room.log.push(entry);

  const announce = () =>
    ctx.io.to(room.code).emit("turn_timeout", {
      playerId: staller.id,
      lives: staller.lives,
      currentTurnPlayerId: opponent.id,
      while: answering ? "answering" : "playing",
    });
  if (staller.lives <= 0) {
    outOfLives(ctx, room, staller, opponent, entry, announce);
    return;
  }
  announce();
  updateTimer(ctx, room);
}

// A player dropped out: starts counting their absence and returns how long
// their seat is kept. Keep the seat for a while so a reload or a network blip
// isn't a forfeit, within what is left of this game's disconnection budget.
export function startAwayClock(room: Room, player: Player | undefined): number {
  if (room.phase === "waiting") return WAITING_GRACE_MS; // nobody is kept waiting
  let graceMs = RECONNECT_GRACE_MS;
  if (player && (room.phase === "selection" || room.phase === "playing")) {
    player.awaySince = Date.now();
    graceMs = Math.min(graceMs, Math.max(0, DISCONNECT_BUDGET_MS - player.awayMs));
  }
  return graceMs;
}

// The player is back: charge the time they were away to their budget.
export function stopAwayClock(player: Player): void {
  if (player.awaySince !== null) {
    player.awayMs += Date.now() - player.awaySince;
    player.awaySince = null;
  }
}
