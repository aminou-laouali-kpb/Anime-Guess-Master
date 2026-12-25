import { afterEach, describe, expect, it, vi } from "vitest";
import { lookUpAniListImages } from "../lib/character-images";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("AniList lookup", () => {
  it("waits and asks again when AniList says it is asked too often", async () => {
    vi.useFakeTimers();
    const answer = {
      data: {
        c0: {
          characters: [
            { image: { large: "https://s4.anilist.co/wrong.png" }, media: { nodes: [{ title: { romaji: "Other", english: null } }] } },
            { image: { large: "https://s4.anilist.co/guts.png" }, media: { nodes: [{ title: { romaji: "Berserk", english: null } }] } },
          ],
        },
      },
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 429, headers: { "retry-after": "30" } }))
      .mockResolvedValueOnce(Response.json(answer));
    vi.stubGlobal("fetch", fetchMock);

    const lookup = lookUpAniListImages([{ id: "guts", name: "Guts", anime: "Berserk" }]);
    await vi.advanceTimersByTimeAsync(29_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await lookup).toEqual(new Map([["guts", "https://s4.anilist.co/guts.png"]]));
  });
});
