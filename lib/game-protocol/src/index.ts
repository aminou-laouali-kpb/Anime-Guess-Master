// The real-time contract between the clients (web app, mobile app) and the API
// server. The web app and the server import from here, so an event or payload
// can only change in one place. The mobile app (mobile/, in Dart) mirrors it by
// hand: change mobile/lib/domain/models/protocol_models.dart too.

// Traits the server can check itself, so the answer can't be a lie.
export const VERIFIABLE_ATTRIBUTES = [
  "hairColor",
  "eyeColor",
  "gender",
  "ageRange",
  "species",
  "alignment",
  "role",
  "anime",
] as const;
export type VerifiableAttribute = (typeof VERIFIABLE_ATTRIBUTES)[number];

// Reactions are picked from a fixed set: no free text, nothing to moderate.
export const REACTIONS = ["👍", "😂", "😮", "😅", "🤔", "😱", "🔥", "👏"] as const;
export type Reaction = (typeof REACTIONS)[number];

export const BOT_LEVELS = ["easy", "normal", "hard"] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

// Who is connected: a browser, or the native mobile app. Decided by the server
// (see client-info.ts), not taken from the client's word alone.
export type ClientKind = "web" | "mobile";

// Why a player reports their opponent.
export const REPORT_REASONS = ["insult", "sexual", "hate", "spam", "cheating", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

// The Socket.IO handshake (`auth`). Everything is optional and validated by the
// server. The web app only sends the first two.
export interface HandshakeAuth {
  token?: string; // secret session token: takes the player's seat back
  profile?: string; // secret profile token: statistics, wallet
  client?: "mobile";
  appVersion?: string; // x.y.z, refused below MIN_MOBILE_VERSION
  platform?: "ios" | "android";
  device?: string; // random install id, hashed by the server
  blocked?: string[]; // blockKeys of the players this one blocked
  verifiedOnly?: boolean; // refuse free questions from opponents
}

export type RoomMode = "quick" | "private" | "bot";
export type RoomPhase = "waiting" | "selection" | "playing" | "ended";
// When the player who moved first finds the character and the second player
// then finds theirs with their last-chance guess too, the tie is broken:
// "tiebreak_lives": the one who lost fewer lives wins;
// "tiebreak_time": equal lives, the one who spent less time on their turns wins;
// "draw": still level (lives and time within TIEBREAK_MIN_GAP_MS).
export type GameOverReason =
  | "correct_guess"
  | "out_of_lives"
  | "opponent_left"
  | "draw"
  | "tiebreak_lives"
  | "tiebreak_time"
  // The opponent left before the game began: nobody won, nothing is recorded.
  | "cancelled";

export interface PlayerState {
  id: string;
  name: string;
  lives: number;
}

// A character as sent to clients (the server resolves the portrait URL).
export interface BoardCharacter {
  id: string;
  name: string;
  anime: string;
  gender: string;
  hairColor: string;
  eyeColor: string;
  ageRange: string;
  species: string;
  powers: string[];
  alignment: string;
  role: string;
  imageUrl: string | null;
}

export interface QnaPayload {
  type: "qna";
  answer: "yes" | "no";
  askerId: string;
  // Free question: typed by the asker, answered (honestly or not) by the opponent.
  question: string | null;
  // Verified question: a trait/value pair the server answers from the data.
  verified: boolean;
  attribute: VerifiableAttribute | null;
  value: string | null;
}

export type LogEntry =
  | QnaPayload
  | { type: "guess"; guesserId: string; guessedCharacterId: string; correct?: boolean }
  | { type: "timeout"; playerId: string };

// actingPlayerId: who must act before the deadline (null = both players).
export interface TimerPayload {
  actingPlayerId: string | null;
  msLeft: number | null;
}

export interface BotRewardPayload {
  kind: "hint" | "extra_life";
  status: "granted" | "pending" | "refused";
  eliminatedIds?: string[]; // hint: characters that aren't the computer's
  lives?: number; // extra_life
}

export interface RoomSnapshot {
  code: string;
  phase: RoomPhase;
  players: PlayerState[];
  characters: BoardCharacter[];
  myCharacterId: string | null;
  myEliminatedIds: string[];
  opponentReady: boolean;
  opponentConnected: boolean;
  mode: RoomMode;
  currentTurnPlayerId: string | null;
  pendingQuestion: string | null;
  awaitingAnswerFor: string | null;
  log: LogEntry[];
  winnerId: string | null;
  gameOverReason: GameOverReason | null;
  opponentCharacterId: string | null;
  rematchRequestedBy: string | null;
  // Set after the first player found the character: this player gets one
  // final guess to even things out (and ask nothing more).
  lastChanceFor: string | null;
  // Against the computer: waiting for the player to continue or give up.
  extraLifePending: boolean;
  timer: TimerPayload;
  // On the end screen, so a reload shows the same result.
  turnMs?: Record<string, number>;
  ratingUpdate?: RatingUpdate | null;
  opponentName?: string | null; // still known once the opponent left the room
}

export interface PlayerStats {
  id: string;
  name: string;
  rating: number;
  rank: number | null;
  gamesPlayed: number;
  rankedGames: number;
  wins: number;
  losses: number;
  currentStreak: number;
  bestStreak: number;
}

export interface MyStatsPayload {
  enabled: boolean;
  minRankedGames: number;
  stats: PlayerStats | null; // null until the first finished game
}

export interface RatingUpdate {
  ranked: boolean;
  rating: number;
  delta: number;
}

export interface RoomStartPayload {
  code: string;
  phase: RoomPhase;
  players: PlayerState[];
  characters: BoardCharacter[];
  mode: RoomMode;
}

export interface ClientToServerEvents {
  join_lobby: (payload: { name: string }) => void;
  create_room: (payload: { name: string }) => void;
  // extraLife: this client can handle extra_life_offer (rewarded videos).
  play_vs_bot: (payload: { name: string; level: BotLevel; extraLife?: boolean }) => void;
  join_room: (payload: { code: string; name: string }) => void;
  // The ack tells the client that anything received before it is stale.
  leave_room: (ack?: () => void) => void;
  select_character: (payload: { characterId: string }) => void;
  ask_question: (
    payload: { question: string } | { attribute: VerifiableAttribute; value: string },
  ) => void;
  answer_question: (payload: { answer: "yes" | "no" }) => void;
  make_guess: (payload: { characterId: string }) => void;
  sync_eliminations: (payload: { eliminatedIds: string[] }) => void;
  request_rematch: () => void;
  get_my_stats: () => void;
  react: (payload: { emoji: Reaction }) => void;
  accept_rematch: () => void;
  // Moderation of what players write (names, free questions). Works on the
  // current opponent, even after they left the room.
  report_player: (payload: { reason: ReportReason }) => void;
  block_player: () => void;
  set_verified_only: (payload: { enabled: boolean }) => void;
  // Games against the computer only. The nonce comes from POST /me/ad-offers.
  use_bot_hint: (payload: { nonce: string }) => void;
  use_bot_extra_life: (payload: { nonce: string }) => void;
  decline_extra_life: () => void;
  // Stops the clocks while a rewarded video plays (60 s at most, twice a game).
  bot_ad_pause: () => void;
  bot_ad_resume: () => void;
}

export interface ServerToClientEvents {
  session: (payload: { token: string; playerId: string; client: ClientKind }) => void;
  profile: (payload: { token: string }) => void;
  my_stats: (payload: MyStatsPayload) => void;
  rating_update: (payload: RatingUpdate) => void;
  state_sync: (payload: { room: RoomSnapshot | null }) => void;
  in_queue: (payload: { position: number }) => void;
  room_created: (payload: { code: string }) => void;
  room_joined: (payload: RoomStartPayload) => void;
  opponent_ready: () => void;
  game_start: (payload: { currentTurnPlayerId: string; players: PlayerState[] }) => void;
  question_asked: (payload: { question: string; askerId: string }) => void;
  awaiting_answer: (payload: { question: string }) => void;
  question_answered: (payload: QnaPayload & { currentTurnPlayerId: string }) => void;
  wrong_guess: (payload: {
    guesserId: string;
    guessedCharacterId: string;
    lives: number;
    currentTurnPlayerId: string;
  }) => void;
  game_over: (payload: {
    winnerId: string | null; // null on a draw
    reason: GameOverReason;
    // Time each player spent on their own turns (ms), by player id: sent when
    // both players found the character, so the end screen can explain the tiebreak.
    turnMs?: Record<string, number>;
    opponentCharacterId: string | null;
    // The guess or timeout that ended the game, for the recap.
    finalEntry?: LogEntry;
  }) => void;
  // The first player guessed right; this player gets one final guess.
  last_chance: (payload: { playerId: string }) => void;
  // cancelled: they left before the game began. The character is theirs, when
  // the game had begun.
  opponent_left: (payload: { cancelled: boolean; opponentCharacterId: string | null }) => void;
  timer: (payload: TimerPayload) => void;
  reaction: (payload: { playerId: string; emoji: Reaction }) => void;
  character_assigned: (payload: { characterId: string }) => void;
  turn_timeout: (payload: {
    playerId: string;
    lives: number;
    currentTurnPlayerId: string;
    while: "answering" | "playing";
  }) => void;
  opponent_disconnected: (payload: { graceSeconds: number }) => void;
  opponent_reconnected: () => void;
  rematch_requested: (payload: { byPlayerId: string }) => void;
  rematch_started: (payload: RoomStartPayload) => void;
  // ok: false when this player already sent too many reports.
  player_reported: (payload: { ok: boolean }) => void;
  // The client keeps the key and sends it back in the handshake (`blocked`).
  player_blocked: (payload: { blockKey: string; name: string }) => void;
  // Éclats credited for the finished game; gameRef lets the app double them.
  shards_earned: (payload: { gameRef: string; amount: number; shardsBalance: number }) => void;
  // Last life lost against the computer: the game waits this long for the
  // player to continue (use_bot_extra_life) or give up (decline_extra_life).
  extra_life_offer: (payload: { seconds: number }) => void;
  // "pending": AdMob hasn't confirmed the video yet, ask again in 2-3 s.
  bot_reward: (payload: BotRewardPayload) => void;
  error: (payload: { message: string }) => void;
  // Sent just before the server closes the connection on purpose. Only "idle"
  // may be reconnected automatically: two tabs would steal the seat in turn.
  session_closed: (payload: { reason: "replaced" | "idle" | "flood"; message: string }) => void;
}
