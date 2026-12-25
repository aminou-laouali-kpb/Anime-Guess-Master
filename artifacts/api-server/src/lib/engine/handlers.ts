import type { Socket } from "socket.io";
import { REACTIONS, type ClientToServerEvents, type LogEntry } from "@workspace/game-protocol";
import { BOT_LEVELS, BOT_NAMES } from "../bot";
import { type ClientInfo, OutdatedClientError, readClientInfo } from "../client-info";
import { socketLimits } from "../limits";
import { logger } from "../logger";
import { TokenBucket, clientIp, networkKey } from "../rate-limit";
import { MIN_RANKED_GAMES, getPlayerStats, statsEnabled } from "../stats";
import { driveBot } from "./bot-driver";
import {
  EVENT_BURST,
  EVENTS_PER_SECOND,
  FLOOD_WARNING_INTERVAL_MS,
  IDLE_TIMEOUT_MS,
  MAX_DROPPED_EVENTS,
  MAX_LIVES,
  MAX_QUESTIONS_PER_GAME,
  REACTION_COOLDOWN_MS,
  WAITING_IDLE_TIMEOUT_MS,
} from "./config";
import {
  TOKEN_RE,
  cleanName,
  isObjectionableQuestion,
  payloadOf,
  readAttribute,
  readCharacterId,
  readQuestion,
  readString,
  readTraitValue,
} from "./input";
import { joinQueue, removeFromQueue } from "./matchmaking";
import { addToRoom, createRoom, dealBoard, emitRoomJoined, generateCode, opponentOf, snapshotFor } from "./rooms";
import { askVerified, leaveRoom, makeGuess, selectCharacter, settleForfeit, startRematch } from "./rules";
import { declineExtraLife, pauseForAd, resumeAfterAd, useBotReward } from "./bot-rewards";
import { blockOpponent, blockedBetween, keepFreeQuestion, opponentBlocked, reportOpponent } from "./safety";
import { attachSession, closeSocket, evictAwaySession, holdSeat, randomId, sessionsOfNetwork } from "./sessions";
import { type Engine, type GameSocket, type Player, type Room, emitToPlayer, isPlayerConnected, roomOf } from "./state";
import { stopAwayClock, updateTimer } from "./timers";

// Socket.IO entry points: connection limits, then one handler per client event.

const increment = (counts: Map<string, number>, key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);

function decrement(counts: Map<string, number>, key: string): void {
  const count = (counts.get(key) ?? 1) - 1;
  if (count > 0) counts.set(key, count);
  else counts.delete(key);
}

// Refuses mobile apps that are too old, and caps how many sockets and sessions
// one network (IPv4 address or IPv6 /64, see networkKey) and the whole server
// can hold. A session outlives its socket while a seat is kept, so counting
// sockets alone would let one address fill the server by reconnecting.
// Browsers and mobile apps are counted apart: the app gets a higher cap per
// network (carrier CGNAT) combined with a cap per profile.
export function connectionGate(ctx: Engine) {
  const limits = socketLimits();
  return (socket: GameSocket, next: (err?: Error) => void): void => {
    const ip = clientIp(socket.request);
    const auth = payloadOf(socket.handshake.auth);
    let client: ClientInfo;
    try {
      client = readClientInfo(socket.request, auth);
    } catch (err) {
      if (!(err instanceof OutdatedClientError)) throw err;
      next(err);
      return;
    }

    // The connection closed meanwhile: Socket.IO would drop this socket without
    // any "disconnect" event, and its slot below would never be given back.
    if (socket.conn.readyState !== "open") {
      next(new Error("closed"));
      return;
    }

    const mobile = client.kind === "mobile";
    const netKey = `${client.kind}:${networkKey(ip)}`;
    const profileKey =
      mobile && typeof auth["profile"] === "string" && TOKEN_RE.test(auth["profile"]) ? auth["profile"] : null;
    // A player taking their seat back must not be refused, not even because of
    // their own dead connection that still counts: they get some margin. A
    // session holds one socket, so the cap on sessions bounds this too.
    const resuming = typeof auth["token"] === "string" && ctx.sessions.has(auth["token"]);
    const margin = resuming ? 2 : 1;
    const maxConnections = mobile ? limits.maxConnectionsPerIpMobile : limits.maxConnectionsPerIp;
    if (
      (ctx.connectionsPerNetwork.get(netKey) ?? 0) >= maxConnections * margin ||
      (profileKey &&
        (ctx.connectionsPerProfile.get(profileKey) ?? 0) >= limits.maxConnectionsPerProfile * margin) ||
      (!resuming && sessionsOfNetwork(ctx, netKey) >= maxConnections * 2 && !evictAwaySession(ctx, netKey))
    ) {
      next(new Error("too_many_connections"));
      return;
    }
    if (!resuming && ctx.sessions.size >= limits.maxSessions) {
      next(new Error("server_full"));
      return;
    }
    socket.data.ip = ip;
    socket.data.client = client;
    socket.data.netKey = netKey;
    increment(ctx.connectionsPerNetwork, netKey);
    if (profileKey) increment(ctx.connectionsPerProfile, profileKey);
    // Whichever comes first: "disconnect" is not sent for a socket whose
    // connection closes before the "connection" event.
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      decrement(ctx.connectionsPerNetwork, netKey);
      if (profileKey) decrement(ctx.connectionsPerProfile, profileKey);
    };
    socket.conn.once("close", release);
    socket.once("disconnect", release);
    next();
  };
}

export function handleConnection(ctx: Engine, socket: GameSocket): void {
  const { io } = ctx;
  const { session, wasAway } = attachSession(ctx, socket);
  const bucket = new TokenBucket(EVENT_BURST, EVENTS_PER_SECOND);
  const dropAllowance = new TokenBucket(MAX_DROPPED_EVENTS, EVENTS_PER_SECOND);
  let lastFloodWarningAt = 0;
  let lastActivityAt = Date.now();

  // Idle check: re-armed until the socket goes away. Null: in a game or queue.
  const idleLimit = (): number | null => {
    if (ctx.queue.includes(session.token)) return null;
    const room = roomOf(ctx, session);
    if (room?.phase === "waiting") return WAITING_IDLE_TIMEOUT_MS;
    return !room || room.phase === "ended" ? IDLE_TIMEOUT_MS : null;
  };
  // What the player is doing. Time spent waiting or watching a game doesn't
  // count against the end screen (or the next step) that follows.
  const currentStage = () => {
    const room = roomOf(ctx, session);
    return room ? `${room.code}:${room.round}:${room.phase}` : ctx.queue.includes(session.token) ? "queue" : "home";
  };
  let stage = currentStage();
  let idleTimer: NodeJS.Timeout | null = null;
  const checkIdle = () => {
    idleTimer = null;
    // Another tab took over: that socket is the one being watched now.
    if (!socket.connected || session.socketId !== socket.id) return;
    if (stage !== currentStage()) {
      stage = currentStage();
      lastActivityAt = Date.now();
    }
    const quietFor = Date.now() - lastActivityAt;
    const limit = idleLimit();
    if (limit !== null && quietFor >= limit) {
      closeSocket(socket, "idle");
      return;
    }
    // At least this often: the limit changes with the room.
    idleTimer = setTimeout(checkIdle, limit === null ? IDLE_TIMEOUT_MS : Math.min(IDLE_TIMEOUT_MS, limit - quietFor));
  };
  idleTimer = setTimeout(checkIdle, IDLE_TIMEOUT_MS);

  // Wraps every handler so a malformed payload or a bug can never crash
  // the process (which would kill every game in progress), and drops
  // events from clients that flood the server.
  // Flood limit on EVERY incoming packet, including event names we don't
  // handle (those used to skip the limit entirely).
  socket.use((_packet, next) => {
    lastActivityAt = Date.now();
    if (bucket.take()) {
      next();
      return;
    }
    if (!socket.connected) return; // packets still in the pipe
    if (!dropAllowance.take()) {
      logger.warn({ ip: socket.data.ip }, "Disconnecting flooding client");
      closeSocket(socket, "flood");
      return;
    }
    if (Date.now() - lastFloodWarningAt >= FLOOD_WARNING_INTERVAL_MS) {
      lastFloodWarningAt = Date.now();
      socket.emit("error", { message: "Doucement ! Trop d’actions d’un coup." });
    }
    // Not calling next(): the packet is dropped.
  });

  // The event name must exist in the contract. The payload stays untyped on
  // purpose: it comes from the client, so each handler validates it itself.
  // An acknowledgement, when the client asks for one, follows everything the
  // handler sent.
  function on(event: keyof ClientToServerEvents, handler: (payload: Record<string, unknown>) => void) {
    (socket as Socket).on(event, (...args: unknown[]) => {
      try {
        handler(payloadOf(args[0]));
      } catch (err) {
        logger.error({ err, event }, "Socket handler failed");
      }
      const ack = args.at(-1);
      if (typeof ack === "function") ack();
    });
  }

  function currentRoomAndPlayer(): { room: Room; player: Player } | null {
    const room = roomOf(ctx, session);
    if (!room) return null;
    const player = room.players.find((p) => p.token === session.token);
    return player ? { room, player } : null;
  }

  try {
    socket.emit("session", { token: session.token, playerId: session.playerId, client: session.client.kind });
    socket.emit("profile", { token: session.profileToken });

    const restored = currentRoomAndPlayer();
    if (restored) {
      stopAwayClock(restored.player);
      socket.join(restored.room.code);
      const opponent = opponentOf(restored.room, restored.player);
      if (opponent && wasAway) emitToPlayer(ctx, opponent, "opponent_reconnected");
      // Resume the paused clock BEFORE taking the snapshot, so the state we
      // send already carries the time left (instead of "no clock" followed
      // by a separate timer event).
      updateTimer(ctx, restored.room);
    }
    socket.emit("state_sync", {
      room: restored ? snapshotFor(ctx, restored.room, restored.player) : null,
    });
    if (restored) settleForfeit(ctx, restored.room, restored.player, true);
  } catch (err) {
    logger.error({ err }, "Failed to restore session");
  }

  // The server is shutting down: no new game.
  function refuseNewGame(): boolean {
    if (ctx.lifecycle.acceptingGames) return false;
    socket.emit("error", { message: "Le serveur redémarre : réessaie dans un instant." });
    return true;
  }

  // ── Join matchmaking queue ───────────────────────────────────────────────
  on("join_lobby", ({ name }) => {
    if (refuseNewGame()) return;
    // Sent twice (once buffered while connecting): the first one may already
    // have found an opponent. Show that game instead of forfeiting it.
    const current = currentRoomAndPlayer();
    if (current && (current.room.phase === "selection" || current.room.phase === "playing")) {
      socket.emit("state_sync", { room: snapshotFor(ctx, current.room, current.player) });
      return;
    }
    session.name = cleanName(name);
    leaveRoom(ctx, session);

    const position = joinQueue(ctx, session);
    if (position !== null) socket.emit("in_queue", { position });
  });

  // ── Play against the computer ────────────────────────────────────────────
  on("play_vs_bot", ({ name, level, extraLife }) => {
    if (refuseNewGame()) return;
    const botLevel = BOT_LEVELS.find((l) => l === level) ?? "normal";
    session.name = cleanName(name);
    removeFromQueue(ctx, session.token);
    leaveRoom(ctx, session);

    const room = createRoom(generateCode(ctx), "bot");
    room.botLevel = botLevel;
    room.extraLifeWanted = extraLife === true;
    ctx.rooms.set(room.code, room);
    addToRoom(ctx, room, session);
    room.players.push({
      id: randomId(12),
      token: `bot:${randomId(12)}`, // never matches a session
      profileToken: "",
      ip: "",
      client: "web",
      deviceKey: null,
      isBot: true,
      name: BOT_NAMES[botLevel],
      selectedCharacterId: null,
      eliminatedIds: [],
      lives: MAX_LIVES,
      isReady: false,
      awayMs: 0,
      awaySince: null,
      turnMs: 0,
    });
    room.phase = "selection";
    room.characterIds = dealBoard(room);
    emitRoomJoined(ctx, room);
    updateTimer(ctx, room);
  });

  // ── Create private room ──────────────────────────────────────────────────
  on("create_room", ({ name }) => {
    if (refuseNewGame()) return;
    session.name = cleanName(name);
    removeFromQueue(ctx, session.token);
    leaveRoom(ctx, session);

    const room = createRoom(generateCode(ctx), "private");
    ctx.rooms.set(room.code, room);
    addToRoom(ctx, room, session);
    socket.emit("room_created", { code: room.code });
  });

  // ── Join private room ────────────────────────────────────────────────────
  on("join_room", ({ code, name }) => {
    if (refuseNewGame()) return;
    const roomCode = readString(code, 6)?.toUpperCase();
    const room = roomCode ? ctx.rooms.get(roomCode) : undefined;

    if (!room || room.players.length === 0) {
      socket.emit("error", { message: "Partie introuvable. Vérifie le code et réessaie." });
      return;
    }
    if (room.code === session.roomCode) return;
    if (room.players.length >= 2) {
      socket.emit("error", { message: "Cette partie est déjà complète." });
      return;
    }
    if (room.phase !== "waiting") {
      socket.emit("error", { message: "La partie a déjà commencé." });
      return;
    }
    const host = ctx.sessions.get(room.players[0]!.token);
    if (host && blockedBetween(host, session)) {
      // Same answer as a wrong code: says nothing about the block.
      socket.emit("error", { message: "Partie introuvable. Vérifie le code et réessaie." });
      return;
    }

    session.name = cleanName(name);
    removeFromQueue(ctx, session.token);
    leaveRoom(ctx, session);

    addToRoom(ctx, room, session);
    room.phase = "selection";
    room.characterIds = dealBoard(room);
    emitRoomJoined(ctx, room);
    // The host is away (sending the code): their normal grace period starts now.
    if (host && !host.socketId) holdSeat(ctx, host, room);
    updateTimer(ctx, room);
  });

  // ── Personal stats ───────────────────────────────────────────────────────
  on("get_my_stats", () => {
    if (!statsEnabled) {
      socket.emit("my_stats", { enabled: false, minRankedGames: MIN_RANKED_GAMES, stats: null });
      return;
    }
    getPlayerStats(session.profileToken)
      .then((stats) =>
        socket.emit("my_stats", { enabled: true, minRankedGames: MIN_RANKED_GAMES, stats }),
      )
      .catch((err) => {
        logger.error({ err }, "Failed to load player stats");
        // Database trouble: hide the stats UI until the next successful call.
        socket.emit("my_stats", { enabled: false, minRankedGames: MIN_RANKED_GAMES, stats: null });
      });
  });

  // ── Leave the current room or queue on purpose ───────────────────────────
  on("leave_room", () => {
    removeFromQueue(ctx, session.token);
    leaveRoom(ctx, session);
  });

  // ── Select character ─────────────────────────────────────────────────────
  on("select_character", ({ characterId }) => {
    const current = currentRoomAndPlayer();
    if (!current || current.room.phase !== "selection") return;
    const { room, player } = current;

    const id = readCharacterId(room, characterId);
    if (!id || player.isReady) return;
    selectCharacter(ctx, room, player, id);
  });

  // ── Ask a question ───────────────────────────────────────────────────────
  on("ask_question", ({ question, attribute, value }) => {
    const current = currentRoomAndPlayer();
    if (!current || current.room.phase !== "playing") return;
    const { room, player } = current;

    if (room.currentTurnPlayerId !== player.id) {
      socket.emit("error", { message: "Ce n’est pas ton tour." });
      return;
    }
    if (room.pendingQuestion) {
      socket.emit("error", { message: "Une question est déjà en attente." });
      return;
    }
    if (room.lastChanceFor) {
      socket.emit("error", { message: "Dernière chance : il ne reste qu’à deviner." });
      return;
    }

    const opponent = opponentOf(room, player);
    if (!opponent) return;

    if (room.log.filter((e) => e.type === "qna").length >= MAX_QUESTIONS_PER_GAME) {
      socket.emit("error", { message: "Plus de questions possibles dans cette partie : il faut deviner !" });
      return;
    }

    // Verified question: answered right away from the opponent's real character.
    const attr = readAttribute(attribute);
    if (attr) {
      const asked = readTraitValue(attr, value);
      if (asked) askVerified(ctx, room, player, attr, asked);
      else socket.emit("error", { message: "Cette question n’existe pas. Choisis une autre valeur." });
      return;
    }

    // The computer can't read free text: verified questions only.
    if (opponent.isBot) {
      socket.emit("error", { message: "L’ordinateur ne comprend que les questions vérifiées." });
      return;
    }

    if (ctx.sessions.get(opponent.token)?.verifiedOnly) {
      socket.emit("error", { message: "Ton adversaire n’accepte que les questions vérifiées." });
      return;
    }

    const q = readQuestion(question);
    if (!q) {
      socket.emit("error", { message: "Ta question est vide." });
      return;
    }
    if (isObjectionableQuestion(q)) {
      socket.emit("error", { message: "Cette question ne peut pas être envoyée. Reformule-la." });
      return;
    }

    room.pendingQuestion = q;
    room.pendingAskerId = player.id;
    keepFreeQuestion(room, player, q);

    emitToPlayer(ctx, opponent, "question_asked", { question: q, askerId: player.id });
    socket.emit("awaiting_answer", { question: q });
    updateTimer(ctx, room);
  });

  // ── Answer a question ────────────────────────────────────────────────────
  on("answer_question", ({ answer }) => {
    const current = currentRoomAndPlayer();
    if (!current || current.room.phase !== "playing") return;
    const { room, player } = current;

    if (!room.pendingQuestion || !room.pendingAskerId) return;
    if (room.pendingAskerId === player.id) {
      socket.emit("error", { message: "Tu ne peux pas répondre à ta propre question." });
      return;
    }
    if (answer !== "yes" && answer !== "no") return;

    const entry: LogEntry = {
      type: "qna",
      question: room.pendingQuestion,
      verified: false,
      attribute: null,
      value: null,
      answer,
      askerId: room.pendingAskerId,
    };
    room.log.push(entry);
    room.pendingQuestion = null;
    room.pendingAskerId = null;
    // The answerer plays next.
    room.currentTurnPlayerId = player.id;

    io.to(room.code).emit("question_answered", {
      ...entry,
      currentTurnPlayerId: room.currentTurnPlayerId,
    });
    updateTimer(ctx, room);
  });

  // ── Make a guess ─────────────────────────────────────────────────────────
  on("make_guess", ({ characterId }) => {
    const current = currentRoomAndPlayer();
    if (!current || current.room.phase !== "playing") return;
    const { room, player } = current;

    if (room.currentTurnPlayerId !== player.id) {
      socket.emit("error", { message: "Ce n’est pas ton tour." });
      return;
    }
    if (room.pendingQuestion) {
      socket.emit("error", { message: "Attends d’abord la réponse à ta question." });
      return;
    }

    const id = readCharacterId(room, characterId);
    if (id) makeGuess(ctx, room, player, id);
  });

  // ── Emoji reactions ──────────────────────────────────────────────────────
  on("react", ({ emoji }) => {
    const current = currentRoomAndPlayer();
    if (!current || current.room.players.length < 2) return;
    const reaction = REACTIONS.find((r) => r === emoji);
    const now = Date.now();
    if (!reaction || now - session.lastReactionAt < REACTION_COOLDOWN_MS) return;
    session.lastReactionAt = now;
    io.to(current.room.code).emit("reaction", { playerId: current.player.id, emoji: reaction });
  });

  // ── Remember eliminated characters so they survive a reconnect ──────────
  on("sync_eliminations", ({ eliminatedIds }) => {
    const current = currentRoomAndPlayer();
    if (!current || !Array.isArray(eliminatedIds)) return;
    current.player.eliminatedIds = [
      ...new Set(eliminatedIds.filter((id): id is string => readCharacterId(current.room, id) !== null)),
    ];
  });

  // ── Moderation: report or block the opponent (Apple guideline 1.2) ───────
  on("report_player", ({ reason }) => {
    const current = currentRoomAndPlayer();
    const ok = current && reportOpponent(session, current.room, current.player, reason);
    if (ok !== null) socket.emit("player_reported", { ok });
  });

  on("block_player", () => {
    const current = currentRoomAndPlayer();
    const blocked = current && blockOpponent(session, current.room, current.player);
    if (blocked) socket.emit("player_blocked", blocked);
  });

  on("set_verified_only", ({ enabled }) => {
    if (typeof enabled === "boolean") session.verifiedOnly = enabled;
  });

  // ── Rewarded videos against the computer ─────────────────────────────────
  const withBot = (act: (room: Room, player: Player) => void) => {
    const current = currentRoomAndPlayer();
    if (current?.room.mode === "bot") act(current.room, current.player);
  };
  on("use_bot_hint", ({ nonce }) => {
    withBot((room, player) => void useBotReward(ctx, room, player, "hint", nonce));
  });
  on("use_bot_extra_life", ({ nonce }) => {
    withBot((room, player) => void useBotReward(ctx, room, player, "extra_life", nonce));
  });
  on("decline_extra_life", () => withBot((room, player) => declineExtraLife(ctx, room, player)));
  on("bot_ad_pause", () => withBot((room) => pauseForAd(ctx, room)));
  on("bot_ad_resume", () => withBot((room) => resumeAfterAd(ctx, room)));

  // ── Rematch ──────────────────────────────────────────────────────────────
  // The opponent asked first. If they dropped out since, wait for them: the
  // new game would start against an empty seat.
  function acceptRematch(room: Room, player: Player): void {
    const opponent = opponentOf(room, player);
    if (!opponent || !isPlayerConnected(ctx, opponent)) {
      socket.emit("error", { message: "Ton adversaire est déconnecté : attends son retour." });
      return;
    }
    startRematch(ctx, room);
  }

  on("request_rematch", () => {
    const current = currentRoomAndPlayer();
    if (!current || current.room.phase !== "ended" || current.room.players.length < 2) return;
    if (opponentBlocked(ctx, current.room, current.player)) return;
    if (refuseNewGame()) return;

    // Both asked at the same time: that's a yes.
    if (current.room.rematchRequestedBy && current.room.rematchRequestedBy !== current.player.id) {
      acceptRematch(current.room, current.player);
      return;
    }
    current.room.rematchRequestedBy = current.player.id;
    io.to(current.room.code).emit("rematch_requested", { byPlayerId: current.player.id });
    driveBot(ctx, current.room); // the computer always accepts
  });

  on("accept_rematch", () => {
    const current = currentRoomAndPlayer();
    if (!current) return;
    const { room, player } = current;
    if (room.phase !== "ended" || room.players.length < 2) return;
    // Only the player who did *not* ask can accept.
    if (!room.rematchRequestedBy || room.rematchRequestedBy === player.id) return;
    if (opponentBlocked(ctx, room, player)) return;
    if (refuseNewGame()) return;
    acceptRematch(room, player);
  });

  // ── Disconnect ───────────────────────────────────────────────────────────
  socket.on("disconnect", () => {
    if (idleTimer) clearTimeout(idleTimer);

    try {
      // A newer tab took over this session: nothing to clean up.
      if (session.socketId !== socket.id) return;
      session.socketId = null;
      removeFromQueue(ctx, session.token);

      const room = roomOf(ctx, session);
      if (!room) {
        ctx.sessions.delete(session.token);
        return;
      }

      holdSeat(ctx, session, room);
      updateTimer(ctx, room); // pauses the clock until they're back
    } catch (err) {
      logger.error({ err }, "Disconnect handler failed");
    }
  });
}
