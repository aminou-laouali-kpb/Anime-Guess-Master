import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type Game,
  type TestClient,
  type TestServer,
  connectClient,
  playToFirstPlayerWin,
  startPrivateGame,
  startServer,
  wait,
  whoseTurn,
} from "./helpers";

// Leaving, dropping out and coming back: what each player is told.
// GAME_TIME_SCALE=0.05: reconnect grace 2.25 s, private room kept 30 s.

let server: TestServer;
const open: TestClient[] = [];
const track = (c: TestClient): TestClient => (open.push(c), c);
const newGame = async (): Promise<Game> => {
  const g = await startPrivateGame(server);
  open.push(g.a, g.b);
  return g;
};
const player = async () => track(await connectClient(server));
const comeBack = async (c: TestClient) => track(await connectClient(server, { token: c.token, profile: c.profile }));
type Snapshot = Record<string, unknown> & { log: Record<string, unknown>[] };
const snapshot = (c: TestClient) => c.last("state_sync")!["room"] as Snapshot | null;
const charOf = (g: Game, c: TestClient) => (c === g.a ? g.aChar : g.bChar);
const wrongFor = (g: Game, n = 0) =>
  g.board.map((c) => c["id"] as string).filter((id) => id !== g.aChar && id !== g.bChar)[n]!;

async function hostRoom() {
  const host = await player();
  host.emit("create_room", { name: "Hôte" });
  const { code } = await host.next("room_created");
  return { host, code };
}

beforeAll(async () => {
  server = await startServer();
});
afterAll(async () => {
  open.forEach((c) => c.close());
  await server.close();
});

describe("leaving", () => {
  it("before the game begins: cancelled, nobody wins", async () => {
    const { host, code } = await hostRoom();
    const friend = await player();
    friend.emit("join_room", { code, name: "Ami" });
    await host.until(() => host.has("room_joined"));
    friend.emit("select_character", { characterId: (host.last("room_joined")!["characters"] as { id: string }[])[0]!.id });
    await host.next("opponent_ready");
    friend.emit("leave_room");
    expect(await host.next("opponent_left")).toEqual({ cancelled: true, opponentCharacterId: null });
    const room = snapshot(await comeBack(host))!;
    expect(room).toMatchObject({ phase: "ended", winnerId: null, gameOverReason: "cancelled", opponentCharacterId: null, opponentName: "Ami" });
  });

  it("mid-game: reveals the character, still there after a reload", async () => {
    const g = await newGame();
    g.b.emit("leave_room");
    expect(await g.a.next("opponent_left")).toEqual({ cancelled: false, opponentCharacterId: g.bChar });
    expect(snapshot(await comeBack(g.a))).toMatchObject({
      winnerId: g.a.playerId, gameOverReason: "opponent_left", opponentCharacterId: g.bChar, opponentName: "Bob",
    });
  });

  it("instead of taking the last chance: the finder's correct guess stands", async () => {
    const g = await newGame();
    const { mover, other } = whoseTurn(g);
    mover.emit("make_guess", { characterId: charOf(g, other) });
    await other.next("last_chance");
    other.emit("leave_room");
    await mover.until(() => mover.has("opponent_left"));
    expect(mover.last("game_over")).toMatchObject({ winnerId: mover.playerId, reason: "correct_guess", opponentCharacterId: charOf(g, other) });
    await wait(100);
    expect(other.has("game_over")).toBe(false); // back home already
  });

  it("acknowledges leave_room after everything sent before it", async () => {
    const c = await player();
    c.emit("join_lobby", { name: "A" });
    await new Promise<void>((resolve) => c.socket.emit("leave_room", () => (c.events.push(["ack", {}]), resolve())));
    expect(c.events.map(([e]) => e).slice(-2)).toEqual(["in_queue", "ack"]);
  });
});

describe("the end of a game", () => {
  it("sends the decisive guess, and logs every guess", async () => {
    const g = await newGame();
    const { mover, other } = await playToFirstPlayerWin(g);
    const entry = mover.last("game_over")!["finalEntry"] as Record<string, unknown>;
    expect(entry).toMatchObject({ type: "guess", guesserId: other.playerId, correct: false });
    const { log } = snapshot(await comeBack(mover))!;
    expect(log).toEqual([
      { type: "guess", guesserId: mover.playerId, guessedCharacterId: charOf(g, other), correct: true },
      entry,
    ]);
  });

  it("sends the timeout that ended it", async () => {
    const g = await newGame();
    const { mover, other } = whoseTurn(g);
    mover.emit("make_guess", { characterId: charOf(g, other) });
    await mover.until(() => mover.has("game_over"), 6000, "the last-chance clock");
    expect(mover.last("game_over")!["finalEntry"]).toEqual({ type: "timeout", playerId: other.playerId });
  });

  it("doesn't let a player think for free by disconnecting", async () => {
    const g = await newGame();
    const { mover, other } = whoseTurn(g);
    mover.emit("make_guess", { characterId: charOf(g, other) });
    await other.next("last_chance");
    other.socket.disconnect();
    await wait(1400);
    const back = await comeBack(other);
    back.emit("make_guess", { characterId: charOf(g, mover) });
    await mover.until(() => mover.has("game_over"));
    const over = mover.last("game_over")!;
    expect(over).toMatchObject({ winnerId: mover.playerId, reason: "tiebreak_time" });
    // The same times are shown again after a reload.
    expect(snapshot(await comeBack(back))!["turnMs"]).toEqual(over["turnMs"]);
  });

  it("doesn't charge a player for the time their opponent is away", async () => {
    const g = await newGame();
    const { mover, other } = whoseTurn(g);
    other.socket.disconnect();
    await wait(1400);
    const back = await comeBack(other);
    mover.emit("make_guess", { characterId: charOf(g, other) });
    await back.until(() => back.has("last_chance"));
    back.emit("make_guess", { characterId: charOf(g, mover) });
    await mover.until(() => mover.has("game_over"));
    expect(mover.last("game_over")).toMatchObject({ winnerId: null, reason: "draw" });
  });
});

describe("an absent opponent", () => {
  it("keeps the room of a host who left to share the code, then announces them away", async () => {
    const { host, code } = await hostRoom();
    host.socket.disconnect();
    await wait(3000); // longer than the grace period of a game
    const friend = await player();
    friend.emit("join_room", { code, name: "Ami" });
    expect(await friend.next("opponent_disconnected")).toEqual({ graceSeconds: 3 });
    expect(friend.events.findIndex(([e]) => e === "room_joined")).toBeLessThan(
      friend.events.findIndex(([e]) => e === "opponent_disconnected"),
    );
    const back = await comeBack(host);
    expect(snapshot(back)).toMatchObject({ phase: "selection", timer: { msLeft: expect.any(Number) } });
    await friend.until(() => friend.has("opponent_reconnected"));
  });

  it("only waits the normal grace period once a friend joined", async () => {
    const { host, code } = await hostRoom();
    host.socket.disconnect();
    await wait(100);
    const friend = await player();
    friend.emit("join_room", { code, name: "Ami" });
    expect(await friend.next("opponent_left", 4000)).toMatchObject({ cancelled: true });
  });

  it("isn't announced as back when they only opened another tab", async () => {
    const g = await newGame();
    const tab2 = await comeBack(g.a);
    expect(tab2.connected).toBe(true);
    await g.a.until(() => !g.a.connected);
    expect(g.a.last("session_closed")).toMatchObject({ reason: "replaced" });
    await wait(100);
    expect(g.b.has("opponent_reconnected")).toBe(false);
  });
});

describe("rematch", () => {
  it("starts when both players ask at the same time", async () => {
    const g = await newGame();
    await playToFirstPlayerWin(g);
    g.a.emit("request_rematch");
    g.b.emit("request_rematch");
    await g.a.until(() => g.a.has("rematch_started") && g.b.has("rematch_started"));
  });

  it("waits for an opponent who asked, then dropped out", async () => {
    const g = await newGame();
    await playToFirstPlayerWin(g);
    g.a.emit("request_rematch");
    await g.b.next("rematch_requested");
    g.a.socket.disconnect();
    await g.b.next("opponent_disconnected");
    g.b.emit("accept_rematch");
    expect((await g.b.next("error"))["message"]).toMatch(/déconnecté/);
    const back = await comeBack(g.a);
    g.b.emit("accept_rematch");
    await back.next("rematch_started");
  });
});

describe("quick play", () => {
  it("shows the game just made when join_lobby arrives twice", async () => {
    const [a, b] = [await player(), await player()];
    a.emit("join_lobby", { name: "A" });
    await a.next("in_queue");
    b.emit("join_lobby", { name: "B" });
    b.emit("join_lobby", { name: "B" });
    await b.until(() => b.count("state_sync") === 2);
    expect(snapshot(b)).toMatchObject({ phase: "selection", mode: "quick" });
    expect(a.has("opponent_left")).toBe(false);
  });

  it("leaves the queue when another tab takes over", async () => {
    const a = await player();
    a.emit("join_lobby", { name: "A" });
    await a.next("in_queue");
    const tab2 = await comeBack(a);
    const b = await player();
    b.emit("join_lobby", { name: "B" });
    await b.next("in_queue");
    expect(tab2.has("room_joined")).toBe(false);
    b.emit("leave_room");
  });

  it("delays a network that keeps leaving its matches, not the others", async () => {
    const ip = "198.51.100.9";
    const victims: TestClient[] = [];
    const griefer = track(await connectClient(server, { ip }));
    const meet = async () => {
      griefer.emit("join_lobby", { name: "G" });
      await griefer.next("in_queue");
      const victim = await player();
      victims.push(victim);
      victim.emit("join_lobby", { name: "V" });
      await victim.until(() => victim.has("room_joined") || victim.has("in_queue"));
      return victim;
    };
    for (let i = 0; i < 3; i++) {
      const victim = await meet();
      expect(victim.has("room_joined")).toBe(true);
      griefer.emit("leave_room");
      await victim.next("opponent_left");
    }
    // Fourth time: skipped by the next player, who meets someone else.
    const victim = await meet();
    expect(victim.has("room_joined")).toBe(false);
    const honest = await player();
    honest.emit("join_lobby", { name: "H" });
    await honest.next("room_joined");
    expect(victim.has("room_joined")).toBe(true);
    // After the delay (0.75 s here) the queue works for them again.
    const late = await player();
    late.emit("join_lobby", { name: "L" });
    await late.until(() => late.has("room_joined"), 3000, "a match after the delay");
    expect(griefer.count("room_joined")).toBe(4);
    late.emit("leave_room");
  });

  it("still matches a player whose delay started while they were waiting", async () => {
    const ip = "198.51.100.10";
    const griefer = track(await connectClient(server, { ip }));
    const sibling = track(await connectClient(server, { ip }));
    for (let i = 0; i < 3; i++) {
      griefer.emit("join_lobby", { name: "G" });
      await griefer.next("in_queue");
      const victim = await player();
      victim.emit("join_lobby", { name: "V" });
      await victim.next("room_joined");
      if (i === 2) {
        sibling.emit("join_lobby", { name: "S" });
        await sibling.next("in_queue");
      }
      griefer.emit("leave_room");
      await victim.next("opponent_left");
    }
    const stranger = await player();
    stranger.emit("join_lobby", { name: "X" });
    await stranger.next("in_queue");
    await stranger.until(() => stranger.has("room_joined"), 3000, "a match after the delay");
    expect(sibling.has("room_joined")).toBe(true);
  });
});

describe("questions", () => {
  it("refuses a verified question about a value that doesn't exist", async () => {
    const g = await newGame();
    const { mover, other } = whoseTurn(g);
    mover.emit("ask_question", { attribute: "hairColor", value: "rasés, idiot" });
    await mover.next("error");
    expect(other.has("question_answered")).toBe(false);
  });

  it("refuses an invisible question, and removes text-direction characters", async () => {
    const g = await newGame();
    const { mover, other } = whoseTurn(g);
    mover.emit("ask_question", { question: "\u200B\u3164\u2800" });
    expect((await mover.next("error"))["message"]).toMatch(/vide/);
    mover.emit("ask_question", { question: "\u202EFamille 👨‍👩‍👧 ?" });
    expect((await other.next("question_asked"))["question"]).toBe("Famille 👨‍👩‍👧 ?");
  });

  it("logs a wrong guess as such", async () => {
    const g = await newGame();
    const { mover } = whoseTurn(g);
    mover.emit("make_guess", { characterId: wrongFor(g) });
    await mover.next("wrong_guess");
    expect(snapshot(await comeBack(mover))!.log).toEqual([
      { type: "guess", guesserId: mover.playerId, guessedCharacterId: wrongFor(g), correct: false },
    ]);
  });
});
