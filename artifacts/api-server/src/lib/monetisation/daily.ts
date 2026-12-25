import { loadDb } from "../database";
import { remoteConfig } from "./config";
import { type Db, credit } from "./ledger";

// Regular gifts: the free daily chest and the monthly Éclats of AnimeWho+.

// One chest a day; seven days in a row lead to the big one, then it starts again.
export const CHEST_REWARDS = [20, 25, 30, 35, 40, 50, 100];

// The game is French: a day starts at midnight in Paris, for everyone.
const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" });
export const dayKey = (date: Date): string => dayFormat.format(date);

const previousDay = (day: string): string =>
  new Date(Date.parse(`${day}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** Position in the 7-day cycle (1-7) of the chest of `day`, given the days already opened. */
export function streakDayFor(day: string, opened: ReadonlySet<string>): number {
  let before = 0;
  for (let d = previousDay(day); opened.has(d); d = previousDay(d)) before += 1;
  return (before % CHEST_REWARDS.length) + 1;
}

export interface DailyChest {
  available: boolean;
  streakDay: number; // of today's chest, opened or not
  reward: number;
}

export async function dailyChest(playerId: string, now = new Date()): Promise<DailyChest> {
  const m = await loadDb();
  const { and, desc, eq } = await import("drizzle-orm");
  const rows = await m.db
    .select({ ref: m.walletLedgerTable.ref })
    .from(m.walletLedgerTable)
    .where(and(eq(m.walletLedgerTable.playerId, playerId), eq(m.walletLedgerTable.reason, "daily_chest")))
    .orderBy(desc(m.walletLedgerTable.id))
    .limit(1000);
  const opened = new Set(rows.map((r) => r.ref.slice(-10)));
  const today = dayKey(now);
  const streakDay = streakDayFor(today, opened);
  return { available: !opened.has(today), streakDay, reward: CHEST_REWARDS[streakDay - 1]! };
}

/** Opens today's chest; null when it was already opened. */
export async function openDailyChest(
  playerId: string,
  now = new Date(),
): Promise<{ reward: number; streakDay: number; shardsBalance: number } | null> {
  const m = await loadDb();
  const { eq } = await import("drizzle-orm");
  const { reward, streakDay } = await dailyChest(playerId, now);
  return m.db.transaction(async (tx) => {
    // (reason, ref) is unique: two taps at once open one chest.
    if (!(await credit(tx, m, playerId, reward, "daily_chest", `${playerId}:${dayKey(now)}`))) return null;
    const [row] = await tx
      .select({ balance: m.playersTable.shardsBalance })
      .from(m.playersTable)
      .where(eq(m.playersTable.id, playerId));
    return { reward, streakDay, shardsBalance: row!.balance };
  });
}

/** AnimeWho+: Éclats every 30 days while the subscription is active. */
export async function creditPlusMonthly(m: Db, playerId: string, now = new Date()): Promise<void> {
  const { and, eq, gt, isNull, or, sql } = await import("drizzle-orm");
  const amount = remoteConfig().plus_monthly_shards;
  if (amount <= 0) return;
  const { entitlementsTable: ent, walletLedgerTable: ledger } = m;
  const [active] = await m.db
    .select({ id: ent.id })
    .from(ent)
    .where(and(eq(ent.playerId, playerId), eq(ent.entitlement, "plus"), or(isNull(ent.expiresAt), gt(ent.expiresAt, sql`now()`))));
  if (!active) return;
  const [recent] = await m.db
    .select({ id: ledger.id })
    .from(ledger)
    .where(and(eq(ledger.playerId, playerId), eq(ledger.reason, "plus_monthly"), gt(ledger.createdAt, sql`now() - interval '30 days'`)))
    .limit(1);
  if (recent) return;
  await m.db.transaction((tx) => credit(tx, m, playerId, amount, "plus_monthly", `${playerId}:${dayKey(now)}`));
}
