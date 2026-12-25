import React, { createContext, useContext, useEffect, useReducer, useState, useCallback, useMemo, useRef } from "react";
import {
  socket,
  saveSessionToken,
  saveProfileToken,
  type BotLevel,
  type Reaction,
  type ServerToClientEvents,
} from "../lib/socket";
import { clearInvite, pendingInvite } from "../lib/invite";
import { readAlertsMuted, saveAlertsMuted } from "../lib/alerts";
import { useGameAlerts } from "../hooks/use-game-alerts";
import type { VerifiableAttribute } from "../lib/questions";
import { toast } from "sonner";
import { gameReducer, initialGameState, type GameState } from "./gameReducer";

export type { TurnTimer } from "./gameReducer";

export interface LiveReaction {
  id: number;
  playerId: string;
  emoji: Reaction;
}

const MUTE_KEY = "anime_who_mute_reactions";
const REACTION_LIFETIME_MS = 2600;
const LEAVE_RETRY_MS = 5000;

interface Link {
  synced: boolean; // connected, and the server said where we stand (state_sync)
  leaving: object | null; // leave_room sent, not acknowledged yet
  left: boolean; // we left while offline: the server must still be told
  pendingStart: (() => void) | null; // a game asked for while not ready
}

interface GameContextType extends GameState {
  reactionsMuted: boolean; // hide the opponent's reactions
  soundsMuted: boolean; // no sound or vibration
  leavePromptOpen: boolean; // "Abandonner la partie ?"
  myName: string;
  setMyName: (name: string) => void;
  joinQueue: () => void;
  joinRoom: (code: string) => void;
  createPrivateRoom: () => void;
  playVsBot: (level: BotLevel) => void;
  selectCharacter: (id: string) => void;
  askQuestion: (q: string) => void;
  askVerifiedQuestion: (attribute: VerifiableAttribute, value: string) => void;
  answerQuestion: (a: "yes" | "no") => void;
  makeGuess: (id: string) => void;
  syncEliminations: (ids: string[]) => void;
  requestRematch: () => void;
  acceptRematch: () => void;
  leaveGame: () => void;
  refreshMyStats: () => void;
  sendReaction: (emoji: Reaction) => void;
  setReactionsMuted: (muted: boolean) => void;
  setSoundsMuted: (muted: boolean) => void;
  setLeavePromptOpen: (open: boolean) => void;
}

const GameContext = createContext<GameContextType | null>(null);

// Floating reactions change several times a second during emoji spam; they get
// their own context so a reaction only redraws the overlay, not the whole game.
interface ReactionsContextType {
  reactions: LiveReaction[]; // currently floating on screen
}

const ReactionsContext = createContext<ReactionsContextType | null>(null);

const NAME_KEY = "anime_who_name";

function readStoredName(): string {
  try {
    return localStorage.getItem(NAME_KEY) || "";
  } catch {
    return "";
  }
}

// Log entries only need an id unique within the page (React keys, and telling
// live entries from the "restored-" ones rebuilt after a reconnect).
let logIdCounter = 0;
const newLogId = () => `log-${++logIdCounter}`;

export const GameProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Game state transitions live in gameReducer (pure); this component only
  // wires the socket to it and runs the side effects (toasts, emits, storage).
  const [state, dispatch] = useReducer(gameReducer, initialGameState);
  const [myName, setMyNameState] = useState(readStoredName);
  const [reactions, setReactions] = useState<LiveReaction[]>([]);
  const [reactionsMuted, setReactionsMutedState] = useState(() => {
    try { return localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; }
  });
  const reactionsMutedRef = useRef(reactionsMuted);
  reactionsMutedRef.current = reactionsMuted;
  const reactionIdRef = useRef(0);
  const [soundsMuted, setSoundsMutedState] = useState(readAlertsMuted);
  const [leavePromptOpen, setLeavePromptOpen] = useState(false);
  useGameAlerts(state, soundsMuted);

  // Socket listeners are registered once; their side effects read the live
  // state from here.
  const stateRef = useRef(state);
  stateRef.current = state;
  const myNameRef = useRef(myName);
  myNameRef.current = myName;

  const setMyName = useCallback((name: string) => {
    try {
      localStorage.setItem(NAME_KEY, name);
    } catch {
      // Storage blocked (private mode…): the name just won't be remembered.
    }
    myNameRef.current = name;
    setMyNameState(name);
  }, []);

  // The state of our link with the server, outside React: it must be right in
  // the very instant between two socket events.
  const [link] = useState<Link>(() => ({ synced: false, leaving: null, left: false, pendingStart: null }));

  const runPendingStart = useCallback(() => {
    const start = link.pendingStart;
    link.pendingStart = null;
    start?.();
  }, [link]);

  // Tells the server we left. Until its ack, whatever it sends is about the
  // room we just left, and a new game waits. No ack at all means a dead
  // connection not noticed yet (onDisconnect takes over) or a message dropped
  // by the flood limiter (sent again): never assume the server knows.
  const leaveOnServer = useCallback(() => {
    const leaving = {};
    link.leaving = leaving;
    const send = () => {
      if (link.leaving !== leaving) return;
      socket.emit("leave_room", () => {
        if (link.leaving !== leaving) return;
        link.leaving = null;
        runPendingStart();
      });
      setTimeout(send, LEAVE_RETRY_MS);
    };
    send();
  }, [link, runPendingStart]);

  // Starts a game now or, when the server isn't ready to hear it, as soon as
  // it is. Never through socket.io's own buffer: it would be sent before the
  // server told us where we stand, and sent again after that.
  const startWhenReady = useCallback((start: () => void) => {
    if (link.synced && !link.leaving) start();
    else link.pendingStart = start;
  }, [link]);

  useEffect(() => {
    const isMe = (playerId: string) => playerId === stateRef.current.myPlayerId;
    const cleanups: (() => void)[] = [];
    function on<E extends keyof ServerToClientEvents>(event: E, handler: ServerToClientEvents[E]) {
      socket.on(event, handler as never);
      cleanups.push(() => socket.off(event, handler as never));
    }
    // Everything about a room or the queue. Between leave_room and its ack
    // these were sent before the server knew we left: applying them would
    // bring back a screen that no longer exists on the server.
    function onRoom<E extends keyof ServerToClientEvents>(event: E, handler: ServerToClientEvents[E]) {
      on(event, ((...args: unknown[]) => {
        if (!link.leaving) (handler as (...a: unknown[]) => void)(...args);
      }) as ServerToClientEvents[E]);
    }

    let lastError: { message: string; at: number } | null = null;
    let closed: { reason: "replaced" | "idle" | "flood"; message: string } | null = null;
    let refusals = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const onConnect = () => {
      clearTimeout(retryTimer);
      refusals = 0;
      closed = null;
      lastError = null;
      dispatch({ type: "connected" });
    };
    const onDisconnect = (reason: string) => {
      link.synced = false;
      // The leave_room may not have arrived: leave again once reconnected.
      if (link.leaving) link.left = true;
      link.leaving = null;
      // "io server disconnect": the server hung up on purpose, socket.io won't
      // retry by itself. Doing it after a tab takeover would make the two tabs
      // steal the seat from each other in turn, so only "idle" may.
      const byServer = reason === "io server disconnect";
      if (byServer && closed?.reason === "idle") {
        dispatch({ type: "idle_disconnected" });
        return;
      }
      const why = closed?.message ?? (lastError && Date.now() - lastError.at < 2000 ? lastError.message : null);
      dispatch({ type: "disconnected", replaced: byServer, message: byServer ? why : null });
    };
    const onConnectError = (err: Error) => {
      if (socket.active) return; // network trouble: socket.io retries by itself
      // Refused by the server (too many connections…): it's up to us to retry.
      dispatch({
        type: "connection_refused",
        message:
          err.message === "too_many_connections"
            ? "Trop de connexions depuis ton réseau : ferme quelques onglets. Nouvel essai automatique…"
            : err.message === "server_full"
              ? "Le serveur est complet : nouvel essai automatique…"
              : "Connexion refusée par le serveur : nouvel essai automatique…",
      });
      const delay = Math.min(60_000, 5_000 * 2 ** refusals) * (0.8 + Math.random() * 0.4);
      refusals += 1;
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => socket.connect(), delay);
    };
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);
    cleanups.push(() => {
      clearTimeout(retryTimer);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onConnectError);
    });

    on("session_closed", (payload) => { closed = payload; });

    on("session", ({ token, playerId }) => {
      saveSessionToken(token);
      dispatch({ type: "session", playerId });
    });

    on("profile", ({ token }) => {
      saveProfileToken(token);
      socket.emit("get_my_stats");
    });

    on("my_stats", (stats) => dispatch({ type: "my_stats", stats }));

    onRoom("rating_update", (update) => {
      dispatch({ type: "rating_update", update });
      socket.emit("get_my_stats");
    });

    // Sent on every (re)connection: either our seat in a game, or nothing.
    on("state_sync", ({ room }) => {
      const left = link.left;
      link.synced = true;
      link.left = false;
      link.leaving = null;
      const { phase, roomCode } = stateRef.current;

      if (room) {
        const inGame = room.phase === "selection" || room.phase === "playing";
        const invite = pendingInvite();
        // An old result or an empty lobby must not hide a fresh invitation.
        const invitedElsewhere = invite !== "" && phase === "home" && room.code !== invite;
        if (left || (!inGame && (link.pendingStart || invitedElsewhere))) {
          leaveOnServer(); // then runs the pending start, if any
          return;
        }
        // A game in progress wins over a tap made before we knew about it.
        link.pendingStart = null;
        if (room.code === invite) clearInvite();
        if (room.phase === "ended") toast.dismiss();
      } else if (link.pendingStart) {
        runPendingStart();
        return;
      } else if (phase === "queue") {
        // The server drops queued players on disconnect: get back in line.
        socket.emit("join_lobby", { name: myNameRef.current });
      } else if (phase === "lobby" && !roomCode) {
        socket.emit("create_room", { name: myNameRef.current });
      } else if (phase === "lobby") {
        toast.error("Ta partie privée a expiré. Crée-en une nouvelle.");
      } else if (phase === "selection" || phase === "playing") {
        toast.error("Connexion perdue. Ta partie n’a pas pu être récupérée.");
      }
      dispatch({ type: "state_sync", room, now: Date.now() });
    });

    onRoom("in_queue", ({ position }) => dispatch({ type: "in_queue", position }));
    onRoom("room_created", ({ code }) => dispatch({ type: "room_created", code }));
    onRoom("room_joined", ({ code, players, characters, mode }) => {
      dispatch({ type: "room_joined", code, players, characters, mode });
    });
    onRoom("opponent_ready", () => dispatch({ type: "opponent_ready" }));

    onRoom("reaction", ({ playerId, emoji }) => {
      if (!isMe(playerId) && reactionsMutedRef.current) return;
      const id = ++reactionIdRef.current;
      // Keep only the last few on screen so spam can't flood it.
      setReactions(prev => [...prev.slice(-5), { id, playerId, emoji }]);
      setTimeout(() => setReactions(prev => prev.filter(r => r.id !== id)), REACTION_LIFETIME_MS);
    });

    onRoom("timer", (timer) => dispatch({ type: "timer", timer, now: Date.now() }));

    onRoom("character_assigned", ({ characterId }) => {
      dispatch({ type: "character_assigned", characterId });
      const name = stateRef.current.characters.find(c => c.id === characterId)?.name;
      toast.info(`Temps écoulé ! Ton personnage, choisi au hasard : ${name ?? "?"}.`, { duration: 6000 });
    });

    onRoom("turn_timeout", ({ playerId, lives, currentTurnPlayerId, while: during }) => {
      dispatch({ type: "turn_timeout", playerId, lives, currentTurnPlayerId, logId: newLogId() });
      if (isMe(playerId)) {
        toast.error(during === "answering"
          ? "Pas de réponse à temps ! Tu perds une vie."
          : "Temps écoulé ! Tu perds une vie et ton tour.");
      } else {
        toast.success("Ton adversaire a dépassé le temps et perd une vie.");
      }
    });

    onRoom("game_start", ({ currentTurnPlayerId, players }) => {
      dispatch({ type: "game_start", currentTurnPlayerId, players });
    });
    onRoom("question_asked", ({ question }) => dispatch({ type: "question_asked", question }));
    onRoom("awaiting_answer", ({ question }) => dispatch({ type: "awaiting_answer", question }));
    onRoom("question_answered", ({ currentTurnPlayerId, ...entry }) => {
      dispatch({ type: "question_answered", entry, currentTurnPlayerId, logId: newLogId() });
    });

    onRoom("wrong_guess", ({ guesserId, guessedCharacterId, lives, currentTurnPlayerId }) => {
      dispatch({ type: "wrong_guess", guesserId, guessedCharacterId, lives, currentTurnPlayerId, logId: newLogId() });
      if (isMe(guesserId)) {
        toast.error("Raté ! Tu perds une vie.");
      } else {
        toast.success("L’adversaire s’est trompé !");
      }
    });

    onRoom("last_chance", ({ playerId }) => {
      dispatch({ type: "last_chance", playerId, logId: newLogId() });
      if (isMe(playerId)) {
        toast.info("L’adversaire a trouvé ton personnage ! Dernière chance : devine le sien.", { duration: 6000 });
      } else {
        toast.success("Tu as trouvé ! L’adversaire a une dernière chance de deviner.", { duration: 6000 });
      }
    });

    // The end screen says it all: messages from the game would hide the
    // result, or even contradict it.
    onRoom("game_over", ({ winnerId, opponentCharacterId, reason, turnMs, finalEntry }) => {
      toast.dismiss();
      dispatch({
        type: "game_over", winnerId, opponentCharacterId, reason, turnMs, finalEntry, logId: newLogId(),
      });
    });

    onRoom("opponent_disconnected", ({ graceSeconds }) => {
      dispatch({ type: "opponent_disconnected" });
      const seconds = Math.ceil(graceSeconds);
      if (stateRef.current.phase !== "ended" && seconds > 0) {
        toast.warning(`Ton adversaire a perdu la connexion. On l’attend jusqu’à ${seconds} s…`);
      }
    });

    onRoom("opponent_reconnected", () => {
      dispatch({ type: "opponent_reconnected" });
      if (stateRef.current.phase !== "ended") {
        toast.success("Ton adversaire est de retour !");
      }
    });

    onRoom("opponent_left", (payload?: { cancelled: boolean; opponentCharacterId: string | null }) => {
      if (stateRef.current.phase === "ended") {
        toast.info("Ton adversaire a quitté la salle.", { position: "bottom-center" });
      } else {
        toast.dismiss();
      }
      dispatch({ type: "opponent_left", ...payload });
    });

    onRoom("rematch_requested", ({ byPlayerId }) => {
      dispatch({ type: "rematch_requested", byPlayerId });
      if (!isMe(byPlayerId)) {
        toast.info("Ton adversaire veut une revanche !", { position: "bottom-center" });
      }
    });

    onRoom("rematch_started", ({ players, characters, mode }) => {
      toast.dismiss();
      dispatch({ type: "rematch_started", players, characters, mode });
    });

    on("error", ({ message }) => {
      lastError = { message, at: Date.now() };
      // Not over the result on the end screen.
      toast.error(message, stateRef.current.phase === "ended" ? { position: "bottom-center" } : undefined);
      dispatch({ type: "server_error" });
    });

    // After the error boundary's "Réessayer" this provider is mounted again
    // while the socket is still connected, but with all its state reset: drop
    // the connection and reconnect, so the server sends the game state again
    // (the session token in localStorage gives us our seat back).
    if (socket.connected) socket.disconnect();
    socket.connect();

    return () => cleanups.forEach((off) => off());
  }, [link, leaveOnServer, runPendingStart]);

  // Closed for inactivity: come back as soon as the player does.
  useEffect(() => {
    if (!state.pausedForIdle) return;
    const wake = () => {
      if (document.visibilityState === "visible" && !socket.active) socket.connect();
    };
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [state.pausedForIdle]);

  // The actions read the name from a ref so they never change identity.
  const joinQueue = useCallback(() => {
    const name = myNameRef.current;
    if (!name) return;
    startWhenReady(() => socket.emit("join_lobby", { name }));
    dispatch({ type: "reset", phase: "queue" });
  }, [startWhenReady]);

  const joinRoom = useCallback((code: string) => {
    const name = myNameRef.current;
    if (!name) return;
    clearInvite();
    startWhenReady(() => socket.emit("join_room", { code, name }));
    dispatch({ type: "reset" });
  }, [startWhenReady]);

  const createPrivateRoom = useCallback(() => {
    const name = myNameRef.current;
    if (!name) return;
    startWhenReady(() => socket.emit("create_room", { name }));
    dispatch({ type: "reset", phase: "lobby" });
  }, [startWhenReady]);

  const playVsBot = useCallback((level: BotLevel) => {
    const name = myNameRef.current;
    if (!name) return;
    startWhenReady(() => socket.emit("play_vs_bot", { name, level }));
    dispatch({ type: "reset" });
  }, [startWhenReady]);

  const selectCharacter = useCallback((id: string) => {
    dispatch({ type: "select_character", characterId: id });
    socket.emit("select_character", { characterId: id });
  }, []);

  const askQuestion = useCallback((q: string) => {
    socket.emit("ask_question", { question: q });
  }, []);

  const askVerifiedQuestion = useCallback((attribute: VerifiableAttribute, value: string) => {
    socket.emit("ask_question", { attribute, value });
  }, []);

  const answerQuestion = useCallback((a: "yes" | "no") => {
    socket.emit("answer_question", { answer: a });
  }, []);

  const makeGuess = useCallback((id: string) => {
    dispatch({ type: "make_guess", characterId: id });
    socket.emit("make_guess", { characterId: id });
  }, []);

  const syncEliminations = useCallback((ids: string[]) => {
    socket.emit("sync_eliminations", { eliminatedIds: ids });
  }, []);

  const requestRematch = useCallback(() => {
    socket.emit("request_rematch");
  }, []);

  const acceptRematch = useCallback(() => {
    socket.emit("accept_rematch");
  }, []);

  const sendReaction = useCallback((emoji: Reaction) => {
    socket.emit("react", { emoji });
  }, []);

  const setReactionsMuted = useCallback((muted: boolean) => {
    try { localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch { /* storage blocked */ }
    setReactionsMutedState(muted);
    if (muted) setReactions(prev => prev.filter(r => r.playerId === stateRef.current.myPlayerId));
  }, []);

  const setSoundsMuted = useCallback((muted: boolean) => {
    saveAlertsMuted(muted);
    setSoundsMutedState(muted);
  }, []);

  const refreshMyStats = useCallback(() => {
    socket.emit("get_my_stats");
  }, []);

  const leaveGame = useCallback(() => {
    link.pendingStart = null;
    if (link.synced) leaveOnServer();
    else link.left = true;
    toast.dismiss();
    dispatch({ type: "reset", phase: "home" });
  }, [link, leaveOnServer]);

  // The reducer returns the same state object when nothing changed, so the
  // context value (and every consumer) only updates on real changes.
  const value = useMemo<GameContextType>(
    () => ({
      ...state,
      reactionsMuted,
      soundsMuted,
      leavePromptOpen,
      myName,
      setMyName,
      joinQueue,
      joinRoom,
      createPrivateRoom,
      playVsBot,
      selectCharacter,
      askQuestion,
      askVerifiedQuestion,
      answerQuestion,
      makeGuess,
      syncEliminations,
      requestRematch,
      acceptRematch,
      leaveGame,
      refreshMyStats,
      sendReaction,
      setReactionsMuted,
      setSoundsMuted,
      setLeavePromptOpen,
    }),
    [
      state,
      reactionsMuted,
      soundsMuted,
      leavePromptOpen,
      myName,
      setMyName,
      joinQueue,
      joinRoom,
      createPrivateRoom,
      playVsBot,
      selectCharacter,
      askQuestion,
      askVerifiedQuestion,
      answerQuestion,
      makeGuess,
      syncEliminations,
      requestRematch,
      acceptRematch,
      leaveGame,
      refreshMyStats,
      sendReaction,
      setReactionsMuted,
      setSoundsMuted,
      setLeavePromptOpen,
    ],
  );

  const reactionsValue = useMemo<ReactionsContextType>(() => ({ reactions }), [reactions]);

  return (
    <GameContext.Provider value={value}>
      <ReactionsContext.Provider value={reactionsValue}>{children}</ReactionsContext.Provider>
    </GameContext.Provider>
  );
};

export const useGame = () => {
  const context = useContext(GameContext);
  if (!context) {
    throw new Error("useGame must be used within GameProvider");
  }
  return context;
};


// The emojis currently floating on screen (see ReactionsContext).
export const useReactions = () => {
  const context = useContext(ReactionsContext);
  if (!context) {
    throw new Error("useReactions must be used within GameProvider");
  }
  return context;
};
