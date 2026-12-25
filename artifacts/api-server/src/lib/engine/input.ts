import { VERIFIABLE_ATTRIBUTES, type VerifiableAttribute } from "@workspace/game-protocol";
import { isObjectionable } from "../moderation";
import { CASTS } from "./casts";
import type { Room } from "./state";

// Validation of everything that comes from the client.

export const TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;

// Socket payloads come straight from the client: never trust their shape.
export function payloadOf(raw: unknown): Record<string, unknown> {
  return raw !== null && typeof raw === "object"
    ? (raw as Record<string, unknown>)
    : {};
}

export function readString(raw: unknown, maxLength: number): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim().slice(0, maxLength);
  return value || null;
}

// Characters that show nothing, some of them classed as letters or symbols
// (Hangul fillers, Braille blank).
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\u2800]/gu;
// Control, line and text-direction characters, and halves of emoji.
const CONTROLS = /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu;
// More than 3 accents on one letter only serve to spill over other lines.
const STACKED_MARKS = /(\p{M}{3})\p{M}+/gu;

const isVisible = (text: string) => /[\p{L}\p{N}\p{P}\p{S}]/u.test(text.replace(INVISIBLE, ""));

// Player names are shown to everyone (and on the leaderboard): drop control
// characters, invisible/bidirectional-override characters and extra spaces.
export function cleanName(raw: unknown): string {
  if (typeof raw !== "string") return "Joueur";
  const text = raw
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .replace(INVISIBLE, "")
    .replace(/\p{C}/gu, "")
    .replace(STACKED_MARKS, "$1")
    .replace(/ +/g, " ")
    .trim();
  const name = [...text].slice(0, 24).join("").trim(); // by code point: never half an emoji
  if (!isVisible(name)) return "Joueur";
  // Names are seen by strangers and on the leaderboard: same word filter as free questions.
  if (isObjectionable(name)) return "Joueur";
  // Nobody passes for the computer ("Ordinateur (difficile)").
  if (/^ordinateur ?\(/i.test(name.normalize("NFKC"))) return "Joueur";
  return name;
}

// A free question, or null when nothing readable is left. Joiners stay: they
// hold composed emoji together.
export function readQuestion(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.replace(CONTROLS, " ").replace(STACKED_MARKS, "$1").trim();
  const question = [...text].slice(0, 200).join("");
  return isVisible(question) ? question : null;
}

// Hidden characters must not split a word to get it past the filter.
export function isObjectionableQuestion(question: string): boolean {
  return isObjectionable(question.replace(INVISIBLE, ""));
}

export function readAttribute(raw: unknown): VerifiableAttribute | null {
  return VERIFIABLE_ATTRIBUTES.find((a) => a === raw) ?? null;
}

// Every value that exists for each trait, by lower-case spelling. The value of
// a verified question is shown to the opponent as is, under a "verified" label.
const KNOWN_VALUES = new Map(
  VERIFIABLE_ATTRIBUTES.map((attribute) => [
    attribute,
    new Map(Object.values(CASTS).flat().map((c) => [c[attribute].toLowerCase(), c[attribute]])),
  ]),
);

export function readTraitValue(attribute: VerifiableAttribute, raw: unknown): string | null {
  return typeof raw === "string" ? (KNOWN_VALUES.get(attribute)!.get(raw.trim().toLowerCase()) ?? null) : null;
}

export function readCharacterId(room: Room, raw: unknown): string | null {
  return typeof raw === "string" && room.characterIds.includes(raw) ? raw : null;
}
