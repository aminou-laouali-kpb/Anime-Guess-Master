import { useEffect, useRef } from "react";
import type { GameLogEntry } from "@/lib/socket";

// After one of my wrong guesses, cross that character out: it can't be the
// one. Only for a live entry ("restored-" ones are old news after a reload),
// so a card the player put back stays put back.
export function useAutoEliminate({
  gameLog,
  myPlayerId,
  eliminate,
}: {
  gameLog: GameLogEntry[];
  myPlayerId: string | null;
  eliminate: (ids: string[]) => void;
}) {
  const latest = useRef({ myPlayerId, eliminate });
  useEffect(() => {
    latest.current = { myPlayerId, eliminate };
  });

  // Log entries are never rewritten, so a new last entry means a new event.
  const lastLog = gameLog[gameLog.length - 1];
  useEffect(() => {
    if (lastLog?.type !== "guess" || lastLog.correct || lastLog.id.startsWith("restored-")) return;
    const { myPlayerId, eliminate } = latest.current;
    if (lastLog.guesserId === myPlayerId && lastLog.guessedCharacterId) eliminate([lastLog.guessedCharacterId]);
  }, [lastLog]);
}
