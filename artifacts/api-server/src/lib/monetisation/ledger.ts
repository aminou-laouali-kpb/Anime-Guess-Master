import { randomBytes } from "crypto";
import { hashToken, loadDb } from "../database";
import { logger } from "../logger";
import { remoteConfig } from "./config";

// The Éclats ledger: every change of a balance goes through credit().

export type Db = Awaited<ReturnType<typeof loadDb>>;
export type Tx = Parameters<Parameters<Db["db"]["transaction"]>[0]>[0];

/**
 * Adds a ledger row and updates the balance, once per (reason, ref).
 * Returns false when this (reason, ref) was already applied.
 */
export async function credit(
  tx: Tx,
  m: Db,
  playerId: string,
  delta: number,
  reason: string,
  ref: string,
): Promise<boolean> {
  const { sql, eq } = await import("drizzle-orm");
  const inserted = await tx
    .insert(m.walletLedgerTable)
    .values({ playerId, delta, reason, ref })
    .onConflictDoNothing()
    .returning({ id: m.walletLedgerTable.id });
  if (inserted.length === 0) return false;
  await tx
    .update(m.playersTable)
    .set({ shardsBalance: sql`${m.playersTable.shardsBalance} + ${delta}` })
    .where(eq(m.playersTable.id, playerId));
  logger.info({ playerId, delta, reason }, "Éclats ledger entry");
  return true;
}

/** How many ledger rows with these reasons the player got in the last 24 h. */
async function creditsToday(tx: Tx, m: Db, playerId: string, reasons: string[]): Promise<number> {
  const { and, count, eq, gt, inArray, sql } = await import("drizzle-orm");
  const [row] = await tx
    .select({ value: count() })
    .from(m.walletLedgerTable)
    .where(
      and(
        eq(m.walletLedgerTable.playerId, playerId),
        inArray(m.walletLedgerTable.reason, reasons),
        gt(m.walletLedgerTable.createdAt, sql`now() - interval '24 hours'`),
      ),
    );
  return Number(row?.value ?? 0);
}

// ── Éclats earned by finishing a game ─────────────────────────────────────────

export const GAME_REASONS = ["pvp_win", "pvp_loss", "bot_game"];

export interface GameShards {
  gameRef: string; // names the game when asking to double its Éclats
  amount: number;
  shardsBalance: number;
}

export const ledgerRef = (gameRef: string, playerId: string) => `${gameRef}:${playerId}`;

/** Credits a finished game against a human. The player's row must be locked. */
export async function creditPvpGame(
  tx: Tx,
  m: Db,
  player: { id: string; shardsBalance: number },
  gameRef: string,
  won: boolean,
): Promise<GameShards | null> {
  const config = remoteConfig();
  const amount = won ? config.shards_pvp_win : config.shards_pvp_loss;
  // Two accounts of one person could play each other all day: bounded.
  if (amount <= 0 || (await creditsToday(tx, m, player.id, ["pvp_win", "pvp_loss"])) >= config.shards_pvp_daily_cap) return null;
  await credit(tx, m, player.id, amount, won ? "pvp_win" : "pvp_loss", ledgerRef(gameRef, player.id));
  return { gameRef, amount, shardsBalance: player.shardsBalance + amount };
}

/** Credits a finished game against the computer (known profiles only, a few a day). */
export async function creditBotGame(profileToken: string): Promise<GameShards | null> {
  const m = await loadDb();
  const { and, eq, isNull } = await import("drizzle-orm");
  const config = remoteConfig();
  const amount = config.shards_bot_game;
  if (amount <= 0) return null;
  return m.db.transaction(async (tx) => {
    const [player] = await tx
      .select({ id: m.playersTable.id, shardsBalance: m.playersTable.shardsBalance })
      .from(m.playersTable)
      .where(and(eq(m.playersTable.tokenHash, hashToken(profileToken)), isNull(m.playersTable.deletedAt)))
      .for("update");
    if (!player || (await creditsToday(tx, m, player.id, ["bot_game"])) >= config.shards_bot_daily_cap) return null;
    const gameRef = `bot-${randomBytes(9).toString("base64url")}`;
    await credit(tx, m, player.id, amount, "bot_game", ledgerRef(gameRef, player.id));
    return { gameRef, amount, shardsBalance: player.shardsBalance + amount };
  });
}
