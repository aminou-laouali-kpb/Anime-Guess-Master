import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GetMyAccountResponse, OpenDailyChestResponse } from "@workspace/api-zod";
import { CHEST_REWARDS, streakDayFor } from "../lib/monetisation/daily";
import { type Game, type TestClient, type TestServer, api, connectClient, mobileAuth, playToFirstPlayerWin, startServer, wait } from "./helpers";
import { type FakeAdmob, startFakeAdmob } from "./ssv-keys";

// Éclats earned by playing, daily chest, and rewarded videos inside games
// against the computer. GAME_TIME_SCALE=0.05: turn 3 s, extra life offer
// 4.5 s, video pause 3 s.

// The computer only asks questions here, so it never wins before the test is done.
vi.mock("../lib/bot", async (original) => ({
  ...(await original<typeof import("../lib/bot")>()),
  chooseBotMove: () => ({ type: "ask", attribute: "gender", value: "male" }),
}));

describe("daily chest streak", () => {
  it("counts consecutive days, restarts after a gap and after day 7", () => {
    expect(streakDayFor("2026-03-01", new Set())).toBe(1);
    expect(streakDayFor("2026-03-01", new Set(["2026-02-28"]))).toBe(2);
    expect(streakDayFor("2026-03-01", new Set(["2026-02-27"]))).toBe(1);
    const week = ["23", "24", "25", "26", "27", "28"].map((d) => `2026-02-${d}`);
    expect(streakDayFor("2026-03-01", new Set(week))).toBe(7);
    expect(streakDayFor("2026-03-01", new Set(["2026-02-22", ...week]))).toBe(1);
  });
});

describe.skipIf(!process.env["DATABASE_URL"])("rewards (Postgres)", () => {
  let server: TestServer;
  let admob: FakeAdmob;
  let query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
  const savedKeysUrl = process.env["ADMOB_SSV_KEYS_URL"];
  const open: TestClient[] = [];
  let n = 1;
  const ip = () => `198.19.${n >> 8}.${n++ & 255}`;

  beforeAll(async () => {
    admob = await startFakeAdmob();
    process.env["ADMOB_SSV_KEYS_URL"] = admob.url;
    server = await startServer();
    const { pool } = await import("@workspace/db");
    await (await import("../lib/stats")).initStats();
    query = (sql, params) => pool.query(sql, params);
  });
  afterAll(async () => {
    open.forEach((c) => c.close());
    await server.close();
    await admob.close();
    if (savedKeysUrl === undefined) delete process.env["ADMOB_SSV_KEYS_URL"];
    else process.env["ADMOB_SSV_KEYS_URL"] = savedKeysUrl;
  });
  beforeEach(async () => {
    delete process.env["REMOTE_CONFIG_JSON"];
    await query("TRUNCATE games, players, entitlements, wallet_ledger, ad_offers, ad_rewards RESTART IDENTITY CASCADE");
  });

  async function player(extra: Record<string, unknown> = {}) {
    const { body } = await api(server, "/me", { method: "POST", body: { name: "Test" }, ip: ip() });
    const client = await connectClient(server, { ip: ip(), profile: body.profileToken, auth: mobileAuth(extra) });
    open.push(client);
    return { id: body.playerId as string, token: body.profileToken as string, client };
  }
  type P = Awaited<ReturnType<typeof player>>;
  const account = async (p: P) => GetMyAccountResponse.parse((await api(server, "/me/entitlements", { token: p.token, ip: ip() })).body);
  const offer = (p: P, rewardKey: string, gameRef?: string) =>
    api(server, "/me/ad-offers", { method: "POST", token: p.token, body: { adUnit: `rw_${rewardKey}`, rewardKey, gameRef }, ip: ip() });
  const watched = (p: P, nonce: string) =>
    api(server, `/admob/ssv?${admob.signedQuery({ ad_unit: "1", custom_data: nonce, timestamp: String(Date.now()), transaction_id: `tx-${nonce}`, user_id: p.id })}`, { ip: ip() });
  const claim = (p: P, nonce: string) => api(server, "/me/ad-rewards/claim", { method: "POST", token: p.token, body: { nonce }, ip: ip() });

  async function privateGame(a: P, b: P): Promise<Game> {
    a.client.emit("create_room", { name: "A" });
    const { code } = await a.client.next("room_created");
    b.client.emit("join_room", { code, name: "B" });
    await a.client.until(() => a.client.has("room_joined") && b.client.has("room_joined"));
    const board = b.client.last("room_joined")!["characters"] as Record<string, unknown>[];
    a.client.emit("select_character", { characterId: board[0]!["id"] });
    b.client.emit("select_character", { characterId: board[1]!["id"] });
    await a.client.until(() => a.client.has("game_start") && b.client.has("game_start"));
    return { a: a.client, b: b.client, board, aChar: board[0]!["id"] as string, bChar: board[1]!["id"] as string };
  }

  async function botGame(p: P, extraLife = true) {
    p.client.emit("play_vs_bot", { name: "Test", level: "easy", extraLife });
    const { characters } = await p.client.next("room_joined");
    p.client.emit("select_character", { characterId: (characters as { id: string }[])[0]!.id });
    await p.client.next("game_start");
    return (characters as { id: string }[]).map((c) => c.id);
  }
  const events = (p: P, name: string) => p.client.events.filter(([e]) => e === name).map(([, v]) => v);
  // Whose turn it is, from the latest event that says so.
  const myTurn = (p: P) => {
    const last = [...p.client.events].reverse().find(([, v]) => v && typeof v === "object" && "currentTurnPlayerId" in v);
    return last?.[1]["currentTurnPlayerId"] === p.client.playerId;
  };
  const untilMyTurn = (p: P) => p.client.until(() => myTurn(p), 5000, "my turn");
  async function useVideo(p: P, kind: "hint" | "extra_life") {
    const o = await offer(p, `bot_${kind}`);
    expect(o.status).toBe(201);
    await watched(p, o.body.nonce);
    const answer = p.client.next("bot_reward");
    p.client.emit(`use_bot_${kind}`, { nonce: o.body.nonce });
    return { reward: await answer, nonce: o.body.nonce as string };
  }
  // A hint names characters that are surely wrong: use them to lose lives.
  async function loseAllLives(p: P) {
    const { reward } = await useVideo(p, "hint");
    const wrong = reward["eliminatedIds"] as string[];
    for (const id of wrong) {
      await untilMyTurn(p);
      p.client.emit("make_guess", { characterId: id });
      await wait(60);
    }
  }

  it("credits a finished game to both players, and doubles it once", async () => {
    const [a, b] = [await player(), await player()];
    const { mover } = await playToFirstPlayerWin(await privateGame(a, b));
    await a.client.until(() => a.client.has("shards_earned") && b.client.has("shards_earned"));
    const [winner, loser] = mover === a.client ? [a, b] : [b, a];
    expect(winner.client.last("shards_earned")).toMatchObject({ amount: 20, shardsBalance: 20 });
    expect(loser.client.last("shards_earned")).toMatchObject({ amount: 10, shardsBalance: 10 });

    const gameRef = winner.client.last("shards_earned")!["gameRef"] as string;
    const [first, second] = [await offer(winner, "double_shards", gameRef), await offer(winner, "double_shards", gameRef)];
    expect(first.body).toMatchObject({ amount: 20 });
    await watched(winner, first.body.nonce);
    await watched(winner, second.body.nonce);
    expect((await claim(winner, first.body.nonce)).body).toEqual({ status: "credited", amount: 20, shardsBalance: 40 });
    expect((await claim(winner, second.body.nonce)).body).toMatchObject({ amount: 0, shardsBalance: 40 });
    expect(await offer(winner, "double_shards", gameRef)).toMatchObject({ status: 409, body: { error: "already_doubled" } });
    expect((await offer(winner, "double_shards", "game-999")).body).toEqual({ error: "unknown_game" });
    expect((await offer(winner, "double_shards")).body).toEqual({ error: "unknown_game" });
  });

  it("gives nothing when a player quits at once, and stops at the daily cap", async () => {
    const [a, b] = [await player(), await player()];
    await privateGame(a, b);
    b.client.emit("leave_room");
    await a.client.until(() => a.client.has("rating_update"));
    expect((await account(a)).shardsBalance).toBe(0);

    process.env["REMOTE_CONFIG_JSON"] = '{"shards_pvp_daily_cap":0}';
    a.client.emit("leave_room");
    await wait(50);
    a.client.events.length = b.client.events.length = 0;
    await playToFirstPlayerWin(await privateGame(a, b));
    await a.client.until(() => a.client.has("rating_update"));
    expect((await account(a)).shardsBalance + (await account(b)).shardsBalance).toBe(0);
  });

  it("doesn't bring a deleted profile back when its game ends", async () => {
    const [a, b] = [await player(), await player()];
    const game = await privateGame(a, b);
    await api(server, "/me", { method: "DELETE", token: a.token, ip: ip() });
    await playToFirstPlayerWin(game);
    await b.client.until(() => b.client.has("shards_earned"));
    expect((await api(server, "/me/entitlements", { token: a.token, ip: ip() })).status).toBe(404);
    const { rows } = await query("SELECT name FROM players WHERE deleted_at IS NULL");
    expect(rows).toEqual([{ name: "B" }]);
  });

  it("opens the daily chest once a day, with a growing streak", async () => {
    const p = await player();
    const chest = () => api(server, "/me/daily-chest", { method: "POST", token: p.token, ip: ip() });
    expect((await account(p)).dailyChest).toEqual({ available: true, streakDay: 1, reward: 20 });
    const both = await Promise.all([chest(), chest()]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(OpenDailyChestResponse.parse(both.find((r) => r.status === 200)!.body)).toEqual({ reward: 20, streakDay: 1, shardsBalance: 20 });
    expect((await account(p)).dailyChest).toEqual({ available: false, streakDay: 1, reward: 20 });
    // Yesterday's chest instead of today's: day 2 now.
    const { dayKey } = await import("../lib/monetisation/daily");
    const yesterday = dayKey(new Date(Date.now() - 86_400_000));
    await query("UPDATE wallet_ledger SET ref = $1 WHERE reason = 'daily_chest'", [`${p.id}:${yesterday}`]);
    expect((await account(p)).dailyChest).toEqual({ available: true, streakDay: 2, reward: CHEST_REWARDS[1] });
  });

  it("gives AnimeWho+ subscribers their Éclats every 30 days", async () => {
    const p = await player();
    await query("INSERT INTO entitlements (player_id, entitlement, source, expires_at) VALUES ($1, 'plus', 'grant', now() + interval '1 day')", [p.id]);
    expect((await account(p)).shardsBalance).toBe(150);
    expect((await account(p)).shardsBalance).toBe(150);
    await query("UPDATE wallet_ledger SET created_at = now() - interval '31 days', ref = 'old' WHERE reason = 'plus_monthly'");
    expect((await account(p)).shardsBalance).toBe(300);
    await query("UPDATE wallet_ledger SET created_at = now() - interval '31 days', ref = 'old-' || id WHERE reason = 'plus_monthly'");
    await query("UPDATE entitlements SET expires_at = now() - interval '1 minute'");
    expect((await account(p)).shardsBalance).toBe(300);
  });

  it("gives one hint per game against the computer, never the computer's character", async () => {
    const p = await player();
    const board = await botGame(p);
    const { reward, nonce } = await useVideo(p, "hint");
    expect(reward).toMatchObject({ kind: "hint", status: "granted" });
    const ids = reward["eliminatedIds"] as string[];
    expect(new Set(ids).size).toBe(3);
    expect(ids.every((id) => board.includes(id))).toBe(true);
    // Same video again, then another one: refused.
    p.client.emit("use_bot_hint", { nonce });
    expect(await p.client.next("bot_reward")).toEqual({ kind: "hint", status: "refused" });
    expect((await useVideo(p, "hint")).reward).toEqual({ kind: "hint", status: "refused" });
    // The unused video isn't turned into Éclats either.
    expect((await claim(p, nonce)).status).toBe(404);
    expect((await account(p)).shardsBalance).toBe(0);
  });

  it("answers pending until AdMob confirms, and refuses hints between humans", async () => {
    const [a, b] = [await player(), await player()];
    await botGame(a);
    const o = await offer(a, "bot_hint");
    a.client.emit("use_bot_hint", { nonce: o.body.nonce });
    expect(await a.client.next("bot_reward")).toEqual({ kind: "hint", status: "pending" });
    a.client.emit("leave_room");
    await wait(50);
    a.client.events.length = 0;
    await privateGame(a, b);
    await watched(a, o.body.nonce);
    a.client.emit("use_bot_hint", { nonce: o.body.nonce });
    await wait(200);
    expect(a.client.has("bot_reward")).toBe(false);
  });

  it("lets the player continue after the last life, once", async () => {
    const p = await player();
    await botGame(p);
    await loseAllLives(p);
    await p.client.until(() => p.client.has("extra_life_offer"));
    expect(p.client.has("game_over")).toBe(false); // the computer's character stays secret
    expect(events(p, "wrong_guess").at(-1)).toMatchObject({ lives: 0 });
    expect((await useVideo(p, "extra_life")).reward).toEqual({ kind: "extra_life", status: "granted", lives: 1 });
    await untilMyTurn(p); // the computer played, the game goes on
    // Losing that life too ends the game: let the clock run out.
    await p.client.until(() => p.client.has("game_over"), 6000, "game_over");
    expect(p.client.last("game_over")).toMatchObject({ reason: "out_of_lives" });
    expect(events(p, "extra_life_offer")).toHaveLength(1);
    await p.client.until(() => p.client.has("shards_earned"));
    expect(p.client.last("shards_earned")).toMatchObject({ amount: 5 });
  }, 20_000);

  it("ends the game when the player gives up or doesn't answer the offer", async () => {
    const [p, q] = [await player(), await player()];
    await Promise.all([
      (async () => {
        await botGame(p);
        await loseAllLives(p);
        await p.client.until(() => p.client.has("extra_life_offer"));
        p.client.emit("decline_extra_life");
        await p.client.until(() => p.client.has("game_over"), 1000, "game_over");
      })(),
      (async () => {
        await botGame(q);
        await loseAllLives(q);
        await q.client.until(() => q.client.has("extra_life_offer"));
        await q.client.until(() => q.client.has("game_over"), 6000, "game_over");
      })(),
    ]);
    expect(p.client.last("game_over")).toMatchObject({ reason: "out_of_lives" });
    expect(q.client.last("game_over")).toMatchObject({ reason: "out_of_lives" });
  }, 20_000);

  it("never offers an extra life to a client that didn't ask for it", async () => {
    const p = await player();
    await botGame(p, false);
    await loseAllLives(p);
    await p.client.until(() => p.client.has("game_over"));
    expect(p.client.has("extra_life_offer")).toBe(false);
  }, 20_000);

  it("stops the clocks during a video, twice a game at most", async () => {
    const p = await player();
    await botGame(p);
    await untilMyTurn(p);
    await wait(100);
    for (const expected of [null, null, "running"]) {
      p.client.emit("bot_ad_pause");
      await wait(80);
      const { msLeft } = p.client.last("timer")!;
      if (expected === null) expect(msLeft).toBeNull();
      else expect(msLeft).toBeGreaterThan(0);
      p.client.emit("bot_ad_resume");
      await wait(80);
      expect(p.client.last("timer")!["msLeft"]).toBeGreaterThan(0);
    }
  });
});
