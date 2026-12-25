import characters from "../../data/characters.json" with { type: "json" };
import originals from "../../data/originals.json" with { type: "json" };
import { imageUrlFor } from "../character-images";
import type { Character, CharacterWithImage, Room } from "./state";

// Two casts, never mixed on a board:
// - "anime": famous manga characters, for games between browsers;
// - "originals": invented characters drawn for the game (tools/originals).
//   The stores refuse apps that show characters they have no rights to, so a
//   room with at least one mobile player always uses this cast.
// CHARACTER_CAST=originals forces the originals for everyone.
export const CASTS = {
  anime: characters as Character[],
  originals: originals as Character[],
};
export type CastName = keyof typeof CASTS;

const byId = new Map(Object.values(CASTS).flat().map((c) => [c.id, c]));
const originalIds = new Set(CASTS.originals.map((c) => c.id));

export function castFor(room: Pick<Room, "players">): CastName {
  if (process.env["CHARACTER_CAST"] === "originals") return "originals";
  return room.players.some((p) => p.client === "mobile") ? "originals" : "anime";
}

export function characterById(id: string | null | undefined): Character | undefined {
  return id ? byId.get(id) : undefined;
}

export function withImage({ image: _image, ...c }: Character): CharacterWithImage {
  // Same origin as the API; the mobile app resolves it against its server URL.
  return { ...c, imageUrl: originalIds.has(c.id) ? `/api/portraits/${c.id}.webp` : imageUrlFor(c.id) };
}

export function getCharacters(cast: CastName): CharacterWithImage[] {
  return CASTS[cast].map(withImage);
}
