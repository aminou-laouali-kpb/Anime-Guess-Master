import type { Character } from "@workspace/api-client-react";
import type { GameLogEntry } from "./socket";
import { traitLabel } from "./questions";

// One log entry in a few words, for the line under the turn banner.
export interface LogLine {
  who: string;
  what: string;
  outcome: string;
  tone: "good" | "bad" | "neutral";
}

export function logLine(
  log: GameLogEntry,
  myPlayerId: string | null,
  opponentName: string,
  characters: Character[],
): LogLine {
  const authorId = log.type === "qna" ? log.askerId : log.type === "guess" ? log.guesserId : log.playerId;
  const who = authorId === myPlayerId ? "Toi" : opponentName;
  if (log.type === "qna") {
    const what = log.verified && log.attribute && log.value ? traitLabel(log.attribute, log.value) : (log.question ?? "");
    const yes = log.answer === "yes";
    // « Naruto ? » but « Se bat-il ? »: no second question mark.
    return {
      who,
      what: /\?\s*$/.test(what) ? what : `${what} ?`,
      outcome: yes ? "OUI" : "NON",
      tone: yes ? "good" : "bad",
    };
  }
  if (log.type === "guess") {
    const name = characters.find((c) => c.id === log.guessedCharacterId)?.name ?? "?";
    return log.correct
      ? { who, what: name, outcome: "Trouvé !", tone: "good" }
      : { who, what: name, outcome: "Raté !", tone: "bad" };
  }
  return { who, what: "temps écoulé", outcome: "−1 vie", tone: "neutral" };
}
