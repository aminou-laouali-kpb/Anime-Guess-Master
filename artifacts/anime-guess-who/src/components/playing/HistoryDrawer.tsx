import React, { useEffect, useRef } from "react";
import { ChevronDown } from "lucide-react";
import type { Character } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { LogEntryView } from "@/components/LogEntryView";
import type { GameLogEntry } from "@/lib/socket";
import { ruledOutBy } from "@/lib/questions";
import { cn } from "@/lib/utils";

// The game log, newest first, sliding up above the bottom bar (`bottom` = its
// height). dvh, not vh: on phones vh ignores the browser bars and the drawer
// overflowed.
export const HistoryDrawer: React.FC<{
  open: boolean;
  onClose: () => void;
  bottom: number;
  gameLog: GameLogEntry[];
  myPlayerId: string | null;
  opponentName: string | undefined;
  characters: Character[];
  eliminatedIds: Set<string>;
  onEliminate: (ids: string[]) => void;
}> = ({ open, onClose, bottom, gameLog, myPlayerId, opponentName, characters, eliminatedIds, onEliminate }) => {
  const closeRef = useRef<HTMLButtonElement>(null);
  // The focus goes in, Escape closes, and the focus returns where it was.
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    const onKeyDown = (e: KeyboardEvent) => {
      // A dialog above the drawer takes the key first.
      if (e.key === "Escape" && !document.querySelector('[role$="dialog"][data-state="open"]')) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      const focused = document.activeElement;
      if (!focused || focused === document.body || focused.closest("#game-log")) opener?.focus({ preventScroll: true });
    };
  }, [open, onClose]);

  return (
    <div id="game-log" data-drawer={open ? "open" : "closed"} className={cn(
      "fixed inset-x-0 z-40 flex flex-col bg-card/95 backdrop-blur-xl border-t-2 border-border shadow-2xl transition-transform duration-300 ease-out",
      open ? "translate-y-0 h-[40dvh] short:h-[60dvh]" : "translate-y-[120%] invisible"
    )} style={{ bottom }} aria-hidden={!open}>
      <div className="flex items-center justify-between h-12 shrink-0 pl-3 pr-1 border-b">
        <h2 className="font-bold uppercase tracking-wider text-sm">Historique</h2>
        <Button ref={closeRef} variant="ghost" size="icon" className="h-11 w-11" onClick={onClose} aria-label="Fermer l’historique">
          <ChevronDown className="w-4 h-4" />
        </Button>
      </div>
      {/* Radix lays the content out as a table, which a long text widens. */}
      <ScrollArea className="flex-1 min-h-0 px-4 [&_[data-radix-scroll-area-viewport]>div]:!block">
        <div className="space-y-3 py-4">
          {gameLog.length === 0 ? (
            <p className="text-center text-muted-foreground text-sm py-4">Aucune action pour l’instant.</p>
          ) : (
            [...gameLog].reverse().map((log) => {
              const ruledOut = log.askerId === myPlayerId ? ruledOutBy(log, characters, eliminatedIds) : [];
              return (
                <LogEntryView
                  key={log.id}
                  log={log}
                  myPlayerId={myPlayerId}
                  opponentName={opponentName}
                  characters={characters}
                >
                  {ruledOut.length > 0 && (
                    <Button size="sm" className="mt-2 min-h-10 font-bold" onClick={() => onEliminate(ruledOut)}>
                      Les écarter ({ruledOut.length})
                    </Button>
                  )}
                </LogEntryView>
              );
            })
          )}
        </div>
      </ScrollArea>
    </div>
  );
};
