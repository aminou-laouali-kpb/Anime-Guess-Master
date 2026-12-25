import React from "react";
import type { Character } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import type { GameLogEntry } from "@/lib/socket";
import { logLine } from "@/lib/log-text";
import { ruledOutBy } from "@/lib/questions";
import { cn } from "@/lib/utils";

const TONES = { good: "text-green-700", bad: "text-red-700", neutral: "text-amber-800" };

// What just happened, under the turn banner: the answer to my question (with
// a button to cross out what it rules out, for as long as there is something
// to cross out) and the opponent's last move.
export const LastMoves: React.FC<{
  gameLog: GameLogEntry[];
  myPlayerId: string | null;
  opponentName: string;
  characters: Character[];
  eliminatedIds: Set<string>;
  onEliminate: (ids: string[]) => void;
}> = ({ gameLog, myPlayerId, opponentName, characters, eliminatedIds, onEliminate }) => {
  const latest = gameLog[gameLog.length - 1];
  if (!latest) return null;
  const mine = gameLog.findLast((log) => log.type === "qna" && log.askerId === myPlayerId);
  const ruledOut = mine ? ruledOutBy(mine, characters, eliminatedIds) : [];
  const shown = mine && ruledOut.length > 0 && mine !== latest ? [mine, latest] : [latest];

  return (
    <div className="bg-card/95 border-b border-border shadow-sm" role="log" aria-label="Derniers coups">
      <div className="max-w-6xl mx-auto px-3 short:flex short:gap-4">
        {shown.map((log) => {
          const { who, what, outcome, tone } = logLine(log, myPlayerId, opponentName, characters);
          return (
            <div key={log.id} className="min-h-8 flex items-center gap-2 text-sm short:flex-1 min-w-0">
              <p className="min-w-0 flex-1 truncate">
                <span className="font-bold">{who} :</span> {what}
              </p>
              <span className={cn("shrink-0 font-black", TONES[tone])}>{outcome}</span>
              {log === mine && ruledOut.length > 0 && (
                <Button size="sm" className="shrink-0 my-1 min-h-10 short:min-h-8 short:my-0.5 font-bold" onClick={() => onEliminate(ruledOut)}>
                  Les écarter ({ruledOut.length})
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
