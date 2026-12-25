import type { BotRewardPayload } from "@workspace/game-protocol";
import { remainingCandidates } from "../bot";
import { databaseEnabled } from "../database";
import { logger } from "../logger";
import { type GameRewardKey, remoteConfig } from "../monetisation/config";
import { consumeGameReward } from "../monetisation/wallet";
import { memoryOf } from "./bot-driver";
import { AD_PAUSE_MS, HINT_SIZE, MAX_AD_PAUSES } from "./config";
import { characterById } from "./casts";
import { opponentOf } from "./rooms";
import { endGame } from "./rules";
import { type Character, type Engine, type Player, type Room, emitToPlayer } from "./state";
import { updateTimer } from "./timers";

// Rewarded videos in games against the computer: a hint, one more life, and
// the clocks stopped while the video plays. Never available between humans.

const NONCE_RE = /^[A-Za-z0-9_-]{8,64}$/;

/** Can this player, who just lost their last life, be offered to continue? */
export function canOfferExtraLife(room: Room, loser: Player): boolean {
  return (
    databaseEnabled &&
    room.mode === "bot" &&
    room.extraLifeWanted &&
    !loser.isBot &&
    room.extraLivesUsed < remoteConfig().rw_bot_extra_life_per_game
  );
}

function usable(room: Room, player: Player, kind: BotRewardPayload["kind"]): boolean {
  if (room.mode !== "bot" || room.phase !== "playing" || player.isBot) return false;
  if (kind === "extra_life") return room.extraLifePending;
  return !room.extraLifePending && !room.lastChanceFor && room.hintsUsed < remoteConfig().rw_bot_hint_per_game;
}

// Characters that can't be the computer's: first those the player can't rule
// out from the answers so far, so the hint is always worth a video.
function hintFor(room: Room, player: Player): string[] {
  const secret = opponentOf(room, player)?.selectedCharacterId;
  const board = room.characterIds.map(characterById).filter((c): c is Character => Boolean(c));
  const possible = new Set(remainingCandidates(board, memoryOf(room, player)).map((c) => c.id));
  return room.characterIds
    .filter((id) => id !== secret && !player.eliminatedIds.includes(id))
    .map((id) => ({ id, order: (possible.has(id) ? 0 : 1) + Math.random() }))
    .sort((a, b) => a.order - b.order)
    .slice(0, HINT_SIZE)
    .map(({ id }) => id);
}

export async function useBotReward(
  ctx: Engine,
  room: Room,
  player: Player,
  kind: BotRewardPayload["kind"],
  nonce: unknown,
): Promise<void> {
  const send = (payload: BotRewardPayload) => emitToPlayer(ctx, player, "bot_reward", payload);
  const round = room.round;
  const refused = () => send({ kind, status: "refused" });
  if (!databaseEnabled || room.rewardInFlight || typeof nonce !== "string" || !NONCE_RE.test(nonce) || !usable(room, player, kind)) {
    refused();
    return;
  }

  // One at a time: two requests can't both pass the per-game limit.
  room.rewardInFlight = true;
  let status: "granted" | "pending" | "refused" = "refused";
  try {
    const key: GameRewardKey = kind === "hint" ? "bot_hint" : "bot_extra_life";
    status = await consumeGameReward(player.profileToken, nonce, key);
  } catch (err) {
    logger.error({ err }, "Failed to use an in-game reward");
    status = "pending"; // database trouble: the video isn't lost, ask again
  } finally {
    room.rewardInFlight = false;
  }
  if (status !== "granted") {
    send({ kind, status });
    return;
  }
  // The game may have moved on while the database answered.
  if (!ctx.rooms.has(room.code) || room.round !== round || !usable(room, player, kind)) {
    refused();
    return;
  }

  if (kind === "hint") {
    room.hintsUsed += 1;
    const eliminatedIds = hintFor(room, player);
    player.eliminatedIds = [...player.eliminatedIds, ...eliminatedIds];
    send({ kind, status, eliminatedIds });
    return;
  }
  room.extraLivesUsed += 1;
  room.extraLifePending = false;
  player.lives = 1;
  send({ kind, status, lives: player.lives });
  updateTimer(ctx, room);
}

/** The player gives up instead of watching a video for another life. */
export function declineExtraLife(ctx: Engine, room: Room, player: Player): void {
  if (!room.extraLifePending || player.isBot) return;
  room.extraLifePending = false;
  endGame(ctx, room, opponentOf(room, player)?.id ?? null, "out_of_lives");
}

export function pauseForAd(ctx: Engine, room: Room): void {
  if (room.mode !== "bot" || room.phase !== "playing" || room.adPause || room.adPauses >= MAX_AD_PAUSES) return;
  room.adPauses += 1;
  room.adPause = setTimeout(() => {
    try {
      if (ctx.rooms.has(room.code)) resumeAfterAd(ctx, room);
    } catch (err) {
      logger.error({ err }, "Resuming after an ad failed");
    }
  }, AD_PAUSE_MS);
  updateTimer(ctx, room);
}

export function resumeAfterAd(ctx: Engine, room: Room): void {
  if (!room.adPause) return;
  clearTimeout(room.adPause);
  room.adPause = null;
  updateTimer(ctx, room);
}
