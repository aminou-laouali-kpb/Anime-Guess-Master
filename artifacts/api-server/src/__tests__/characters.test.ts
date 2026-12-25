import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "fs";
import characters from "../data/characters.json" with { type: "json" };
import originals from "../data/originals.json" with { type: "json" };

interface Character {
  id: string;
  name: string;
  anime: string;
  gender: string;
  hairColor: string;
  eyeColor: string;
  ageRange: string;
  species: string;
  powers: string[];
  alignment: string;
  role: string;
}

const VERIFIABLE = ["hairColor", "eyeColor", "gender", "ageRange", "species", "alignment", "role", "anime"] as const;

// Characters that can't be told apart by any verified question. This list must
// only shrink: adding a new look-alike pair makes the game unwinnable for them.
const KNOWN_INDISTINGUISHABLE: string[][] = [];

describe.each([
  ["characters.json", characters as Character[]],
  ["originals.json", originals as Character[]],
])("%s", (_file, data) => {
  it("has the expected shape", () => {
    for (const c of data) {
      for (const key of ["id", "name", "anime", "gender", "hairColor", "eyeColor", "ageRange", "species", "alignment", "role"] as const) {
        expect(typeof c[key], `${c.id}.${key}`).toBe("string");
        expect(c[key].trim(), `${c.id}.${key} is empty`).not.toBe("");
      }
      expect(Array.isArray(c.powers), `${c.id}.powers`).toBe(true);
    }
  });

  it("has unique ids, in kebab-case", () => {
    const ids = data.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("uses lowercase values for every verifiable trait (except anime titles)", () => {
    for (const c of data) {
      for (const key of VERIFIABLE.filter((k) => k !== "anime")) {
        expect(c[key], `${c.id}.${key}`).toBe(c[key].toLowerCase());
      }
    }
  });

  it("keeps a minimum of variety: both genders, villains, several anime", () => {
    expect(data.filter((c) => c.gender === "female").length).toBeGreaterThanOrEqual(data.length * 0.3);
    expect(data.filter((c) => c.gender === "male").length).toBeGreaterThanOrEqual(data.length * 0.3);
    expect(data.some((c) => c.alignment === "villain")).toBe(true);
    expect(new Set(data.map((c) => c.anime)).size).toBeGreaterThanOrEqual(10);
    expect(data.length).toBeGreaterThanOrEqual(48); // enough for several different 24-card boards
  });

  it("doesn't add characters that no verified question can tell apart", () => {
    const groups = new Map<string, string[]>();
    for (const c of data) {
      const key = VERIFIABLE.map((k) => c[k].toLowerCase()).join("|");
      groups.set(key, [...(groups.get(key) ?? []), c.id]);
    }
    const lookAlikes = [...groups.values()].filter((g) => g.length > 1).map((g) => [...g].sort());
    expect(lookAlikes).toEqual(KNOWN_INDISTINGUISHABLE);
  });
});

describe("original cast", () => {
  const file = (path: string) => new URL(path, import.meta.url);

  it("shares no id, name or universe with the famous characters", () => {
    for (const key of ["id", "name", "anime"] as const) {
      const famous = new Set(characters.map((c) => c[key].toLowerCase()));
      expect(originals.filter((c) => famous.has(c[key].toLowerCase())).map((c) => c[key])).toEqual([]);
    }
  });

  it("has one portrait per character, and no other", () => {
    expect(readdirSync(file("../../public/portraits")).sort()).toEqual(originals.map((c) => `${c.id}.webp`).sort());
  });

  it("is up to date with tools/originals (run export.mjs otherwise)", () => {
    const path = file("../../../../tools/originals/characters.originals.json");
    expect(existsSync(path)).toBe(true);
    const source = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>[];
    expect(originals).toEqual(source.map(({ bio: _b, lot: _l, appearance: _a, ...c }) => c));
  });
});
