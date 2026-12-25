import { isIPv4 } from "net";
import { rankingLimits } from "../limits";
import { networkKey } from "../rate-limit";
import type { Engine, Player } from "./state";

// Profiles are free, so "2 ranked games per pair of profiles" alone lets one
// person with two connections climb with a new account per game. This caps the
// ranked games between two NETWORKS over 24 h. In memory only: no address is
// stored, and forgetting the counts on a redeploy is fine.

const DAY_MS = 24 * 60 * 60_000;

/** Takes one of the pair's ranked games: a function to give it back, or null when none is left. */
export function reserveRankedPair(ctx: Engine, a: Player, b: Player): (() => void) | null {
  const limits = rankingLimits();
  const [netA, netB] = [networkKey(a.ip), networkKey(b.ip)];
  // Carriers put many subscribers behind one IPv4 address (CGNAT).
  const shared = [{ player: a, net: netA }, { player: b, net: netB }].some(
    ({ player, net }) => player.client === "mobile" && isIPv4(net),
  );
  const max = shared ? limits.networkPairRankedPerDayMobile : limits.networkPairRankedPerDay;

  const since = Date.now() - DAY_MS;
  for (const [key, times] of ctx.rankedPairs) if (times.at(-1)! < since) ctx.rankedPairs.delete(key);

  const key = [netA, netB].sort().join("|");
  const recent = (ctx.rankedPairs.get(key) ?? []).filter((t) => t >= since);
  if (recent.length >= max) return null;
  const now = Date.now();
  ctx.rankedPairs.set(key, [...recent, now]);
  return () => {
    const times = ctx.rankedPairs.get(key) ?? [];
    const i = times.indexOf(now);
    if (i !== -1) times.splice(i, 1);
    if (times.length === 0) ctx.rankedPairs.delete(key);
  };
}
