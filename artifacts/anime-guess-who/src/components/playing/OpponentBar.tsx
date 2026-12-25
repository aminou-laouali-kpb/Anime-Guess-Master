import React from "react";
import type { PlayerState } from "@workspace/game-protocol";
import { LeaveGameButton } from "@/components/LeaveGameButton";
import { SoundToggle } from "@/components/SoundToggle";
import { Lives } from "./Lives";

// Top of the game screen: the opponent, their lives, and the leave button.
export const OpponentBar: React.FC<{
  opponent: PlayerState | undefined;
  headingRef: React.Ref<HTMLHeadingElement>;
}> = ({ opponent, headingRef }) => (
  <div className="bg-card border-b-4 short:border-b-0 border-card-border pl-3 pr-1 py-1.5 short:py-0 flex short:flex-1 min-w-0 justify-between items-center shadow-sm">
    <div className="flex flex-col min-w-0 flex-1 mr-2">
      {/* Screen-reader heading for the game screen; the focus lands here on arrival. */}
      <h1 ref={headingRef} tabIndex={-1} className="sr-only">
        Partie contre {opponent?.name || "Joueur 2"}
      </h1>
      <span className="text-xs uppercase font-bold text-muted-foreground tracking-wider short:hidden" aria-hidden>Adversaire</span>
      <span className="font-display font-black text-lg text-secondary truncate" aria-hidden>
        {opponent?.name || "Joueur 2"}
      </span>
    </div>
    <div className="flex items-center gap-1">
      <Lives
        lives={opponent?.lives}
        label={`Vies de l’adversaire : ${opponent?.lives ?? 0} sur 3`}
        className="gap-0.5 mr-1"
        fullClassName="fill-secondary text-secondary"
      />
      <SoundToggle className="text-muted-foreground" />
      <LeaveGameButton className="text-muted-foreground" />
    </div>
  </div>
);
