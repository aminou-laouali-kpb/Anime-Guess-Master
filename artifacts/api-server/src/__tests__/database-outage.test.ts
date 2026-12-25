import { type AddressInfo, type Server, type Socket, connect, createServer } from "net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type * as Helpers from "./helpers";

// The server reaches Postgres through a TCP proxy that can be cut or frozen.
// This file has its own module context, so its own connection pool.
const databaseUrl = process.env["DATABASE_URL"];

describe.skipIf(!databaseUrl)("database outages", () => {
  let mode: "up" | "down" | "frozen" = "up";
  const pairs = new Set<Socket>();
  let proxy: Server;
  let server: Helpers.TestServer;
  let helpers: typeof Helpers;
  let db: typeof import("@workspace/db");

  beforeAll(async () => {
    const real = new URL(databaseUrl!);
    proxy = createServer((client) => {
      if (mode === "down") return void client.destroy();
      const upstream = connect(Number(real.port || 5432), real.hostname);
      for (const [from, to] of [[client, upstream], [upstream, client]] as const) {
        pairs.add(from);
        from.on("data", (data) => { if (mode !== "frozen") to.write(data); });
        from.on("error", () => undefined);
        from.on("close", () => (pairs.delete(from), to.destroy()));
      }
    });
    await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
    const target = new URL(databaseUrl!);
    target.hostname = "127.0.0.1";
    target.port = String((proxy.address() as AddressInfo).port);
    process.env["DATABASE_URL"] = target.toString();
    helpers = await import("./helpers");
    server = await helpers.startServer();
    await (await import("../lib/stats")).initStats();
    db = await import("@workspace/db");
    await db.pool.query("TRUNCATE games, players RESTART IDENTITY CASCADE");
  });

  afterAll(async () => {
    await server.close();
    await db.pool.end();
    for (const socket of pairs) socket.destroy();
    proxy.close();
    process.env["DATABASE_URL"] = databaseUrl;
  });

  const countGames = async () => (await db.pool.query("SELECT count(*)::int AS n FROM games")).rows[0].n as number;

  it("saves the result once the database is back, and tells the players meanwhile", async () => {
    const g = await helpers.startPrivateGame(server);
    mode = "down";
    for (const socket of pairs) socket.destroy();
    await helpers.playToFirstPlayerWin(g);
    await g.a.until(() => g.a.has("error") && g.b.has("error"), 6000, "the warning");
    expect(g.a.last("error")!["message"]).toMatch(/score/);
    mode = "up";
    await g.a.until(() => g.a.has("rating_update") && g.b.has("rating_update"), 10_000, "the delayed result");
    expect(await countGames()).toBe(1);
    // The end screen shows it again after a reload.
    const back = await helpers.connectClient(server, { token: g.a.token, profile: g.a.profile });
    expect(back.last("state_sync")!["room"]).toMatchObject({ ratingUpdate: g.a.last("rating_update") });
    back.close();
    g.b.close();
  });

  it("doesn't count the same result twice", async () => {
    const { recordGame, newProfileToken } = await import("../lib/stats");
    const game = {
      winner: { profileToken: newProfileToken(), name: "W" },
      loser: { profileToken: newProfileToken(), name: "L" },
      ranked: false, mode: "private" as const, reason: "correct_guess", resultId: "same-game",
    };
    const before = await countGames();
    expect(await recordGame(game)).not.toBeNull();
    expect(await recordGame(game)).toBeNull();
    expect(await countGames()).toBe(before + 1);
  });

  it("gives connections back after transactions that could not even begin", async () => {
    await Promise.all(Array.from({ length: 10 }, () => db.pool.query("SELECT pg_sleep(0.2)")));
    expect(db.pool.totalCount).toBe(10);
    mode = "frozen";
    const attempts = await Promise.allSettled(Array.from({ length: 10 }, () => db.db.transaction(async () => 1)));
    mode = "up";
    expect(attempts.every((a) => a.status === "rejected")).toBe(true);
    expect(await db.db.transaction(async () => "ok")).toBe("ok");
  }, 25_000);
});
