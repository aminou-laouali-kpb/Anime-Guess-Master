import { useEffect, useRef } from "react";
import type { GameState } from "@/context/gameReducer";
import { type AlertMoment, alertFor, playAlert, prepareSoundOnFirstGesture } from "@/lib/alerts";

// Plays the sounds and vibrations that follow the game, unless muted.
export function useGameAlerts(
  { phase, currentTurnId, myPlayerId, pendingQuestion }: GameState,
  muted: boolean,
): void {
  useEffect(() => prepareSoundOnFirstGesture(), []);

  const myTurn = phase === "playing" && currentTurnId !== null && currentTurnId === myPlayerId;
  const before = useRef<AlertMoment>({ phase: "home", myTurn: false, pendingQuestion: null });
  useEffect(() => {
    const now = { phase, myTurn, pendingQuestion };
    const kind = alertFor(before.current, now);
    before.current = now;
    if (kind && !muted) playAlert(kind);
  }, [phase, myTurn, pendingQuestion, muted]);
}
