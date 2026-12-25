import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type GameServer, createEngine } from "../lib/engine/state";
import { breakTie } from "../lib/engine/rules";
import type { Player } from "../lib/engine";
import { type TestServer, TestClient, connectClient, startPrivateGame, startServer, wait } from "./helpers";

// One address against the whole server. Caps lowered: 3 connections per
// network, so 6 sessions.
const ENV = { MAX_CONNECTIONS_PER_IP: "3", MAX_CONNECTIONS_PER_IP_MOBILE: "3" };
const saved: Record<string, string | undefined> = {};
let server: TestServer;
const open: TestClient[] = [];
const track = (c: TestClient): TestClient => (open.push(c), c);
const { sessions } = createEngine({} as GameServer); // the process-wide maps
const sessionsOf = (ip: string) => [...sessions.values()].filter((s) => s.netKey === `web:${ip}`);

beforeAll(async () => {
  for (const [k, v] of Object.entries(ENV)) {
    saved[k] = process.env[k];
    process.env[k] = v;
  }
  server = await startServer();
});
afterAll(async () => {
  open.forEach((c) => c.close());
  await server.close();
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

const refusal = async (c: TestClient) => {
  await c.until(() => c.has("connect_error"), 3000, "connect_error");
  return c.last("connect_error")!["message"];
};

/** A raw HTTP long-polling handshake, then one POST with this payload. */
async function rawPost(ip: string, payload: string) {
  const url = `${server.url}/api/socket.io/?EIO=4&transport=polling`;
  const headers = { "X-Forwarded-For": ip };
  const text = await (await fetch(url, { headers })).text();
  const { sid } = JSON.parse(text.slice(1)) as { sid: string };
  await fetch(`${url}&sid=${sid}`, { method: "POST", body: payload, headers }).catch(() => undefined);
}

describe("sessions per network", () => {
  it.each(["create_room", "play_vs_bot"])("stays bounded when a client loops connect, %s, drop", async (event) => {
    const ip = `198.51.100.${event.length}`;
    for (let i = 0; i < 12; i++) {
      const c = track(await connectClient(server, { ip }));
      c.emit(event, { name: "X" });
      await c.next(event === "create_room" ? "room_created" : "room_joined");
      c.close();
    }
    await wait(100);
    expect(sessionsOf(ip).length).toBeLessThanOrEqual(6);
    // And the network isn't locked out for all that.
    expect(track(await connectClient(server, { ip })).connected).toBe(true);
  });

  it("never ends a session another player depends on", async () => {
    const ip = "198.51.100.77";
    const hosts: TestClient[] = [];
    for (let i = 0; i < 6; i++) {
      const host = track(await connectClient(server, { ip }));
      host.emit("create_room", { name: "H" });
      const { code } = await host.next("room_created");
      const guest = track(await connectClient(server));
      guest.emit("join_room", { code, name: "G" });
      await host.until(() => host.has("room_joined"));
      host.close();
      hosts.push(host);
    }
    expect(await refusal(track(new TestClient(server.url, { ip })))).toBe("too_many_connections");
    // The players themselves can come back.
    const back = track(await connectClient(server, { ip, token: hosts[0]!.token }));
    expect(back.playerId).toBe(hosts[0]!.playerId);
  });

  it("lets a player take their seat back when the network is at its cap", async () => {
    const ip = "198.51.100.78";
    const clients = [];
    for (let i = 0; i < 3; i++) clients.push(track(await connectClient(server, { ip })));
    expect(await refusal(track(new TestClient(server.url, { ip })))).toBe("too_many_connections");
    // The old connection is still there, as after a silent network drop.
    const back = track(await connectClient(server, { ip, token: clients[0]!.token }));
    expect(back.playerId).toBe(clients[0]!.playerId);
  });
});

describe("hand-made connections", () => {
  it("gives the slot back when the connection closes during the handshake", async () => {
    const ip = "198.51.100.79";
    for (let i = 0; i < 6; i++) await rawPost(ip, "40\x1e1"); // CONNECT, then close
    expect(track(await connectClient(server, { ip })).connected).toBe(true);
  });

  it("caps many CONNECT packets sent at once", async () => {
    const ip = "198.51.100.80";
    await rawPost(ip, Array.from({ length: 500 }, () => "40").join("\x1e"));
    await wait(200);
    expect(sessionsOf(ip).length).toBeLessThanOrEqual(3);
  });

  it("caps connections that never introduce themselves", async () => {
    const ip = "198.51.100.81";
    const url = `${server.url}/api/socket.io/?EIO=4&transport=polling`;
    const statuses: number[] = [];
    for (let i = 0; i < 14; i++) statuses.push((await fetch(url, { headers: { "X-Forwarded-For": ip } })).status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(12); // twice the caps of browsers + app
  });
});

describe("flood", () => {
  it("disconnects a steady flood below 500 events per second, with a reason", async () => {
    const c = track(await connectClient(server));
    const timer = setInterval(() => { for (let i = 0; i < 6; i++) c.emit("nope"); }, 20); // about 300/s
    await c.until(() => !c.connected, 3000, "disconnection").finally(() => clearInterval(timer));
    expect(c.last("session_closed")).toMatchObject({ reason: "flood" });
    expect(c.count("error")).toBe(1);
  });
});

describe("tie-break", () => {
  const side = (id: string, turnMs: number, isBot = false) => ({ id, lives: 3, turnMs, isBot }) as Player;
  it("compares times between humans, never against the computer", async () => {
    expect(breakTie(side("a", 9000), side("b", 2000))).toEqual({ winnerId: "b", reason: "tiebreak_time" });
    expect(breakTie(side("a", 9000), side("b", 2000, true))).toEqual({ winnerId: null, reason: "draw" });
  });
});

it("still plays a normal game with all these limits", async () => {
  const g = await startPrivateGame(server);
  open.push(g.a, g.b);
  expect(g.a.has("game_start")).toBe(true);
});
