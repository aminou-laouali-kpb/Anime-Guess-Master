import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type * as Helpers from "./helpers";

// Idle sockets are dropped after 10 minutes × GAME_TIME_SCALE. This file runs
// in its own module context, so it can speed the clocks up further than the
// other tests: 0.002 → 1.2 s idle timeout. Set before the server is loaded.
process.env["GAME_TIME_SCALE"] = "0.002";

let helpers: typeof Helpers;
let server: Helpers.TestServer;
const open: { close: () => void }[] = [];
const track = <T extends { close: () => void }>(c: T): T => (open.push(c), c);

beforeAll(async () => {
  helpers = await import("./helpers");
  server = await helpers.startServer();
});

afterAll(async () => {
  open.forEach((c) => c.close());
  await server.close();
});

describe("idle connections", () => {
  it("drops a socket that does nothing outside a game, with a message", async () => {
    const c = track(await helpers.connectClient(server));
    await helpers.wait(600);
    expect(c.connected).toBe(true);
    await c.until(() => !c.connected, 3000, "disconnection");
    expect(c.last("session_closed")).toMatchObject({ reason: "idle", message: expect.stringMatching(/inactivité/) });
  });

  it("waits an hour (7.2 s here) for the friend of a player alone in a private room", async () => {
    const c = track(await helpers.connectClient(server));
    c.emit("create_room", { name: "Seul" });
    await c.next("room_created");
    await helpers.wait(4000); // over three times the normal limit
    expect(c.connected).toBe(true);
    await c.until(() => !c.connected, 6000, "disconnection");
    expect(c.last("session_closed")).toMatchObject({ reason: "idle" });
  });

  it("drops a player who stays on the end screen", async () => {
    const [a, b] = [track(await helpers.connectClient(server)), track(await helpers.connectClient(server))];
    a.emit("create_room", { name: "A" });
    const { code } = await a.next("room_created");
    b.emit("join_room", { code, name: "B" });
    await a.until(() => a.has("room_joined"));
    b.emit("leave_room");
    await a.next("opponent_left");
    await a.until(() => !a.connected, 4000, "disconnection");
    expect(a.last("session_closed")).toMatchObject({ reason: "idle" });
  });

  it("doesn't count the wait for a friend against the end screen", async () => {
    const [a, b] = [track(await helpers.connectClient(server)), track(await helpers.connectClient(server))];
    a.emit("create_room", { name: "A" });
    const { code } = await a.next("room_created");
    const active = setInterval(() => b.emit("react", { emoji: "👍" }), 400);
    await helpers.wait(3000); // over twice the normal limit
    clearInterval(active);
    b.emit("join_room", { code, name: "B" });
    await a.until(() => a.has("room_joined"));
    b.emit("leave_room");
    await a.until(() => a.has("opponent_left"));
    await helpers.wait(1000);
    expect(a.connected).toBe(true);
    await a.until(() => !a.connected, 4000, "disconnection");
  });

  it("keeps a player waiting in the matchmaking queue", async () => {
    const c = track(await helpers.connectClient(server));
    c.emit("join_lobby", { name: "Patient" });
    await c.next("in_queue");
    await helpers.wait(2500);
    expect(c.connected).toBe(true);
    c.emit("leave_room");
  });

  it("keeps a socket that is still doing things, then drops it once it stops", async () => {
    const c = track(await helpers.connectClient(server));
    for (let i = 0; i < 6; i++) {
      await helpers.wait(400);
      c.emit("react", { emoji: "👍" }); // any event counts (this one does nothing outside a room)
    }
    expect(c.connected).toBe(true); // 2.4 s connected, never 1.2 s quiet
    await c.until(() => !c.connected, 3000, "disconnection");
  });

  it("lets a dropped player connect again", async () => {
    const c = track(await helpers.connectClient(server));
    await c.until(() => !c.connected, 3000, "disconnection");
    const again = track(await helpers.connectClient(server, { token: c.token, profile: c.profile }));
    expect(again.connected).toBe(true);
    expect(again.last("state_sync")).toMatchObject({ room: null });
  });
});
