import { afterEach, describe, expect, it, vi } from "vitest";
import characters from "../data/characters.json" with { type: "json" };
import cachedImages from "../data/character-images.json" with { type: "json" };
import { ANILIST_NAMES, lookUpAniListImages, readImageCache } from "../lib/character-images";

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

describe("committed portraits", () => {
  const ids = characters.map((c) => c.id);

  // Anything missing here is looked up on AniList at every start. After adding a
  // character: `pnpm --filter @workspace/scripts run fetch-character-images`,
  // and ANILIST_NAMES when AniList spells the name differently.
  it("has one for every anime character", () => {
    const cache = readImageCache(cachedImages);
    expect(ids.filter((id) => !cache.has(id))).toEqual([]);
  });

  it("only gives another spelling for characters that exist", () => {
    expect(Object.keys(ANILIST_NAMES).filter((id) => !ids.includes(id))).toEqual([]);
  });
});
