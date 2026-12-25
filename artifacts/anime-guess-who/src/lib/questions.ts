import { Character } from "@workspace/api-client-react";
import type { VerifiableAttribute } from "@workspace/game-protocol";
import { fr } from "./fr";
import type { GameLogEntry } from "./socket";

export type { VerifiableAttribute };

export const ATTRIBUTES: { key: VerifiableAttribute; label: string }[] = [
  { key: "hairColor", label: "Cheveux" },
  { key: "eyeColor", label: "Yeux" },
  { key: "gender", label: "Genre" },
  { key: "ageRange", label: "Âge" },
  { key: "species", label: "Espèce" },
  { key: "alignment", label: "Camp" },
  { key: "role", label: "Rôle" },
  { key: "anime", label: "Anime" },
];

export const AGE_PHRASES: Record<string, string> = { child: "un enfant", teen: "un ado", adult: "un adulte", elder: "une personne âgée" };
export const ALIGNMENT_PHRASES: Record<string, string> = {
  hero: "un héros", villain: "un méchant", antihero: "un anti-héros", neutral: "neutre",
};
export const SPECIES_PHRASES: Record<string, string> = {
  human: "un humain", shinigami: "un shinigami", saiyan: "un saiyan", demon: "un démon",
  "titan shifter": "un titan métamorphe", namekian: "un namek", alien: "un extraterrestre",
  "chimera ant": "une fourmi-chimère", android: "un androïde", immortal: "un immortel",
  "half-elf": "un demi-elfe", devil: "un démon de Chainsaw Man", "soul in armor": "une âme dans une armure",
  ghoul: "une goule", elf: "un elfe", beastkin: "un hybride animal", merfolk: "un membre du peuple marin",
};

// Short label for the value buttons.
export function valueLabel(attribute: VerifiableAttribute, value: string): string {
  switch (attribute) {
    case "hairColor": return value === "none" ? "chauve" : fr.hair(value);
    case "eyeColor": return fr.eyes(value);
    case "gender": return fr.gender(value);
    case "ageRange": return AGE_PHRASES[value]?.replace(/^une? /, "") ?? value;
    case "species": return fr.species(value);
    case "alignment": return fr.alignment(value);
    case "role": return fr.role(value);
    case "anime": return value;
  }
}

// The trait on its own, out of the question dialog: "cheveux noirs", "ado"…
export function traitLabel(attribute: VerifiableAttribute, value: string): string {
  switch (attribute) {
    case "hairColor": return value === "none" ? "chauve" : `cheveux ${fr.hair(value)}`;
    case "eyeColor": return `yeux ${fr.eyes(value)}`;
    case "role": return `rôle ${fr.role(value)}`;
    default: return valueLabel(attribute, value);
  }
}

export function questionText(attribute: VerifiableAttribute, value: string): string {
  switch (attribute) {
    case "hairColor":
      return value === "none"
        ? "Ton personnage est-il chauve ?"
        : `Ton personnage a-t-il les cheveux ${fr.hair(value)} ?`;
    case "eyeColor": return `Ton personnage a-t-il les yeux ${fr.eyes(value)} ?`;
    case "gender": return `Ton personnage est-il de genre ${fr.gender(value)} ?`;
    case "ageRange": return `Ton personnage est-il ${AGE_PHRASES[value] ?? value} ?`;
    case "species": return `Ton personnage est-il ${SPECIES_PHRASES[value] ?? fr.species(value)} ?`;
    case "alignment": return `Ton personnage est-il ${ALIGNMENT_PHRASES[value] ?? value} ?`;
    case "role": return `Ton personnage est-il un personnage ${fr.role(value)} ?`;
    case "anime": return `Ton personnage vient-il de « ${value} » ?`;
  }
}

export function hasTrait(character: Character, attribute: VerifiableAttribute, value: string): boolean {
  return character[attribute].toLowerCase() === value.toLowerCase();
}

// The characters still on my board that a verified answer rules out (the
// answer is guaranteed true, so crossing them out is safe).
export function ruledOutBy(log: GameLogEntry, characters: Character[], eliminatedIds: Set<string>): string[] {
  const { type, verified, attribute, value, answer } = log;
  if (type !== "qna" || !verified || !attribute || !value) return [];
  return characters
    .filter((c) => !eliminatedIds.has(c.id) && hasTrait(c, attribute, value) !== (answer === "yes"))
    .map((c) => c.id);
}

// Values present on this board, so players only ask useful questions.
export function valuesOnBoard(characters: Character[], attribute: VerifiableAttribute): string[] {
  return [...new Set(characters.map((c) => c[attribute]))].sort((a, b) =>
    valueLabel(attribute, a).localeCompare(valueLabel(attribute, b), "fr"),
  );
}
