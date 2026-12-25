// Pure state transitions of a game, one action per server event (plus a few
// local ones). No side effects here: toasts, socket emits and localStorage
// stay in GameContext. Anything impure (log entry ids, the local clock) is
// computed by the caller and passed in the action, so this is easy to test.
import type { Character } from "@workspace/api-client-react";
import type {
  GameLogEntry,
  GameOverReason,
  GamePhase,
  LogEntry,
  MyStatsPayload,
  PlayerState,
  QnaPayload,
  RatingUpdate,
  RoomMode,
  RoomSnapshot,
  TimerPayload,
} from "../lib/socket";

// Deadline converted to the local clock so client/server clock skew doesn't matter.
export interface TurnTimer {
  actingPlayerId: string | null;
  deadline: number;
}

export function toTurnTimer({ actingPlayerId, msLeft }: TimerPayload, now: number): TurnTimer | null {
  return msLeft === null ? null : { actingPlayerId, deadline: now + msLeft };
}

export interface GameState {
  phase: GamePhase;
  roomCode: string | null;
  roomMode: RoomMode | null;
  queuePosition: number | null;
  players: PlayerState[];
  characters: Character[];
  myPlayerId: string | null;
  myCharacterId: string | null; // For playing phase (secret selection)
  myEliminatedIds: string[]; // Restored from the server after a reconnect
  opponentReady: boolean;
  opponentConnected: boolean;
  opponentLeft: boolean;
  currentTurnId: string | null;
  pendingQuestion: string | null; // A question I need to answer
  awaitingAnswerFor: string | null; // A question I asked, waiting for answer
  gameLog: GameLogEntry[];
  winnerId: string | null;
  gameOverReason: GameOverReason | null;
  // When both players found the character: time each spent on their own turns
  // (ms, by player id), which can decide the tiebreak.
  turnMs: Record<string, number> | null;
  lastChanceFor: string | null;
  lastGuessId: string | null; // the character I guessed last
  revealedOpponentCharacterId: string | null;
  rematchRequestedBy: string | null;
  // On the end screen, once the opponent may no longer be among the players.
  opponentName: string | null;
  timer: TurnTimer | null;
  myStats: MyStatsPayload | null;
  ratingUpdate: RatingUpdate | null; // result of the game that just ended
  isConnected: boolean;
  hasConnectedOnce: boolean;
  connectionReplaced: boolean; // the server closed our connection: a reload is needed
  closedMessage: string | null; // …and why, when it said so
  pausedForIdle: boolean; // closed for inactivity: the next tap reconnects
  connectionNotice: string | null; // why the server refuses us for now (retried)
}

// Everything that belongs to one room/game; cleared when leaving it.
const EMPTY_GAME = {
  roomCode: null,
  roomMode: null,
  queuePosition: null,
  players: [],
  characters: [],
  myCharacterId: null,
  myEliminatedIds: [],
  opponentReady: false,
  opponentConnected: true,
  opponentLeft: false,
  currentTurnId: null,
  pendingQuestion: null,
  awaitingAnswerFor: null,
  gameLog: [],
  winnerId: null,
  gameOverReason: null,
  turnMs: null,
  lastChanceFor: null,
  lastGuessId: null,
  revealedOpponentCharacterId: null,
  rematchRequestedBy: null,
  opponentName: null,
  timer: null,
  ratingUpdate: null,
} satisfies Partial<GameState>;

export const initialGameState: GameState = {
  ...EMPTY_GAME,
  phase: "home",
  myPlayerId: null,
  myStats: null,
  isConnected: false,
  hasConnectedOnce: false,
  connectionReplaced: false,
  closedMessage: null,
  pausedForIdle: false,
  connectionNotice: null,
};

export const SNAPSHOT_PHASES: Record<RoomSnapshot["phase"], GamePhase> = {
  waiting: "lobby",
  selection: "selection",
  playing: "playing",
  ended: "ended",
};

export type GameAction =
  // Connection
  | { type: "connected" }
  | { type: "disconnected"; replaced: boolean; message?: string | null }
  | { type: "idle_disconnected" }
  | { type: "connection_refused"; message: string }
  | { type: "session"; playerId: string }
  | { type: "my_stats"; stats: MyStatsPayload }
  | { type: "rating_update"; update: RatingUpdate }
  // room: null means the server has no game for us.
  | { type: "state_sync"; room: RoomSnapshot | null; now: number }
  // Lobby
  | { type: "in_queue"; position: number }
  | { type: "room_created"; code: string }
  | { type: "room_joined"; code: string; mode: RoomMode; players: PlayerState[]; characters: Character[] }
  | { type: "opponent_ready" }
  | { type: "timer"; timer: TimerPayload; now: number }
  | { type: "character_assigned"; characterId: string }
  // Game
  | { type: "game_start"; currentTurnPlayerId: string; players: PlayerState[] }
  | { type: "question_asked"; question: string }
  | { type: "awaiting_answer"; question: string }
  | { type: "question_answered"; entry: QnaPayload; currentTurnPlayerId: string; logId: string }
  | {
      type: "wrong_guess";
      guesserId: string;
      guessedCharacterId: string;
      lives: number;
      currentTurnPlayerId: string;
      logId: string;
    }
  | { type: "turn_timeout"; playerId: string; lives: number; currentTurnPlayerId: string; logId: string }
  | { type: "last_chance"; playerId: string; logId: string }
  | {
      type: "game_over";
      winnerId: string | null;
      opponentCharacterId: string | null;
      reason: GameOverReason;
      turnMs?: Record<string, number>;
      finalEntry?: LogEntry;
      logId?: string;
    }
  // Opponent
  | { type: "opponent_disconnected" }
  | { type: "opponent_reconnected" }
  // Both fields are missing with an older server.
  | { type: "opponent_left"; cancelled?: boolean; opponentCharacterId?: string | null }
  | { type: "rematch_requested"; byPlayerId: string }
  | { type: "rematch_started"; mode: RoomMode; players: PlayerState[]; characters: Character[] }
  | { type: "server_error" }
  // Local
  // Leave the current room; `phase` (if given) is the screen to show next.
  | { type: "reset"; phase?: GamePhase }
  | { type: "select_character"; characterId: string }
  | { type: "make_guess"; characterId: string };

function startNewRound(state: GameState, players: PlayerState[], characters: Character[]): GameState {
  return {
    ...state,
    phase: "selection",
    ratingUpdate: null,
    players,
    characters,
    opponentReady: false,
    opponentConnected: true,
    opponentLeft: false,
    myCharacterId: null,
    myEliminatedIds: [],
    currentTurnId: null,
    pendingQuestion: null,
    awaitingAnswerFor: null,
    gameLog: [],
    winnerId: null,
    gameOverReason: null,
    turnMs: null,
    lastChanceFor: null,
    revealedOpponentCharacterId: null,
    rematchRequestedBy: null,
    opponentName: null,
  };
}

function applySnapshot(state: GameState, room: RoomSnapshot, now: number): GameState {
  return {
    ...state,
    phase: SNAPSHOT_PHASES[room.phase],
    roomCode: room.code,
    roomMode: room.mode,
    queuePosition: null,
    players: room.players,
    characters: room.characters,
    myCharacterId: room.myCharacterId,
    myEliminatedIds: room.myEliminatedIds,
    opponentReady: room.opponentReady,
    opponentConnected: room.opponentConnected,
    opponentLeft: room.phase !== "waiting" && room.players.length < 2,
    currentTurnId: room.currentTurnPlayerId,
    pendingQuestion: room.pendingQuestion,
    awaitingAnswerFor: room.awaitingAnswerFor,
    // "restored-" ids tell the board these entries are old news.
    gameLog: room.log.map((entry, i) => ({ ...entry, id: `restored-${i}` })),
    winnerId: room.winnerId,
    gameOverReason: room.gameOverReason,
    lastChanceFor: room.lastChanceFor,
    revealedOpponentCharacterId: room.opponentCharacterId,
    rematchRequestedBy: room.rematchRequestedBy,
    timer: toTurnTimer(room.timer, now),
    turnMs: room.turnMs ?? null,
    ratingUpdate: room.ratingUpdate ?? null,
    opponentName: room.opponentName ?? null,
  };
}

export const opponentNameOf = (state: Pick<GameState, "players" | "myPlayerId" | "opponentName">): string | null =>
  state.players.find((p) => p.id !== state.myPlayerId)?.name ?? state.opponentName;

// A working connection clears every message about the previous one.
const LINK_OK = {
  connectionReplaced: false,
  closedMessage: null,
  pausedForIdle: false,
  connectionNotice: null,
} satisfies Partial<GameState>;

const setLives = (players: PlayerState[], playerId: string, lives: number) =>
  players.map((p) => (p.id === playerId ? { ...p, lives } : p));

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case "connected":
      return { ...state, isConnected: true, hasConnectedOnce: true, ...LINK_OK };
    case "disconnected":
      // "io server disconnect": the server hung up (e.g. the game was opened
      // in another tab). socket.io won't retry that one by itself.
      return {
        ...state,
        isConnected: false,
        connectionReplaced: state.connectionReplaced || action.replaced,
        closedMessage: action.message ?? state.closedMessage,
      };
    case "idle_disconnected":
      return { ...state, isConnected: false, pausedForIdle: true };
    case "connection_refused":
      return { ...state, connectionNotice: action.message };
    case "session":
      return { ...state, myPlayerId: action.playerId };
    case "my_stats":
      return { ...state, myStats: action.stats };
    case "rating_update":
      return { ...state, ratingUpdate: action.update };

    case "state_sync":
      if (action.room) return applySnapshot(state, action.room, action.now);
      // In the queue the caller rejoins it; at home there is nothing to lose.
      if (state.phase === "queue" || state.phase === "home") return state;
      // The result stays on screen; only the room behind it is gone.
      if (state.phase === "ended") {
        return { ...state, opponentLeft: true, rematchRequestedBy: null, opponentName: opponentNameOf(state) };
      }
      return { ...state, ...EMPTY_GAME, phase: "home" };

    case "in_queue":
      return { ...state, phase: "queue", queuePosition: action.position };
    case "room_created":
      return { ...state, phase: "lobby", roomCode: action.code };
    case "room_joined":
      return startNewRound(
        { ...state, roomCode: action.code, roomMode: action.mode },
        action.players,
        action.characters,
      );
    case "opponent_ready":
      return { ...state, opponentReady: true };
    case "timer":
      return { ...state, timer: toTurnTimer(action.timer, action.now) };
    case "character_assigned":
      return { ...state, myCharacterId: action.characterId };

    case "game_start":
      return { ...state, phase: "playing", currentTurnId: action.currentTurnPlayerId, players: action.players };
    case "question_asked":
      return { ...state, pendingQuestion: action.question };
    case "awaiting_answer":
      return { ...state, awaitingAnswerFor: action.question };
    case "question_answered":
      return {
        ...state,
        pendingQuestion: null,
        awaitingAnswerFor: null,
        gameLog: [...state.gameLog, { ...action.entry, id: action.logId }],
        currentTurnId: action.currentTurnPlayerId,
      };
    case "wrong_guess":
      return {
        ...state,
        gameLog: [
          ...state.gameLog,
          {
            id: action.logId,
            type: "guess",
            guesserId: action.guesserId,
            guessedCharacterId: action.guessedCharacterId,
          },
        ],
        players: setLives(state.players, action.guesserId, action.lives),
        currentTurnId: action.currentTurnPlayerId,
      };
    case "turn_timeout":
      return {
        ...state,
        pendingQuestion: null,
        awaitingAnswerFor: null,
        gameLog: [...state.gameLog, { id: action.logId, type: "timeout", playerId: action.playerId }],
        players: setLives(state.players, action.playerId, action.lives),
        currentTurnId: action.currentTurnPlayerId,
      };
    case "last_chance": {
      // Sent instead of the right guess that caused it: put that in the log.
      const mine = action.playerId !== state.myPlayerId;
      const found = mine ? state.lastGuessId : state.myCharacterId;
      const finderId = mine ? state.myPlayerId : state.players.find((p) => p.id !== action.playerId)?.id;
      return {
        ...state,
        lastChanceFor: action.playerId,
        currentTurnId: action.playerId,
        gameLog:
          found && finderId
            ? [
                ...state.gameLog,
                { id: action.logId, type: "guess", guesserId: finderId, guessedCharacterId: found, correct: true },
              ]
            : state.gameLog,
      };
    }
    case "game_over":
      return {
        ...state,
        phase: "ended",
        lastChanceFor: null,
        winnerId: action.winnerId,
        revealedOpponentCharacterId: action.opponentCharacterId,
        gameOverReason: action.reason,
        turnMs: action.turnMs ?? null,
        pendingQuestion: null,
        awaitingAnswerFor: null,
        rematchRequestedBy: null,
        gameLog: action.finalEntry
          ? [...state.gameLog, { ...action.finalEntry, id: action.logId ?? "final" }]
          : state.gameLog,
      };

    case "opponent_disconnected":
      return { ...state, opponentConnected: false };
    case "opponent_reconnected":
      return { ...state, opponentConnected: true };
    case "opponent_left": {
      const next = {
        ...state,
        opponentLeft: true,
        rematchRequestedBy: null,
        opponentName: opponentNameOf(state),
      };
      if (state.phase !== "selection" && state.phase !== "playing") return next;
      // Before the game began, nobody has won anything.
      const cancelled = action.cancelled ?? state.phase === "selection";
      return {
        ...next,
        phase: "ended",
        gameOverReason: cancelled ? "cancelled" : "opponent_left",
        winnerId: cancelled ? null : state.myPlayerId,
        revealedOpponentCharacterId: action.opponentCharacterId ?? null,
        pendingQuestion: null,
        awaitingAnswerFor: null,
        lastChanceFor: null,
      };
    }
    case "rematch_requested":
      return { ...state, rematchRequestedBy: action.byPlayerId };
    case "rematch_started":
      return startNewRound({ ...state, roomMode: action.mode }, action.players, action.characters);
    case "server_error":
      return state.phase === "queue" || state.phase === "lobby" ? { ...state, phase: "home" } : state;

    case "reset":
      return { ...state, ...EMPTY_GAME, phase: action.phase ?? state.phase };
    case "select_character":
      return { ...state, myCharacterId: action.characterId };
    case "make_guess":
      return { ...state, lastGuessId: action.characterId };
  }
}
