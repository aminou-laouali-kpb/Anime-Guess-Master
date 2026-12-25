import { isIPv4 } from "net";
import type { GameOverReason, LogEntry, VerifiableAttribute } from "@workspace/game-protocol";
import { logger } from "../logger";
import { type GameShards, creditBotGame } from "../monetisation/ledger";
import { networkKey } from "../rate-limit";
import { recordGame, statsEnabled } from "../stats";
import { botReact, cancelBot } from "./bot-driver";
import { canOfferExtraLife } from "./bot-rewards";
import { EXTRA_LIFE_TIME_MS, MAX_LIVES, MIN_MOVES_FOR_RANKED_FORFEIT, TIEBREAK_MIN_GAP_MS } from "./config";
import { characterById } from "./casts";
import { boardOf, dealBoard, opponentOf, publicPlayers } from "./rooms";
import { type Engine, type Player, type Room, type Session, emitToPlayer, roomOf, socketOf } from "./state";
import { chargeTurnTime, clearTimer, updateTimer } from "./timers";

// Game actions shared by human players (socket handlers) and the bot, and how
// a game ends and gets recorded.

// Endings where both players found the character (see breakTie).
const TIE_REASONS = new Set<GameOverReason>(["draw", "tiebreak_lives", "tiebreak_time"]);

function movesBy(room: Room, player: Player): number {
  return room.log.filter(
    (e) => (e.type === "qna" && e.askerId === player.id) || (e.type === "guess" && e.guesserId === player.id),
  ).length;
}

function hadRealPlay(room: Room, a: Player, b: Player): boolean {
  return movesBy(room, a) >= MIN_MOVES_FOR_RANKED_FORFEIT && movesBy(room, b) >= MIN_MOVES_FOR_RANKED_FORFEIT;
}

export function maybeStartGame(ctx: Engine, room: Room): void {
  if (room.players.length !== 2 || !room.players.every((p) => p.isReady)) return;

  room.phase = "playing";
  const firstIdx = Math.floor(Math.random() * 2);
  room.currentTurnPlayerId = room.players[firstIdx]!.id;
  room.firstPlayerId = room.currentTurnPlayerId;
  room.lastChanceFor = null;

  ctx.io.to(room.code).emit("game_start", {
    currentTurnPlayerId: room.currentTurnPlayerId,
    players: publicPlayers(room),
  });
}

// Saves the result for stats and tells each player how their rating moved.
function reportResult(ctx: Engine, room: Room, winner: Player, loser: Player, reason: string, draw = false): void {
  if (!statsEnabled) return;
  const sendShards = (player: Player, shards: GameShards | null) => {
    if (shards) emitToPlayer(ctx, player, "shards_earned", shards);
  };
  if (room.mode === "bot") {
    const human = winner.isBot ? loser : winner;
    if (movesBy(room, human) === 0) return; // waiting for the clock isn't playing
    creditBotGame(human.profileToken)
      .then((shards) => sendShards(human, shards))
      .catch((err) => logger.error({ err }, "Failed to credit a game against the computer"));
    return;
  }
  // Two players on the same network (same IPv4 address or IPv6 /64) could
  // be one person farming wins, and endless rematches between two accounts
  // would farm Elo too. A forfeit only moves the rating once the game was
  // really played: otherwise an alt account could queue, meet its main and
  // quit at once, again and again.
  //
  // Mobile carriers put many subscribers behind one IPv4 address (CGNAT): two
  // players of the mobile app on the same IPv4 may still be ranked, under the
  // stricter conditions checked in recordGame (established profiles, daily
  // cap). Not on the same IPv6 /64, which is one subscriber. The same install
  // on both sides is never ranked.
  const network = networkKey(winner.ip);
  const sameNetwork = network === networkKey(loser.ip);
  const sharedNetwork =
    sameNetwork && isIPv4(network) && winner.client === "mobile" && loser.client === "mobile";
  const sameDevice = winner.deviceKey !== null && winner.deviceKey === loser.deviceKey;
  const ranked =
    room.mode === "quick" &&
    room.round === 1 &&
    !sameDevice &&
    (!sameNetwork || sharedNetwork) &&
    (reason !== "forfeit" || hadRealPlay(room, winner, loser));
  recordGame({
    winner: { profileToken: winner.profileToken, name: winner.name },
    loser: { profileToken: loser.profileToken, name: loser.name },
    ranked,
    sharedNetwork,
    mode: room.mode,
    reason,
    draw,
    // Leaving earns nothing, and the other player only if the game was played.
    earnsShards: {
      winner: !sameDevice && (reason !== "forfeit" || hadRealPlay(room, winner, loser)),
      loser: !sameDevice && reason !== "forfeit",
    },
  })
    .then((result) => {
      if (!result) return;
      emitToPlayer(ctx, winner, "rating_update", result.winner);
      emitToPlayer(ctx, loser, "rating_update", result.loser);
      sendShards(winner, result.shards.winner);
      sendShards(loser, result.shards.loser);
    })
    .catch((err) => logger.error({ err }, "Failed to record game result"));
}

// Each player gets their own game_over so "opponentCharacterId" is always
// the *other* player's character.
export function endGame(ctx: Engine, room: Room, winnerId: string | null, reason: GameOverReason): void {
  room.phase = "ended";
  clearAdPause(room);
  room.lastChanceFor = null;
  room.winnerId = winnerId;
  room.gameOverReason = reason;
  room.pendingQuestion = null;
  room.pendingAskerId = null;
  room.rematchRequestedBy = null;
  updateTimer(ctx, room);

  for (const player of room.players) {
    emitToPlayer(ctx, player, "game_over", {
      winnerId,
      reason,
      opponentCharacterId: opponentOf(room, player)?.selectedCharacterId ?? null,
      ...(TIE_REASONS.has(reason)
        ? { turnMs: Object.fromEntries(room.players.map((p) => [p.id, Math.round(p.turnMs)])) }
        : {}),
    });
  }

  if (winnerId === null) {
    const [a, b] = room.players;
    if (a && b) reportResult(ctx, room, a, b, reason, true);
    botReact(ctx, room, "😮", 0.9);
    return;
  }
  const winner = room.players.find((p) => p.id === winnerId);
  const loser = winner && opponentOf(room, winner);
  if (winner && loser) reportResult(ctx, room, winner, loser, reason);
  botReact(ctx, room, winner?.isBot ? "🔥" : "👏", 0.9);
}

// A player lost their last life. Against the computer, the app may offer to
// continue: the game then waits for the player's choice.
export function outOfLives(ctx: Engine, room: Room, loser: Player, opponent: Player, announce: () => void): void {
  if (!canOfferExtraLife(room, loser)) {
    endGame(ctx, room, opponent.id, "out_of_lives");
    return;
  }
  room.currentTurnPlayerId = opponent.id;
  room.extraLifePending = true;
  announce();
  emitToPlayer(ctx, loser, "extra_life_offer", { seconds: EXTRA_LIFE_TIME_MS / 1000 });
  updateTimer(ctx, room);
}

function clearAdPause(room: Room): void {
  if (room.adPause) clearTimeout(room.adPause);
  room.adPause = null;
}

// Removes the player for good and tells the opponent, whatever the phase.
export function leaveRoom(ctx: Engine, session: Session): void {
  const room = roomOf(ctx, session);
  session.roomCode = null;
  if (!room) return;

  socketOf(ctx, session)?.leave(room.code);
  const leaver = room.players.find((p) => p.token === session.token);
  room.players = room.players.filter((p) => p.token !== session.token);
  if (leaver) room.departed = leaver;

  const remaining = room.players[0];
  if (!remaining || remaining.isBot) {
    clearAdPause(room);
    clearTimer(room);
    cancelBot(room);
    ctx.rooms.delete(room.code);
    return;
  }

  // Quitting mid-game (or never coming back) counts as a loss.
  if (room.phase === "playing" && leaver) {
    reportResult(ctx, room, remaining, leaver, "forfeit");
  }

  if (room.phase !== "ended") {
    room.phase = "ended";
    room.winnerId = remaining.id;
    room.gameOverReason = "opponent_left";
    room.pendingQuestion = null;
    room.pendingAskerId = null;
  }
  room.rematchRequestedBy = null;
  updateTimer(ctx, room);
  emitToPlayer(ctx, remaining, "opponent_left");
}

export function selectCharacter(ctx: Engine, room: Room, player: Player, characterId: string): void {
  player.selectedCharacterId = characterId;
  player.isReady = true;
  // Tell the other player this player is ready (without revealing the character)
  const opponent = opponentOf(room, player);
  if (opponent) emitToPlayer(ctx, opponent, "opponent_ready");
  maybeStartGame(ctx, room);
  updateTimer(ctx, room);
}

export function askVerified(
  ctx: Engine,
  room: Room,
  player: Player,
  attribute: VerifiableAttribute,
  value: string,
): void {
  if (room.lastChanceFor) return; // the final guess can only be a guess
  const opponent = opponentOf(room, player);
  const secret = characterById(opponent?.selectedCharacterId);
  if (!opponent || !secret) return;

  const entry: LogEntry = {
    type: "qna",
    question: null,
    verified: true,
    attribute,
    value,
    answer: secret[attribute].toLowerCase() === value.toLowerCase() ? "yes" : "no",
    askerId: player.id,
  };
  room.log.push(entry);
  room.currentTurnPlayerId = opponent.id;
  ctx.io.to(room.code).emit("question_answered", {
    ...entry,
    currentTurnPlayerId: room.currentTurnPlayerId,
  });
  updateTimer(ctx, room);
}

function startLastChance(ctx: Engine, room: Room, guesser: Player): void {
  room.lastChanceFor = guesser.id;
  room.currentTurnPlayerId = guesser.id;
  room.pendingQuestion = null;
  room.pendingAskerId = null;
  ctx.io.to(room.code).emit("last_chance", { playerId: guesser.id });
  updateTimer(ctx, room);
}

// Both players found the character, each in the same number of turns. Fewer
// lives lost wins; then less time spent on one's own turns (by a clear margin);
// otherwise it's a draw. Questions asked can't decide it: every turn is either
// a question or a lost life, so with equal lives the counts are equal too.
export function breakTie(a: Player, b: Player): { winnerId: string | null; reason: GameOverReason } {
  if (a.lives !== b.lives) {
    return { winnerId: a.lives > b.lives ? a.id : b.id, reason: "tiebreak_lives" };
  }
  if (Math.abs(a.turnMs - b.turnMs) >= TIEBREAK_MIN_GAP_MS) {
    return { winnerId: a.turnMs < b.turnMs ? a.id : b.id, reason: "tiebreak_time" };
  }
  return { winnerId: null, reason: "draw" };
}

export function makeGuess(ctx: Engine, room: Room, player: Player, characterId: string): void {
  const opponent = opponentOf(room, player);
  if (!opponent) return;

  const correct = opponent.selectedCharacterId === characterId;

  // The second player's final guess settles it: if they find the character
  // too, the tiebreak decides; otherwise the first player's win stands.
  if (room.lastChanceFor === player.id) {
    if (!correct) {
      endGame(ctx, room, opponent.id, "correct_guess");
      return;
    }
    chargeTurnTime(room); // count this final turn before comparing
    const { winnerId, reason } = breakTie(opponent, player);
    endGame(ctx, room, winnerId, reason);
    return;
  }

  if (correct) {
    // The first player moved first, so they got there a turn earlier: give
    // the other player one last guess before declaring the win.
    if (player.id === room.firstPlayerId) {
      startLastChance(ctx, room, opponent);
      return;
    }
    endGame(ctx, room, player.id, "correct_guess");
    return;
  }

  player.lives -= 1;
  room.log.push({ type: "guess", guesserId: player.id, guessedCharacterId: characterId });
  botReact(ctx, room, player.isBot ? "😅" : "😮");

  const announce = () =>
    ctx.io.to(room.code).emit("wrong_guess", {
      guesserId: player.id,
      guessedCharacterId: characterId,
      lives: player.lives,
      currentTurnPlayerId: opponent.id,
    });
  if (player.lives <= 0) {
    outOfLives(ctx, room, player, opponent, announce);
    return;
  }

  room.currentTurnPlayerId = opponent.id;
  announce();
  updateTimer(ctx, room);
}

export function startRematch(ctx: Engine, room: Room): void {
  room.phase = "selection";
  room.round += 1;
  room.characterIds = dealBoard(room); // fresh board for the rematch
  room.log = [];
  room.pendingQuestion = null;
  room.pendingAskerId = null;
  room.winnerId = null;
  room.gameOverReason = null;
  room.firstPlayerId = null;
  room.lastChanceFor = null;
  room.rematchRequestedBy = null;
  room.currentTurnPlayerId = null;
  room.extraLifePending = false;
  room.extraLivesUsed = 0;
  room.hintsUsed = 0;
  room.adPauses = 0;
  for (const p of room.players) {
    p.selectedCharacterId = null;
    p.eliminatedIds = [];
    p.lives = MAX_LIVES;
    p.isReady = false;
    p.awayMs = 0; // a fresh disconnection budget for the new game
    p.turnMs = 0;
  }

  ctx.io.to(room.code).emit("rematch_started", {
    code: room.code,
    phase: room.phase,
    players: publicPlayers(room),
    characters: boardOf(room),
    mode: room.mode,
  });
  updateTimer(ctx, room);
}
